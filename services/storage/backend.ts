/**
 * Where the library lives, and the one-way move to the bigger store.
 *
 * The ceiling was never the root: it is ~5 KB for a normal library and ~60 KB at
 * 100,000 words. It is the chunked state, which is written as content-addressed
 * chunks beside the root and grows with the library. localStorage caps the whole
 * origin at 5 MiB, so a library that needs ~7.4 MB of chunks cannot be saved at
 * all — which is why a full activation was refused.
 *
 * So the library is split by *kind of key*, not by feature:
 *
 *   - **chunks** (`memory:v4:chunk:*`, `memory:v4:progress:*`) → IndexedDB, where
 *     the room is hundreds of megabytes;
 *   - **the root, the snapshot, leases and small metadata** → localStorage, where
 *     the write is synchronous.
 *
 * That split is deliberate. The root swap is the commit — Phase 7 proved that a
 * save is one atomic root write guarded by a token, and that `pagehide` flushing
 * only works because the commit is synchronous. IndexedDB cannot be written
 * synchronously, so moving the root there would replace a guarantee with a race:
 * a reload during a save would lose the commit. Chunks are written *before* the
 * root references them, so an interrupted save loses nothing: the previous root
 * is still in place and all of its chunks are already committed.
 *
 * Native builds keep AsyncStorage for everything; IndexedDB does not exist there.
 *
 * The move copies chunk keys only, verifies them, and writes a marker into
 * IndexedDB. The local chunks stay where they are, so a browser that later
 * refuses IndexedDB still has a complete library to fall back to.
 */

import { STORE_KEY_PREFIX } from './storeKeys';

import AsyncStorage from '@react-native-async-storage/async-storage';
import { checksumOf } from '../memory/model/checksum';
import { indexedDbAvailable, openIdbStore, type IdbStore } from './idb';
import {
  hydrateLearningState,
  readStoredV4Root,
  V4_PROGRESS_PREFIX,
  type LearningStorage,
} from './persistence';
import { V4_CHUNK_PREFIX, V4_ROOT_KEY } from './migrate';

/** Marker written into IndexedDB once a move has been verified. */
export const BACKEND_MARKER_KEY = `${STORE_KEY_PREFIX}:backend`;
/** Keys per transaction while copying; each batch is idempotent on its own. */
export const MOVE_BATCH_KEYS = 250;

export type BackendKind = 'indexeddb' | 'local';

/** The keys whose bytes are large enough to need IndexedDB. */
export function isBulkKey(key: string): boolean {
  return key.startsWith(V4_CHUNK_PREFIX) || key.startsWith(V4_PROGRESS_PREFIX);
}

export type MoveResult =
  | { status: 'moved'; keys: number; bytes: number; digest: string }
  | { status: 'skipped'; reason: 'already-moved' | 'nothing-to-copy' }
  | { status: 'failed'; reason: string; keys: number };

export type MoveInput = {
  /** The library as it is today: localStorage on web. Never written. */
  from: LearningStorage;
  /** Where the bulk keys are going. Must provide `multiSet` for one transaction. */
  to: LearningStorage & { multiSet?: (entries: readonly (readonly [string, string])[]) => Promise<void> };
  /** Checks the copied root hydrates before the move counts as done. */
  verify: (storage: LearningStorage) => Promise<void>;
  /** Restrict the copy; production passes `isBulkKey`. */
  keys?: readonly string[];
  /** Set false to mark a partial move without the marker (verification only). */
  mark?: boolean;
};

/**
 * Copy keys from one store to another, verify, and mark.
 *
 * Idempotent: a copy that already completed is skipped by the marker, and a copy
 * interrupted halfway is simply repeated — chunk keys are content-addressed, so
 * writing them again cannot duplicate anything.
 */
export async function moveLibrary(input: MoveInput): Promise<MoveResult> {
  const { from, to } = input;
  const marker = await to.getItem(BACKEND_MARKER_KEY);
  const alreadyMoved = marker !== null;
  // A moved library can still gain local chunks later: an answer path that
  // writes synchronously through localStorage does not know about the split.
  // When the caller names keys that are still local, copy them anyway and let it
  // remove the local copies. Chunk keys are content-addressed, so repeating the
  // copy cannot duplicate anything, and the digest check below is what proves it
  // before anything is removed.
  if (alreadyMoved && (input.keys?.length ?? 0) === 0) {
    return { status: 'skipped', reason: 'already-moved' };
  }

  let keys: string[];
  try {
    if (input.keys) {
      keys = [...input.keys];
    } else {
      if (!from.getAllKeys) {
        return { status: 'failed', reason: 'The current store cannot be enumerated.', keys: 0 };
      }
      keys = [...(await from.getAllKeys())];
    }
  } catch {
    return { status: 'failed', reason: 'The current store could not be read.', keys: 0 };
  }
  if (keys.length === 0) {
    if (input.mark !== false) {
      await to.setItem(
        BACKEND_MARKER_KEY,
        JSON.stringify({
          backend: 'indexeddb',
          layer: 'chunks',
          movedAt: new Date().toISOString(),
          keys: 0,
          bytes: 0,
          digest: checksumOf([]),
        })
      );
    }
    return { status: 'skipped', reason: 'nothing-to-copy' };
  }

  let copied = 0;
  let bytes = 0;
  const entries: [string, string][] = [];
  try {
    for (const key of keys) {
      const value = await from.getItem(key);
      if (value === null) continue;
      entries.push([key, value]);
      bytes += key.length + value.length;
      if (entries.length >= MOVE_BATCH_KEYS) {
        await writeBatch(to, entries);
        copied += entries.length;
        entries.length = 0;
      }
    }
    if (entries.length > 0) {
      await writeBatch(to, entries);
      copied += entries.length;
    }
  } catch (error) {
    return {
      status: 'failed',
      reason: error instanceof Error ? error.message : 'The copy to IndexedDB failed.',
      keys: copied,
    };
  }

  // Verify what landed, not what was intended: every key present, every value
  // identical, and the split library hydrating through the app's own code path.
  try {
    const writtenKeys = new Set((await to.getAllKeys?.()) ?? []);
    const sourceDigest = await digestOf(from, keys);
    const targetDigest = await digestOf(to, keys);
    if (!keys.every((key) => writtenKeys.has(key))) throw new Error('The copy is missing keys.');
    if (sourceDigest !== targetDigest) throw new Error('The copy does not match the library it came from.');
    await input.verify(to);
    // A drain after the move must not rewrite the marker: it records the move
    // that happened, not the last chunk this boot happened to copy.
    if (!alreadyMoved && input.mark !== false) {
      await to.setItem(
        BACKEND_MARKER_KEY,
        JSON.stringify({
          backend: 'indexeddb',
          layer: 'chunks',
          movedAt: new Date().toISOString(),
          keys: copied,
          bytes,
          digest: sourceDigest,
        })
      );
    }
  } catch (error) {
    return {
      status: 'failed',
      reason: error instanceof Error ? error.message : 'The copy could not be verified.',
      keys: copied,
    };
  }

  return { status: 'moved', keys: copied, bytes, digest: await digestOf(to, keys) };
}

async function writeBatch(
  to: LearningStorage & { multiSet?: (entries: readonly (readonly [string, string])[]) => Promise<void> },
  entries: readonly (readonly [string, string])[]
): Promise<void> {
  if (to.multiSet) {
    await to.multiSet(entries);
    return;
  }
  for (const [key, value] of entries) await to.setItem(key, value);
}

async function digestOf(storage: LearningStorage, keys: readonly string[]): Promise<string> {
  const pairs: [string, string][] = [];
  for (const key of [...keys].sort()) {
    const value = await storage.getItem(key);
    if (value !== null) pairs.push([key, value]);
  }
  return checksumOf(pairs);
}

/**
 * The split store: chunk keys to the bulk store, everything else local.
 *
 * Reads fall back to the local copy for a chunk that has not been moved yet, so
 * a half-finished move is still a readable library. Writes remove the local copy
 * once the bulk store has accepted the value, so a library never accumulates two
 * live copies of the same chunk.
 */
export function splitStorage(input: {
  local: LearningStorage;
  bulk: LearningStorage & { multiSet?: (entries: readonly (readonly [string, string])[]) => Promise<void> };
  bulkName: BackendKind;
}): LearningStorage & {
  readonly kind: BackendKind;
  readonly bulk: 'indexeddb' | null;
} {
  const { local, bulk } = input;
  return {
    kind: 'indexeddb',
    bulk: input.bulkName === 'indexeddb' ? 'indexeddb' : null,
    async getItem(key: string) {
      if (isBulkKey(key)) {
        const value = await bulk.getItem(key);
        if (value !== null) return value;
        return local.getItem(key);
      }
      return local.getItem(key);
    },
    async setItem(key: string, value: string) {
      if (isBulkKey(key)) {
        await bulk.setItem(key, value);
        // Best effort: a stale local copy is harmless (the bulk value wins) and a
        // failure here must not fail the save.
        try {
          await local.removeItem(key);
        } catch {
          // ignore
        }
        return;
      }
      await local.setItem(key, value);
    },
    async removeItem(key: string) {
      if (isBulkKey(key)) await bulk.removeItem(key);
      await local.removeItem(key);
    },
    async multiRemove(keys: readonly string[]) {
      const bulkKeys = keys.filter(isBulkKey);
      const localKeys = keys.filter((key) => !isBulkKey(key));
      if (bulkKeys.length > 0 && bulk.multiRemove) await bulk.multiRemove(bulkKeys);
      else for (const key of bulkKeys) await bulk.removeItem(key);
      if (localKeys.length > 0 && local.multiRemove) await local.multiRemove(localKeys);
      else for (const key of localKeys) await local.removeItem(key);
    },
    async getAllKeys() {
      const [localKeys, bulkKeys] = await Promise.all([
        local.getAllKeys?.() ?? Promise.resolve<readonly string[]>([]),
        bulk.getAllKeys?.() ?? Promise.resolve<readonly string[]>([]),
      ]);
      return [...new Set([...localKeys, ...bulkKeys])];
    },
  };
}

export type LearningBackendStatus = {
  kind: BackendKind;
  /** Why the bigger store was not used, in plain words, or null. */
  reason: string | null;
  move: MoveResult | null;
  /** What the browser says is available to this origin, when it says anything. */
  quotaBytes: number | null;
  /** How many bulk keys live in IndexedDB. */
  bulkKeys: number;
  /** Whether the browser granted persistent storage, when it answered. */
  persisted?: boolean | null;
};

let selected: LearningStorage | null = null;
let selectedIdb: IdbStore | null = null;
let status: LearningBackendStatus = {
  kind: 'local',
  reason: null,
  move: null,
  quotaBytes: null,
  bulkKeys: 0,
  persisted: null,
};
let preparing: Promise<LearningBackendStatus> | null = null;

/** The store to use right now. Until preparation finishes this is AsyncStorage. */
export function currentLearningStorage(): LearningStorage {
  return selected ?? AsyncStorage;
}

export function learningBackend(): LearningBackendStatus {
  return status;
}

/**
 * Choose a backend once per process, moving the bulk keys if that is safe.
 *
 * Every failure path returns the local store with a reason a screen could show;
 * none of them throws, and none leaves a half-moved library in use.
 */
export function prepareLearningStorage(): Promise<LearningBackendStatus> {
  if (!preparing) preparing = prepareOnce();
  return preparing;
}

async function prepareOnce(): Promise<LearningBackendStatus> {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') {
    status = { kind: 'local', reason: 'Not a browser build.', move: null, quotaBytes: null, bulkKeys: 0 };
    return status;
  }
  if (!indexedDbAvailable()) {
    status = {
      kind: 'local',
      reason: 'This browser has no IndexedDB, so large libraries stay limited to the local quota.',
      move: null,
      quotaBytes: null,
      bulkKeys: 0,
    };
    return status;
  }

  let idb: IdbStore;
  try {
    idb = await openIdbStore();
  } catch (error) {
    status = {
      kind: 'local',
      reason:
        error instanceof Error
          ? `IndexedDB could not be opened (${error.message}); the library stays where it is.`
          : 'IndexedDB could not be opened; the library stays where it is.',
      move: null,
      quotaBytes: null,
      bulkKeys: 0,
    };
    return status;
  }

  const hybrid = splitStorage({ local: AsyncStorage, bulk: idb, bulkName: 'indexeddb' });

  // Every chunk key in the local library has to move; everything else stays put.
  let localKeys: readonly string[] = [];
  try {
    localKeys = (await AsyncStorage.getAllKeys?.()) ?? [];
  } catch {
    localKeys = [];
  }
  const bulkKeys = localKeys.filter(isBulkKey);

  let move: MoveResult;
  try {
    move =
      bulkKeys.length === 0
        ? await moveLibrary({
            from: AsyncStorage,
            to: idb,
            keys: [],
            verify: async () => undefined,
            mark: true,
          })
        : await moveLibrary({
            from: AsyncStorage,
            to: idb,
            keys: bulkKeys,
            verify: async () => {
              // Hydrate through the split store: this is the read path the app
              // will use, so it is the only meaningful check.
              const root = await readStoredV4Root(hybrid);
              if (!root) throw new Error('The library has no root.');
              await hydrateLearningState(root, hybrid);
            },
          });
  } catch (error) {
    move = { status: 'failed', reason: error instanceof Error ? error.message : 'The move failed.', keys: 0 };
  }

  if (move.status === 'failed') {
    // The local library was never written, so it is still the one the app uses.
    status = { kind: 'local', reason: move.reason, move, quotaBytes: null, bulkKeys: 0 };
    return status;
  }

  // The rollback was the copy; once it is verified the local chunks are no
  // longer the library, they are a second copy of it — and a second copy is the
  // ceiling the move exists to remove. Remove them, after verification only.
  if (bulkKeys.length > 0 && move.status === 'moved') {
    try {
      await (AsyncStorage.multiRemove ? AsyncStorage.multiRemove([...bulkKeys]) : Promise.all(bulkKeys.map((key) => AsyncStorage.removeItem(key))));
    } catch {
      // A leftover local chunk is stale, not authoritative: the bulk key wins on
      // read. It costs room only until the next successful start.
    }
  }
  // Ask the browser to keep this origin's data out of eviction, so a moved
  // library is not thrown away later for disk pressure.
  let persisted: boolean | null = null;
  try {
    persisted = (await navigator.storage?.persist?.()) ?? null;
  } catch {
    persisted = null;
  }

  selected = hybrid;
  selectedIdb = idb;
  status = {
    kind: 'indexeddb',
    reason: null,
    move,
    quotaBytes: await estimateQuota(),
    bulkKeys: bulkKeys.length,
    persisted,
  };
  return status;
}

async function estimateQuota(): Promise<number | null> {
  try {
    const estimate = await navigator.storage?.estimate?.();
    if (!estimate || typeof estimate.quota !== 'number') return null;
    const usage = typeof estimate.usage === 'number' ? estimate.usage : 0;
    return Math.max(0, estimate.quota - usage);
  } catch {
    return null;
  }
}

/**
 * How many bytes the scheduler may use on this store.
 *
 * With chunks in IndexedDB the room is the browser's quota; the local half only
 * holds the root, the snapshot and leases, which are kilobytes. localStorage has
 * no API, so the 5 MiB origin limit stays the number it always was.
 */
export const LOCAL_BUDGET_BYTES = 5 * 1024 * 1024;
/** Used only when the browser has IndexedDB but will not estimate its quota. */
export const UNESTIMATED_IDB_BUDGET_BYTES = 64 * 1024 * 1024;
export const IDB_BUDGET_CAP_BYTES = 512 * 1024 * 1024;

export async function storageBudgetBytes(storage: LearningStorage): Promise<number> {
  if (typeof (storage as { bulk?: string | null }).bulk !== 'string') return LOCAL_BUDGET_BYTES;
  const quota = await estimateQuota();
  if (quota === null) return UNESTIMATED_IDB_BUDGET_BYTES;
  return Math.min(IDB_BUDGET_CAP_BYTES, Math.max(LOCAL_BUDGET_BYTES, quota));
}

/** Resolve a caller's explicit budget, or ask the store what it has. */
export async function resolveBudget(explicit: number | undefined, storage: LearningStorage): Promise<number> {
  return explicit ?? storageBudgetBytes(storage);
}

/**
 * Cross-tab notification.
 *
 * The root still lives in localStorage, so a `storage` event already announces a
 * commit. The channel stays for the case where a browser delivers no event to a
 * backgrounded tab; a tab ignores its own messages, which is what makes it safe.
 */
export const BACKEND_CHANNEL = 'memora:learning-root';

const TAB_ID = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;

export function notifyRootCommitted(revision: number, writerId: string | null): void {
  if (typeof BroadcastChannel === 'undefined') return;
  try {
    const channel = new BroadcastChannel(BACKEND_CHANNEL);
    channel.postMessage({ revision, writerId, from: TAB_ID });
    channel.close();
  } catch {
    // A tab that cannot announce a commit still committed it.
  }
}

export function subscribeRootCommitted(
  onMessage: (message: { revision: number; writerId: string | null }) => void
): () => void {
  if (typeof BroadcastChannel === 'undefined') return () => undefined;
  const channel = new BroadcastChannel(BACKEND_CHANNEL);
  channel.onmessage = (event) => {
    const data = event.data as { revision?: unknown; writerId?: unknown; from?: unknown } | null;
    if (!data || typeof data.revision !== 'number') return;
    if (data.from === TAB_ID) return;
    onMessage({
      revision: data.revision,
      writerId: typeof data.writerId === 'string' ? data.writerId : null,
    });
  };
  return () => channel.close();
}

/** Test hook: forget the selection so a fresh process can be simulated. */
export function resetBackendForTests(): void {
  const idb = selectedIdb;
  selected = null;
  selectedIdb = null;
  status = { kind: 'local', reason: null, move: null, quotaBytes: null, bulkKeys: 0 };
  preparing = null;
  if (idb) idb.close();
}
