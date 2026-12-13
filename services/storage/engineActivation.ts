/**
 * Switching a stored library onto FSRS-7, and back (Phase 5).
 *
 * Activation is one state change: the `engine` marker on the store. Live
 * scheduling reads that field in `services/memory/model/live.ts`; nothing else
 * anywhere decides which engine runs. This module is the only way to write it.
 *
 * Activation cannot be "just the flag": a record carries FSRS-7 state only if it
 * was replayed through FSRS-7, and copying an FSRS-6 stability into an FSRS-7
 * record is exactly the conversion ADR 0002 forbids. So activation is:
 *
 *   1. read and hydrate the live store;
 *   2. replay every word's history through the FSRS-7 scheduler and write the
 *      state it produces, through the existing transactional migration — capacity
 *      checked before writing, snapshot taken first, verified afterwards, rolled
 *      back byte-for-byte on failure. Due dates, counters and review rows are
 *      preserved exactly; only the model state is re-derived;
 *   3. the migration's own marker is what `live.ts` reads, so the same commit
 *      that completes the replay is the commit that switches scheduling on.
 *
 * Turning it back off is the migration's snapshot, restored byte for byte by
 * `undoEngineMigration` — the way back that already existed, and the only honest
 * one: FSRS-7 records cannot be silently handed back to FSRS-6, and re-deriving
 * FSRS-6 state from the ledger is a migration-sized job with its own phase. The
 * cost is stated before it is taken: answers given after activation are not in
 * that snapshot, so deactivation reports exactly how many are discarded.
 */

import type { AppState } from '../engines/types';
import type { BootedEngine } from '../memory/model/bootstrap';
import {
  migrateStoredEngine,
  STORAGE_BUDGET_BYTES,
  undoEngineMigration,
  type StoredMigrationOutcome,
} from './engineMigration';
import { resolveBudget } from './backend';
import { hydrateLearningState, readStoredV4Root, type LearningStorage } from './persistence';
import { readRecoveryInfo } from './recovery';

import { hasEngine7State } from '../memory/model/record';

export type ActivationOutcome =
  | {
      status: 'activated';
      diagnostics: Extract<StoredMigrationOutcome, { status: 'migrated' }>['diagnostics'];
      /** Due dates that moved. Activation preserves them, so this is 0 by test. */
      movedDueDates: number;
      wordsWithEngineState: number;
      legacyWords: number;
      bytes: number;
      rootBytes: number;
      chunkBytes: number;
      ms: number;
      chunks: Extract<StoredMigrationOutcome, { status: 'migrated' }>['chunks'];
    }
  | {
      status: 'already-active';
      wordsWithEngineState: number;
      legacyWords: number;
      activatedAt: string | null;
    }
  | {
      status: 'insufficient-capacity';
      /** Which step ran out of room. */
      stage: 'activation';
      requiredBytes: number;
      freeBytes: number;
    }
  | { status: 'nothing-to-do' }
  | { status: 'failed'; reason: string }
  | { status: 'aborted' }
  | { status: 'conflict'; reason: string };

function engineStateCounts(state: AppState): { withState: number; legacy: number } {
  let withState = 0;
  let legacy = 0;
  for (const record of Object.values(state.memory)) {
    if (hasEngine7State(record)) withState += 1;
    else if (record.state !== null) legacy += 1;
  }
  return { withState, legacy };
}

/** Due dates as a comparable map, for the zero-movement check. */
function duesOf(state: AppState): Map<string, string | null> {
  const dues = new Map<string, string | null>();
  for (const [wordId, record] of Object.entries(state.memory)) dues.set(wordId, record.dueAt);
  return dues;
}

export async function activateStoredEngine(input: {
  storage: LearningStorage;
  engine: BootedEngine;
  now?: Date;
  budgetBytes?: number;
  signal?: AbortSignal;
  /** One batch of a batched activation: only these words are replayed. */
  wordIds?: readonly string[];
  /** The commit is starting, so a screen can say "writing" instead of guessing. */
  onWrite?: () => void;
}): Promise<ActivationOutcome> {
  const now = input.now ?? new Date();
  const root = await readStoredV4Root(input.storage);
  if (!root) return { status: 'nothing-to-do' };

  let before: AppState;
  try {
    before = await hydrateLearningState(root, input.storage);
  } catch {
    return { status: 'failed', reason: 'The stored library could not be read, so nothing was activated.' };
  }

  // While batching, the marker is already present after the first batch; the
  // caller is continuing, not repeating.
  if (!input.wordIds && before.engine?.id === 'FSRS-7') {
    const counts = engineStateCounts(before);
    return {
      status: 'already-active',
      wordsWithEngineState: counts.withState,
      legacyWords: counts.legacy,
      activatedAt: before.engine.migratedAt ?? null,
    };
  }

  const migrated = await migrateStoredEngine({
    storage: input.storage,
    engine: input.engine,
    now,
    budgetBytes: await resolveBudget(input.budgetBytes, input.storage),
    signal: input.signal,
    ...(input.onWrite ? { onWrite: input.onWrite } : {}),
    ...(input.wordIds ? { wordIds: input.wordIds } : {}),
  });

  if (migrated.status === 'insufficient-capacity') {
    return {
      status: 'insufficient-capacity',
      stage: 'activation',
      requiredBytes: migrated.requiredBytes,
      freeBytes: migrated.freeBytes,
    };
  }
  if (migrated.status === 'conflict') return { status: 'conflict', reason: migrated.reason };
  if (migrated.status === 'failed') return { status: 'failed', reason: migrated.reason };
  if (migrated.status === 'aborted') return { status: 'aborted' };

  const writtenRoot = await readStoredV4Root(input.storage);
  if (!writtenRoot) return { status: 'failed', reason: 'The activated library did not read back.' };
  let after: AppState;
  try {
    after = await hydrateLearningState(writtenRoot, input.storage);
  } catch {
    return { status: 'failed', reason: 'The activated library did not hydrate.' };
  }
  if (after.engine?.id !== 'FSRS-7') {
    return { status: 'failed', reason: 'The activation marker was not written.' };
  }

  // Due dates are the thing a learner feels. Count what moved rather than
  // asserting that nothing did.
  const duesBefore = duesOf(before);
  let movedDueDates = 0;
  for (const [wordId, record] of Object.entries(after.memory)) {
    if (duesBefore.get(wordId) !== record.dueAt) movedDueDates += 1;
  }

  if (migrated.status !== 'migrated') {
    // Nothing to migrate (no record needed replay) but the marker is set: an
    // empty or already-clean store. Report the activation, not a migration.
    const counts = engineStateCounts(after);
    return {
      status: 'activated',
      diagnostics: migrated.diagnostics,
      movedDueDates,
      wordsWithEngineState: counts.withState,
      legacyWords: counts.legacy,
      bytes: 0,
      rootBytes: 0,
      chunkBytes: 0,
      ms: 0,
      chunks: { memoryChunks: 0, reviewChunks: 0, chunksWritten: 0, chunksReused: 0 },
    };
  }

  const counts = engineStateCounts(after);
  return {
    status: 'activated',
    diagnostics: migrated.diagnostics,
    movedDueDates,
    wordsWithEngineState: counts.withState,
    legacyWords: counts.legacy,
    bytes: migrated.bytes,
    rootBytes: migrated.rootBytes,
    chunkBytes: migrated.chunkBytes,
    ms: migrated.ms,
    chunks: migrated.chunks,
  };
}

export type DeactivationOutcome =
  | {
      status: 'deactivated';
      /** Answers recorded after activation, which the restore discards. */
      discardedAnswers: number;
      activatedAt: string | null;
    }
  | {
      /**
       * A batched activation's snapshot is the start of its **last** batch, so a
       * restore can land on a store that is still switched on for the words its
       * earlier batches migrated. Reported as what it is, never as "off".
       */
      status: 'partially-undone';
      discardedAnswers: number;
      activatedAt: string | null;
      wordsStillOnNewEngine: number;
      wordsRestored: number;
    }
  | { status: 'not-active' }
  | { status: 'no-snapshot'; reason: string }
  | { status: 'failed'; reason: string };

/**
 * Turn scheduling back to FSRS-6 by restoring the pre-activation library.
 *
 * This is `undoEngineMigration` with a report: it tells the learner what the
 * restore costs before the store is replaced, so "go back" is a known trade
 * rather than a surprise.
 */
export async function deactivateStoredEngine(input: {
  storage: LearningStorage;
  now?: Date;
  /**
   * Persist the learner's choice so launch does not migrate the library again.
   * True for the Settings control; false for an automatic rollback.
   */
  recordOptOut?: boolean;
}): Promise<DeactivationOutcome> {
  const root = await readStoredV4Root(input.storage);
  if (!root) return { status: 'not-active' };
  let state: AppState;
  try {
    state = await hydrateLearningState(root, input.storage);
  } catch {
    return { status: 'failed', reason: 'The stored library could not be read, so nothing was changed.' };
  }
  if (state.engine?.id !== 'FSRS-7') return { status: 'not-active' };

  const info = await readRecoveryInfo(input.storage);
  if (!info || info.reason !== 'engine-migration') {
    return {
      status: 'no-snapshot',
      reason:
        'The library as it was before activation is not on this device any more, so there is no exact way back. Nothing was changed.',
    };
  }

  const activatedAt = state.engine.migratedAt ?? null;
  const since = activatedAt ? Date.parse(activatedAt) : NaN;
  // Inclusive: an answer recorded at the activation instant is still an answer
  // the pre-activation snapshot does not contain.
  const discardedAnswers = Number.isFinite(since)
    ? (state.ledger ?? []).filter((row) => row.kind === 'answer' && Date.parse(row.at) >= since).length
    : 0;

  const undone = await undoEngineMigration({
    storage: input.storage,
    now: input.now,
    recordOptOut: input.recordOptOut ?? true,
  });
  if (undone.status === 'undone') {
    let restored: AppState | null = null;
    try {
      const restoredRoot = await readStoredV4Root(input.storage);
      restored = restoredRoot ? await hydrateLearningState(restoredRoot, input.storage) : null;
    } catch {
      restored = null;
    }
    const counts = restored ? engineStateCounts(restored) : { withState: 0, legacy: 0 };
    if (restored?.engine?.id === 'FSRS-7' || counts.withState > 0) {
      return {
        status: 'partially-undone',
        discardedAnswers,
        activatedAt,
        wordsStillOnNewEngine: counts.withState,
        wordsRestored: Math.max(0, (restored ? Object.keys(restored.memory).length : 0) - counts.withState),
      };
    }
    return { status: 'deactivated', discardedAnswers, activatedAt };
  }
  if (undone.status === 'no-migration') {
    return { status: 'no-snapshot', reason: 'The pre-activation library is no longer on this device.' };
  }
  return { status: 'failed', reason: undone.reason };
}

// ---- Batched activation ------------------------------------------------------

/**
 * A full store cannot be replayed in one pass on a 5 MiB web origin: the peak is
 * every rewritten memory chunk plus the new root plus the snapshot, and at F4
 * that is 3.9 MB against 0.67 MB free. Batching is the honest way to do it in
 * steps — each batch is the same transactional migration applied to a slice, so
 * every batch is atomic, snapshotted and verified on its own.
 *
 * What a learner gets between batches, stated plainly:
 *   - the store is consistent, not half-written: every completed batch is a
 *     committed state with the marker set;
 *   - migrated words schedule on FSRS-7, unmigrated ones keep their queue
 *     position and stay on FSRS-6 (the Phase 5 rule), so nothing is converted;
 *   - undo returns to the start of the **last** batch, not to the beginning,
 *     because each batch replaces the single recovery snapshot.
 */

export type BatchProgress = {
  readonly batch: number;
  readonly words: number;
  readonly wordsDone: number;
  readonly wordsTotal: number;
  /** The change in stored bytes: negative when the batch made the store smaller. */
  readonly bytes: number;
  /** What the batch really wrote: its root and its chunks, never negative. */
  readonly written: number;
  readonly ms: number;
};

export type BatchedActivationOutcome =
  | {
      status: 'activated';
      batches: number;
      wordsMigrated: number;
      wordsTotal: number;
      deferredWords: number;
      bytes: number;
      ms: number;
      progress: BatchProgress[];
    }
  | { status: 'already-active'; wordsWithEngineState: number; legacyWords: number; activatedAt: string | null }
  | { status: 'nothing-to-do' }
  | {
      status: 'not-enough-room';
      batch: number;
      wordsDone: number;
      wordsTotal: number;
      requiredBytes: number;
      freeBytes: number;
      smallestBatchWords: number;
      message: string;
    }
  | { status: 'failed'; batch: number; wordsDone: number; reason: string }
  | { status: 'aborted'; batch: number; wordsDone: number };

function formatMb(bytes: number): string {
  return `${Math.max(0, bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export async function activateStoredEngineInBatches(input: {
  storage: LearningStorage;
  engine: BootedEngine;
  now?: Date;
  budgetBytes?: number;
  /** First try. Halved until it fits or `minWordsPerBatch` is reached. */
  wordsPerBatch?: number;
  minWordsPerBatch?: number;
  /**
   * False for a global switch: no half-sized batches and no partial commits.
   * The first (and only) batch is the whole library, its capacity check runs
   * before anything is written, and a store that does not fit is left exactly as
   * it was instead of being switched word by word forever.
   */
  allowSplit?: boolean;
  signal?: AbortSignal;
  onWrite?: () => void;
}): Promise<BatchedActivationOutcome> {
  const now = input.now ?? new Date();
  const started = Date.now();
  const budget = await resolveBudget(input.budgetBytes, input.storage);
  const allowSplit = input.allowSplit ?? true;
  const minWords = allowSplit ? Math.max(1, input.minWordsPerBatch ?? 50) : Number.MAX_SAFE_INTEGER;

  const root = await readStoredV4Root(input.storage);
  if (!root) return { status: 'nothing-to-do' };
  let state: AppState;
  try {
    state = await hydrateLearningState(root, input.storage);
  } catch {
    return { status: 'failed', batch: 0, wordsDone: 0, reason: 'The stored library could not be read.' };
  }

  const allWords = Object.keys(state.memory);
  const pending = allWords.filter((wordId) => !hasEngine7State(state.memory[wordId]));
  const wordsTotal = pending.length;
  if (wordsTotal === 0) {
    const counts = engineStateCounts(state);
    return {
      status: 'already-active',
      wordsWithEngineState: counts.withState,
      legacyWords: counts.legacy,
      activatedAt: state.engine?.migratedAt ?? null,
    };
  }

  let size = allowSplit
    ? Math.max(minWords, Math.floor(input.wordsPerBatch ?? 1000))
    : wordsTotal;
  const progress: BatchProgress[] = [];
  let done = 0;
  let bytes = 0;

  while (done < wordsTotal) {
    if (input.signal?.aborted) return { status: 'aborted', batch: progress.length + 1, wordsDone: done };
    const slice = pending.slice(done, done + size);
    // The store may have gained answers since the slice was computed; re-read so
    // a batch never replays a word whose state already moved on.
    const outcome = await activateStoredEngine({
      storage: input.storage,
      engine: input.engine,
      now,
      budgetBytes: budget,
      signal: input.signal,
      ...(input.onWrite ? { onWrite: input.onWrite } : {}),
      wordIds: slice,
    });

    if (outcome.status === 'activated') {
      const written = outcome.rootBytes + outcome.chunkBytes;
      // A batch that wrote a negative number of bytes is a planner bug, and it
      // is what a delta measured against the old store looked like. Written
      // bytes are a sum of two sizes, so this can only fire if that stops being
      // true; it is kept so the failure is loud instead of a negative report.
      if (!(written >= 0)) {
        throw new Error(`A batch cannot write ${written} bytes; a written size is never negative.`);
      }
      done += slice.length;
      bytes += outcome.bytes;
      progress.push({
        batch: progress.length + 1,
        words: slice.length,
        wordsDone: done,
        wordsTotal,
        bytes: outcome.bytes,
        written,
        ms: outcome.ms,
      });
      // Plan the next batch from the bytes this one really wrote, not from a
      // count and not from an average of the whole library: a chunk costs what
      // its own words cost.
      if (allowSplit && slice.length > 0) {
        const perWord = Math.max(1, Math.ceil(written / slice.length));
        const wordsThatFit = Math.max(minWords, Math.floor((budget - written) / perWord));
        size = Math.min(size, Math.max(minWords, wordsThatFit));
      }
      continue;
    }
    if (outcome.status === 'nothing-to-do') {
      // Every word in the slice already carries the new state.
      done += slice.length;
      continue;
    }
    if (outcome.status === 'insufficient-capacity') {
      if (allowSplit && size > minWords) {
        size = Math.max(minWords, Math.floor(size / 2));
        continue;
      }
      return {
        status: 'not-enough-room',
        batch: progress.length + 1,
        wordsDone: done,
        wordsTotal,
        requiredBytes: outcome.requiredBytes,
        freeBytes: outcome.freeBytes,
        smallestBatchWords: size,
        message:
          `Switching this device to the new memory engine needs about ${formatMb(outcome.requiredBytes)} ` +
          `of room for a batch of ${size} words, and ${formatMb(outcome.freeBytes)} is free. ` +
          `Nothing was changed; ${done} of ${wordsTotal} words are already switched and keep working.`,
      };
    }
    if (outcome.status === 'aborted') return { status: 'aborted', batch: progress.length + 1, wordsDone: done };
    if (outcome.status === 'already-active') {
      done += slice.length;
      continue;
    }
    if (outcome.status === 'conflict') {
      return { status: 'failed', batch: progress.length + 1, wordsDone: done, reason: outcome.reason };
    }
    return { status: 'failed', batch: progress.length + 1, wordsDone: done, reason: outcome.reason };
  }

  const finalState = await hydrateLearningState(
    (await readStoredV4Root(input.storage)) as never,
    input.storage
  );
  return {
    status: 'activated',
    batches: progress.length,
    wordsMigrated: done,
    wordsTotal,
    deferredWords: Object.keys(finalState.memory).length - done,
    bytes,
    ms: Date.now() - started,
    progress,
  };
}

/**
 * The library-wide switch: every word, one commit, or nothing at all.
 *
 * A learner-visible store is never "partly on FSRS-7". This runs the batched
 * path with splitting disabled, so the single batch is the whole library and its
 * capacity check happens before any write. If the store does not fit, the answer
 * is a refusal with the bytes that are needed and the bytes that are free — the
 * old model keeps running, unchanged, and nothing was half-written.
 *
 * Verification is part of the answer: the counts come from re-reading the store,
 * so "6,080 words on FSRS-7" is a measurement, not an intention.
 */
export type GlobalActivationOutcome =
  | {
      status: 'activated';
      words: number;
      wordsWithEngineState: number;
      legacyWords: number;
      movedDueDates: number;
      bytes: number;
      ms: number;
    }
  | { status: 'already-active'; words: number; wordsWithEngineState: number; legacyWords: number; activatedAt: string | null }
  | {
      status: 'refused';
      words: number;
      requiredBytes: number;
      freeBytes: number;
      message: string;
    }
  /**
   * The pass ran, but some words could not be rebuilt from their history. A
   * store that is partly on FSRS-7 is exactly what this function exists to
   * prevent, so it restores the copy taken before the switch and says how many
   * words were at fault. `restored` is whether that copy came back.
   */
  | {
      status: 'rolled-back';
      words: number;
      legacyWords: number;
      restored: boolean;
      message: string;
    }
  | { status: 'failed'; reason: string }
  | { status: 'aborted' }
  | { status: 'conflict'; reason: string };

export async function activateStoredEngineAllOrNothing(input: {
  storage: LearningStorage;
  engine: BootedEngine;
  now?: Date;
  budgetBytes?: number;
  signal?: AbortSignal;
  /**
   * Called before each step of the switch, so a screen can say what it is doing
   * instead of showing an unexplained spinner. The steps are whole-library
   * operations, so this is a phase, not a percentage.
   */
  onPhase?: (phase: 'reading' | 'replaying' | 'writing' | 'verifying') => void;
}): Promise<GlobalActivationOutcome> {
  const now = input.now ?? new Date();
  const started = Date.now();
  input.onPhase?.('reading');
  // Read the library first so "due dates did not move" is a comparison rather
  // than an assertion. A store that cannot be read is not activated.
  const beforeRoot = await readStoredV4Root(input.storage);
  let before: AppState | null = null;
  if (beforeRoot) {
    try {
      before = await hydrateLearningState(beforeRoot, input.storage);
    } catch {
      return { status: 'failed', reason: 'The stored library could not be read, so nothing was activated.' };
    }
  }
  input.onPhase?.('replaying');
  const outcome = await activateStoredEngineInBatches({
    storage: input.storage,
    engine: input.engine,
    now,
    signal: input.signal,
    allowSplit: false,
    ...(input.onPhase ? { onWrite: () => input.onPhase?.('writing') } : {}),
    ...(input.budgetBytes === undefined ? {} : { budgetBytes: input.budgetBytes }),
  });

  if (outcome.status === 'not-enough-room') {
    return {
      status: 'refused',
      words: outcome.wordsTotal,
      requiredBytes: outcome.requiredBytes,
      freeBytes: outcome.freeBytes,
      message:
        `Switching this device to FSRS-7 needs about ${formatMb(outcome.requiredBytes)} of room ` +
        `for all ${outcome.wordsTotal} words, and ${formatMb(outcome.freeBytes)} is free. ` +
        `Nothing was changed and the current engine keeps working.`,
    };
  }
  if (outcome.status === 'failed') return { status: 'failed', reason: outcome.reason };
  if (outcome.status === 'aborted') return { status: 'aborted' };
  if (outcome.status === 'nothing-to-do') {
    // An empty library: there is nothing to switch, and the store is consistent.
    return { status: 'activated', words: 0, wordsWithEngineState: 0, legacyWords: 0, movedDueDates: 0, bytes: 0, ms: 0 };
  }

  input.onPhase?.('verifying');
  const root = await readStoredV4Root(input.storage);
  if (!root) return { status: 'failed', reason: 'The store did not read back after activation.' };
  let after: AppState;
  try {
    after = await hydrateLearningState(root, input.storage);
  } catch {
    return { status: 'failed', reason: 'The store did not hydrate after activation.' };
  }
  if (after.engine?.id !== 'FSRS-7') {
    return { status: 'failed', reason: 'The activation marker was not written.' };
  }
  const counts = engineStateCounts(after);
  const words = Object.keys(after.memory).length;

  if (outcome.status === 'already-active') {
    // A store whose marker is set but which still holds legacy records is the
    // exact split the plan forbids; restore the copy from before the switch
    // rather than calling it active.
    if (counts.legacy > 0) {
      const undo = await deactivateStoredEngine({ storage: input.storage, recordOptOut: false });
      const restored = undo.status === 'deactivated';
      return {
        status: 'rolled-back',
        words,
        legacyWords: counts.legacy,
        restored,
        message:
          `${counts.legacy} of ${words} words were left on the old record by an earlier switch. ` +
          (restored
            ? 'Memora put the library back exactly as it was before it.'
            : 'The copy from before that switch is no longer on this device, so the library still holds them.'),
      };
    }
    return {
      status: 'already-active',
      words,
      wordsWithEngineState: counts.withState,
      legacyWords: counts.legacy,
      activatedAt: after.engine?.migratedAt ?? null,
    };
  }

  if (counts.legacy > 0) {
    // Roll back rather than leave a split library. The migration snapshotted the
    // pre-switch library before writing, so this is the same way back Settings
    // offers, taken without the learner having to ask for it.
    const undo = await deactivateStoredEngine({ storage: input.storage });
    const restored = undo.status === 'deactivated';
    return {
      status: 'rolled-back',
      words,
      legacyWords: counts.legacy,
      restored,
      message:
        `${counts.legacy} of ${words} words could not be rebuilt from their answers. ` +
        (restored
          ? 'Nothing is half switched: Memora put the library back exactly as it was before the switch.'
          : 'The library could not be put back automatically; the copy saved before the switch is in Settings.'),
    };
  }

  const duesBefore = before ? duesOf(before) : null;
  let movedDueDates = 0;
  if (duesBefore) {
    for (const [wordId, record] of Object.entries(after.memory)) {
      if (duesBefore.get(wordId) !== record.dueAt) movedDueDates += 1;
    }
  }

  return {
    status: 'activated',
    words,
    wordsWithEngineState: counts.withState,
    legacyWords: counts.legacy,
    movedDueDates,
    bytes: outcome.bytes,
    ms: Date.now() - started,
  };
}
