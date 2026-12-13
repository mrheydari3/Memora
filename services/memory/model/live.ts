/**
 * The installed scheduler: one instance, one lifetime, no switch.
 *
 * The engine is booted once per process and installed here. Every scheduling
 * call reads it; nothing installs a second one, nothing uninstalls it to fall
 * back to another algorithm, and no store flag decides which algorithm runs.
 *
 * What remains of the old file, and why:
 *
 *   - `isActivated`, `schedulingModeFor` and `hasEngine7State` still classify a
 *     *stored record* for the report code that describes a pre-5.1.0 library.
 *     They never decide how an answer is scheduled, and they are deleted with
 *     the activation machinery (WP-06).
 *   - `BootedEngine` is re-exported so callers do not reach into `bootstrap`.
 */

import type { BootedEngine } from './bootstrap';
import type { AppState, Memory } from '../../engines/types';

let installed: BootedEngine | null = null;

/** Install the booted engine. Passing `null` is a test seam only. */
export function installSchedulingEngine(engine: BootedEngine | null): void {
  installed = engine;
}

/** The engine, or null before the boot has finished. */
export function installedSchedulingEngine(): BootedEngine | null {
  return installed;
}

export type EngineInstallation =
  | { readonly ok: true; readonly active: true; readonly engine: BootedEngine }
  | { readonly ok: false; readonly active: true; readonly message: string };

/**
 * Boot the scheduler and install it. Idempotent: `bootEngine` caches per policy,
 * so the second call resolves from the cached boot.
 *
 * There is no "not needed" answer. FSRS-7 is the scheduler, so a library that is
 * about to read or write a due date needs the engine, and a failure is reported
 * instead of being hidden behind another algorithm.
 */
export async function ensureEngine(): Promise<EngineInstallation> {
  try {
    const { bootEngine } = await import('./bootstrap');
    const boot = await bootEngine();
    if (!boot.ok) {
      installed = null;
      return {
        ok: false,
        active: true,
        message: 'The memory engine could not load. Nothing is scheduled until it does.',
      };
    }
    installed = boot.engine;
    return { ok: true, active: true, engine: boot.engine };
  } catch {
    installed = null;
    return {
      ok: false,
      active: true,
      message: 'The memory engine could not load. Nothing is scheduled until it does.',
    };
  }
}

/**
 * The store's engine marker. Kept only while the pre-5.1.0 activation code still
 * exists; the clean break removes the marker and this function with it.
 */
export function isActivated(state: AppState): boolean {
  return state.engine?.id === 'FSRS-7';
}

/**
 * A library with nothing stored yet. It has no marker because it has no word to
 * carry one, but FSRS-7 is still its scheduler.
 */
export function isNewLibrary(state: AppState): boolean {
  return !state.engine?.id && !state.engineOptOut?.at && Object.keys(state.memory).length === 0;
}

/**
 * A record carries FSRS-7 state when it has both `stabilityFast` and a model
 * stamp — never by guessing from a missing field.
 */
export function hasEngine7State(memory: Memory | undefined): boolean {
  return (
    !!memory &&
    typeof memory.stabilityFast === 'number' &&
    Number.isFinite(memory.stabilityFast) &&
    memory.model?.model === 'FSRS-7'
  );
}

/** How a stored record is described in a report. Never how it is scheduled. */
export type SchedulingMode = 'fsrs-6' | 'fsrs-7';

/**
 * The engine a stored record came from, for reporting only.
 *
 * The answer path does not read this: `policy/schedule.ts` refuses a record with
 * no FSRS-7 state instead of handing it to another algorithm.
 */
export function schedulingModeFor(state: AppState, memory: Memory | undefined): SchedulingMode {
  if (!isActivated(state)) return isNewLibrary(state) ? 'fsrs-7' : 'fsrs-6';
  if (!memory || memory.state === 'New') return 'fsrs-7';
  return hasEngine7State(memory) ? 'fsrs-7' : 'fsrs-6';
}
