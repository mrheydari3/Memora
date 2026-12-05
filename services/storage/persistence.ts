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
import type { AppState, Memory, ReviewEvent } from '../engines/types';

export const V4_ROOT_TEMP_KEY = 'memory:v4:root:tmp';
export const V4_PROGRESS_PREFIX = 'memory:v4:progress:';
export const PROGRESS_CHUNK_SIZE = 100;
/** Above this, one monolithic localStorage write is no longer the safe path. */
export const ROOT_MONOLITH_LIMIT_BYTES = 512_000;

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
      trimmed: StorageTrim;
      error: SaveErrorDetail;
    };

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

export async function readStoredV4Root(
  storage: LearningStorage
): Promise<StorageV4 | null> {
  return parseRoot(await storage.getItem(V4_ROOT_KEY));
}

/** Atomic root write used by explicit restore; callers must validate the root. */
export async function writeV4Root(
  storage: LearningStorage,
  root: StorageV4
): Promise<number> {
  return writeRootAtomically(storage, root);
}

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
  const keys = new Set<string>();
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
export async function trimStaleProgress(
  storage: LearningStorage,
  root: StorageV4
): Promise<number> {
  let removed = 0;
  const keys = await allKeys(storage);
  if (keys && root.progress) {
    const stale = keys.filter(
      (key) => key.startsWith(V4_PROGRESS_PREFIX) && !key.startsWith(root.progress!.prefix)
    );
    await removeKeys(storage, stale);
    removed = stale.length;
  }
  try {
    await storage.removeItem(V4_ROOT_TEMP_KEY);
  } catch {
    // A stale temp is best-effort cleanup.
  }
  return removed;
}

async function writeRootAtomically(storage: LearningStorage, root: StorageV4): Promise<number> {
  const serialized = JSON.stringify(root);
  try {
    await storage.setItem(V4_ROOT_TEMP_KEY, serialized);
  } catch (error) {
    throw new StorageStepError(
      { stage: 'write-root-temp', key: V4_ROOT_TEMP_KEY, payloadBytes: serialized.length },
      error
    );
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
  return serialized.length;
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
  prunedBackupAt?: string
): Promise<LearningSaveResult> {
  const revision = rootRevision(base) + 1;
  const next: StorageV4 = {
    ...base,
    learning: state,
    revision,
    updatedAt: new Date().toISOString(),
    ...(prunedBackupAt ? { backupPrunedAt: prunedBackupAt } : {}),
  };
  delete next.progress;
  const payloadBytes = await writeRootAtomically(storage, next);
  return {
    ok: true,
    mode: 'root',
    rootBytes: JSON.stringify(next).length,
    payloadBytes,
    prunedBackup: Boolean(prunedBackupAt),
    revision,
    trimmed,
  };
}

async function writeChunked(
  storage: LearningStorage,
  base: StorageV4,
  state: AppState,
  rootBytes: number,
  trimmed: StorageTrim,
  prunedBackupAt?: string
): Promise<LearningSaveResult> {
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
    memory: { prefix: memoryPrefix, chunks: memoryChunks.length, count: Object.keys(state.memory).length },
    reviews: { prefix: reviewPrefix, chunks: reviewChunks.length, count: state.reviews.length },
  };
  const written: string[] = [];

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

  try {
    const payloadBytes = await writeRootAtomically(storage, next);
    // The root now points at this generation. Only now is the previous one safe
    // to remove; until this moment it was the recovery copy.
    await removeGeneration(storage, base.progress);
    return {
      ok: true,
      mode: 'chunked',
      rootBytes,
      payloadBytes,
      prunedBackup: Boolean(prunedBackupAt),
      revision,
      trimmed,
    };
  } catch (error) {
    await removeKeys(storage, written);
    throw error;
  }
}

async function writeOnce(
  storage: LearningStorage,
  base: StorageV4,
  state: AppState,
  mode: 'root' | 'chunked',
  rootBytes: number,
  trimmed: StorageTrim,
  prunedBackupAt?: string
): Promise<LearningSaveResult> {
  if (mode === 'chunked') {
    return writeChunked(storage, base, state, rootBytes, trimmed, prunedBackupAt);
  }
  return writeMonolith(storage, base, state, trimmed, prunedBackupAt);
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
  expectedRevision?: number
): LearningSaveResult | null {
  const storage = browserStorage();
  if (!storage) return null;
  try {
    const raw = storage.getItem(V4_ROOT_KEY);
    const root = raw === null ? freshRoot(new Date()) : parseRoot(raw);
    if (!root) return null;
    if (expectedRevision !== undefined && rootRevision(root) > expectedRevision) {
      return conflictResult(root, root.progress ? 'chunked' : 'root', 0);
    }
    const fullRoot: StorageV4 = { ...baseRoot(root), learning: state };
    const rootBytes = JSON.stringify(fullRoot).length;
    if (root.progress || rootBytes > ROOT_MONOLITH_LIMIT_BYTES) {
      return persistChunkedSynchronously(storage, root, state, rootBytes);
    }
    const revision = rootRevision(root) + 1;
    const next: StorageV4 = {
      ...fullRoot,
      revision,
      updatedAt: new Date().toISOString(),
    };
    const payload = JSON.stringify(next);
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
      trimmed: EMPTY_TRIM,
    };
  } catch {
    return null;
  }
}

/** Same generation-scoped chunk format as the async path, written in one turn. */
function persistChunkedSynchronously(
  storage: SyncStorage,
  base: StorageV4,
  state: AppState,
  rootBytes: number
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
  expectedRevision?: number
): Promise<LearningSaveResult> {
  const synchronous = persistMonolithSynchronously(state, expectedRevision);
  if (synchronous) return synchronous;
  let rootBytes = 0;
  let mode: 'root' | 'chunked' = 'root';
  let firstError: unknown = null;

  try {
    const raw = await storage.getItem(V4_ROOT_KEY);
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
    if (expectedRevision !== undefined && rootRevision(root) > expectedRevision) {
      return conflictResult(root, mode, fullBytes);
    }

    try {
      return await writeOnce(storage, root, state, mode, fullBytes, EMPTY_TRIM);
    } catch (error) {
      firstError = error;
    }
  } catch (error) {
    firstError = error;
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
  let trimmed: StorageTrim = EMPTY_TRIM;
  try {
    const raw = await storage.getItem(V4_ROOT_KEY);
    const root = parseRoot(raw);
    if (root) {
      const progressKeys = await trimStaleProgress(storage, root);
      trimmed = { progressKeys, backup: false };
      try {
        return await writeOnce(storage, root, state, mode, rootBytes, trimmed);
      } catch {
        // Continue to the migration-backup policy below.
      }
      const backup = await pruneBackups(storage);
      trimmed = { ...trimmed, backup };
      const prunedAt = backup ? new Date().toISOString() : undefined;
      const result = await writeOnce(storage, root, state, mode, rootBytes, trimmed, prunedAt);
      if (backup) {
        console.warn(
          'Learning save recovered after pruning the v3 backup; rollback to v3 is no longer available.'
        );
      }
      return result;
    }
  } catch {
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
export function saveLearningStateToStorage(
  state: AppState,
  storage: LearningStorage,
  expectedRevision?: number
): Promise<LearningSaveResult> {
  const task = () => persist(state, storage, expectedRevision);
  pendingWrites += 1;
  // Start the first save in this turn (the synchronous path writes immediately);
  // later saves queue behind it.
  const run = pendingWrites === 1 ? task() : writeChain.then(task, task);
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
