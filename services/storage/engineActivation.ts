/**
 * Switching a stored library onto FSRS-7, and back (Phase 5).
 *
 * Activation is one state change: the `engine` marker on the store. Live
 * scheduling reads that field in `services/memory-engin/live.ts`; nothing else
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
import type { BootedEngine } from '../memory-engin/bootstrap';
import {
  migrateStoredEngine,
  STORAGE_BUDGET_BYTES,
  undoEngineMigration,
  type StoredMigrationOutcome,
} from './engineMigration';
import { hydrateLearningState, readStoredV4Root, type LearningStorage } from './persistence';
import { readRecoveryInfo } from './recovery';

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
    if (typeof record.stabilityFast === 'number' && record.model?.model === 'FSRS-7') withState += 1;
    else if (record.legacy) legacy += 1;
  }
  return { withState, legacy };
}

/** Due dates as a comparable map, for the zero-movement check. */
function duesOf(state: AppState): Map<string, string> {
  const dues = new Map<string, string>();
  for (const [wordId, record] of Object.entries(state.memory)) dues.set(wordId, record.due);
  return dues;
}

export async function activateStoredEngine(input: {
  storage: LearningStorage;
  engine: BootedEngine;
  now?: Date;
  budgetBytes?: number;
  signal?: AbortSignal;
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

  if (before.engine?.id === 'FSRS-7') {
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
    budgetBytes: input.budgetBytes ?? STORAGE_BUDGET_BYTES,
    signal: input.signal,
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
    if (duesBefore.get(wordId) !== record.due) movedDueDates += 1;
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

  const undone = await undoEngineMigration({ storage: input.storage, now: input.now });
  if (undone.status === 'undone') return { status: 'deactivated', discardedAnswers, activatedAt };
  if (undone.status === 'no-migration') {
    return { status: 'no-snapshot', reason: 'The pre-activation library is no longer on this device.' };
  }
  return { status: 'failed', reason: undone.reason };
}
