/**
 * A read-only diagnostics surface for the exported build.
 *
 * The static export has to prove that the FSRS-7 path is bundled and executes in
 * a browser, not only under Node. `installEngineDiagnostics()` publishes one
 * namespaced object on `window`; `probe()` boots the engine and runs a real
 * create → rate → preview → retrievability → validate sequence at a fixed
 * timestamp, returning a JSON-safe summary.
 *
 * Rules that keep this safe to ship:
 *   - it is installed once, non-enumerably, and is frozen;
 *   - it never writes storage, never schedules a real card and never logs;
 *   - the engine itself is loaded with a dynamic import, so the schedule path
 *     and the diagnostic path share one module instance when the app later uses
 *     the engine directly, and the initial bundle stays as it was;
 *   - a failure is returned as the same typed `EngineFailure` the adapter uses.
 */

import { identityFromStamp, stampModelName } from './identity';
import { type EngineFailure } from './errors';
import { ENGINE_VERSION, LIBRARY_ID, MODEL_VERSION } from './identity';
import type { EngineRecord } from './types';

export const DIAGNOSTICS_KEY = '__memoraEngine';

export type EngineProbe = {
  readonly ok: true;
  readonly engine: string;
  readonly model: string;
  readonly library: string;
  readonly policyId: string;
  readonly weights: { readonly source: string; readonly checksum: string; readonly count: number };
  readonly fractionalDays: boolean;
  readonly created: { readonly kind: string; readonly introducedAt: string | null };
  readonly rated: {
    readonly state: string;
    readonly dueAt: string;
    readonly intervalDays: number;
    readonly stability: number;
    readonly stabilityFast: number;
    readonly difficulty: number;
    readonly reps: number;
    readonly eventKind: string;
    readonly model: string;
    readonly weights: string;
  };
  readonly preview: readonly { readonly rating: number; readonly dueAt: string; readonly scheduledDays: number }[];
  readonly retrievability: number | null;
  readonly validated: string;
  readonly probeMs: number;
};

export type EngineProbeFailure = { readonly ok: false; readonly error: EngineFailure };

export type EngineDiagnostics = {
  readonly engine: string;
  readonly model: string;
  readonly library: string;
  readonly installedAt: string;
  readonly status: () => 'idle' | 'ready' | 'failed';
  readonly probe: () => Promise<EngineProbe | EngineProbeFailure>;
};

type DiagnosticTarget = { readonly [DIAGNOSTICS_KEY]?: EngineDiagnostics } & object;

const PROBE_AT = new Date('2026-01-01T00:00:00.000Z');

function round(value: number): number {
  return Math.round(value * 1_000_000) / 1_000_000;
}

export function installEngineDiagnostics(
  target: unknown = typeof window === 'undefined' ? undefined : window,
): EngineDiagnostics | null {
  if (!target || typeof target !== 'object') return null;
  const host = target as DiagnosticTarget;
  if (host[DIAGNOSTICS_KEY]) return host[DIAGNOSTICS_KEY];

  let status: 'idle' | 'ready' | 'failed' = 'idle';

  const probe = async (): Promise<EngineProbe | EngineProbeFailure> => {
    const started = Date.now();
    try {
      const { bootEngine } = await import('./bootstrap');
      const boot = await bootEngine();
      if (!boot.ok) {
        status = 'failed';
        return { ok: false, error: boot.error };
      }
      const adapter = boot.engine.adapter;
      const created = adapter.create({ wordId: 'engine-probe', now: PROBE_AT, introducedAt: PROBE_AT });
      if (!created.ok) {
        status = 'failed';
        return { ok: false, error: created.error };
      }
      const rated = adapter.rate('engine-probe', created.record, 3, PROBE_AT);
      if (!rated.ok) {
        status = 'failed';
        return { ok: false, error: rated.error };
      }
      const dueAt = new Date(rated.record.dueAt as string);
      const preview = adapter.preview('engine-probe', rated.record, dueAt);
      if (!preview.ok) {
        status = 'failed';
        return { ok: false, error: preview.error };
      }
      const retrievability = adapter.retrievability('engine-probe', rated.record, dueAt);
      if (!retrievability.ok) {
        status = 'failed';
        return { ok: false, error: retrievability.error };
      }
      const record: EngineRecord = rated.record;
      const checked = adapter.validate('engine-probe', record);
      if (!checked.ok) {
        status = 'failed';
        return {
          ok: false,
          error: {
            code: 'invalid-record',
            message: checked.issues[0]?.message ?? 'The probe record did not validate.',
            retryable: false,
          },
        };
      }
      status = 'ready';
      return {
        ok: true,
        engine: ENGINE_VERSION,
        model: MODEL_VERSION,
        library: LIBRARY_ID,
        policyId: boot.engine.policy.id,
        weights: {
          source: boot.engine.weights.source,
          checksum: boot.engine.weights.checksum,
          count: boot.engine.weights.count,
        },
        fractionalDays: adapter.fractionalDays,
        created: { kind: 'introduced', introducedAt: created.record.introducedAt },
        rated: {
          state: record.state ?? 'none',
          dueAt: record.dueAt as string,
          intervalDays: round(rated.intervalDays),
          stability: round(record.stability ?? 0),
          stabilityFast: round(record.stabilityFast ?? 0),
          difficulty: round(record.difficulty ?? 0),
          reps: record.reps,
          eventKind: rated.event.kind,
          model: stampModelName(rated.event.model) ?? 'unknown',
          weights: identityFromStamp(rated.event.model)?.weights ?? 'unknown',
        },
        preview: preview.items.map((item) =>
          Object.freeze({ rating: item.rating, dueAt: item.dueAt, scheduledDays: round(item.scheduledDays) }),
        ),
        retrievability: retrievability.value === null ? null : round(retrievability.value),
        validated: checked.kind,
        probeMs: Date.now() - started,
      };
    } catch (error) {
      status = 'failed';
      return {
        ok: false,
        error: {
          code: 'scheduler-failed',
          message: 'The engine probe failed.',
          retryable: true,
          cause: error instanceof Error ? `${error.name}: ${error.message}`.slice(0, 400) : 'unknown failure',
        },
      };
    }
  };

  const diagnostics: EngineDiagnostics = Object.freeze({
    engine: ENGINE_VERSION,
    model: MODEL_VERSION,
    library: LIBRARY_ID,
    installedAt: new Date().toISOString(),
    status: () => status,
    probe,
  });

  Object.defineProperty(host, DIAGNOSTICS_KEY, {
    value: diagnostics,
    enumerable: false,
    configurable: true,
    writable: false,
  });
  return diagnostics;
}

export function readEngineDiagnostics(target: unknown = typeof window === 'undefined' ? undefined : window) {
  if (!target || typeof target !== 'object') return null;
  return (target as DiagnosticTarget)[DIAGNOSTICS_KEY] ?? null;
}
