/**
 * Durable learning-state writes with a bounded fallback.
 *
 * The full curriculum can produce a multi-megabyte learning object. iOS Safari's
 * localStorage area is roughly 5 MiB per origin, and private browsing can report
 * a zero quota, so a single `setItem(root, JSON.stringify(state))` is not a safe
 * save path:
 *
 *   1. write a temp root and only then swap the root key, so a quota failure
 *      never leaves a partial root;
 *   2. keep the learning state in 100-record chunks once it is too large, or
 *      once the install has already switched to chunks;
 *   3. on a quota failure, prune the v3 migration backup (the largest expendable
 *      copy) and retry the save exactly once;
 *   4. if storage is genuinely unavailable, return a detailed failure instead of
 *      throwing. The caller keeps the already-updated in-memory state and shows
 *      a quiet notice.
 *
 * Chunk writes use a generation prefix and switch the root by temp-key swap. A
 * failed chunk write removes its own generation and leaves the previous root and
 * chunks untouched.
 */

import type { StorageKV, StorageV4, V4ProgressDescriptor } from './migrate';
import {
  V4_BACKUP_CARDS_PREFIX,
  V4_BACKUP_KEY,
  V4_ROOT_KEY,
  V4_STORAGE_VERSION,
} from './migrate';
import { STORAGE_KEYS } from '../../data/storageKeys';
import { writerId } from './writer';
import type { AppState, Memory, ReviewEvent } from '../engines/types';

export const V4_ROOT_TEMP_KEY = 'memory:v4:root:tmp';
export const V4_PROGRESS_PREFIX = 'memory:v4:progress:';
export const PROGRESS_CHUNK_SIZE = 100;
/** Above this, one monolithic localStorage write is no longer the safe path. */
export const ROOT_MONOLITH_LIMIT_BYTES = 512_000;
/**
 * A generation lease. Written before a save's first chunk and removed after its
 * root swap, so a trim in another tab can tell work in progress from garbage.
 */
export const V4_PROGRESS_LEASE_PREFIX = 'memory:v4:lease:';
/**
 * How long a lease counts as held. A tab closed mid-write stops refreshing it,
 * and after this its uncommitted generation is collectable. Committed data is
 * never in that generation: the root only points at a generation after its
 * swap, so expiring a lease cannot lose anything a reader could have seen.
 */
export const PROGRESS_LEASE_TTL_MS = 60_000;
/**
 * A recovery snapshot pins the generation it was taken from. It is a lease in
 * the same family as a save lease, marked `snapshot`, and it never expires: a
 * snapshot has to survive reloads and the trim that follows the restore which
 * created it.
 */
export const V4_SNAPSHOT_LEASE_PREFIX = `${V4_PROGRESS_LEASE_PREFIX}snap:`;

export type LearningStorage = StorageKV & {
  getAllKeys?: () => Promise<readonly string[]>;
  multiRemove?: (keys: readonly string[]) => Promise<void>;
};

export type SaveErrorDetail = {
  name: string;
  message: string;
  code?: string | number;
  quota?: number;
  quotaExceeded: boolean;
  stage: string;
  key?: string;
  /** Size of the complete root that was being written, not just one chunk. */
  rootBytes: number;
  /** Size of the individual value that failed, when the stage is a chunk. */
  payloadBytes?: number;
};

export type LearningSaveResult =
  | {
      ok: true;
      mode: 'root' | 'chunked';
      rootBytes: number;
      payloadBytes: number;
      prunedBackup: boolean;
      revision: number;
      token: RootToken;
      trimmed: StorageTrim;
    }
  | {
      ok: false;
      mode: 'root' | 'chunked';
      rootBytes: number;
      prunedBackup: boolean;
      /** A newer tab wrote first; this save was not applied. */
      conflict?: true;
      currentRevision?: number;
      currentToken?: RootToken;
      trimmed: StorageTrim;
      error: SaveErrorDetail;
    };

/**
 * What identifies a committed root. `revision` alone is not an identity: two
 * tabs read the same base and both compute base + 1, so the id of the committing
 * writer is what tells those two writes apart.
 */
export type RootToken = { revision: number; writerId: string | null };

/** What a save says it is based on: a token, or a bare revision for legacy callers. */
export type RootExpectation = number | RootToken;

export type StorageTrim = {
  /** Orphaned progress chunks from an older generation. */
  progressKeys: number;
  /** The v3 rollback backup, removed only after the chunk pass is insufficient. */
  backup: boolean;
};

const EMPTY_TRIM: StorageTrim = { progressKeys: 0, backup: false };

class StorageStepError extends Error {
  readonly cause: unknown;
  readonly stage: string;
  readonly key?: string;
  readonly payloadBytes?: number;

  constructor(context: { stage: string; key?: string; payloadBytes?: number }, cause: unknown) {
    super(cause instanceof Error ? cause.message : String(cause));
    this.name = 'StorageStepError';
    this.cause = cause;
    this.stage = context.stage;
    this.key = context.key;
    this.payloadBytes = context.payloadBytes;
  }
}

/**
 * The root moved between this save's read and its swap. It is not a storage
 * failure: the save is simply out of date and the caller must merge and retry.
 */
class RootConflictError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'RootConflict';
  }
}

let writeChain: Promise<unknown> = Promise.resolve();
let pendingWrites = 0;

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function parseRoot(raw: string | null): StorageV4 | null {
  if (raw === null) return null;
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (
      !isRecord(parsed) ||
      parsed.version !== V4_STORAGE_VERSION ||
      !isRecord(parsed.learning) ||
      !isRecord(parsed.library)
    ) {
      return null;
    }
    return parsed as unknown as StorageV4;
  } catch {
    return null;
  }
}

/** The revision is optional on roots written before cross-tab coordination. */
export function rootRevision(root: StorageV4): number {
  return typeof root.revision === 'number' && Number.isFinite(root.revision)
    ? root.revision
    : 0;
}

export function rootToken(root: StorageV4): RootToken {
  return {
    revision: rootRevision(root),
    writerId: typeof root.writerId === 'string' && root.writerId.length > 0 ? root.writerId : null,
  };
}

export function sameToken(a: RootToken, b: RootToken): boolean {
  return a.revision === b.revision && a.writerId === b.writerId;
}

/**
 * The write invariant, decided here and nowhere else.
 *
 * A root carries `{ revision, writerId }`. Only the writer that commits sets
 * `writerId` to its own id and advances `revision` by one. A revision is
 * therefore a position in one writer's chain, not a global clock: two tabs can
 * read the same base, compute the same next number and both believe they are
 * current. The number cannot separate them; the id can.
 *
 * A save may commit only when one of these holds:
 *   1. the stored root is exactly the token this snapshot was built on;
 *   2. the stored root was committed by this writer at a later revision, which
 *      is this tab's own queue advancing past the caller's baseline;
 *   3. a bare revision was supplied (legacy callers and tests) and it equals
 *      the stored revision exactly, so a reset or a lower root conflicts;
 *   4. the stored root predates writer ids, so there is nothing to compare but
 *      the caller's revision.
 *
 * Anything else is a foreign commit. The caller must re-read, merge what it
 * owns and retry; writing anyway is exactly how a stale tab deletes a newer
 * tab's answers. This function is also called again immediately before the root
 * swap, because a save can be paused between its read and its write.
 */
function canCommit(
  stored: StorageV4,
  expected: RootExpectation | undefined,
  self: string
): boolean {
  const token = rootToken(stored);
  if (expected === undefined) {
    return token.writerId === null || token.writerId === self;
  }
  if (typeof expected === 'number') {
    return token.revision === expected;
  }
  if (token.revision === expected.revision) {
    return expected.writerId === null || token.writerId === expected.writerId;
  }
  return token.writerId === self && token.revision > expected.revision;
}

export async function readStoredV4Root(
  storage: LearningStorage
): Promise<StorageV4 | null> {
  return parseRoot(await storage.getItem(V4_ROOT_KEY));
}

/** Atomic root write used by explicit restore; callers must validate the root. */
function asNumber(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined;
}

function describeError(error: unknown, stage: string, rootBytes: number): SaveErrorDetail {
  const cause = error instanceof StorageStepError ? error.cause : error;
  const name = cause instanceof Error ? cause.name : 'Error';
  const message = cause instanceof Error ? cause.message : String(cause);
  const record = isRecord(cause) ? cause : {};
  const code = typeof record.code === 'string' || typeof record.code === 'number' ? record.code : undefined;
  const quota = asNumber(record.quota);
  const lowerName = name.toLowerCase();
  const lowerMessage = message.toLowerCase();
  const quotaExceeded =
    lowerName.includes('quota') ||
    code === 22 ||
    code === 1014 ||
    lowerMessage.includes('quota') ||
    lowerMessage.includes('storage is full') ||
    lowerMessage.includes('exceeded the quota');

  return {
    name,
    message,
    code,
    quota,
    quotaExceeded,
    stage: error instanceof StorageStepError ? error.stage : stage,
    key: error instanceof StorageStepError ? error.key : undefined,
    rootBytes,
    payloadBytes: error instanceof StorageStepError ? error.payloadBytes : undefined,
  };
}

function failureLog(detail: SaveErrorDetail, prunedBackup: boolean) {
  return {
    name: detail.name,
    message: detail.message,
    code: detail.code,
    quota: detail.quota,
    quotaExceeded: detail.quotaExceeded,
    stage: detail.stage,
    key: detail.key,
    rootBytes: detail.rootBytes,
    payloadBytes: detail.payloadBytes,
    prunedBackup,
  };
}

function chunkItems<T>(items: T[], size = PROGRESS_CHUNK_SIZE): T[][] {
  const chunks: T[][] = [];
  for (let index = 0; index < items.length; index += size) {
    chunks.push(items.slice(index, index + size));
  }
  return chunks;
}

async function removeKeys(storage: LearningStorage, keys: readonly string[]): Promise<void> {
  try {
    if (storage.multiRemove && keys.length > 0) {
      await storage.multiRemove(keys);
      return;
    }
  } catch {
    // Fall back to individual removals; one stuck key must not abort cleanup.
  }
  await Promise.all(
    keys.map(async (key) => {
      try {
        await storage.removeItem(key);
      } catch {
        // Best effort: a read-only storage area cannot be cleaned.
      }
    })
  );
}

async function allKeys(storage: LearningStorage): Promise<readonly string[] | null> {
  if (!storage.getAllKeys) return null;
  try {
    return await storage.getAllKeys();
  } catch {
    return null;
  }
}

/**
 * Remove the migration backup only. The current cards key and the current root
 * are never touched here: they are the data the user needs to keep learning.
 */
async function pruneBackups(storage: LearningStorage): Promise<boolean> {
  const keys = await allKeys(storage);
  const candidates = new Set<string>();
  if (keys) {
    for (const key of keys) {
      if (key === V4_BACKUP_KEY || key.startsWith(V4_BACKUP_CARDS_PREFIX)) candidates.add(key);
    }
  }

  if (candidates.size === 0) {
    const raw = await storage.getItem(V4_BACKUP_KEY);
    if (raw) {
      try {
        const manifest = JSON.parse(raw) as {
          cards?: { chunks?: unknown };
        };
        const chunks = asNumber(manifest.cards?.chunks) ?? 0;
        candidates.add(V4_BACKUP_KEY);
        for (let index = 0; index < chunks; index += 1) {
          candidates.add(`${V4_BACKUP_CARDS_PREFIX}${index}`);
        }
      } catch {
        candidates.add(V4_BACKUP_KEY);
      }
    }
  }

  await removeKeys(storage, [...candidates]);
  try {
    await storage.removeItem(V4_ROOT_TEMP_KEY);
  } catch {
    // The temp write is already best effort.
  }
  return candidates.size > 0;
}

async function removeGeneration(
  storage: LearningStorage,
  progress: V4ProgressDescriptor | undefined
): Promise<void> {
  if (!progress) return;
  // A generation a recovery snapshot points at is data the user may still need;
  // it is collected when a newer snapshot replaces this one.
  if (await isSnapshotPinned(storage, progress.generation)) return;
  const keys = new Set<string>();
  keys.add(`${V4_PROGRESS_LEASE_PREFIX}${progress.generation}`);
  for (let index = 0; index < progress.memory.chunks; index += 1) {
    keys.add(`${progress.memory.prefix}${index}`);
  }
  for (let index = 0; index < progress.reviews.chunks; index += 1) {
    keys.add(`${progress.reviews.prefix}${index}`);
  }

  const all = await allKeys(storage);
  if (all) {
    for (const key of all) {
      if (key.startsWith(progress.prefix)) keys.add(key);
    }
  }
  await removeKeys(storage, [...keys]);
}

/**
 * Quota policy: first remove only orphaned progress generations and a stale
 * temp root. The live root's chunks are never candidates. The v3 backup is a
 * separate, later step and is reported to the UI.
 */
type GenerationLease = { writerId: string; at: number; snapshot?: boolean };

/** True when a recovery snapshot still needs this generation's chunks. */
export async function isSnapshotPinned(
  storage: LearningStorage,
  generation: string
): Promise<boolean> {
  try {
    const raw = await storage.getItem(`${V4_SNAPSHOT_LEASE_PREFIX}${generation}`);
    if (!raw) return false;
    const parsed = JSON.parse(raw) as unknown;
    return isRecord(parsed) && parsed.snapshot === true;
  } catch {
    return false;
  }
}

/**
 * Reclaim only what no live writer can still be using.
 *
 * A generation is collectable when the current root does not reference it and no
 * live lease claims it. A lease is live for `PROGRESS_LEASE_TTL_MS` after it was
 * written; a tab that is closed mid-write stops refreshing it, so its
 * uncommitted generation becomes collectable after the TTL. That cannot lose
 * committed data: a root only points at a generation after the swap, and the TTL
 * is far longer than any save this app performs.
 *
 * The temp key is the recovery copy of a root being swapped. While any lease is
 * live a writer may be between "temp written" and "root swapped", so a foreign
 * trim leaves the temp alone and its own writer removes it.
 */
export async function trimStaleProgress(
  storage: LearningStorage,
  root: StorageV4,
  options: { now?: number } = {}
): Promise<number> {
  const now = options.now ?? Date.now();
  let removed = 0;
  const keys = await allKeys(storage);
  const live = new Set<string>();
  const expired: string[] = [];

  if (keys) {
    for (const key of keys) {
      if (!key.startsWith(V4_PROGRESS_LEASE_PREFIX)) continue;
      const generation = key.slice(V4_PROGRESS_LEASE_PREFIX.length);
      let lease: GenerationLease | null = null;
      try {
        const parsed = JSON.parse((await storage.getItem(key)) ?? 'null') as unknown;
        if (isRecord(parsed)) {
          lease = {
            writerId: typeof parsed.writerId === 'string' ? parsed.writerId : '',
            at: asNumber(parsed.at) ?? 0,
            snapshot: parsed.snapshot === true,
          };
        }
      } catch {
        lease = null;
      }
      if (lease?.snapshot) {
        // A recovery snapshot is pinned until something releases it explicitly.
        live.add(generation.startsWith('snap:') ? generation.slice('snap:'.length) : generation);
        continue;
      }
      if (lease && now - lease.at <= PROGRESS_LEASE_TTL_MS) live.add(generation);
      else expired.push(key);
    }

    const stale = keys.filter((key) => {
      if (!key.startsWith(V4_PROGRESS_PREFIX)) return false;
      if (root.progress && key.startsWith(root.progress.prefix)) return false;
      const generation = key.slice(V4_PROGRESS_PREFIX.length).split(':')[0] ?? '';
      return !live.has(generation);
    });
    await removeKeys(storage, [...stale, ...expired]);
    removed = stale.length;
  }

  if (live.size === 0) {
    try {
      await storage.removeItem(V4_ROOT_TEMP_KEY);
    } catch {
      // A stale temp is best-effort cleanup.
    }
  }
  return removed;
}

/**
 * The name of the cross-tab lock that guards a root swap. Two tabs that take it
 * cannot interleave their check-then-write, which is the one gap a revision
 * token cannot close on its own: a stale writer can read a current root, then be
 * descheduled, then write over a commit that landed in between.
 */
export const ROOT_LOCK_NAME = 'memora-v4-root';

/**
 * Run a task under a named cross-tab lock where the browser offers one. Any
 * read-modify-write against storage belongs inside this, not only the root swap:
 * without it two tabs can both read, both decide, and one loses the other's
 * write.
 */
export async function withStorageLock<T>(name: string, task: () => Promise<T>): Promise<T> {
  const locks =
    typeof navigator === 'undefined' ? undefined : (navigator as Navigator).locks;
  if (!locks || typeof locks.request !== 'function') return task();
  return (await locks.request(name, task)) as T;
}

async function withRootLock<T>(task: () => Promise<T>): Promise<T> {
  return withStorageLock(ROOT_LOCK_NAME, task);
}

async function writeRootAtomically(
  storage: LearningStorage,
  root: StorageV4,
  stillBase: () => Promise<boolean>,
  self: string
): Promise<number> {
  const serialized = JSON.stringify(root);

  // A swap has a window of its own, monolithic or chunked: from the temp write
  // to the root write, the temp is the only recovery copy. Claiming a root lease
  // for that window is what stops a trim in another tab from deleting it.
  //
  // The lease, the check and the write are one critical section where the
  // browser can give us one. Without `navigator.locks` the check still runs, and
  // the gap between the check and the write is a single await: narrowed to the
  // smallest window this storage offers, not eliminated.
  const swap = async (): Promise<number> => {
    const leaseKey = `${V4_PROGRESS_LEASE_PREFIX}root`;
    try {
      await storage.setItem(leaseKey, JSON.stringify({ writerId: self, at: Date.now() }));
    } catch {
      // Without the lease the temp is still protected by the trim's TTL rule for
      // a fresh temp, so a failure here is not fatal.
    }
    const releaseLease = async (): Promise<void> => {
      try {
        await storage.removeItem(leaseKey);
      } catch {
        // An expired lease is collectable by the next trim.
      }
    };

    try {
      await storage.setItem(V4_ROOT_TEMP_KEY, serialized);
    } catch (error) {
      await releaseLease();
      throw new StorageStepError(
        { stage: 'write-root-temp', key: V4_ROOT_TEMP_KEY, payloadBytes: serialized.length },
        error
      );
    }

    // Re-check the base immediately before the swap. A save can be slow, paused
    // or descheduled between its read and this line; a restore or another tab
    // may have committed in that gap, and writing now would delete its work. The
    // temp copy written above is safe to throw away, which is why it is first.
    if (!(await stillBase())) {
      try {
        await storage.removeItem(V4_ROOT_TEMP_KEY);
      } catch {
        // The live root is untouched; a stale temp is pruned by the next save or
        // by a successful trim.
      }
      await releaseLease();
      throw new RootConflictError('The root changed while this save was in progress.');
    }

    try {
      await storage.setItem(V4_ROOT_KEY, serialized);
    } catch (error) {
      try {
        await storage.removeItem(V4_ROOT_TEMP_KEY);
      } catch {
        // The old root was never changed; a stale temp is harmless and pruned on
        // the next save.
      }
      await releaseLease();
      throw new StorageStepError(
        { stage: 'swap-root', key: V4_ROOT_KEY, payloadBytes: serialized.length },
        error
      );
    }

    try {
      await storage.removeItem(V4_ROOT_TEMP_KEY);
    } catch {
      // A stale temp does not change which root is live.
    }
    await releaseLease();
    return serialized.length;
  };

  return withRootLock(swap);
}

function baseRoot(root: StorageV4): StorageV4 {
  const next = { ...root };
  delete next.progress;
  return next;
}

/** A first install has no migration root yet; the first answer creates one. */
function freshRoot(now: Date): StorageV4 {
  return {
    version: V4_STORAGE_VERSION,
    migratedAt: now.toISOString(),
    source: 'fresh',
    library: {
      decks: [],
      folders: [],
      gameRecords: {},
      cards: { key: STORAGE_KEYS.allCards, count: 0, deckIds: [] },
    },
    learning: {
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
    },
    legacy: { reviewLog: [], streakSkips: [] },
    settings: null,
    starterPacks: null,
    initialized: true,
  };
}

async function writeMonolith(
  storage: LearningStorage,
  base: StorageV4,
  state: AppState,
  trimmed: StorageTrim,
  prunedBackupAt: string | undefined,
  self: string,
  stillBase: () => Promise<boolean>
): Promise<LearningSaveResult> {
  const revision = rootRevision(base) + 1;
  const next: StorageV4 = {
    ...base,
    learning: state,
    revision,
    writerId: self,
    updatedAt: new Date().toISOString(),
    ...(prunedBackupAt ? { backupPrunedAt: prunedBackupAt } : {}),
  };
  delete next.progress;
  // The atomic writer returns the byte length of the exact string it stored, so
  // the result does not need a second serialisation of the same root.
  const payloadBytes = await writeRootAtomically(storage, next, stillBase, self);
  return {
    ok: true,
    mode: 'root',
    rootBytes: payloadBytes,
    payloadBytes,
    prunedBackup: Boolean(prunedBackupAt),
    revision,
    token: { revision, writerId: self },
    trimmed,
  };
}

async function writeChunked(
  storage: LearningStorage,
  base: StorageV4,
  state: AppState,
  rootBytes: number,
  trimmed: StorageTrim,
  prunedBackupAt: string | undefined,
  self: string,
  stillBase: () => Promise<boolean>
): Promise<LearningSaveResult> {
  const revision = rootRevision(base) + 1;
  const generation = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 9)}`;
  const prefix = `${V4_PROGRESS_PREFIX}${generation}:`;
  const memoryPrefix = `${prefix}m:`;
  const reviewPrefix = `${prefix}r:`;
  const leaseKey = `${V4_PROGRESS_LEASE_PREFIX}${generation}`;
  const memoryChunks = chunkItems(Object.entries(state.memory));
  const reviewChunks = chunkItems(state.reviews);
  const descriptor: V4ProgressDescriptor = {
    version: 1,
    generation,
    prefix,
    memory: { prefix: memoryPrefix, chunks: memoryChunks.length, count: Object.keys(state.memory).length },
    reviews: { prefix: reviewPrefix, chunks: reviewChunks.length, count: state.reviews.length },
  };
  // Claim the generation before its first chunk exists, so a trim in another tab
  // can tell this half-written generation from garbage. Seeding `written` with
  // the lease means every failure path below removes it too.
  const written: string[] = [leaseKey];
  try {
    await storage.setItem(leaseKey, JSON.stringify({ writerId: self, at: Date.now() }));
  } catch {
    // Without a lease a foreign trim could collect this generation. The chunk
    // writes below fail on the same storage, so continuing is not new risk.
  }

  try {
    for (let index = 0; index < memoryChunks.length; index += 1) {
      const key = `${memoryPrefix}${index}`;
      const value = JSON.stringify({ items: memoryChunks[index] });
      try {
        await storage.setItem(key, value);
      } catch (error) {
        throw new StorageStepError(
          { stage: 'write-memory-chunk', key, payloadBytes: value.length },
          error
        );
      }
      written.push(key);
    }

    for (let index = 0; index < reviewChunks.length; index += 1) {
      const key = `${reviewPrefix}${index}`;
      const value = JSON.stringify({ items: reviewChunks[index] });
      try {
        await storage.setItem(key, value);
      } catch (error) {
        throw new StorageStepError(
          { stage: 'write-review-chunk', key, payloadBytes: value.length },
          error
        );
      }
      written.push(key);
    }
  } catch (error) {
    await removeKeys(storage, written);
    throw error;
  }

  const { memory: _memory, reviews: _reviews, ...learningShell } = state;
  const shell: AppState = { ...learningShell, memory: {}, reviews: [] };
  const next: StorageV4 = {
    ...base,
    learning: shell,
    progress: descriptor,
    revision,
    updatedAt: new Date().toISOString(),
    ...(prunedBackupAt ? { backupPrunedAt: prunedBackupAt } : {}),
  };

  let payloadBytes: number;
  try {
    payloadBytes = await writeRootAtomically(storage, next, stillBase, self);
  } catch (error) {
    await removeKeys(storage, written);
    throw error;
  }

  // The root now points at this generation, so cleanup must not be able to fail
  // the save: deleting the chunks a committed root references is data loss.
  // The lease and the superseded generation are best effort from here.
  await removeKeys(storage, [leaseKey]);
  await removeGeneration(storage, base.progress);
  return {
    ok: true,
    mode: 'chunked',
    rootBytes,
    payloadBytes,
    prunedBackup: Boolean(prunedBackupAt),
    revision,
    token: { revision, writerId: self },
    trimmed,
  };
}

async function writeOnce(
  storage: LearningStorage,
  base: StorageV4,
  state: AppState,
  mode: 'root' | 'chunked',
  rootBytes: number,
  trimmed: StorageTrim,
  prunedBackupAt: string | undefined,
  self: string,
  stillBase: () => Promise<boolean>
): Promise<LearningSaveResult> {
  if (mode === 'chunked') {
    return writeChunked(storage, base, state, rootBytes, trimmed, prunedBackupAt, self, stillBase);
  }
  return writeMonolith(storage, base, state, trimmed, prunedBackupAt, self, stillBase);
}

/**
 * Replace the whole root under the same token discipline a save uses.
 *
 * Restore and recovery are not saves: they intend to overwrite everything. They
 * still have to lose to a foreign commit that landed after they read, and they
 * must leave the previous root untouched on any storage failure. Both come from
 * `writeRootAtomically`, so this is the only place either path writes a root.
 */
export type RootReplaceResult =
  | { status: 'ok'; root: StorageV4 }
  | { status: 'conflict'; current: StorageV4 }
  | { status: 'failed'; error: SaveErrorDetail };

export async function replaceRootAtomically(
  storage: LearningStorage,
  next: StorageV4,
  expected: RootExpectation,
  options: { writerId?: string } = {}
): Promise<RootReplaceResult> {
  const self = options.writerId ?? writerId();
  const initial = parseRoot(await storage.getItem(V4_ROOT_KEY));
  if (initial && !canCommit(initial, expected, self)) {
    return { status: 'conflict', current: initial };
  }

  let rootBytes = 0;
  try {
    rootBytes = JSON.stringify(next).length;
  } catch {
    rootBytes = 0;
  }

  const stillBase = async (): Promise<boolean> => {
    const current = parseRoot(await storage.getItem(V4_ROOT_KEY));
    if (current === null) return initial === null;
    return canCommit(current, expected, self);
  };

  try {
    await writeRootAtomically(storage, next, stillBase, self);
  } catch (error) {
    if (error instanceof RootConflictError) {
      const current = parseRoot(await storage.getItem(V4_ROOT_KEY));
      if (current) return { status: 'conflict', current };
    }
    return { status: 'failed', error: describeError(error, 'replace-root', rootBytes) };
  }

  const written = parseRoot(await storage.getItem(V4_ROOT_KEY));
  if (!written) {
    return {
      status: 'failed',
      error: describeError(
        new StorageStepError(
          { stage: 'verify-root', key: V4_ROOT_KEY },
          new Error('The replaced root did not verify after writing.')
        ),
        'replace-root',
        rootBytes
      ),
    };
  }
  return { status: 'ok', root: written };
}

function conflictResult(
  root: StorageV4,
  mode: 'root' | 'chunked',
  rootBytes: number
): LearningSaveResult {
  return {
    ok: false,
    conflict: true,
    currentRevision: rootRevision(root),
    currentToken: rootToken(root),
    mode,
    rootBytes,
    prunedBackup: false,
    trimmed: EMPTY_TRIM,
    error: {
      name: 'VersionConflict',
      message: 'A newer tab saved this library first.',
      quotaExceeded: false,
      stage: 'version-conflict',
      rootBytes,
    },
  };
}

type SyncStorage = {
  getItem: (key: string) => string | null;
  setItem: (key: string, value: string) => void;
  removeItem: (key: string) => void;
};

function browserStorage(): SyncStorage | null {
  if (typeof window === 'undefined') return null;
  try {
    const storage = window.localStorage;
    // Access can throw in private mode or when storage is blocked.
    const probe = '__memora_probe__';
    storage.setItem(probe, '1');
    storage.removeItem(probe);
    return storage;
  } catch {
    return null;
  }
}

/**
 * The common answer save is a monolith well under the chunk limit. Writing it
 * through localStorage synchronously closes the reload race in BUG-18 instead of
 * waiting for the async write chain. Chunked or unavailable storage falls back
 * to the normal path, which owns quota recovery and notices.
 */
function persistMonolithSynchronously(
  state: AppState,
  expected: RootExpectation | undefined,
  self: string
): LearningSaveResult | null {
  const storage = browserStorage();
  if (!storage) return null;
  try {
    const raw = storage.getItem(V4_ROOT_KEY);
    const root = raw === null ? freshRoot(new Date()) : parseRoot(raw);
    if (!root) return null;
    // This path reads and writes in one turn, so nothing can interleave with it;
    // the check here is the whole check, and there is no swap-time gap to close.
    if (!canCommit(root, expected, self)) {
      return conflictResult(root, root.progress ? 'chunked' : 'root', 0);
    }
    const fullRoot: StorageV4 = { ...baseRoot(root), learning: state };
    const revision = rootRevision(root) + 1;
    const next: StorageV4 = {
      ...fullRoot,
      revision,
      writerId: self,
      updatedAt: new Date().toISOString(),
    };
    // D-4.1: one serialisation, reused. The size check and the write both need
    // the bytes of the same root, and serialising a whole history twice on the
    // answer path is main-thread time the learner feels on every card.
    const payload = JSON.stringify(next);
    const rootBytes = payload.length;
    if (root.progress || rootBytes > ROOT_MONOLITH_LIMIT_BYTES) {
      return persistChunkedSynchronously(storage, root, state, rootBytes, self);
    }
    storage.setItem(V4_ROOT_TEMP_KEY, payload);
    storage.setItem(V4_ROOT_KEY, payload);
    try {
      storage.removeItem(V4_ROOT_TEMP_KEY);
    } catch {
      // The root is already committed; the next save overwrites the temp.
    }
    return {
      ok: true,
      mode: 'root',
      rootBytes,
      payloadBytes: payload.length,
      prunedBackup: false,
      revision,
      token: { revision, writerId: self },
      trimmed: EMPTY_TRIM,
    };
  } catch {
    // The temp copy is written before the swap, so it survives a failed swap as
    // a full-size orphan exactly when quota is the problem. Best-effort cleanup;
    // the async path is about to try the same write with its own recovery.
    try {
      storage.removeItem(V4_ROOT_TEMP_KEY);
    } catch {
      // Nothing else can be done for this key.
    }
    return null;
  }
}

/** Same generation-scoped chunk format as the async path, written in one turn. */
function persistChunkedSynchronously(
  storage: SyncStorage,
  base: StorageV4,
  state: AppState,
  rootBytes: number,
  self: string
): LearningSaveResult | null {
  const revision = rootRevision(base) + 1;
  const generation = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 9)}`;
  const prefix = `${V4_PROGRESS_PREFIX}${generation}:`;
  const memoryPrefix = `${prefix}m:`;
  const reviewPrefix = `${prefix}r:`;
  const memoryChunks = chunkItems(Object.entries(state.memory));
  const reviewChunks = chunkItems(state.reviews);
  const descriptor: V4ProgressDescriptor = {
    version: 1,
    generation,
    prefix,
    memory: {
      prefix: memoryPrefix,
      chunks: memoryChunks.length,
      count: Object.keys(state.memory).length,
    },
    reviews: { prefix: reviewPrefix, chunks: reviewChunks.length, count: state.reviews.length },
  };
  const written: string[] = [];

  try {
    for (let index = 0; index < memoryChunks.length; index += 1) {
      const key = `${memoryPrefix}${index}`;
      storage.setItem(key, JSON.stringify({ items: memoryChunks[index] }));
      written.push(key);
    }
    for (let index = 0; index < reviewChunks.length; index += 1) {
      const key = `${reviewPrefix}${index}`;
      storage.setItem(key, JSON.stringify({ items: reviewChunks[index] }));
      written.push(key);
    }

    const { memory: _memory, reviews: _reviews, ...learningShell } = state;
    const shell: AppState = { ...learningShell, memory: {}, reviews: [] };
    const next: StorageV4 = {
      ...base,
      learning: shell,
      progress: descriptor,
      revision,
      writerId: self,
      updatedAt: new Date().toISOString(),
    };
    const payload = JSON.stringify(next);
    storage.setItem(V4_ROOT_TEMP_KEY, payload);
    storage.setItem(V4_ROOT_KEY, payload);
    try {
      storage.removeItem(V4_ROOT_TEMP_KEY);
      if (base.progress) {
        for (let index = 0; index < base.progress.memory.chunks; index += 1) {
          storage.removeItem(`${base.progress.memory.prefix}${index}`);
        }
        for (let index = 0; index < base.progress.reviews.chunks; index += 1) {
          storage.removeItem(`${base.progress.reviews.prefix}${index}`);
        }
      }
    } catch {
      // The new root is committed; old chunks are harmless until the next prune.
    }
    return {
      ok: true,
      mode: 'chunked',
      rootBytes,
      payloadBytes: payload.length,
      prunedBackup: false,
      revision,
      token: { revision, writerId: self },
      trimmed: EMPTY_TRIM,
    };
  } catch {
    for (const key of written) {
      try {
        storage.removeItem(key);
      } catch {
        // Best-effort cleanup; the old root still points at its own generation.
      }
    }
    return null;
  }
}

async function persist(
  state: AppState,
  storage: LearningStorage,
  expected: RootExpectation | undefined,
  self: string
): Promise<LearningSaveResult> {
  const synchronous = persistMonolithSynchronously(state, expected, self);
  if (synchronous) return synchronous;
  let rootBytes = 0;
  let mode: 'root' | 'chunked' = 'root';
  let firstError: unknown = null;

  // Re-read and re-check at the moment of the swap, not only before the payload
  // is prepared: a save can be paused between the two, and that gap is exactly
  // the window a restore or another tab commits in.
  // A first install has no root at all, so "the stored root is still the one I
  // started from" means "still nothing is stored". Any root that appeared since
  // is someone else's commit, even on the first save.
  let startedWithoutRoot = false;
  const stillBase = async (): Promise<boolean> => {
    const current = parseRoot(await storage.getItem(V4_ROOT_KEY));
    if (current === null) return startedWithoutRoot;
    return canCommit(current, expected, self);
  };

  try {
    const raw = await storage.getItem(V4_ROOT_KEY);
    startedWithoutRoot = raw === null;
    const root = raw ? parseRoot(raw) : freshRoot(new Date());
    if (!root) {
      throw new StorageStepError(
        { stage: 'read-root', key: V4_ROOT_KEY },
        new Error('The v4 root is corrupt or from a newer version.')
      );
    }

    const fullRoot: StorageV4 = { ...baseRoot(root), learning: state };
    const fullBytes = JSON.stringify(fullRoot).length;
    rootBytes = fullBytes;
    // Once a root is chunked, every later save stays chunked: shrinking back to
    // a monolithic key would repeat the failure that moved it to chunks.
    mode = root.progress || fullBytes > ROOT_MONOLITH_LIMIT_BYTES ? 'chunked' : 'root';

    // A storage event may have delivered a newer root while this tab was
    // editing. Never replace it with this stale full snapshot.
    if (!canCommit(root, expected, self)) {
      return conflictResult(root, mode, fullBytes);
    }

    try {
      return await writeOnce(storage, root, state, mode, fullBytes, EMPTY_TRIM, undefined, self, stillBase);
    } catch (error) {
      firstError = error;
    }
  } catch (error) {
    firstError = error;
  }

  if (firstError instanceof RootConflictError) {
    const latest = parseRoot(await storage.getItem(V4_ROOT_KEY));
    if (latest) return conflictResult(latest, mode, rootBytes);
  }

  const first = describeError(firstError, 'save', rootBytes);
  console.error(
    first.quotaExceeded
      ? 'Failed to save learning state: browser storage quota exceeded.'
      : 'Failed to save learning state: browser storage is unavailable.',
    failureLog(first, false)
  );

  if (!first.quotaExceeded) {
    return {
      ok: false,
      mode,
      rootBytes,
      prunedBackup: false,
      trimmed: EMPTY_TRIM,
      error: first,
    };
  }

  // Controlled recovery, in a stated order. First reclaim only stale progress
  // generations and a temp root; the current root's data is never touched.
  // If that is not enough, the v3 rollback backup is pruned and the UI is told.
  //
  // Every retry below re-reads the root and re-runs the invariant. The prune is a
  // key scan plus removals, which is long enough for another tab to commit
  // inside it, so writing the root read before the prune would undo that commit.
  let trimmed: StorageTrim = EMPTY_TRIM;
  try {
    const beforeTrim = parseRoot(await storage.getItem(V4_ROOT_KEY));
    if (beforeTrim) {
      const progressKeys = await trimStaleProgress(storage, beforeTrim);
      trimmed = { progressKeys, backup: false };

      const afterTrim = parseRoot(await storage.getItem(V4_ROOT_KEY));
      if (afterTrim && !canCommit(afterTrim, expected, self)) {
        return conflictResult(afterTrim, mode, rootBytes);
      }
      if (afterTrim) {
        try {
          return await writeOnce(storage, afterTrim, state, mode, rootBytes, trimmed, undefined, self, stillBase);
        } catch (error) {
          if (error instanceof RootConflictError) {
            const latest = parseRoot(await storage.getItem(V4_ROOT_KEY));
            if (latest) return conflictResult(latest, mode, rootBytes);
          }
          // Continue to the migration-backup policy below.
        }
      }

      const backup = await pruneBackups(storage);
      trimmed = { ...trimmed, backup };
      const prunedAt = backup ? new Date().toISOString() : undefined;
      const afterPrune = parseRoot(await storage.getItem(V4_ROOT_KEY));
      if (afterPrune && !canCommit(afterPrune, expected, self)) {
        return conflictResult(afterPrune, mode, rootBytes);
      }
      if (afterPrune) {
        const result = await writeOnce(
          storage,
          afterPrune,
          state,
          mode,
          rootBytes,
          trimmed,
          prunedAt,
          self,
          stillBase
        );
        if (backup) {
          console.warn(
            'Learning save recovered after pruning the v3 backup; rollback to v3 is no longer available.'
          );
        }
        return result;
      }
    }
  } catch (error) {
    if (error instanceof RootConflictError) {
      const latest = parseRoot(await storage.getItem(V4_ROOT_KEY));
      if (latest) return conflictResult(latest, mode, rootBytes);
    }
    // A read failure is handled by the retry below.
  }

  const retry = describeError(firstError, 'retry', rootBytes);
  return {
    ok: false,
    mode,
    rootBytes,
    prunedBackup: trimmed.backup,
    trimmed,
    error: retry,
  };
}

/**
 * Queue a root write. The returned promise never rejects: a failed save is a
 * result the store can surface, not an exception that can interrupt a session.
 */
export type SaveOptions = {
  /** Test seam: two writers in one process. Production omits it. */
  writerId?: string;
  /** The learner asked to save again, so the failure pause does not apply. */
  force?: boolean;
};

/**
 * D-1.8 — a pause after repeated failures.
 *
 * Once storage has failed this many times in a row, continuing to serialise the
 * whole root on every answer is doomed work: the payload is the problem, and on
 * a low-memory phone it is the main thread that pays. The pause lifts on its own
 * when the state holds fewer records than the state that failed (the learner
 * removed data, or a smaller backup was restored) and immediately when the
 * caller passes `force`. Record count is the cheap proxy for payload size;
 * serialising to measure the bytes would repeat the cost being avoided.
 */
export const SAVE_PAUSE_AFTER_FAILURES = 3;
let consecutiveSaveFailures = 0;
let lastFailedRecords = 0;

/** Test seam and the explicit-retry hook. */
export function resetLearningSaveBackoff(): void {
  consecutiveSaveFailures = 0;
  lastFailedRecords = 0;
}

function recordCount(state: AppState): number {
  return Object.keys(state.memory).length + state.reviews.length;
}

function pausedResult(): LearningSaveResult {
  return {
    ok: false,
    mode: 'root',
    rootBytes: 0,
    prunedBackup: false,
    trimmed: EMPTY_TRIM,
    error: {
      name: 'SavePaused',
      message: `Saving is paused after ${SAVE_PAUSE_AFTER_FAILURES} storage failures; new answers stay in this tab.`,
      quotaExceeded: false,
      stage: 'backoff',
      rootBytes: 0,
    },
  };
}

export function saveLearningStateToStorage(
  state: AppState,
  storage: LearningStorage,
  expected?: RootExpectation,
  options: SaveOptions = {}
): Promise<LearningSaveResult> {
  const records = recordCount(state);
  if (
    !options.force &&
    consecutiveSaveFailures >= SAVE_PAUSE_AFTER_FAILURES &&
    records >= lastFailedRecords
  ) {
    return Promise.resolve(pausedResult());
  }
  const self = options.writerId ?? writerId();
  const task = () => persist(state, storage, expected, self);
  const settle = (result: LearningSaveResult): LearningSaveResult => {
    if (result.ok) {
      consecutiveSaveFailures = 0;
      lastFailedRecords = 0;
    } else if (!result.conflict) {
      consecutiveSaveFailures += 1;
      lastFailedRecords = records;
    }
    return result;
  };
  pendingWrites += 1;
  // Start the first save in this turn (the synchronous path writes immediately);
  // later saves queue behind it.
  const run = (pendingWrites === 1 ? task() : writeChain.then(task, task)).then(settle);
  writeChain = run.then(
    () => {
      pendingWrites = Math.max(0, pendingWrites - 1);
    },
    () => {
      pendingWrites = Math.max(0, pendingWrites - 1);
    }
  );
  return run;
}

/** Wait for the current write chain; pagehide/lifecycle hooks call this. */
export function flushLearningWrites(): Promise<void> {
  return writeChain.then(
    () => undefined,
    () => undefined
  );
}

async function readChunk<T>(
  storage: LearningStorage,
  key: string,
  kind: 'memory' | 'reviews'
): Promise<T[]> {
  const raw = await storage.getItem(key);
  if (!raw) throw new Error(`Saved ${kind} chunk ${key} is missing.`);
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new Error(`Saved ${kind} chunk ${key} is corrupt.`);
  }
  if (!isRecord(parsed) || !Array.isArray(parsed.items)) {
    throw new Error(`Saved ${kind} chunk ${key} has no items.`);
  }
  return parsed.items as T[];
}

/**
 * Rebuild the full learning state from a chunked root. A missing/corrupt chunk
 * is an error, never an empty state: silently returning empty memory would make
 * every word look new and overwrite the next save with that mistake.
 */
export async function hydrateLearningState(
  root: StorageV4,
  storage: LearningStorage
): Promise<AppState> {
  const withLegacySkips = (state: AppState): AppState => {
    const legacy = root.legacy?.streakSkips ?? [];
    if (state.streakSkips !== undefined || legacy.length === 0) return state;
    return {
      ...state,
      streakSkips: legacy.map(({ date, weekKey, createdAt }) => ({ date, weekKey, createdAt })),
    };
  };
  if (!root.progress) return withLegacySkips(root.learning);

  const memory: Record<string, Memory> = {};
  let memoryCount = 0;
  for (let index = 0; index < root.progress.memory.chunks; index += 1) {
    const items = await readChunk<[string, Memory]>(
      storage,
      `${root.progress.memory.prefix}${index}`,
      'memory'
    );
    for (const item of items) {
      if (!Array.isArray(item) || item.length !== 2 || typeof item[0] !== 'string') {
        throw new Error(`Saved memory chunk ${index} has an invalid entry.`);
      }
      memory[item[0]] = item[1];
      memoryCount += 1;
    }
  }

  const reviews: ReviewEvent[] = [];
  for (let index = 0; index < root.progress.reviews.chunks; index += 1) {
    const items = await readChunk<ReviewEvent>(
      storage,
      `${root.progress.reviews.prefix}${index}`,
      'reviews'
    );
    reviews.push(...items);
  }

  if (
    memoryCount !== root.progress.memory.count ||
    reviews.length !== root.progress.reviews.count
  ) {
    throw new Error('Saved progress is incomplete; the chunk counts do not match the root.');
  }

  return withLegacySkips({ ...root.learning, memory, reviews });
}
