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
    }
  | {
      ok: false;
      mode: 'root' | 'chunked';
      rootBytes: number;
      prunedBackup: boolean;
      error: SaveErrorDetail;
    };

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
  prunedBackupAt?: string
): Promise<LearningSaveResult> {
  const next: StorageV4 = {
    ...base,
    learning: state,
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
  };
}

async function writeChunked(
  storage: LearningStorage,
  base: StorageV4,
  state: AppState,
  rootBytes: number,
  prunedBackupAt?: string
): Promise<LearningSaveResult> {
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
  prunedBackupAt?: string
): Promise<LearningSaveResult> {
  if (mode === 'chunked') {
    return writeChunked(storage, base, state, rootBytes, prunedBackupAt);
  }
  return writeMonolith(storage, base, state, prunedBackupAt);
}

async function persist(state: AppState, storage: LearningStorage): Promise<LearningSaveResult> {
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

    try {
      return await writeOnce(storage, root, state, mode, fullBytes);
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
    return { ok: false, mode, rootBytes, prunedBackup: false, error: first };
  }

  // One controlled recovery: free the migration backup, then retry exactly once.
  let pruned = false;
  try {
    const raw = await storage.getItem(V4_ROOT_KEY);
    const root = parseRoot(raw);
    if (root) pruned = await pruneBackups(storage);
  } catch {
    // A read failure is handled by the retry's own error.
  }

  try {
    const raw = await storage.getItem(V4_ROOT_KEY);
    const root = parseRoot(raw);
    if (!root) throw new Error('The v4 root disappeared before the retry.');
    const prunedAt = pruned ? new Date().toISOString() : undefined;
    const result = await writeOnce(storage, root, state, mode, rootBytes, prunedAt);
    if (pruned) {
      console.warn(
        'Learning save recovered after pruning the v3 backup; rollback to v3 is no longer available.'
      );
    }
    return result;
  } catch (error) {
    const retry = describeError(error, 'retry', rootBytes);
    console.error(
      retry.quotaExceeded
        ? 'Failed to save learning state after pruning: browser storage quota exceeded.'
        : 'Failed to save learning state after pruning: browser storage is unavailable.',
      failureLog(retry, pruned)
    );
    return { ok: false, mode, rootBytes, prunedBackup: pruned, error: retry };
  }
}

/**
 * Queue a root write. The returned promise never rejects: a failed save is a
 * result the store can surface, not an exception that can interrupt a session.
 */
export function saveLearningStateToStorage(
  state: AppState,
  storage: LearningStorage
): Promise<LearningSaveResult> {
  const run = writeChain.then(
    () => persist(state, storage),
    () => persist(state, storage)
  );
  writeChain = run.then(
    () => undefined,
    () => undefined
  );
  return run;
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
  if (!root.progress) return root.learning;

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

  return { ...root.learning, memory, reviews };
}
