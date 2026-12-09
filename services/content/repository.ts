/**
 * The bounded card repository — the on-device store for delivered vocabulary.
 *
 * One IndexedDB database (`memora-content`), one object store (`cards`), keyed by
 * the word id. A record is the resource card exactly as Phase 2 delivers it —
 * entry, both examples, both spans — plus the schema it was written under and the
 * time it was last used. No learning state, no review data, no due dates: that
 * lives in `services/storage`, and a record here is content, not progress.
 *
 * Three rules hold whoever calls:
 *   - **the store never holds more than `CONTENT_CAPACITY` cards.** The count,
 *     the insert and the evictions happen in one read-write transaction, so two
 *     writers can never both read 100 and both insert.
 *   - **the eviction order is a policy, not this file.** `leastRecentlyUsed` is
 *     the default; `createContentRepository({ policy })` takes another one. The
 *     store only guarantees the cap: if a policy returns too few ids, the store
 *     finishes the eviction itself, oldest first.
 *   - **an older schema is dropped, never migrated.** A version change recreates
 *     the store, and a record whose schema is not current is not served, so a
 *     stale shape is re-fetched instead of being read field by field.
 *
 * Every method returns a value. A blocked upgrade, a closed connection, a full
 * disk or a missing platform reports a failure; nothing throws into a screen and
 * nothing empties the store.
 */

import type { DeliveredCard } from './delivery';

/** Database name. Distinct from `memora-storage`, which holds learning state. */
export const CONTENT_DB_NAME = 'memora-content';
/** Store version. A raise from the shipped version drops every record. */
export const CONTENT_DB_VERSION = 2;
export const CONTENT_STORE = 'cards';
export const CONTENT_INDEX = 'lastUsedAt';
/** The record shape this build writes and reads. */
export const CARD_SCHEMA = 1;
/** The hard cap: the store never holds more cards than this. */
export const CONTENT_CAPACITY = 100;
/** A blocked or silent open must not hold a screen for ever. */
const OPEN_TIMEOUT_MS = 3_000;

const CARD_ID = /^en-(a1|a2|b1|b2|c1)-(\d{4})$/;

export type StoredRecord = DeliveredCard & { schema: number; lastUsedAt: number };

/** What `list()` returns: enough to decide, not the whole card. */
export type StoredSummary = { id: string; level: string; lastUsedAt: number };

export type RepositoryFailure = 'unavailable' | 'blocked' | 'aborted' | 'quota' | 'invalid';

export type RepositoryWrite =
  | { ok: true; stored: string[]; evicted: string[] }
  | { ok: false; reason: RepositoryFailure };

/** What a pressure eviction freed. */
export type RepositoryEviction =
  | { ok: true; evicted: string[]; bytes: number }
  | { ok: false; reason: RepositoryFailure };

export type RepositoryStats = { cards: number; bytes: number };

/**
 * The eviction order.
 *
 * `select` gets every record the store would hold after the write and the number
 * of records that must go, and returns ids in the order they should leave. It is
 * called inside the write transaction and must be pure: same input, same order.
 * The store may ask for more ids than it needs, because it never evicts a card
 * the same call wrote unless it has no other choice.
 */
export type EvictionPolicy = {
  readonly name: string;
  select(entries: readonly StoredSummary[], count: number): string[];
};

function byAge(a: StoredSummary, b: StoredSummary): number {
  return a.lastUsedAt - b.lastUsedAt || a.level.localeCompare(b.level) || a.id.localeCompare(b.id);
}

/**
 * Least recently used first, with the level then the id as the tie-breaker.
 *
 * The tie-break matters for a preload: every card of a level pack put in one
 * batch shares a timestamp, so the level and the curriculum order decide which
 * end of the pack goes first — a known order, not an arbitrary one.
 */
export const leastRecentlyUsed: EvictionPolicy = {
  name: 'lru-level',
  select(entries, count) {
    if (count <= 0) return [];
    return [...entries].sort(byAge).slice(0, count).map((entry) => entry.id);
  },
};

/**
 * The policy the app's store uses, when the caller did not hand one in.
 *
 * Phase 4 installs the predictive policy here from the session hook; a null
 * argument puts the least-recently-used order back. Tests pass a policy to
 * `createContentRepository` and that one still wins.
 */
let installedPolicy: EvictionPolicy = leastRecentlyUsed;

export function setContentPolicy(policy: EvictionPolicy | null): void {
  installedPolicy = policy ?? leastRecentlyUsed;
}

export function contentPolicy(): EvictionPolicy {
  return installedPolicy;
}

export type ContentRepository = {
  /** False when the platform has no IndexedDB; every method then reports a value. */
  readonly available: boolean;
  get: (id: string) => Promise<DeliveredCard | null>;
  getMany: (ids: readonly string[]) => Promise<Map<string, DeliveredCard>>;
  put: (entries: readonly DeliveredCard[]) => Promise<RepositoryWrite>;
  has: (id: string) => Promise<boolean>;
  count: () => Promise<number>;
  clear: () => Promise<void>;
  /** Mark these cards used now, which is what keeps them out of eviction. */
  touch: (ids: readonly string[]) => Promise<void>;
  /** Everything stored, oldest use first. */
  list: () => Promise<StoredSummary[]>;
  /** How many cards, and how many bytes they take on disk. */
  stats: () => Promise<RepositoryStats>;
  /**
   * Remove up to `count` cards in the policy's order, never a protected one.
   * Phase 7's budget manager is the only caller; the cap still belongs to `put`.
   */
  evict: (options: { count: number; protect?: readonly string[] }) => Promise<RepositoryEviction>;
  close: () => void;
};

export type RepositoryOptions = {
  /** Defaults to the platform's `indexedDB`; tests pass a double. */
  indexedDB?: IDBFactory | null;
  now?: () => number;
  capacity?: number;
  policy?: EvictionPolicy;
};

type Open =
  | { status: 'ready'; db: IDBDatabase }
  | { status: 'blocked' }
  | { status: 'unavailable' };

function requestOf<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('IndexedDB request failed.'));
  });
}

function transactionDone(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('IndexedDB transaction failed.'));
    tx.onabort = () => reject(tx.error ?? new DOMException('aborted', 'AbortError'));
  });
}

function reasonOf(error: unknown): RepositoryFailure {
  const name = (error as { name?: string } | null)?.name;
  if (name === 'QuotaExceededError') return 'quota';
  if (name === 'InvalidStateError') return 'aborted';
  return 'aborted';
}

function isCard(value: unknown): value is DeliveredCard {
  if (value === null || typeof value !== 'object') return false;
  const card = value as Partial<DeliveredCard>;
  return (
    typeof card.id === 'string' &&
    CARD_ID.test(card.id) &&
    typeof card.level === 'string' &&
    typeof card.en === 'string' &&
    typeof card.fa === 'string' &&
    Array.isArray(card.examples) &&
    card.examples.length > 0 &&
    card.examples.every((line) => typeof line === 'string' && line.length > 0) &&
    Array.isArray(card.spans) &&
    card.spans.length === card.examples.length
  );
}

function summaryOf(record: StoredRecord): StoredSummary {
  return { id: record.id, level: record.level, lastUsedAt: record.lastUsedAt };
}

function platformIndexedDb(): IDBFactory | null {
  try {
    return typeof indexedDB === 'undefined' ? null : indexedDB;
  } catch {
    return null;
  }
}

export function createContentRepository(options: RepositoryOptions = {}) {
  const factory = options.indexedDB === undefined ? platformIndexedDb() : options.indexedDB;
  const now = options.now ?? (() => Date.now());
  const capacity = options.capacity ?? CONTENT_CAPACITY;
  // A policy given at creation is fixed; otherwise the installed one is read at
  // write time, so the session hook can swap it without a new connection.
  const fixedPolicy = options.policy ?? null;

  let connection: Promise<Open> | null = null;

  function forget(): void {
    connection = null;
  }

  function open(): Promise<Open> {
    if (connection) return connection;
    if (!factory) {
      connection = Promise.resolve<Open>({ status: 'unavailable' });
      return connection;
    }
    connection = new Promise<Open>((resolve) => {
      let settled = false;
      const settle = (result: Open) => {
        if (settled) return;
        settled = true;
        resolve(result);
      };
      const timer = setTimeout(() => {
        settle({ status: 'blocked' });
        forget();
      }, OPEN_TIMEOUT_MS);
      let request: IDBOpenDBRequest;
      try {
        request = factory.open(CONTENT_DB_NAME, CONTENT_DB_VERSION);
      } catch {
        clearTimeout(timer);
        settle({ status: 'unavailable' });
        return;
      }
      request.onupgradeneeded = () => {
        const db = request.result;
        // Drop, never migrate: a record written by an older shape is re-fetched.
        if (db.objectStoreNames.contains(CONTENT_STORE)) db.deleteObjectStore(CONTENT_STORE);
        const store = db.createObjectStore(CONTENT_STORE, { keyPath: 'id' });
        store.createIndex(CONTENT_INDEX, 'lastUsedAt');
      };
      request.onsuccess = () => {
        const db = request.result;
        clearTimeout(timer);
        if (settled) {
          // The caller already gave up (blocked, or the timer): close, do not leak.
          db.close();
          return;
        }
        db.onversionchange = () => {
          db.close();
          forget();
        };
        db.onclose = () => forget();
        settle({ status: 'ready', db });
      };
      request.onerror = () => {
        clearTimeout(timer);
        settle({ status: 'unavailable' });
        forget();
      };
      request.onblocked = () => {
        clearTimeout(timer);
        settle({ status: 'blocked' });
        // The upgrade is still waiting for the older connection to close; the
        // next call re-opens instead of replaying this answer for ever.
        forget();
      };
    });
    return connection;
  }

  /** One attempt, and one repair attempt when the connection was closed under us. */
  async function attempt<T>(run: () => Promise<T>): Promise<T | { status: 'failed'; reason: RepositoryFailure }> {
    try {
      return await run();
    } catch (error) {
      if (reasonOf(error) === 'aborted') {
        forget();
        try {
          return await run();
        } catch (second) {
          return { status: 'failed', reason: reasonOf(second) };
        }
      }
      return { status: 'failed', reason: reasonOf(error) };
    }
  }

  async function readOnly<T>(run: (store: IDBObjectStore) => Promise<T>): Promise<T | null> {
    const opened = await open();
    if (opened.status !== 'ready') return null;
    try {
      const tx = opened.db.transaction(CONTENT_STORE, 'readonly');
      return await run(tx.objectStore(CONTENT_STORE));
    } catch {
      forget();
      return null;
    }
  }

  function liveRecord(value: unknown): StoredRecord | null {
    if (value === null || typeof value !== 'object') return null;
    const record = value as StoredRecord;
    if (record.schema !== CARD_SCHEMA) return null;
    if (!isCard(record)) return null;
    if (typeof record.lastUsedAt !== 'number' || !Number.isFinite(record.lastUsedAt)) return null;
    return record;
  }

  function toCard(record: StoredRecord): DeliveredCard {
    // Copied, never recomputed: the entry, its examples and its spans are the
    // bytes the resource delivered.
    return {
      id: record.id,
      level: record.level,
      en: record.en,
      fa: record.fa,
      examples: [...record.examples],
      spans: record.spans.map((span) => (span ? { ...span } : null)),
    };
  }

  async function get(id: string): Promise<DeliveredCard | null> {
    const record = await readOnly(async (store) => liveRecord(await requestOf(store.get(id))));
    return record ? toCard(record) : null;
  }

  async function getMany(ids: readonly string[]): Promise<Map<string, DeliveredCard>> {
    const result = new Map<string, DeliveredCard>();
    if (ids.length === 0) return result;
    const wanted = new Set(ids);
    const records = await readOnly(async (store) => {
      const all = await requestOf(store.getAll());
      return all.map(liveRecord).filter((record): record is StoredRecord => Boolean(record));
    });
    for (const record of records ?? []) {
      if (wanted.has(record.id)) result.set(record.id, toCard(record));
    }
    return result;
  }

  async function has(id: string): Promise<boolean> {
    const record = await readOnly(async (store) => liveRecord(await requestOf(store.get(id))));
    return Boolean(record);
  }

  async function cardCount(): Promise<number> {
    const total = await readOnly(async (store) => requestOf(store.count()));
    return total ?? 0;
  }

  async function list(): Promise<StoredSummary[]> {
    const records = await readOnly(async (store) => {
      const all = await requestOf(store.index(CONTENT_INDEX).getAll());
      return all.map(liveRecord).filter((record): record is StoredRecord => Boolean(record));
    });
    return (records ?? []).map(summaryOf).sort(byAge);
  }

  function encodedBytes(record: StoredRecord): number {
    // The bytes the record takes as JSON. Measured with the platform encoder, so
    // a card with Persian text counts its UTF-8 bytes, not its code units.
    try {
      return new TextEncoder().encode(JSON.stringify(record)).length;
    } catch {
      return 0;
    }
  }

  async function stats(): Promise<RepositoryStats> {
    const records = await readOnly(async (store) => {
      const all = await requestOf(store.getAll());
      return all.map(liveRecord).filter((record): record is StoredRecord => Boolean(record));
    });
    const list = records ?? [];
    return { cards: list.length, bytes: list.reduce((total, record) => total + encodedBytes(record), 0) };
  }

  /**
   * Remove cards under pressure. One transaction, the policy's order, and the
   * protected set is a hard floor: a card the open lesson teaches from cannot
   * leave, even when the policy puts it first.
   */
  async function evict(options: { count: number; protect?: readonly string[] }): Promise<RepositoryEviction> {
    const count = Math.max(0, Math.floor(options.count));
    if (count === 0) return { ok: true, evicted: [], bytes: 0 };
    const opened = await open();
    if (opened.status === 'unavailable') return { ok: false, reason: 'unavailable' };
    if (opened.status === 'blocked') return { ok: false, reason: 'blocked' };

    const protect = new Set(options.protect ?? []);
    const policy = fixedPolicy ?? contentPolicy();
    const tx = opened.db.transaction(CONTENT_STORE, 'readwrite');
    const done = transactionDone(tx);
    const store = tx.objectStore(CONTENT_STORE);
    let evicted: string[] = [];
    let bytes = 0;

    const read = store.getAll();
    read.onsuccess = () => {
      try {
        const records = (read.result as unknown[])
          .map(liveRecord)
          .filter((record): record is StoredRecord => Boolean(record));
        const candidates = records.filter((record) => !protect.has(record.id));
        const chosen = new Set(policy.select(candidates.map(summaryOf), count));
        const victims = candidates.filter((record) => chosen.has(record.id)).slice(0, count);
        // A policy that names fewer than asked leaves the rest in place: a sweep
        // never removes a card the policy did not choose.
        for (const record of victims) {
          store.delete(record.id);
          evicted.push(record.id);
          bytes += encodedBytes(record);
        }
      } catch {
        tx.abort();
      }
    };

    try {
      await done;
    } catch (error) {
      return { ok: false, reason: reasonOf(error) };
    }
    return { ok: true, evicted, bytes };
  }

  async function clear(): Promise<void> {
    const opened = await open();
    if (opened.status !== 'ready') return;
    try {
      const tx = opened.db.transaction(CONTENT_STORE, 'readwrite');
      const done = transactionDone(tx);
      tx.objectStore(CONTENT_STORE).clear();
      await done;
    } catch {
      forget();
    }
  }

  async function touch(ids: readonly string[]): Promise<void> {
    if (ids.length === 0) return;
    const opened = await open();
    if (opened.status !== 'ready') return;
    const stamp = now();
    try {
      const tx = opened.db.transaction(CONTENT_STORE, 'readwrite');
      const done = transactionDone(tx);
      const store = tx.objectStore(CONTENT_STORE);
      for (const id of ids) {
        const request = store.get(id);
        request.onsuccess = () => {
          const record = liveRecord(request.result);
          if (!record) return;
          store.put({ ...record, lastUsedAt: stamp });
        };
      }
      await done;
    } catch {
      forget();
    }
  }

  /**
   * The one place cards enter the store.
   *
   * Read, plan, delete and put are all requests of the same transaction. The
   * transaction is the lock: IndexedDB runs read-write transactions on one store
   * one at a time, so the count this write read is the count this write acts on.
   */
  async function putInTransaction(entries: readonly DeliveredCard[]): Promise<RepositoryWrite> {
    const opened = await open();
    if (opened.status === 'unavailable') return { ok: false, reason: 'unavailable' };
    if (opened.status === 'blocked') return { ok: false, reason: 'blocked' };

    const stamp = now();
    const fresh: StoredRecord[] = entries.map((card) => ({
      id: card.id,
      level: card.level,
      en: card.en,
      fa: card.fa,
      examples: [...card.examples],
      spans: card.spans.map((span) => (span ? { ...span } : null)),
      schema: CARD_SCHEMA,
      lastUsedAt: stamp,
    }));

    const policy = fixedPolicy ?? contentPolicy();
    const tx = opened.db.transaction(CONTENT_STORE, 'readwrite');
    const done = transactionDone(tx);
    const store = tx.objectStore(CONTENT_STORE);
    let evicted: string[] = [];

    const read = store.getAll();
    read.onsuccess = () => {
      try {
        planWrite(read.result);
      } catch {
        tx.abort();
      }
    };

    const planWrite = (values: unknown[]) => {
      const records = values
        .filter((value: unknown) => value !== null && typeof value === 'object')
        .map((value: unknown) => value as StoredRecord);
      // A record of another schema is not a card here: the same transaction that
      // would have kept it drops it, so the cap counts only live cards.
      const stale = records.filter((record) => record.schema !== CARD_SCHEMA || !isCard(record));
      for (const record of stale) {
        if (typeof record.id === 'string') store.delete(record.id);
      }
      const existing = records.filter((record) => record.schema === CARD_SCHEMA && isCard(record));
      const freshIds = new Set(fresh.map((record) => record.id));
      const kept = existing.filter((record) => !freshIds.has(record.id));
      const overflow = kept.length + fresh.length - capacity;
      if (overflow > 0) {
        const candidates = [...kept, ...fresh].map(summaryOf);
        const asked = Math.min(candidates.length, overflow + fresh.length);
        const chosen = policy.select(candidates, asked);
        const victims = new Set<string>();
        for (const id of chosen) {
          if (victims.size >= overflow) break;
          if (freshIds.has(id)) continue;
          victims.add(id);
        }
        if (victims.size < overflow) {
          // The policy did not fill the order: the store finishes the job so the
          // cap always holds. Oldest first, with the same tie-break.
          for (const entry of [...candidates].sort(byAge)) {
            if (victims.size >= overflow) break;
            if (victims.has(entry.id)) continue;
            victims.add(entry.id);
          }
        }
        for (const id of victims) store.delete(id);
        evicted = [...victims];
      }
      for (const record of fresh) store.put(record);
    };

    try {
      await done;
    } catch (error) {
      // Quota, abort or a mid-write failure: the transaction rolled back, so the
      // store still holds exactly the cards it held before. Nothing is cleared.
      return { ok: false, reason: reasonOf(error) };
    }

    const evictedSet = new Set(evicted);
    return {
      ok: true,
      stored: fresh.map((record) => record.id).filter((id) => !evictedSet.has(id)),
      evicted: evicted.filter((id) => !fresh.some((record) => record.id === id)),
    };
  }

  async function put(entries: readonly DeliveredCard[]): Promise<RepositoryWrite> {
    if (entries.length === 0) return { ok: true, stored: [], evicted: [] };
    const invalid = entries.filter((entry) => !isCard(entry));
    if (invalid.length > 0) return { ok: false, reason: 'invalid' };
    const result = await attempt(() => putInTransaction(entries));
    if (result && typeof result === 'object' && 'status' in result) {
      return { ok: false, reason: result.reason };
    }
    return result as RepositoryWrite;
  }

  return {
    available: factory !== null,
    get,
    getMany,
    put,
    has,
    count: cardCount,
    clear,
    touch,
    list,
    stats,
    evict,
    close() {
      if (!connection) return;
      void connection.then((opened) => {
        if (opened.status === 'ready') opened.db.close();
      });
      forget();
    },
  } satisfies ContentRepository;
}

/** The app's repository. Opens nothing until the first call. */
export const contentRepository: ContentRepository = createContentRepository();
