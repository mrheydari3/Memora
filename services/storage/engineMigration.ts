/**
 * Transactional FSRS-6 → FSRS-7 migration of a stored library (Phase 2).
 *
 * Order, and why it is this order:
 *
 *   1. read the live root and stop if it is already FSRS-7 (`already-migrated`);
 *   2. hydrate it — a chunked root carries only counts, so the words are read
 *      from their chunks before anything is decided;
 *   3. replay every word in memory — no storage has been written yet;
 *   4. estimate capacity from the exact chunk plan the save will write, and
 *      refuse before writing if the device cannot hold it;
 *   5. take the recovery snapshot and prove it hydrates — the way back exists
 *      before the change does;
 *   6. commit through the library's own save path (`saveLearningStateToStorage`,
 *      which plans chunks, reuses unchanged ones and swaps one root atomically);
 *   7. re-read, hydrate and verify: due dates, counters and every non-memory
 *      field must still equal the pre-migration values;
 *   8. on any failure the old root is live. A chunked attempt that got as far as
 *      writing chunks is rolled back to the exact key/value set captured before
 *      it started, so no half-written store and no orphan chunk survives.
 *
 * Undo is the recovery snapshot: Settings → Restore recovery snapshot puts the
 * pre-migration root back. That is lossless for everything that existed at
 * migration time. It cannot replay answers given after the migration, and it
 * does not resurrect a running session (the recovery contract already clears
 * one, so a restore never drops a learner into a half-finished session).
 */

import type { AppState } from '../engines/types';
import type { BootedEngine } from '../memory/model/bootstrap';
import { planEngineMigration, type EngineMigrationDiagnostics } from '../memory/model/engine-migration';
import { V4_ROOT_KEY } from './migrate';
import { V4_SNAPSHOT_KEY } from './recovery';
import {
  V4_PROGRESS_LEASE_PREFIX,
  hydrateLearningState,
  planChunkSave,
  progressId,
  readStoredV4Root,
  rootRevision,
  rootToken,
  saveLearningStateToStorage,
  shellStateOf,
  type LearningStorage,
} from './persistence';
import { readRecoveryInfo, recoverSnapshot, takeRecoverySnapshot } from './recovery';
import { isBulkKey } from './backend';

export const ENGINE_WRITER_ID = 'memora-engine';
/**
 * Above this many bytes the pre-switch library is moved into the chunked layout
 * before its recovery copy is taken.
 *
 * The copy is a copy of the root, and the root lives in the local half while
 * chunks live in IndexedDB. A monolithic root of a full library is the whole
 * library inside a 5 MiB bucket, so its copy needs a second copy of it and the
 * write fails. Chunked, the same copy is a few kilobytes that share the
 * content-addressed chunks, which is what makes a full library switchable.
 */
const CHUNKED_PREPARE_BYTES = 256_000;
/** Conservative localStorage floor; a caller may pass a measured budget. */
export const STORAGE_BUDGET_BYTES = 5 * 1024 * 1024;

export type MigrationChunkCounts = {
  memoryChunks: number;
  reviewChunks: number;
  chunksWritten: number;
  chunksReused: number;
};

export type StoredMigrationOutcome =
  | { status: 'already-migrated'; diagnostics: EngineMigrationDiagnostics; chunks: MigrationChunkCounts }
  | { status: 'nothing-to-do'; diagnostics: EngineMigrationDiagnostics; chunks: MigrationChunkCounts }
  | {
      status: 'migrated';
      diagnostics: EngineMigrationDiagnostics;
      bytes: number;
      rootBytes: number;
      chunkBytes: number;
      ms: number;
      chunks: MigrationChunkCounts;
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

const PRESERVED_FIELDS = ['dueAt', 'lastReviewAt', 'reps', 'lapses', 'introducedAt'] as const;

/** The saved counters of a record, without the migration label. */
function countersOf(record: { legacy?: { exposures?: number; correct?: number; wrong?: number; lastRating?: number | null } }): string {
  const legacy = record.legacy ?? {};
  return JSON.stringify([
    legacy.exposures ?? null,
    legacy.correct ?? null,
    legacy.wrong ?? null,
    legacy.lastRating ?? null,
  ]);
}

function formatMb(bytes: number): string {
  return `${Math.max(0, bytes / (1024 * 1024)).toFixed(2)} MB`;
}

/** Bytes the local half (root, snapshot, leases) holds, never the bulk chunks. */
async function localUsedBytes(storage: LearningStorage): Promise<number> {
  if (!storage.getAllKeys) return 0;
  try {
    let total = 0;
    for (const key of await storage.getAllKeys()) {
      if (isBulkKey(key)) continue;
      total += key.length + ((await storage.getItem(key))?.length ?? 0);
    }
    return total;
  } catch {
    return 0;
  }
}

function preservedFieldsEqual(before: AppState, after: AppState): boolean {
  for (const [wordId, old] of Object.entries(before.memory)) {
    const next = after.memory[wordId];
    if (!next) return false;
    for (const field of PRESERVED_FIELDS) {
      if (old[field] !== next[field]) return false;
    }
    // The four counters are legacy data now: they travel with the record and
    // must come out of the migration exactly as they went in. The label that
    // says a word could not be rebuilt is migration metadata, not a counter, so
    // it is not compared: adding it is the migration doing its job.
    if (countersOf(old) !== countersOf(next)) return false;
  }
  const plain = (value: unknown) => JSON.stringify(value ?? null);
  return (
    plain(before.bookmarks) === plain(after.bookmarks) &&
    plain(before.lessons) === plain(after.lessons) &&
    plain(before.prefs) === plain(after.prefs) &&
    plain(before.practice) === plain(after.practice) &&
    plain((before.newByDay ?? {})) === plain((after.newByDay ?? {})) &&
    plain(before.studyLog) === plain(after.studyLog) &&
    plain(before.createdAt) === plain(after.createdAt) &&
    plain(before.ledger ?? null) === plain(after.ledger ?? null) &&
    (before.ledgerHead ?? 0) === (after.ledgerHead ?? 0) &&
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

/**
 * The whole key/value set, used only for a chunked attempt: rolling back to it
 * is what makes a failed chunked migration byte-identical instead of leaving
 * orphan chunks behind.
 */
async function captureEntries(storage: LearningStorage): Promise<Map<string, string> | null> {
  if (!storage.getAllKeys) return null;
  try {
    const entries = new Map<string, string>();
    for (const key of await storage.getAllKeys()) {
      const value = await storage.getItem(key);
      if (value !== null) entries.set(key, value);
    }
    return entries;
  } catch {
    return null;
  }
}

async function restoreEntries(storage: LearningStorage, entries: Map<string, string>): Promise<boolean> {
  if (!storage.getAllKeys) return false;
  try {
    for (const key of await storage.getAllKeys()) {
      if (!entries.has(key)) await storage.removeItem(key);
    }
    for (const [key, value] of entries) {
      if ((await storage.getItem(key)) !== value) await storage.setItem(key, value);
    }
    return true;
  } catch {
    return false;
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
  /** Measured free space, for tests and for reporting on a known device. */
  budgetBytes?: number;
  /** One batch of an activation: only these words are replayed. */
  wordIds?: readonly string[];
  /** The commit is starting: the caller can say so instead of showing a spinner. */
  onWrite?: () => void;
}): Promise<StoredMigrationOutcome> {
  const now = input.now ?? new Date();
  const started = Date.now();

  const root = await readStoredV4Root(input.storage);
  if (!root) {
    return {
      status: 'nothing-to-do',
      diagnostics: planEngineMigration(emptyState(now), {
        reschedule: (history) => input.engine.reschedule({ history }),
        identity: input.engine.identity,
        now,
      }).diagnostics,
      chunks: { memoryChunks: 0, reviewChunks: 0, chunksWritten: 0, chunksReused: 0 },
    };
  }

  // A chunked root carries counts, not records: hydrate before deciding
  // anything. A missing chunk throws and is reported as a failed read.
  let before: AppState;
  try {
    before = await hydrateLearningState(root, input.storage);
  } catch {
    return { status: 'failed', reason: 'The stored library could not be read, so nothing was migrated.' };
  }

  const plan = planEngineMigration(before, {
    reschedule: (history) => input.engine.reschedule({ history }),
    identity: input.engine.identity,
    now,
    ...(input.wordIds ? { wordIds: input.wordIds } : {}),
  });

  // The way back is a copy of this root. Take it from a chunked layout when the
  // store has somewhere bulk to put the chunks, so the copy stays kilobytes:
  // the same state, saved through the same transactional path, so nothing about
  // the library changes — only where its parts live.
  let liveRoot = root;
  const bulk = (input.storage as { bulk?: string | null }).bulk;
  const beforeBytes = JSON.stringify(before.memory).length;
  if (plan.changed && !root.progress && typeof bulk === 'string' && beforeBytes > CHUNKED_PREPARE_BYTES) {
    const prepared = await saveLearningStateToStorage(before, input.storage, rootToken(root), {
      writerId: ENGINE_WRITER_ID,
      force: true,
    });
    if (!prepared.ok) {
      return {
        status: 'failed',
        reason: prepared.conflict
          ? 'Another tab saved this library while the switch was starting. Nothing was changed.'
          : `The library could not be put into the layout the switch needs (${prepared.error.stage}). Nothing was changed.`,
        diagnostics: plan.diagnostics,
      };
    }
    const preparedRoot = await readStoredV4Root(input.storage);
    if (!preparedRoot?.progress) {
      return {
        status: 'failed',
        reason: 'The library could not be put into the layout the switch needs. Nothing was changed.',
        diagnostics: plan.diagnostics,
      };
    }
    liveRoot = preparedRoot;
  }

  const chunkPlan = liveRoot.progress ? planChunkSave(plan.state, liveRoot.progress) : null;
  const chunks: MigrationChunkCounts = chunkPlan
    ? {
        memoryChunks: chunkPlan.descriptor.memory.keys.length,
        reviewChunks: (chunkPlan.descriptor.reviews ?? []).keys.length,
        chunksWritten: chunkPlan.writes.length,
        chunksReused: chunkPlan.reused,
      }
    : { memoryChunks: 0, reviewChunks: 0, chunksWritten: 0, chunksReused: 0 };

  // A batched activation writes the marker on its first batch, so a later batch
  // must not read that as "someone else did this already".
  if (!input.wordIds && root.learning.engine?.id === 'FSRS-7') {
    return { status: 'already-migrated', diagnostics: plan.diagnostics, chunks };
  }
  if (!plan.changed) return { status: 'nothing-to-do', diagnostics: plan.diagnostics, chunks };
  if (input.signal?.aborted) return { status: 'aborted', diagnostics: plan.diagnostics };

  // Capacity: the exact bytes this save will write, before it writes any.
  const afterBytes = JSON.stringify(plan.state.memory).length;
  // A chunked root stores counts and a descriptor, not the records, so the
  // estimate mirrors what the save will actually write rather than the size of
  // the in-memory state.
  const nextRootBytes = chunkPlan
    ? JSON.stringify({
        ...liveRoot,
        learning: shellStateOf(plan.state),
        progress: chunkPlan.descriptor,
      }).length
    : JSON.stringify({ ...liveRoot, learning: plan.state }).length;
  // The snapshot is part of the peak, not a cost paid afterwards: it is a copy
  // of the root written before the new one. Phase 6 corrected this estimate;
  // Phase 2 and Phase 5 measured without it and are noted where they report.
  const snapshotBytes = (await input.storage.getItem(V4_ROOT_KEY))?.length ?? nextRootBytes;
  const requiredBytes = (chunkPlan ? chunkPlan.chunkBytes : 0) + nextRootBytes + snapshotBytes;
  const used = await usedBytes(input.storage);
  const budget = input.budgetBytes ?? STORAGE_BUDGET_BYTES;
  const free = budget - used;
  const localUsed = await localUsedBytes(input.storage);
  const localRequiredBytes = nextRootBytes + snapshotBytes;
  // The copy and the new root are written to the local half, which has its own
  // ceiling (5 MiB in every browser, and the same in Safari). Checking the bulk
  // budget for a local write is how a full library used to fail with a message
  // that named no bytes; refuse up front with the numbers instead.
  if (localRequiredBytes > Math.max(0, STORAGE_BUDGET_BYTES - localUsed)) {
    return {
      status: 'insufficient-capacity',
      diagnostics: plan.diagnostics,
      requiredBytes: localRequiredBytes + localUsed,
      freeBytes: Math.max(0, STORAGE_BUDGET_BYTES - localUsed),
    };
  }
  if (used > 0 && requiredBytes > free) {
    return {
      status: 'insufficient-capacity',
      diagnostics: plan.diagnostics,
      requiredBytes,
      freeBytes: Math.max(0, free),
    };
  }

  try {
    await takeRecoverySnapshot(input.storage, liveRoot, {
      now,
      writerId: ENGINE_WRITER_ID,
      reason: 'engine-migration',
    });
  } catch (error) {
    const cause = error instanceof Error ? error.message : 'unknown';
    return {
      status: 'failed',
      reason:
        `The copy taken before the switch could not be saved: it needs ${formatMb(localRequiredBytes)} ` +
        `in this browser's local storage and ${formatMb(Math.max(0, STORAGE_BUDGET_BYTES - localUsed))} is free ` +
        `(${cause}). Nothing was changed.`,
      diagnostics: plan.diagnostics,
    };
  }

  if (input.signal?.aborted) {
    await discardSnapshot(input.storage, liveRoot);
    return { status: 'aborted', diagnostics: plan.diagnostics };
  }

  input.onWrite?.();
  const captured = chunkPlan ? await captureEntries(input.storage) : null;
  const saved = await saveLearningStateToStorage(plan.state, input.storage, rootToken(liveRoot), {
    writerId: ENGINE_WRITER_ID,
    force: true,
  });
  if (!saved.ok && saved.conflict) {
    if (captured) await restoreEntries(input.storage, captured);
    await discardSnapshot(input.storage, liveRoot);
    return { status: 'conflict', reason: 'Another tab saved this library while the migration was starting.' };
  }
  if (!saved.ok) {
    if (captured) await restoreEntries(input.storage, captured);
    await discardSnapshot(input.storage, liveRoot);
    return {
      status: 'failed',
      reason: saved.error.quotaExceeded
        ? `This device is out of storage (${formatMb(requiredBytes)} needed, ${formatMb(Math.max(0, free))} free). The library is unchanged.`
        : `The migration could not be written (${saved.error.stage}). The library is unchanged.`,
      diagnostics: plan.diagnostics,
    };
  }

  let verified: AppState;
  try {
    const written = await readStoredV4Root(input.storage);
    if (!written) throw new Error('missing root');
    verified = await hydrateLearningState(written, input.storage);
  } catch {
    await recoverSnapshot(input.storage, { now });
    await discardSnapshot(input.storage, liveRoot);
    return {
      status: 'failed',
      reason: 'The migrated library did not read back. The previous library was restored.',
      diagnostics: { ...plan.diagnostics, failed: 1, recovered: 1 },
    };
  }
  if (!preservedFieldsEqual(before, verified)) {
    await recoverSnapshot(input.storage, { now });
    await discardSnapshot(input.storage, liveRoot);
    return {
      status: 'failed',
      reason: 'The migration changed a due date, a counter or another preserved value. The previous library was restored.',
      diagnostics: { ...plan.diagnostics, failed: 1, recovered: 1 },
    };
  }

  const storedRoot = (await input.storage.getItem(V4_ROOT_KEY))?.length ?? nextRootBytes;
  return {
    status: 'migrated',
    diagnostics: plan.diagnostics,
    bytes: afterBytes - beforeBytes,
    rootBytes: storedRoot,
    chunkBytes: chunkPlan?.chunkBytes ?? 0,
    ms: Date.now() - started,
    chunks,
  };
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
  /**
   * Record the learner's decision to stay on the previous scheduler. The
   * Settings control passes true; an automatic rollback passes false, because
   * it did not choose anything and the next launch may try again.
   */
  recordOptOut?: boolean;
}): Promise<{ status: 'undone' } | { status: 'no-migration' } | { status: 'failed'; reason: string }> {
  const info = await readRecoveryInfo(input.storage);
  if (!info || info.reason !== 'engine-migration') return { status: 'no-migration' };
  const now = input.now ?? new Date();
  const result = await recoverSnapshot(input.storage, {
    now,
    ...(input.recordOptOut
      ? { learningPatch: { engineOptOut: { at: now.toISOString(), from: 'FSRS-7' as const } } }
      : {}),
  });
  if (result.status === 'restored') return { status: 'undone' };
  if (result.status === 'none') return { status: 'no-migration' };
  return { status: 'failed', reason: result.reason };
}
