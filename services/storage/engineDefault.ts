/**
 * FSRS-7 is Memora's scheduler (Phase 10).
 *
 * There is no opt-in any more. A new library is marked as FSRS-7 the first time
 * it is stored, and a library that predates it is moved once, at launch, through
 * the same all-or-nothing migration Settings used to offer: read, replay every
 * word's answers, take a copy, write, verify, and put the copy back byte for byte
 * if anything does not hold. That path is resumable and crash-safe because every
 * step is the transactional save it always was: a launch that dies mid-way leaves
 * the previous root live and readable.
 *
 * What this module deliberately does *not* do:
 *
 *   - it never writes a half-switched library: the migration either completes for
 *     every word or restores the root it started from;
 *   - it never falls back silently: a refusal or a failure names the reason and
 *     the bytes involved, and the caller shows it;
 *   - it never retries on its own: a library that cannot move keeps working on
 *     its current record, and the next launch tries again.
 */

import type { BootedEngine } from '../memory-engin/bootstrap';
import { planEngineMigration, REFUSAL_TEXT } from '../memory-engin/engine-migration';
import type { AppState } from '../engines/types';
import { activateStoredEngineAllOrNothing } from './engineActivation';
import {
  hydrateLearningState,
  readStoredV4Root,
  rootToken,
  saveLearningStateToStorage,
  type LearningStorage,
} from './persistence';
import { ENGINE_WRITER_ID } from './engineMigration';

export const DEFAULT_ENGINE_ID = 'FSRS-7' as const;

/** Plain words for each phase, shared with the Settings chapter. */
export const DEFAULT_ENGINE_PHASES = {
  reading: 'Checking your library…',
  replaying: 'Rebuilding each word from its answers…',
  writing: 'Writing the new schedule…',
  verifying: 'Verifying the result…',
} as const;

export type DefaultEngineOutcome =
  | { status: 'nothing-stored' }
  | { status: 'already-active'; words: number }
  /**
   * A session is in progress. The move waits for a launch without one: its copy
   * deliberately holds no running session, so restoring it mid-session would
   * drop the learner's place. Never a silent fallback — the library simply stays
   * on its current record until the next launch.
   */
  | { status: 'deferred'; reason: 'session' }
  | { status: 'activated'; words: number; movedDueDates: number; ms: number }
  | { status: 'refused'; message: string; requiredBytes: number; freeBytes: number }
  | { status: 'rolled-back'; message: string; restored: boolean }
  | { status: 'failed'; message: string };

function formatMb(bytes: number): string {
  return `${Math.max(0, bytes / (1024 * 1024)).toFixed(2)} MB`;
}

/** Counts the words the store actually holds on the new record. */
function counts(state: AppState): { words: number; withState: number; legacy: number } {
  let withState = 0;
  let legacy = 0;
  for (const record of Object.values(state.memory)) {
    if (typeof record.stabilityFast === 'number' && record.model?.model === 'FSRS-7') withState += 1;
    else if (record.legacy) legacy += 1;
  }
  return { words: Object.keys(state.memory).length, withState, legacy };
}

function marker(engine: BootedEngine, now: Date): NonNullable<AppState['engine']> {
  return {
    id: DEFAULT_ENGINE_ID,
    model: engine.identity.model,
    library: engine.identity.library,
    weights: engine.identity.weights,
    policy: engine.identity.policy,
    migratedAt: now.toISOString(),
    from: 'FSRS-6',
  };
}

/**
 * Bring a stored library onto FSRS-7, or explain why it stays where it is.
 *
 * Idempotent: an activated library returns `already-active` without writing.
 */
export async function ensureDefaultEngine(input: {
  storage: LearningStorage;
  now?: Date;
  /** Progress text for a screen; called before each phase. */
  onStatus?: (text: string) => void;
}): Promise<DefaultEngineOutcome> {
  const now = input.now ?? new Date();
  const root = await readStoredV4Root(input.storage);
  if (!root) return { status: 'nothing-stored' };

  let state: AppState;
  try {
    state = await hydrateLearningState(root, input.storage);
  } catch {
    return {
      status: 'failed',
      message:
        'Your library could not be read, so it was left on the current scheduler. Nothing was changed.',
    };
  }

  const before = counts(state);
  if (state.engine?.id === DEFAULT_ENGINE_ID && before.legacy === 0) {
    return { status: 'already-active', words: before.words };
  }
  if (state.session) return { status: 'deferred', reason: 'session' };

  input.onStatus?.(DEFAULT_ENGINE_PHASES.reading);
  let engine: BootedEngine;
  try {
    const { bootEngine } = await import('../memory-engin/bootstrap');
    const boot = await bootEngine();
    if (!boot.ok) {
      return {
        status: 'failed',
        message:
          'The new scheduler did not load, so your library was left on the current one and keeps working. Reopen Memora to try again.',
      };
    }
    engine = boot.engine;
  } catch {
    return {
      status: 'failed',
      message:
        'The new scheduler did not load, so your library was left on the current one and keeps working. Reopen Memora to try again.',
    };
  }

  // An empty library has no word to rebuild: write the marker through the same
  // save path, so scheduling starts on FSRS-7 from the first answer recorded.
  if (before.words === 0) {
    const marked: AppState = { ...state, engine: marker(engine, now) };
    const saved = await saveLearningStateToStorage(marked, input.storage, rootToken(root), {
      writerId: ENGINE_WRITER_ID,
      force: true,
    });
    if (!saved.ok) {
      return {
        status: 'failed',
        message: `The new scheduler could not be recorded (${saved.conflict ? 'another tab saved this library' : saved.error.stage}). Your library is unchanged.`,
      };
    }
    return { status: 'activated', words: 0, movedDueDates: 0, ms: 0 };
  }

  // Ask the planner first, without writing: a library that cannot move wholly
  // must not be started at all. Planning is read-only, so a refusal here costs
  // nothing and leaves no snapshot, no copy and no extra revision behind — and a
  // launch never churns the store it could not switch.
  const plan = planEngineMigration(state, {
    reschedule: (history) => engine.reschedule({ history }),
    identity: engine.identity,
    now,
  });
  const unbuildable = plan.diagnostics.legacy + plan.diagnostics.invalid;
  if (unbuildable > 0) {
    const reasons = Object.entries(plan.diagnostics.legacyReasons)
      .filter(([, count]) => (count ?? 0) > 0)
      .map(([reason, count]) => `${count ?? 0} ${REFUSAL_TEXT[reason as keyof typeof REFUSAL_TEXT].toLowerCase()}`);
    return {
      status: 'refused',
      message:
        `${unbuildable} of ${before.words} words cannot be rebuilt from their answers, so the library was left on the scheduler it already uses. ` +
        `Nothing was changed${reasons.length > 0 ? ` (${reasons.join('; ')})` : ''}.`,
      requiredBytes: 0,
      freeBytes: 0,
    };
  }

  const outcome = await activateStoredEngineAllOrNothing({
    storage: input.storage,
    engine,
    now,
    onPhase: (phase) => input.onStatus?.(DEFAULT_ENGINE_PHASES[phase]),
  });

  if (outcome.status === 'activated') {
    return {
      status: 'activated',
      words: outcome.words,
      movedDueDates: outcome.movedDueDates,
      ms: outcome.ms,
    };
  }
  if (outcome.status === 'already-active') {
    // The marker was already there but a word was still on the old record. The
    // switch restores the library rather than leaving it split, so this is only
    // reachable when the copy is gone.
    return {
      status: 'rolled-back',
      message: `${before.legacy} of ${before.words} words were still on the old record and the copy from before the earlier switch is no longer on this device.`,
      restored: false,
    };
  }
  if (outcome.status === 'refused') {
    return {
      status: 'refused',
      message: outcome.message,
      requiredBytes: outcome.requiredBytes,
      freeBytes: outcome.freeBytes,
    };
  }
  if (outcome.status === 'rolled-back') {
    return { status: 'rolled-back', message: outcome.message, restored: outcome.restored };
  }
  if (outcome.status === 'aborted') {
    return { status: 'failed', message: 'The switch was stopped. Your library is unchanged.' };
  }
  return { status: 'failed', message: outcome.reason };
}

/** A refusal or a failure that a screen must not hide. */
export function isEngineSetupProblem(outcome: DefaultEngineOutcome): boolean {
  return outcome.status === 'failed' || outcome.status === 'refused' || outcome.status === 'rolled-back';
}

export { formatMb as formatDefaultEngineMb };
