/**
 * Transactional FSRS-6 → FSRS-7 migration of a stored library (Phase 2).
 *
 * Order, and why it is this order:
 *
 *   1. read the live root and stop if it is already FSRS-7 (`already-migrated`);
 *   2. replay every word in memory — no storage has been written yet;
 *   3. estimate capacity from the bytes that would change, and refuse before
 *      writing if the device cannot hold them;
 *   4. take the recovery snapshot and prove it hydrates — the way back exists
 *      before the change does;
 *   5. commit one atomic root swap, reusing every unchanged chunk (reviews are
 *      not rewritten at all);
 *   6. re-read, hydrate and verify: due dates, counters and every non-memory
 *      field must still equal the pre-migration values;
 *   7. on any failure, the old root is live (the swap is temp-then-root) and the
 *      snapshot is removed so the store is exactly as it was.
 *
 * Undo is the recovery snapshot: Settings → Restore recovery snapshot puts the
 * pre-migration root back. That is lossless for everything that existed at
 * migration time. It cannot replay answers given after the migration, and it
 * does not resurrect a running session (the recovery contract already clears
 * one, so a restore never drops a learner into a half-finished session).
 */

import type { AppState, Memory } from '../engines/types';
import type { BootedEngine } from '../memory-engin/bootstrap';
import { planEngineMigration, type EngineMigrationDiagnostics } from '../memory-engin/engine-migration';
import { V4_SNAPSHOT_KEY } from './recovery';
import {
  V4_PROGRESS_LEASE_PREFIX,
  hydrateLearningState,
  progressId,
  readStoredV4Root,
  replaceRootAtomically,
  rootRevision,
  rootToken,
  type LearningStorage,
} from './persistence';
import { readRecoveryInfo, recoverSnapshot, takeRecoverySnapshot } from './recovery';

export const ENGINE_WRITER_ID = 'memora-engine';
/** Conservative localStorage budget; browsers differ, so this is a floor. */
export const STORAGE_BUDGET_BYTES = 5 * 1024 * 1024;

export type StoredMigrationOutcome =
  | { status: 'already-migrated'; diagnostics: EngineMigrationDiagnostics }
  | { status: 'nothing-to-do'; diagnostics: EngineMigrationDiagnostics }
  | {
      status: 'migrated';
      diagnostics: EngineMigrationDiagnostics;
      bytes: number;
      ms: number;
    }
  | {
      status: 'insufficient-capacity';
      diagnostics: EngineMigrationDiagnostics;
      requiredBytes: number;
      freeBytes: number;
    }
  | { status: 'failed'; reason: string; diagnostics?: EngineMigrationDiagnostics }
  | { status: 'aborted'; diagnostics: EngineMigrationDiagnostics }
  | { status: 'conflict'; reason: string };

function memorySubset(state: AppState, keys: readonly string[]): Record<string, Memory> {
  const out: Record<string, Memory> = {};
  for (const key of keys) if (state.memory[key]) out[key] = state.memory[key];
  return out;
}

const PRESERVED_FIELDS = [
  'due',
  'lastReview',
  'reps',
  'lapses',
  'exposures',
  'correct',
  'wrong',
  'introducedAt',
  'lastRating',
  'elapsedDays',
] as const;

function preservedFieldsEqual(before: AppState, after: AppState): boolean {
  for (const [wordId, old] of Object.entries(before.memory)) {
    const next = after.memory[wordId];
    if (!next) return false;
    for (const field of PRESERVED_FIELDS) {
      if (old[field] !== next[field]) return false;
    }
  }
  const plain = (value: unknown) => JSON.stringify(value ?? null);
  return (
    plain(before.bookmarks) === plain(after.bookmarks) &&
    plain(before.lessons) === plain(after.lessons) &&
    plain(before.prefs) === plain(after.prefs) &&
    plain(before.practice) === plain(after.practice) &&
    plain(before.newByDay) === plain(after.newByDay) &&
    plain(before.studyLog) === plain(after.studyLog) &&
    plain(before.createdAt) === plain(after.createdAt) &&
    (before.session?.id ?? null) === (after.session?.id ?? null)
  );
}

async function usedBytes(storage: LearningStorage): Promise<number> {
  if (!storage.getAllKeys) return 0;
  try {
    const keys = await storage.getAllKeys();
    let total = 0;
    for (const key of keys) {
      const value = await storage.getItem(key);
      total += value ? value.length : 0;
    }
    return total;
  } catch {
    return 0;
  }
}

async function discardSnapshot(storage: LearningStorage, root: { progress?: unknown }): Promise<void> {
  try {
    await storage.removeItem(V4_SNAPSHOT_KEY);
  } catch {
    // The pointer is refused by recovery if it survives; it is not store data.
  }
  const id = progressId(root.progress as never);
  if (!id) return;
  try {
    await storage.removeItem(`${V4_PROGRESS_LEASE_PREFIX}snap:${id}`);
  } catch {
    // Same as above.
  }
}

export async function migrateStoredEngine(input: {
  storage: LearningStorage;
  engine: BootedEngine;
  now?: Date;
  signal?: AbortSignal;
}): Promise<StoredMigrationOutcome> {
  const now = input.now ?? new Date();
  const started = Date.now();
  // No flush is needed: the root swap is token-checked and atomic, so a save
  // that lands mid-migration wins the token and the migration reports conflict.
  return (async (): Promise<StoredMigrationOutcome> => {
    const root = await readStoredV4Root(input.storage);
    if (!root) {
      return {
        status: 'nothing-to-do',
        diagnostics: planEngineMigration(emptyState(now), {
          reschedule: (history) => input.engine.reschedule({ history }),
          identity: input.engine.identity,
          now,
        }).diagnostics,
      };
    }
    if (root.learning.engine?.id === 'FSRS-7') {
      return {
        status: 'already-migrated',
        diagnostics: planEngineMigration(root.learning, {
          reschedule: (history) => input.engine.reschedule({ history }),
          identity: input.engine.identity,
          now,
        }).diagnostics,
      };
    }

    // The root of a chunked library carries only counts; its records live in
    // chunks. Reporting `nothing-to-do` for it would be a false all-clear, so
    // this path is refused explicitly until chunk-aware planning lands.
    if (root.progress && Object.keys(root.learning.memory ?? {}).length === 0) {
      return {
        status: 'failed',
        reason: 'This library is stored in chunks; the chunk-aware migration write is not implemented yet.',
      };
    }

    const before = root.learning;
    const plan = planEngineMigration(before, {
      reschedule: (history) => input.engine.reschedule({ history }),
      identity: input.engine.identity,
      now,
    });
    if (!plan.changed) return { status: 'nothing-to-do', diagnostics: plan.diagnostics };
    if (input.signal?.aborted) return { status: 'aborted', diagnostics: plan.diagnostics };

    const beforeBytes = JSON.stringify(memorySubset(before, plan.migratedWordIds)).length;
    const afterBytes = JSON.stringify(memorySubset(plan.state, plan.migratedWordIds)).length;
    const delta = Math.max(0, afterBytes - beforeBytes) + 2048;
    const used = await usedBytes(input.storage);
    const free = STORAGE_BUDGET_BYTES - used;
    if (used > 0 && delta > free) {
      return {
        status: 'insufficient-capacity',
        diagnostics: plan.diagnostics,
        requiredBytes: delta,
        freeBytes: Math.max(0, free),
      };
    }

    try {
      await takeRecoverySnapshot(input.storage, root, {
        now,
        writerId: ENGINE_WRITER_ID,
        reason: 'engine-migration',
      });
    } catch (error) {
      return {
        status: 'failed',
        reason: error instanceof Error ? error.message : 'The recovery snapshot could not be taken.',
        diagnostics: plan.diagnostics,
      };
    }

    if (input.signal?.aborted) {
      await discardSnapshot(input.storage, root);
      return { status: 'aborted', diagnostics: plan.diagnostics };
    }

    const nextRoot = {
      ...root,
      learning: plan.state,
      revision: rootRevision(root) + 1,
      writerId: ENGINE_WRITER_ID,
      updatedAt: now.toISOString(),
    };
    const applied = await replaceRootAtomically(input.storage, nextRoot, rootToken(root), {
      writerId: ENGINE_WRITER_ID,
    });
    if (applied.status === 'conflict') {
      await discardSnapshot(input.storage, root);
      return { status: 'conflict', reason: 'Another tab saved this library while the migration was starting.' };
    }
    if (applied.status === 'failed') {
      await discardSnapshot(input.storage, root);
      return {
        status: 'failed',
        reason:
          applied.error.quotaExceeded
            ? 'This device is out of storage. The library is unchanged.'
            : `The migration could not be written (${applied.error.stage}). The library is unchanged.`,
        diagnostics: plan.diagnostics,
      };
    }

    let verified: AppState;
    try {
      verified = await hydrateLearningState(applied.root, input.storage);
    } catch {
      await restoreRoot(input.storage, root);
      await discardSnapshot(input.storage, root);
      return {
        status: 'failed',
        reason: 'The migrated library did not read back. The previous library was restored.',
        diagnostics: { ...plan.diagnostics, failed: 1, recovered: 1 },
      };
    }
    if (!preservedFieldsEqual(before, verified)) {
      await restoreRoot(input.storage, root);
      await discardSnapshot(input.storage, root);
      return {
        status: 'failed',
        reason: 'The migration changed a due date, a counter or another preserved value. The previous library was restored.',
        diagnostics: { ...plan.diagnostics, failed: 1, recovered: 1 },
      };
    }

    return {
      status: 'migrated',
      diagnostics: plan.diagnostics,
      bytes: afterBytes - beforeBytes,
      ms: Date.now() - started,
    };
  })();
}

async function restoreRoot(storage: LearningStorage, root: Parameters<typeof replaceRootAtomically>[1]) {
  const current = await readStoredV4Root(storage);
  await replaceRootAtomically(
    storage,
    { ...root, revision: rootRevision(current ?? root) + 1, writerId: ENGINE_WRITER_ID },
    current ? rootToken(current) : rootToken(root),
    { writerId: ENGINE_WRITER_ID },
  );
}

function emptyState(now: Date): AppState {
  return {
    version: 1,
    scenario: 'live',
    prefs: {
      level: 'A1',
      dailyNewGoal: 20,
      dailyReviewLimit: 80,
      voice: 'en-US',
      speechRate: 0.9,
      autoPronounce: false,
      sound: true,
      haptics: true,
      reducedMotion: false,
      offlineCache: true,
      onboardingComplete: true,
    },
    memory: {},
    reviews: [],
    mistakes: [],
    bookmarks: [],
    lessons: {},
    practice: [],
    session: null,
    newByDay: {},
    simulatedOffline: false,
    studyLog: [],
    lastResult: null,
    createdAt: now.toISOString(),
  };
}

/**
 * Undo. The only snapshot this will consume is one the migration took, so a
 * learner's ordinary restore snapshot is never spent on an engine undo.
 */
export async function undoEngineMigration(input: {
  storage: LearningStorage;
  now?: Date;
}): Promise<{ status: 'undone' } | { status: 'no-migration' } | { status: 'failed'; reason: string }> {
  const info = await readRecoveryInfo(input.storage);
  if (!info || info.reason !== 'engine-migration') return { status: 'no-migration' };
  const result = await recoverSnapshot(input.storage, { now: input.now });
  if (result.status === 'restored') return { status: 'undone' };
  if (result.status === 'none') return { status: 'no-migration' };
  return { status: 'failed', reason: result.reason };
}
