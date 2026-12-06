/**
 * Policy as configuration: the one typed object the scheduler is built from.
 *
 * Today's values are the declared defaults, copied from the shipped FSRS-6
 * preset so Phase 2 can move the app onto the new engine without changing what
 * a learner experiences:
 *
 *   desired retention   0.90
 *   maximum interval    36,500 days
 *   learning steps      1m, 10m
 *   relearning steps    10m
 *   fuzz                on
 *
 * Two FSRS-7 knobs are set to keep those steps authoritative rather than
 * decorative:
 *
 *   allowModelOverride  false — FSRS-7 otherwise lets a long model interval
 *                       skip the steps (Good on a new card would be +5 days
 *                       instead of +10 minutes).
 *   graduatingInterval  1 day, the v4 value.
 *
 * This is the Phase 12 seam. A deck resolves its own values through
 * `resolveDeckPolicy()`, which returns a `ResolvedPolicy`; the adapter only ever
 * consumes a resolved policy and never reads a deck. Two decks with identical
 * values share one policy id, and therefore one scheduler instance.
 */

import { checksumOf } from './checksum';
import type { EngineFailure } from './errors';

export type StepUnit = string;

export type WeightsChoice =
  | { readonly kind: 'shipped' }
  | { readonly kind: 'custom'; readonly values: readonly number[]; readonly source: string };

export type SchedulerPolicy = {
  readonly version: 1;
  readonly desiredRetention: number;
  readonly maximumIntervalDays: number;
  readonly learningSteps: readonly StepUnit[];
  readonly relearningSteps: readonly StepUnit[];
  readonly graduatingIntervalDays: number;
  readonly allowModelOverride: boolean;
  readonly enableFuzz: boolean;
  readonly enableShortTerm: boolean;
  readonly weights: WeightsChoice;
};

export type PolicyOrigin =
  | { readonly kind: 'shipped' }
  | { readonly kind: 'deck'; readonly deckId: string }
  | { readonly kind: 'override'; readonly note: string };

export type ResolvedPolicy = SchedulerPolicy & {
  /** Values-only digest: two decks with the same settings share this id. */
  readonly id: string;
  readonly origin: PolicyOrigin;
};

export type PolicyInput = Partial<SchedulerPolicy>;

export type PolicyIssue = {
  readonly field: string;
  readonly code: string;
  readonly message: string;
};

export type PolicyResolution =
  | { readonly ok: true; readonly policy: ResolvedPolicy }
  | { readonly ok: false; readonly issues: readonly PolicyIssue[] };

/** FSRS-7 ships 34 weights; a custom set must match the pinned model. */
export const FSRS7_WEIGHTS_COUNT = 34;

export const SHIPPED_POLICY: SchedulerPolicy = Object.freeze({
  version: 1 as const,
  desiredRetention: 0.9,
  maximumIntervalDays: 36500,
  learningSteps: Object.freeze(['1m', '10m']),
  relearningSteps: Object.freeze(['10m']),
  graduatingIntervalDays: 1,
  allowModelOverride: false,
  enableFuzz: true,
  enableShortTerm: true,
  weights: Object.freeze({ kind: 'shipped' as const }),
});

const STEP_PATTERN = /^([1-9]\d{0,3})(m|h|d)$/;
const MAX_STEPS = 8;
const UNIT_MINUTES = { m: 1, h: 60, d: 1440 } as const;

function stepMinutes(step: string): number | null {
  const match = STEP_PATTERN.exec(step);
  if (!match) return null;
  return Number(match[1]) * UNIT_MINUTES[match[2] as keyof typeof UNIT_MINUTES];
}

function copyWeights(weights: WeightsChoice): WeightsChoice {
  if (weights.kind === 'shipped') return Object.freeze({ kind: 'shipped' as const });
  return Object.freeze({
    kind: 'custom' as const,
    values: Object.freeze([...weights.values]),
    source: weights.source,
  });
}

function copyPolicy(policy: SchedulerPolicy, origin: PolicyOrigin): ResolvedPolicy {
  return Object.freeze({
    version: 1 as const,
    desiredRetention: policy.desiredRetention,
    maximumIntervalDays: policy.maximumIntervalDays,
    learningSteps: Object.freeze([...policy.learningSteps]),
    relearningSteps: Object.freeze([...policy.relearningSteps]),
    graduatingIntervalDays: policy.graduatingIntervalDays,
    allowModelOverride: policy.allowModelOverride,
    enableFuzz: policy.enableFuzz,
    enableShortTerm: policy.enableShortTerm,
    weights: copyWeights(policy.weights),
    id: policyIdOf(policy),
    origin: Object.freeze({ ...origin }),
  });
}

function mergeWithDefaults(input: PolicyInput): SchedulerPolicy {
  const weights = input.weights ?? SHIPPED_POLICY.weights;
  return {
    version: 1,
    desiredRetention: input.desiredRetention ?? SHIPPED_POLICY.desiredRetention,
    maximumIntervalDays: input.maximumIntervalDays ?? SHIPPED_POLICY.maximumIntervalDays,
    learningSteps: input.learningSteps ?? SHIPPED_POLICY.learningSteps,
    relearningSteps: input.relearningSteps ?? SHIPPED_POLICY.relearningSteps,
    graduatingIntervalDays: input.graduatingIntervalDays ?? SHIPPED_POLICY.graduatingIntervalDays,
    allowModelOverride: input.allowModelOverride ?? SHIPPED_POLICY.allowModelOverride,
    enableFuzz: input.enableFuzz ?? SHIPPED_POLICY.enableFuzz,
    enableShortTerm: input.enableShortTerm ?? SHIPPED_POLICY.enableShortTerm,
    weights,
  };
}

function validateSteps(field: string, steps: unknown, issues: PolicyIssue[]): void {
  if (!Array.isArray(steps)) {
    issues.push({ field, code: 'not-an-array', message: `${field} must be an array of step units.` });
    return;
  }
  if (steps.length > MAX_STEPS) {
    issues.push({ field, code: 'too-many-steps', message: `${field} allows at most ${MAX_STEPS} steps.` });
  }
  const seen = new Set<string>();
  steps.forEach((step, index) => {
    const minutes = typeof step === 'string' ? stepMinutes(step) : null;
    if (minutes === null) {
      issues.push({
        field: `${field}[${index}]`,
        code: 'bad-step',
        message: `"${String(step)}" is not a step unit like 1m, 10m, 1h or 1d.`,
      });
      return;
    }
    if (minutes >= 1440) {
      issues.push({
        field: `${field}[${index}]`,
        code: 'step-too-long',
        message: 'A learning step must be shorter than a day.',
      });
    }
    if (seen.has(step)) {
      issues.push({ field: `${field}[${index}]`, code: 'duplicate-step', message: `"${step}" appears twice.` });
    }
    seen.add(step);
  });
}

/** Every problem in a fully merged policy, in field order. */
export function policyIssues(policy: SchedulerPolicy): PolicyIssue[] {
  const issues: PolicyIssue[] = [];

  if (!Number.isFinite(policy.desiredRetention) || policy.desiredRetention < 0.7 || policy.desiredRetention > 0.97) {
    issues.push({
      field: 'desiredRetention',
      code: 'out-of-range',
      message: 'Desired retention must be a number between 0.70 and 0.97.',
    });
  }

  if (
    !Number.isInteger(policy.maximumIntervalDays) ||
    policy.maximumIntervalDays < 1 ||
    policy.maximumIntervalDays > 36500
  ) {
    issues.push({
      field: 'maximumIntervalDays',
      code: 'out-of-range',
      message: 'Maximum interval must be a whole number of days between 1 and 36,500.',
    });
  }

  if (
    !Number.isInteger(policy.graduatingIntervalDays) ||
    policy.graduatingIntervalDays < 1 ||
    policy.graduatingIntervalDays > 36500
  ) {
    issues.push({
      field: 'graduatingIntervalDays',
      code: 'out-of-range',
      message: 'Graduating interval must be a whole number of days between 1 and 36,500.',
    });
  } else if (policy.graduatingIntervalDays > policy.maximumIntervalDays) {
    issues.push({
      field: 'graduatingIntervalDays',
      code: 'above-maximum',
      message: 'Graduating interval cannot exceed the maximum interval.',
    });
  }

  validateSteps('learningSteps', policy.learningSteps, issues);
  validateSteps('relearningSteps', policy.relearningSteps, issues);

  if (typeof policy.allowModelOverride !== 'boolean') {
    issues.push({ field: 'allowModelOverride', code: 'not-boolean', message: 'allowModelOverride must be a boolean.' });
  }
  if (typeof policy.enableFuzz !== 'boolean') {
    issues.push({ field: 'enableFuzz', code: 'not-boolean', message: 'enableFuzz must be a boolean.' });
  }
  if (typeof policy.enableShortTerm !== 'boolean') {
    issues.push({ field: 'enableShortTerm', code: 'not-boolean', message: 'enableShortTerm must be a boolean.' });
  }

  if (!policy.weights || (policy.weights.kind !== 'shipped' && policy.weights.kind !== 'custom')) {
    issues.push({ field: 'weights', code: 'bad-weights', message: 'weights must be the shipped set or a custom set.' });
  } else if (policy.weights.kind === 'custom') {
    const values = policy.weights.values;
    if (!Array.isArray(values) || values.length !== FSRS7_WEIGHTS_COUNT) {
      issues.push({
        field: 'weights.values',
        code: 'weights-length',
        message: `Custom weights must have exactly ${FSRS7_WEIGHTS_COUNT} values for FSRS-7.`,
      });
    } else if (!values.every((value) => Number.isFinite(value) && Math.abs(value) <= 100)) {
      issues.push({
        field: 'weights.values',
        code: 'weights-value',
        message: 'Every weight must be a finite number no larger than 100 in magnitude.',
      });
    }
    if (typeof policy.weights.source !== 'string' || policy.weights.source.trim() === '') {
      issues.push({ field: 'weights.source', code: 'weights-source', message: 'Custom weights need a source label.' });
    }
  }

  return issues;
}

/** The values-only fingerprint used as the policy id and the scheduler cache key. */
export function policyFingerprint(policy: SchedulerPolicy): string {
  return checksumOf({
    version: policy.version,
    desiredRetention: policy.desiredRetention,
    maximumIntervalDays: policy.maximumIntervalDays,
    learningSteps: [...policy.learningSteps],
    relearningSteps: [...policy.relearningSteps],
    graduatingIntervalDays: policy.graduatingIntervalDays,
    allowModelOverride: policy.allowModelOverride,
    enableFuzz: policy.enableFuzz,
    enableShortTerm: policy.enableShortTerm,
    weights:
      policy.weights.kind === 'custom'
        ? { kind: 'custom' as const, values: [...policy.weights.values], source: policy.weights.source }
        : { kind: 'shipped' as const },
  });
}

export function policyIdOf(policy: SchedulerPolicy): string {
  return `p${policyFingerprint(policy)}`;
}

export const SHIPPED_POLICY_ID = policyIdOf(SHIPPED_POLICY);

/**
 * Merge, validate and freeze a policy. Invalid input never produces a policy:
 * the caller gets every issue, which is what the app will show in Settings.
 */
export function resolvePolicy(input: PolicyInput = {}, origin: PolicyOrigin = { kind: 'shipped' }): PolicyResolution {
  const merged = mergeWithDefaults(input);
  const issues = policyIssues(merged);
  if (issues.length > 0) return Object.freeze({ ok: false as const, issues: Object.freeze(issues) });
  return Object.freeze({ ok: true as const, policy: copyPolicy(merged, origin) });
}

/**
 * Phase 12's entry point: a deck's stored settings become a resolved policy
 * here. The adapter is unchanged and unaware of decks.
 */
export function resolveDeckPolicy(deckId: string, values: PolicyInput): PolicyResolution {
  if (typeof deckId !== 'string' || deckId.trim() === '') {
    return Object.freeze({
      ok: false as const,
      issues: Object.freeze([
        { field: 'deckId', code: 'missing-deck', message: 'A deck policy needs a deck id.' },
      ]),
    });
  }
  return resolvePolicy(values, { kind: 'deck', deckId });
}

export function policyFailure(issues: readonly PolicyIssue[]): EngineFailure {
  const first = issues[0];
  return Object.freeze({
    code: 'policy-invalid' as const,
    message: first ? first.message : 'The scheduling policy is not valid.',
    retryable: false,
    details: Object.freeze({
      issues: issues.length,
      field: first ? first.field : 'policy',
      reason: first ? first.code : 'invalid',
    }),
  });
}
