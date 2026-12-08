/**
 * One controlled async bootstrap for the FSRS-7 scheduler.
 *
 * Defined behaviour:
 *
 *   concurrent init  every call for the same policy id joins the same in-flight
 *                    promise, so the scheduler is constructed exactly once.
 *   success          the built engine is cached by policy id; later calls
 *                    resolve immediately.
 *   failure          returns a typed `model-unavailable` failure. Nothing is
 *                    cached, so the next call is a genuine retry. No card, no
 *                    record and no review event is touched anywhere in this
 *                    module — it has no storage access at all.
 *   retry            `attempts` (default 2) with an optional async wait between
 *                    attempts; `attempts` reports how many were spent.
 *   offline start    initialisation performs no network, no timers and no
 *                    storage access. It is a pure module evaluation plus one
 *                    synchronous scheduler construction, so it behaves
 *                    identically with no connection. A test boots with a
 *                    `fetch` that throws and asserts zero calls.
 *
 * This is the only module in the engine that imports `ts-fsrs` at runtime: the
 * library constructs the scheduler, and everything after that sees the adapter.
 */

import { DefaultScheduler } from 'ts-fsrs';
import type { StepUnit } from 'ts-fsrs';
import { Reschedule } from 'ts-fsrs/reschedule';
import { createSchedulerAdapter, type SchedulerAdapter, type SchedulerRuntime } from './adapter';
import { describeCause, engineFailure, type EngineFailure } from './errors';
import {
  createIdentity,
  ENGINE_VERSION,
  LIBRARY_ID,
  MODEL_VERSION,
  weightsProvenance,
  type WeightsProvenance,
} from './identity';
import {
  policyFailure,
  resolvePolicy,
  SHIPPED_POLICY_ID,
  type PolicyInput,
  type PolicyOrigin,
  type ResolvedPolicy,
} from './policy';
import type { ModelIdentity } from './types';

export type RawScheduler = Awaited<ReturnType<typeof DefaultScheduler>>;

export const DEFAULT_BOOT_ATTEMPTS = 2;

export type SchedulerBootOptions = {
  readonly policy?: PolicyInput;
  readonly origin?: PolicyOrigin;
  /** Total attempts, including the first. Clamped to 1..5. */
  readonly attempts?: number;
  /** Injected in tests; production retries immediately. */
  readonly waitBeforeRetry?: (attempt: number) => Promise<void>;
  /** Injected in tests to produce a failing or foreign scheduler. */
  readonly schedulerFactory?: (policy: ResolvedPolicy) => Promise<RawScheduler>;
};

export type RescheduleCard = {
  readonly state: number;
  readonly stability: number;
  readonly stabilityFast: number;
  readonly difficulty: number;
  readonly scheduledDays: number;
  readonly learningStep: number;
  readonly dueAt: Date;
};

export type BootedEngine = {
  readonly adapter: SchedulerAdapter;
  readonly policy: ResolvedPolicy;
  readonly identity: ModelIdentity;
  readonly weights: WeightsProvenance;
  readonly initMs: number;
  readonly attempts: number;
  /**
   * The official 6.0.1 replay (`Reschedule`): history in, model state out.
   * Used by the migration; it never writes and never touches storage.
   */
  readonly reschedule: (input: {
    readonly history: readonly { readonly rating: number; readonly reviewTime: Date }[];
  }) => RescheduleCard;
};

export type EngineBoot =
  | { readonly ok: true; readonly engine: BootedEngine }
  | { readonly ok: false; readonly error: EngineFailure };

const booted = new Map<string, EngineBoot>();
const inFlight = new Map<string, Promise<EngineBoot>>();

function clampAttempts(value: number | undefined): number {
  if (value === undefined) return DEFAULT_BOOT_ATTEMPTS;
  if (!Number.isFinite(value)) return DEFAULT_BOOT_ATTEMPTS;
  return Math.min(5, Math.max(1, Math.floor(value)));
}

function readWeights(scheduler: RawScheduler): readonly number[] {
  const weights = scheduler?.model?.config?.weights;
  if (!Array.isArray(weights) || weights.length === 0) {
    throw new Error('The scheduler did not expose its FSRS weights.');
  }
  return weights;
}

function readFractionalDays(scheduler: RawScheduler): boolean {
  const value = (scheduler?.config as { fractionalDays?: unknown } | undefined)?.fractionalDays;
  if (value !== true) {
    // The date chrono is pinned to fractional days for this library build. If a
    // future build changes that, intervals and elapsed days would silently
    // start rounding to whole days, so boot must fail loudly instead.
    throw new Error('The scheduler is not configured for fractional-day intervals.');
  }
  return true;
}

function defaultFactory(policy: ResolvedPolicy): Promise<RawScheduler> {
  return DefaultScheduler({
    ...(policy.weights.kind === 'custom' ? { weights: policy.weights.values } : {}),
    enableShortTerm: policy.enableShortTerm,
    desiredRetention: policy.desiredRetention,
    learningSteps: [...policy.learningSteps] as StepUnit[],
    relearningSteps: [...policy.relearningSteps] as StepUnit[],
    graduatingInterval: policy.graduatingIntervalDays,
    allowModelOverride: policy.allowModelOverride,
    enableFuzz: policy.enableFuzz,
    maximumInterval: policy.maximumIntervalDays,
    version: 'FSRS-7',
  });
}

async function runBoot(policy: ResolvedPolicy, options: SchedulerBootOptions): Promise<EngineBoot> {
  const attempts = clampAttempts(options.attempts);
  const factory = options.schedulerFactory ?? defaultFactory;
  const started = Date.now();
  let lastCause: string | undefined;

  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    try {
      const scheduler = await factory(policy);
      const runtimeWeights = readWeights(scheduler);
      const fractionalDays = readFractionalDays(scheduler);
      const weights = weightsProvenance(policy.weights, runtimeWeights);
      const identity = createIdentity(policy, weights);
      const rescheduler = new Reschedule(scheduler as unknown as ConstructorParameters<typeof Reschedule>[0]);
      const adapter = createSchedulerAdapter({
        policy,
        // The adapter describes the library structurally; the real scheduler is
        // wider than that shape, which is exactly the coupling we want gone.
        scheduler: scheduler as unknown as SchedulerRuntime,
        runtimeWeights,
        identity,
        weights,
        fractionalDays,
      });
      return Object.freeze({
        ok: true as const,
        engine: Object.freeze({
          adapter,
          policy,
          identity,
          weights,
          initMs: Date.now() - started,
          attempts: attempt,
          reschedule: (input: { readonly history: readonly { readonly rating: number; readonly reviewTime: Date }[] }) => {
            // No history is the empty case, and `Reschedule` throws on it. Every
            // caller pre-checks today, which is not a contract a future caller
            // should have to know (STAB-035): return a New card, without asking
            // the scheduler to parse an empty history.
            if (input.history.length === 0) {
              return {
                state: 0,
                stability: 0,
                stabilityFast: 0,
                difficulty: 0,
                scheduledDays: 0,
                learningStep: 0,
                dueAt: input.history[0]?.reviewTime ?? new Date(0),
              };
            }
            const first = input.history[0].reviewTime;
            const initialCard = { ...scheduler.newCard({ now: first }), cardId: 'migration' };
            const result = rescheduler.reschedule({
              history: input.history.map((row: { rating: number; reviewTime: Date }) => ({
                rating: row.rating as never,
                reviewTime: row.reviewTime,
              })),
              initialCard,
            });
            const card = result.card;
            return {
              state: Number(card.state),
              stability: Number(card.stability),
              stabilityFast: Number(card.stabilityFast),
              difficulty: Number(card.difficulty),
              scheduledDays: Number(card.scheduledDays),
              learningStep: Number(card.learningStep),
              dueAt: card.dueAt as Date,
            };
          },
        }),
      });
    } catch (error) {
      lastCause = describeCause(error);
      if (attempt < attempts && options.waitBeforeRetry) {
        try {
          await options.waitBeforeRetry(attempt);
        } catch {
          // A failed wait must not consume an attempt that could still succeed.
        }
      }
    }
  }

  return Object.freeze({
    ok: false as const,
    error: engineFailure('model-unavailable', 'The FSRS-7 scheduler could not be initialised.', {
      retryable: true,
      attempts,
      cause: lastCause,
      details: { engine: ENGINE_VERSION, model: MODEL_VERSION, library: LIBRARY_ID },
    }),
  });
}

/**
 * Boot (or return) the scheduler for a policy. Invalid policy fails immediately
 * and is never cached; a failed boot is never cached either.
 */
export function bootEngine(options: SchedulerBootOptions = {}): Promise<EngineBoot> {
  const resolution = resolvePolicy(options.policy, options.origin);
  if (!resolution.ok) {
    return Promise.resolve(Object.freeze({ ok: false as const, error: policyFailure(resolution.issues) }));
  }
  const policy = resolution.policy;

  const cached = booted.get(policy.id);
  if (cached) return Promise.resolve(cached);

  const running = inFlight.get(policy.id);
  if (running) return running;

  const promise = runBoot(policy, options).then((result) => {
    inFlight.delete(policy.id);
    if (result.ok) booted.set(policy.id, result);
    return result;
  });
  inFlight.set(policy.id, promise);
  return promise;
}

/** Synchronous read for diagnostics; null until the shipped policy has booted. */
export function bootedEngine(policyId: string = SHIPPED_POLICY_ID): BootedEngine | null {
  const result = booted.get(policyId);
  return result && result.ok ? result.engine : null;
}

/** Test seam. Production never resets a boot. */
export function resetEngineBoot(): void {
  booted.clear();
  inFlight.clear();
}
