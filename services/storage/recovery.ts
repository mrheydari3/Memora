/**
 * Recovery snapshot: the last valid root before a restore.
 *
 * The snapshot is not a copy of the learning state. It is the root string the
 * restore is about to replace, plus a lease that pins the chunk generation it
 * points at. That keeps it exact and cheap: no second serialisation of a
 * multi-megabyte state, no quota doubling, and nothing that can drift out of
 * sync with the chunks.
 *
 * The lease is the Batch 1 generation lease with `snapshot: true`. It never
 * expires (a snapshot has to survive reloads), `trimStaleProgress` treats the
 * pinned generation as live, and `removeGeneration` refuses to collect it. A
 * newer snapshot released it, and a successful recovery consumes it because the
 * root now points at those same chunks.
 */

import { currentLearningStorage } from './backend';
import {
  V4_SNAPSHOT_LEASE_PREFIX,
  flushLearningWrites,
  hydrateLearningState,
  progressChunkKeys,
  progressId,
  readStoredV4Root,
  replaceRootAtomically,
  rootRevision,
  rootToken,
  type LearningStorage,
  type RootToken,
} from './persistence';
import { STORE_KEY_PREFIX } from './storeKeys';
import { V4_STORAGE_VERSION, type StorageV4 } from './migrate';
import { readStorageV4 } from './schema';
import type { AppState } from '../engines/types';
/** Its own writer id: a recovery is a commit, not a save by this tab. */
export const RECOVERY_WRITER_ID = 'memora-recovery';

export const V4_SNAPSHOT_KEY = `${STORE_KEY_PREFIX}:snapshot:root`;
export const V4_SNAPSHOT_FORMAT = 'memora-recovery';
export const V4_SNAPSHOT_VERSION = 1;

type SnapshotRecord = {
  format: typeof V4_SNAPSHOT_FORMAT;
  version: typeof V4_SNAPSHOT_VERSION;
  takenAt: string;
  revision: number;
  writerId: string | null;
  /** Why the snapshot exists, so an engine undo never spends a normal one. */
  reason?: 'engine-migration';
  root: StorageV4;
};

export type RecoveryInfo = {
  takenAt: string;
  words: number;
  reviews: number;
  reason?: 'engine-migration';
};

export type RecoveryResult =
  | { status: 'restored'; root: StorageV4 }
  | { status: 'none' }
  | { status: 'failed'; reason: string }
  | { status: 'conflict'; reason: string };

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function recordOf(raw: string | null): SnapshotRecord | null {
  if (raw === null) return null;
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!isRecord(parsed)) return null;
    if (parsed.format !== V4_SNAPSHOT_FORMAT || parsed.version !== V4_SNAPSHOT_VERSION) return null;
    if (typeof parsed.takenAt !== 'string' || Number.isNaN(Date.parse(parsed.takenAt))) return null;
    // The same full schema as boot and import: a snapshot is stored data, and a
    // snapshot that fails here is refused untouched (D-5.1).
    if (readStorageV4(parsed.root) === null) return null;
    return parsed as unknown as SnapshotRecord;
  } catch {
    return null;
  }
}

function countsOf(root: StorageV4): { words: number; reviews: number } {
  if (root.progress) {
    return {
      words: root.progress.memory.count,
      // A 5.1.0 store records its answers in the ledger part; a batch 7 root
      // recorded them as review rows. Both are history, and the row shows both.
      reviews:
        root.progress.reviews.count +
        (root.progress.version === 2 ? (root.progress.ledger?.count ?? 0) : 0),
    };
  }
  return {
    words: Object.keys(root.learning.memory ?? {}).length,
    reviews: Array.isArray((root.learning.reviews ?? [])) ? (root.learning.reviews ?? []).length : 0,
  };
}

function infoOf(record: SnapshotRecord): RecoveryInfo {
  const counts = countsOf(record.root);
  return { takenAt: record.takenAt, words: counts.words, reviews: (counts.reviews ?? []) };
}

function leaseKeyFor(root: StorageV4): string | null {
  const id = progressId(root.progress);
  return id ? `${V4_SNAPSHOT_LEASE_PREFIX}${id}` : null;
}

/** Metadata for the Settings row, without hydrating anything. */
export async function readRecoveryInfo(
  storage: LearningStorage = currentLearningStorage()
): Promise<RecoveryInfo | null> {
  const record = recordOf(await storage.getItem(V4_SNAPSHOT_KEY));
  if (!record) return null;
  return { ...infoOf(record), ...(record.reason ? { reason: record.reason } : {}) };
}

async function releaseLease(storage: LearningStorage, key: string | null): Promise<void> {
  if (!key) return;
  try {
    await storage.removeItem(key);
  } catch {
    // A lease that cannot be removed keeps a generation alive; it is collected
    // by the next snapshot replacement.
  }
}

/**
 * Preserve the root a restore is about to replace.
 *
 * Throws when the current state cannot be preserved, which is the signal for
 * the caller to refuse the restore: replacing progress without a way back is
 * the one outcome this module exists to prevent.
 */
export async function takeRecoverySnapshot(
  storage: LearningStorage,
  root: StorageV4,
  options: { now?: Date; writerId?: string; reason?: 'engine-migration' } = {}
): Promise<RecoveryInfo> {
  const now = options.now ?? new Date();
  const previous = recordOf(await storage.getItem(V4_SNAPSHOT_KEY));
  const leaseKey = leaseKeyFor(root);

  // A snapshot records progress, never a running session: recovering it must
  // not resurrect a session the learner has since left.
  const record: SnapshotRecord = {
    format: V4_SNAPSHOT_FORMAT,
    version: V4_SNAPSHOT_VERSION,
    takenAt: now.toISOString(),
    revision: rootRevision(root),
    writerId: rootToken(root).writerId,
    ...(options.reason ? { reason: options.reason } : {}),
    root: { ...root, learning: { ...root.learning, session: null } },
  };

  if (leaseKey) {
    try {
      // The lease names every chunk the snapshot's root holds. A batch 9 trim
      // works from these keys rather than from a generation prefix, because a
      // root may share chunks with the save that replaced it.
      await storage.setItem(
        leaseKey,
        JSON.stringify({
          snapshot: true,
          writerId: options.writerId ?? 'memora-recovery',
          at: now.getTime(),
          takenAt: record.takenAt,
          keys: progressChunkKeys(root.progress),
          ...(root.progress?.version === 1 ? { generation: root.progress.generation } : {}),
        })
      );
    } catch {
      throw new Error('The current library could not be preserved, so the restore was not started.');
    }
  }

  try {
    await storage.setItem(V4_SNAPSHOT_KEY, JSON.stringify(record));
  } catch {
    await releaseLease(storage, leaseKey);
    throw new Error('The current library could not be preserved, so the restore was not started.');
  }

  // A snapshot that cannot be hydrated is worthless. Prove it before reporting
  // success, so a broken one is never offered as a way back.
  let info: RecoveryInfo;
  try {
    const state = await hydrateLearningState(record.root, storage);
    // The answers the snapshot holds: review rows on a batch 7 root, ledger
    // answers on a 5.1.0 one. Practice is evidence, not a recorded review.
    const reviews =
      (state.reviews ?? []).filter((row) => row.source === 'review').length +
      (state.ledger ?? []).filter((row) => row.kind === 'answer' && row.source === 'review').length;
    info = {
      takenAt: record.takenAt,
      words: Object.keys(state.memory).length,
      reviews,
    };
  } catch {
    try {
      await storage.removeItem(V4_SNAPSHOT_KEY);
    } catch {
      // The unreadable pointer is refused by recovery anyway.
    }
    await releaseLease(storage, leaseKey);
    throw new Error('The current library could not be preserved, so the restore was not started.');
  }

  // The newer snapshot replaces the older one: its lease goes, and its chunks
  // become collectable unless the live root still references them.
  if (previous && progressId(previous.root.progress) !== progressId(root.progress)) {
    await releaseLease(storage, leaseKeyFor(previous.root));
  }

  return info;
}

/**
 * Put the snapshot back. Validation happens before anything is written; the
 * write is one atomic root swap behind the writer token, so a concurrent save
 * wins and the current progress is left alone.
 */
export async function recoverSnapshot(
  storage: LearningStorage = currentLearningStorage(),
  options: {
    now?: Date;
    /**
     * Fields the restore must carry into the restored library. The engine undo
     * uses it to record the learner's opt-out in the same atomic write, so a
     * restored library can never be re-migrated by the next launch.
     */
    learningPatch?: Partial<AppState>;
  } = {}
): Promise<RecoveryResult> {
  const now = options.now ?? new Date();
  await flushLearningWrites();

  let raw: string | null;
  try {
    raw = await storage.getItem(V4_SNAPSHOT_KEY);
  } catch {
    return {
      status: 'failed',
      reason: 'This device could not be read. Current progress is unchanged.',
    };
  }
  if (raw === null) return { status: 'none' };
  const record = recordOf(raw);
  if (!record) {
    return {
      status: 'failed',
      reason: 'The saved recovery snapshot is unreadable. It has been left in place.',
    };
  }

  // Hydration is the validation: a missing or partial chunk is refused here,
  // before the current root is touched, and the snapshot is not deleted.
  try {
    await hydrateLearningState(record.root, storage);
  } catch {
    return {
      status: 'failed',
      reason: 'The saved recovery snapshot is incomplete. It has been left in place.',
    };
  }

  let current: StorageV4 | null = null;
  try {
    current = await readStoredV4Root(storage);
  } catch {
    return {
      status: 'failed',
      reason: 'The current library could not be read. Nothing was changed.',
    };
  }
  const expected: RootToken = current ? rootToken(current) : { revision: 0, writerId: null };
  const next: StorageV4 = {
    ...record.root,
    version: V4_STORAGE_VERSION,
    // A patch can stamp the learner's opt-out, but never a running session: a
    // restore deliberately holds no unfinished session.
    learning: { ...record.root.learning, ...options.learningPatch, session: null },
    revision: (current ? rootRevision(current) : 0) + 1,
    writerId: RECOVERY_WRITER_ID,
    updatedAt: now.toISOString(),
  };

  const applied = await replaceRootAtomically(storage, next, expected, {
    writerId: RECOVERY_WRITER_ID,
  });
  if (applied.status === 'conflict') {
    return {
      status: 'conflict',
      reason: 'Another tab saved this library while the recovery was starting. Nothing was changed.',
    };
  }
  if (applied.status === 'failed') {
    return {
      status: 'failed',
      reason: 'The recovery could not be written. Current progress is unchanged.',
    };
  }

  // The root now points at the snapshot's generation, so only the pointer and
  // its lease are removed; the chunks are live data.
  try {
    await storage.removeItem(V4_SNAPSHOT_KEY);
  } catch {
    // A stale pointer is harmless: recovery would apply the same state again.
  }
  await releaseLease(storage, leaseKeyFor(record.root));
  return { status: 'restored', root: applied.root };
}
