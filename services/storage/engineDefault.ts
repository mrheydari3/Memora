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

import type { BootedEngine } from '../memory/model/bootstrap';
import type { MigrationRefusal } from '../memory/model/engine-migration';
import { planEngineMigration } from '../memory/model/engine-migration';
import type { AppState } from '../engines/types';
import { activateStoredEngineAllOrNothing } from './engineActivation';
import { hydrateLearningState, readStoredV4Root, type LearningStorage } from './persistence';

export const DEFAULT_ENGINE_ID = 'FSRS-7' as const;

/** Plain words for each phase, shared with the Settings chapter. */
export const DEFAULT_ENGINE_PHASES = {
  reading: 'Checking your library…',
  replaying: 'Rebuilding each word from its answers…',
  writing: 'Writing the new schedule…',
  verifying: 'Verifying the result…',
} as const;

const ENGINE_BOOT_FAILURE =
  'The new scheduler did not load, so your library was left on the current one and keeps working. Reopen Memora to try again.';

import { hasEngine7State } from '../memory/model/record';

export type DefaultEngineOutcome =
  | { status: 'nothing-stored' }
  | { status: 'already-active'; words: number }
  /**
   * The learner returned to the previous scheduler on purpose. Launch honours
   * that choice and writes nothing: only the Settings switch turns FSRS-7 back
   * on, so a reload can never undo an explicit decision.
   */
  | { status: 'opted-out' }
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
    if (hasEngine7State(record)) withState += 1;
    else if (record.schedule !== null) legacy += 1;
  }
  return { words: Object.keys(state.memory).length, withState, legacy };
}

export function defaultEngineMarker(
  engine: BootedEngine,
  now: Date
): NonNullable<AppState['engine']> {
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

/** Boot the scheduler once per launch path, or report that it did not load. */
async function loadDefaultEngine(): Promise<BootedEngine | null> {
  try {
    const { bootEngine } = await import('../memory/model/bootstrap');
    const boot = await bootEngine();
    return boot.ok ? boot.engine : null;
  } catch {
    return null;
  }
}

/**
 * One plain sentence per refusal reason, in the right number.
 *
 * The summary used to paste a lowercased catalogue sentence after the count,
 * which read "(12 no rated answer is stored for this word, so fsrs-7 state
 * cannot be derived.)". Each reason now agrees with its own count and keeps the
 * model name capitalised.
 */
function refusalSentence(reason: MigrationRefusal, count: number): string {
  const one = count === 1;
  switch (reason) {
    case 'no-history':
      return one
        ? '1 word has no rated answer stored, so its FSRS-7 state cannot be derived'
        : `${count} words have no rated answer stored, so their FSRS-7 state cannot be derived`;
    case 'bad-rating':
      return one
        ? '1 word has a stored answer rated outside 1–4'
        : `${count} words have stored answers rated outside 1–4`;
    case 'bad-timestamp':
      return one
        ? '1 word has a stored answer with an unreadable review time'
        : `${count} words have stored answers with unreadable review times`;
    case 'replay-failed':
      return one
        ? '1 word’s history was rejected by the official replay'
        : `${count} words had their histories rejected by the official replay`;
    case 'bad-record':
      return one
        ? '1 word’s stored memory record is unreadable'
        : `${count} words have unreadable stored memory records`;
  }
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
  if (!root) {
    // A brand-new install has no word and no answer to move, so launch has
    // nothing to migrate and no reason to load the scheduler on a screen that
    // will not schedule anything. FSRS-7 is still the default for an empty
    // library (`isNewLibrary`), and the marker is written with its first save,
    // so the first card is scheduled by FSRS-7 and the next launch reads the
    // library as activated.
    return { status: 'nothing-stored' };
  }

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
  // Checked before the session deferral: a learner who returned to the previous
  // scheduler has nothing left for launch to do, in a session or out of one.
  if (state.engineOptOut?.at) return { status: 'opted-out' };
  if (state.session) return { status: 'deferred', reason: 'session' };

  // A stored library with no word has nothing to replay either; its first save
  // carries the marker, exactly as a brand-new one does.
  if (before.words === 0) return { status: 'nothing-stored' };

  input.onStatus?.(DEFAULT_ENGINE_PHASES.reading);
  const engine = await loadDefaultEngine();
  if (!engine) return { status: 'failed', message: ENGINE_BOOT_FAILURE };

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
      .map(([reason, count]) => refusalSentence(reason as MigrationRefusal, count ?? 0));
    return {
      status: 'refused',
      message:
        `${unbuildable} of ${before.words} ${before.words === 1 ? 'word' : 'words'} cannot be rebuilt from ${unbuildable === 1 ? 'its answer' : 'their answers'}, so the library was left on the scheduler it already uses. ` +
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
