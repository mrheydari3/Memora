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

import type {
  StorageKV,
  StorageV4,
  V4ChunkRefs,
  V4ProgressDescriptor,
  V4ProgressDescriptorV2,
  V4RecordsRefs,
} from './migrate';
import {
  V4_BACKUP_CARDS_PREFIX,
  V4_BACKUP_KEY,
  V4_CHUNK_PREFIX,
  V4_ROOT_KEY,
  V4_STORAGE_VERSION,
} from './migrate';
import { STORAGE_KEYS } from '../../data/storageKeys';
import {
  DROPPED_STORE_PREFIX,
  STORE_KEY_PREFIX,
  STORE_PROGRESS_LEASE_PREFIX,
  STORE_PROGRESS_PREFIX,
  STORE_ROOT_TEMP_KEY,
  STORE_SNAPSHOT_LEASE_PREFIX,
} from './storeKeys';
import { writerId } from './writer';
import type { AppState, LedgerEvent, ReviewEvent } from '../engines/types';
import {
  decodeLedgerRow,
  encodeLedgerRow,
  type StoredLedgerRow,
} from '../engines/ledger';
import type { EngineRecord } from '../memory/model/types';
import { asEngineRecord, decodeStoredRecord, encodeStoredRecord, normalizeState, storeStampOf } from './recordShape';


/**
 * A write log, for measurement only.
 *
 * `MEMORA_STORE_LOG=1` makes every chunk write and every root write print its
 * key family and bytes on stderr. It is off unless the variable is set, and it
 * records nothing: the same bytes are written either way.
 */
export const storeWriteLog: { key: string; bytes: number }[] = [];

/**
 * Delete a dropped store once. Returns how many keys went.
 *
 * Runs before anything reads the store, so 5.1.0 never sees a 5.0 root. Every
 * key of the old family goes, not only the root: a chunk left behind is a chunk
 * a later reader could pick up. A storage surface without `getAllKeys` or
 * `multiRemove` leaves the keys where they are, which is safe — nothing in this
 * build reads them — and the next launch with a capable surface removes them.
 */
export async function dropDroppedStore(storage: LearningStorage): Promise<number> {
  if (!storage.getAllKeys || !storage.multiRemove) return 0;
  const keys = await storage.getAllKeys();
  const stale = keys.filter((key) => key.startsWith(`${DROPPED_STORE_PREFIX}:`));
  if (stale.length === 0) return 0;
  await storage.multiRemove(stale);
  return stale.length;
}

function logWrite(key: string, value: string): void {
  if (!process.env.MEMORA_STORE_LOG) return;
  storeWriteLog.push({ key, bytes: value.length });
  const family = `${STORE_KEY_PREFIX}:${key.split(':')[2] ?? ''}`;
  process.stderr.write(`store-write ${family} ${value.length} B\n`);
}

export const V4_ROOT_TEMP_KEY = STORE_ROOT_TEMP_KEY;
export const V4_PROGRESS_PREFIX = STORE_PROGRESS_PREFIX;
export const PROGRESS_CHUNK_SIZE = 100;
/** Above this, one monolithic localStorage write is no longer the safe path. */
export const ROOT_MONOLITH_LIMIT_BYTES = 512_000;
/**
 * A generation lease. Written before a save's first chunk and removed after its
 * root swap, so a trim in another tab can tell work in progress from garbage.
 */
export const V4_PROGRESS_LEASE_PREFIX = STORE_PROGRESS_LEASE_PREFIX;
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
export const V4_SNAPSHOT_LEASE_PREFIX = STORE_SNAPSHOT_LEASE_PREFIX;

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
      /** Bytes of chunk data written by this save; zero when nothing changed. */
      chunkBytes?: number;
      /** Number of chunk values this save wrote. */
      chunksWritten?: number;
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

/**
 * Chunk addressing, and the reason an answer no longer rewrites a history.
 *
 * A chunk's key is the digest of its own records, so identical content always
 * has the same key: writing a save that touches one word produces one new
 * memory chunk, one new review chunk, and the root that names them. A chunk
 * written once is never edited, which is what lets a trim treat "not named by
 * the live root and not pinned by a snapshot" as garbage.
 *
 * FNV-1a twice with different offsets: a single 32-bit pass collides often
 * enough over thousands of chunks to be worth the second pass, and Math.imul
 * keeps both in the integer fast path.
 */
function fnv(text: string, offset: number): string {
  let hash = offset;
  for (let index = 0; index < text.length; index += 1) {
    hash ^= text.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(36);
}

function digestText(text: string): string {
  return `${fnv(text, 0x811c9dc5)}.${fnv(text, 0x050c5d1f)}`;
}

/**
 * Records are immutable: the store replaces an object rather than mutating it,
 * so a record's digest never changes once computed. Caching by identity is what
 * keeps a save's hashing cost proportional to the chunks it touches instead of
 * the size of the history.
 */
const recordDigests = new WeakMap<object, string>();

function digestRecord(value: unknown): string {
  if (value === null || typeof value !== 'object') {
    return digestText(`${typeof value}:${String(value)}`);
  }
  const object = value as object;
  const cached = recordDigests.get(object);
  if (cached) return cached;
  let digest: string;
  try {
    digest = digestText(JSON.stringify(value));
  } catch {
    // A cycle cannot be stored either; give it a digest that never matches.
    digest = digestText(`unserialisable:${Math.random()}`);
  }
  recordDigests.set(object, digest);
  return digest;
}

function digestMemoryChunk(chunk: readonly (readonly [string, unknown])[]): string {
  return digestText(chunk.map(([id, memory]) => `${id}\u0000${digestRecord(memory)}`).join('\u0001'));
}

function digestReviewChunk(chunk: readonly unknown[]): string {
  return digestText(chunk.map((review) => digestRecord(review)).join('\u0001'));
}

type ChunkWrite = { part: 'memory' | 'reviews' | 'ledger' | 'records'; key: string; value: string };

/**
 * The collections that live in the records part, in a fixed order. Fixed so a
 * chunk index always means the same collection, and so a save plans exactly the
 * parts it changed.
 */
export const RECORD_PART_FIELDS = [
  'lessons',
  'practice',
  'studyLog',
  'newByDay',
  'mistakes',
  'bookmarks',
  'streakSkips',
] as const;

export type RecordPartField = (typeof RECORD_PART_FIELDS)[number];

type RecordFields = Pick<AppState, RecordPartField>;

/** What one collection contributes to a records chunk. */
export function recordItemsOf(state: AppState, field: RecordPartField): unknown[] {
  if (field === 'lessons') return Object.entries(state.lessons);
  // `newByDay` and `mistakes` are gone from a 5.1.0 store: the ledger's answers
  // carry both. A store that still has them keeps them until WP-08 removes the
  // storage collection, so an upgrade does not drop the numbers a learner has.
  if (field === 'newByDay') {
    return state.newByDay === undefined ? [] : Object.entries(state.newByDay);
  }
  if (field === 'streakSkips') return state.streakSkips ?? [];
  return [...(state[field] ?? [])] as unknown[];
}

/**
 * The root's share of a state: counts, preferences, the open session, the
 * engine marker — and none of the collections. Used by every chunked writer and
 * by every capacity estimate, so a shell can never be built two ways.
 */
export function shellStateOf(state: AppState): AppState {
  const shell: AppState = {
    ...state,
    memory: {},
    lessons: {},
    practice: [],
    studyLog: [],
    bookmarks: [],
  };
  // The collections live in chunks, and the three 5.0 ones are gone: writing an
  // empty copy of each into every root spends bytes on fields 5.1.0 deleted.
  delete shell.ledger;
  delete shell.streakSkips;
  delete shell.reviews;
  delete shell.mistakes;
  delete shell.newByDay;
  return shell;
}

type ChunkPlan = { refs: V4ChunkRefs; writes: ChunkWrite[]; reused: number };

/**
 * Decide, per chunk, whether it has to be written at all.
 *
 * Three outcomes, in order: the chunk at this index has the digest the live
 * root already records, so its key is reused; the digest exists at another
 * index (a record reverted, two saves racing to the same content), so that key
 * is reused; otherwise it is new work and gets a content key.
 */
function planChunks<T>(
  part: ChunkWrite['part'],
  previous: V4ChunkRefs | null,
  chunks: readonly T[][],
  digest: (chunk: readonly T[]) => string
): ChunkPlan {
  const keys: string[] = [];
  const hashes: string[] = [];
  const writes: ChunkWrite[] = [];
  const pending = new Set<string>();
  const known = new Map<string, string>();
  let reused = 0;

  if (previous) {
    for (let index = 0; index < previous.hashes.length; index += 1) {
      const key = previous.keys[index];
      const hash = previous.hashes[index];
      if (key && hash && !known.has(hash)) known.set(hash, key);
    }
  }

  for (let index = 0; index < chunks.length; index += 1) {
    const hash = digest(chunks[index]);
    const sameIndex = previous?.hashes[index] === hash ? previous.keys[index] : undefined;
    const existing = sameIndex ?? known.get(hash);
    if (existing) {
      keys.push(existing);
      hashes.push(hash);
      reused += 1;
      continue;
    }
    const key = `${V4_CHUNK_PREFIX}${hash}`;
    keys.push(key);
    hashes.push(hash);
    known.set(hash, key);
    if (!pending.has(key)) {
      pending.add(key);
      writes.push({ part, key, value: JSON.stringify({ items: chunks[index] }) });
    }
  }

  return {
    refs: { keys, hashes, count: chunks.reduce((sum, chunk) => sum + chunk.length, 0) },
    writes,
    reused,
  };
}

/**
 * The chunk references a migration reads out of a legacy (v1) root.
 *
 * The digests are taken from the chunks that are actually stored, not from the
 * state, so adopting a key can only happen when the stored chunk really holds
 * what this save is about to name. A v1 chunk at index i holds the same 100
 * records a v2 chunk at index i would, which is why the key can be adopted at
 * all: at full curriculum that is a migration with zero chunk writes, where
 * copying the history into a second set of chunks would need twice the quota.
 */
export function legacyChunkRefs(
  legacy: V4ProgressDescriptor,
  memoryItems: readonly (readonly (readonly [string, unknown])[])[],
  reviewItems: readonly (readonly unknown[])[]
): { memory: V4ChunkRefs; reviews: V4ChunkRefs; ledger: V4ChunkRefs | null } {
  if (legacy.version === 2) {
    return { memory: legacy.memory, reviews: (legacy.reviews ?? []), ledger: legacy.ledger ?? null };
  }
  return {
    memory: {
      keys: Array.from({ length: legacy.memory.chunks }, (_, index) => `${legacy.memory.prefix}${index}`),
      hashes: memoryItems.map((chunk) => digestMemoryChunk(chunk)),
      count: legacy.memory.count,
    },
    reviews: {
      keys: Array.from({ length: legacy.reviews.chunks }, (_, index) => `${legacy.reviews.prefix}${index}`),
      hashes: reviewItems.map((chunk) => digestReviewChunk(chunk)),
      count: legacy.reviews.count,
    },
    // A batch 7 root predates the ledger, so there is never an adoption to make.
    ledger: null,
  };
}

/** Build the descriptor and the exact set of chunk writes a save needs. */
export function planRecordChunks(
  state: AppState,
  previous: V4RecordsRefs | null
): { refs: V4RecordsRefs; writes: ChunkWrite[]; reused: number } {
  const refs = {} as V4RecordsRefs;
  const writes: ChunkWrite[] = [];
  let reused = 0;
  for (const field of RECORD_PART_FIELDS) {
    const planned = planChunks(
      'records',
      previous ? previous[field] : null,
      chunkItems(recordItemsOf(state, field)),
      // A records chunk is an array of records, exactly like a review chunk, so
      // it shares the digest: the same identity cache, the same collision story.
      digestReviewChunk
    );
    refs[field] = planned.refs;
    writes.push(...planned.writes);
    reused += planned.reused;
  }
  return { refs, writes, reused };
}

/**
 * The memory map as the store holds it: the compact record, written one way.
 *
 * The chunked writer and the synchronous root write both put records on disk,
 * and a record that each of them shapes differently is two formats to read back
 * and a difference a learner's own export would show. Both call this, so the
 * stored record is the same wherever it lands.
 */
export function encodedMemory(state: AppState): Record<string, Record<string, unknown>> {
  const storeStamp = storeStampOf(state);
  const memory: Record<string, Record<string, unknown>> = {};
  for (const [wordId, record] of Object.entries(state.memory)) {
    memory[wordId] = encodeStoredRecord(record, storeStamp);
  }
  return memory;
}

export function planChunkSaveFromRefs(
  state: AppState,
  previous: {
    memory: V4ChunkRefs | null;
    reviews: V4ChunkRefs | null;
    ledger: V4ChunkRefs | null;
    records?: V4RecordsRefs | null;
  }
): { descriptor: V4ProgressDescriptorV2; writes: ChunkWrite[]; reused: number; chunkBytes: number } {
  const memoryChunks = chunkItems(Object.entries(encodedMemory(state)));
  // A 5.1.0 store has no review rows and writes an empty part. A store that
  // still carries them (read from a batch 7 root) keeps them: dropping them here
  // would delete history at the next save, and the layout migration could not
  // adopt the chunks it is meant to reuse.
  const reviewChunks = chunkItems(state.reviews ?? []);
  const memory = planChunks('memory', previous.memory, memoryChunks, digestMemoryChunk);
  const reviews = planChunks('reviews', previous.reviews, reviewChunks, digestReviewChunk);
  // The ledger exists only once the store has answered something under Phase 3,
  // and its absence is meaningful: an unledgered store writes no part for it,
  // so its root stays byte-identical to the one it had before the upgrade.
  // A row is stored in its compact form: `encodeLedgerRow` drops the four fields
  // that equal their common value, and `decodeLedgerRow` puts them back on read.
  const ledger =
    state.ledger === undefined
      ? null
      : planChunks(
          'ledger',
          previous.ledger,
          chunkItems(state.ledger.map(encodeLedgerRow)),
          digestReviewChunk
        );
  const records = planRecordChunks(state, previous.records ?? null);
  const writes = [
    ...memory.writes,
    ...reviews.writes,
    ...(ledger?.writes ?? []),
    ...records.writes,
  ];
  return {
    descriptor: {
      version: 2,
      id: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 9)}`,
      memory: memory.refs,
      reviews: reviews.refs,
      ...(ledger ? { ledger: ledger.refs } : {}),
      records: records.refs,
    },
    writes,
    reused: memory.reused + reviews.reused + (ledger?.reused ?? 0) + records.reused,
    chunkBytes: writes.reduce((sum, write) => sum + write.value.length, 0),
  };
}

/**
 * The plan for a save against whatever root is live.
 *
 * Only a v2 descriptor carries per-chunk digests, so a v1 root is planned as a
 * fresh layout: the boot migration is what turns a v1 root into v2 without
 * rewriting it, and a save that somehow meets a v1 root still writes correctly,
 * just not incrementally.
 */
export function planChunkSave(
  state: AppState,
  previous: V4ProgressDescriptor | undefined
): { descriptor: V4ProgressDescriptorV2; writes: ChunkWrite[]; reused: number; chunkBytes: number } {
  return planChunkSaveFromRefs(state, {
    memory: previous?.version === 2 ? previous.memory : null,
    reviews: previous?.version === 2 ? previous.reviews : null,
    ledger: (previous?.version === 2 ? previous.ledger : null) ?? null,
    records: (previous?.version === 2 ? previous.records : null) ?? null,
  });
}

/** Every chunk key a descriptor names: what a trim keeps and a snapshot pins. */
export function progressChunkKeys(progress: V4ProgressDescriptor | undefined): string[] {
  if (!progress) return [];
  if (progress.version === 2) {
    const records = progress.records
      ? RECORD_PART_FIELDS.flatMap((field) => progress.records![field].keys)
      : [];
    return [
      ...progress.memory.keys,
      ...progress.reviews.keys,
      ...(progress.ledger?.keys ?? []),
      ...records,
    ];
  }
  const keys: string[] = [];
  for (let index = 0; index < progress.memory.chunks; index += 1) {
    keys.push(`${progress.memory.prefix}${index}`);
  }
  for (let index = 0; index < progress.reviews.chunks; index += 1) {
    keys.push(`${progress.reviews.prefix}${index}`);
  }
  return keys;
}

/** Lease identity of a descriptor: `generation` for v1, `id` for v2. */
export function progressId(progress: V4ProgressDescriptor | undefined): string | null {
  if (!progress) return null;
  return progress.version === 2 ? progress.id : progress.generation;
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

/**
 * Quota policy: first remove only chunks no live root and no live lease names,
 * plus stale leases and a stale temp root. The live root's chunks are never
 * candidates. The v3 backup is a separate, later step and is reported to the UI.
 */
type GenerationLease = {
  writerId: string;
  at: number;
  snapshot?: boolean;
  /** Chunks a save has written and will name once its root swap lands. */
  keys?: string[];
  /** v1 snapshots pin a whole generation; v2 snapshots pin keys instead. */
  generation?: string;
};

function leaseOf(raw: string | null): GenerationLease | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!isRecord(parsed)) return null;
    const keys = Array.isArray(parsed.keys)
      ? parsed.keys.filter((key): key is string => typeof key === 'string')
      : undefined;
    return {
      writerId: typeof parsed.writerId === 'string' ? parsed.writerId : '',
      at: asNumber(parsed.at) ?? 0,
      snapshot: parsed.snapshot === true,
      keys,
      generation: typeof parsed.generation === 'string' ? parsed.generation : undefined,
    };
  } catch {
    return null;
  }
}

/** True when a recovery snapshot still needs this generation's chunks. */
export async function isSnapshotPinned(
  storage: LearningStorage,
  generation: string
): Promise<boolean> {
  try {
    const raw = await storage.getItem(`${V4_SNAPSHOT_LEASE_PREFIX}${generation}`);
    const lease = leaseOf(raw);
    return lease?.snapshot === true;
  } catch {
    return false;
  }
}

/**
 * One pass over every lease: the chunk keys that must survive, and the lease
 * keys that have expired.
 *
 * A save lease names the chunks it wrote, which are unreferenced until its root
 * swap lands. A tab closed mid-write stops refreshing its lease; after the TTL
 * its chunks are garbage no root names, which is exactly what a trim collects.
 * A snapshot lease never expires and pins every chunk of the root it captured.
 */
async function readLeases(
  storage: LearningStorage,
  keys: readonly string[],
  now: number
): Promise<{ pinned: Set<string>; liveLeases: number; expired: string[] }> {
  const pinned = new Set<string>();
  const expired: string[] = [];
  let liveLeases = 0;

  for (const key of keys) {
    if (!key.startsWith(V4_PROGRESS_LEASE_PREFIX)) continue;
    const lease = leaseOf(await storage.getItem(key));
    if (lease?.snapshot) {
      liveLeases += 1;
      for (const chunkKey of lease.keys ?? []) pinned.add(chunkKey);
      if (lease.generation) {
        // A batch 7 snapshot pins a generation prefix instead of a key list.
        const prefix = `${V4_PROGRESS_PREFIX}${lease.generation}:`;
        for (const candidate of keys) {
          if (candidate.startsWith(prefix)) pinned.add(candidate);
        }
      }
      continue;
    }
    if (lease && now - lease.at <= PROGRESS_LEASE_TTL_MS) {
      liveLeases += 1;
      for (const chunkKey of lease.keys ?? []) pinned.add(chunkKey);
      continue;
    }
    expired.push(key);
  }

  return { pinned, liveLeases, expired };
}

function isChunkKey(key: string): boolean {
  return key.startsWith(V4_CHUNK_PREFIX) || key.startsWith(V4_PROGRESS_PREFIX);
}

/**
 * Collect every chunk key the live root does not name and no lease pins.
 *
 * This is the only deletion path for chunk data and it is deliberately unable to
 * see a chunk as garbage while it is still referenced: a save's own new chunks
 * are named by its lease until the swap lands, and a snapshot's chunks are named
 * by the snapshot's lease forever. Cleanup is best effort; it never fails a save.
 */
export async function collectUnreferencedChunks(
  storage: LearningStorage,
  root: StorageV4,
  options: { now?: number } = {}
): Promise<number> {
  const keys = await allKeys(storage);
  if (!keys) return 0;
  const now = options.now ?? Date.now();
  const { pinned, expired } = await readLeases(storage, keys, now);
  const live = new Set(progressChunkKeys(root.progress));
  const legacyPrefix = root.progress?.version === 1 ? root.progress.prefix : null;
  const stale = keys.filter(
    (key) =>
      isChunkKey(key) &&
      !live.has(key) &&
      !(legacyPrefix !== null && key.startsWith(legacyPrefix)) &&
      !pinned.has(key)
  );
  await removeKeys(storage, stale);
  await removeKeys(storage, expired);
  return stale.length;
}

/**
 * Reclaim only what no live writer can still be using.
 *
 * A chunk is collectable when the current root does not name it and no lease
 * pins it. A save lease is live for `PROGRESS_LEASE_TTL_MS` after it was
 * written; a tab that is closed mid-write stops refreshing it, so its
 * uncommitted chunks become collectable after the TTL. That cannot lose
 * committed data: a root only names a chunk after the swap, and the TTL is far
 * longer than any save this app performs.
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
  const keys = await allKeys(storage);
  if (!keys) return 0;
  const { pinned, liveLeases, expired } = await readLeases(storage, keys, now);
  const live = new Set(progressChunkKeys(root.progress));
  const legacyPrefix = root.progress?.version === 1 ? root.progress.prefix : null;
  const stale = keys.filter(
    (key) =>
      isChunkKey(key) &&
      !live.has(key) &&
      !(legacyPrefix !== null && key.startsWith(legacyPrefix)) &&
      !pinned.has(key)
  );
  await removeKeys(storage, [...stale, ...expired]);

  if (liveLeases === 0) {
    try {
      await storage.removeItem(V4_ROOT_TEMP_KEY);
    } catch {
      // A stale temp is best-effort cleanup.
    }
  }
  return stale.length;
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
  const plan = planChunkSave(state, base.progress);
  const { descriptor, writes } = plan;
  const leaseKey = `${V4_PROGRESS_LEASE_PREFIX}${descriptor.id}`;
  // Claim the chunks before the first write, so a trim in another tab can tell
  // work in progress from garbage. The lease names them: content keys are not
  // scoped to a generation, so a prefix cannot describe "these, not those".
  try {
    await storage.setItem(
      leaseKey,
      JSON.stringify({ writerId: self, at: Date.now(), keys: writes.map((write) => write.key) })
    );
  } catch {
    // Without a lease a foreign trim could collect these chunks before the swap.
    // The writes below fail on the same storage, so continuing is not new risk.
  }

  try {
    for (const write of writes) {
      try {
        logWrite(write.key, write.value);
        await storage.setItem(write.key, write.value);
      } catch (error) {
        throw new StorageStepError(
          {
            stage:
              write.part === 'memory'
                ? 'write-memory-chunk'
                : write.part === 'reviews'
                  ? 'write-review-chunk'
                  : write.part === 'ledger'
                    ? 'write-ledger-chunk'
                    : 'write-records-chunk',
            key: write.key,
            payloadBytes: write.value.length,
          },
          error
        );
      }
    }
  } catch (error) {
    await abandonChunks(storage, base, leaseKey);
    throw error;
  }

  const shell = shellStateOf(state);
  const next: StorageV4 = {
    ...base,
    learning: shell,
    progress: descriptor,
    revision,
    // The committing writer must be stamped here exactly as the monolithic and
    // synchronous writers do it: the token this save returns names `self`, and
    // a root that kept the previous writer's id would make this tab's own next
    // save fail its swap-time check.
    writerId: self,
    updatedAt: new Date().toISOString(),
    ...(prunedBackupAt ? { backupPrunedAt: prunedBackupAt } : {}),
  };

  let payloadBytes: number;
  try {
    payloadBytes = await writeRootAtomically(storage, next, stillBase, self);
  } catch (error) {
    await abandonChunks(storage, base, leaseKey);
    throw error;
  }

  // The root names these chunks now, so cleanup must not be able to fail the
  // save: deleting the chunks a committed root references is data loss. The
  // lease and every chunk the new root does not name are best effort from here.
  try {
    await storage.removeItem(leaseKey);
  } catch {
    // An expired lease is collectable by the next trim.
  }
  try {
    await collectUnreferencedChunks(storage, next);
  } catch {
    // Left for the next trim; the root is committed and complete.
  }
  return {
    ok: true,
    mode: 'chunked',
    rootBytes,
    payloadBytes,
    chunkBytes: plan.chunkBytes,
    chunksWritten: writes.length,
    prunedBackup: Boolean(prunedBackupAt),
    revision,
    token: { revision, writerId: self },
    trimmed,
  };
}

/**
 * A save that did not commit leaves its chunks unreferenced. Removing them is
 * cleanup, not part of the failure: a chunk the live root or a snapshot names
 * must survive, so the only safe removal is the collector's.
 */
async function abandonChunks(
  storage: LearningStorage,
  base: StorageV4,
  leaseKey: string
): Promise<void> {
  try {
    await storage.removeItem(leaseKey);
  } catch {
    // It expires on its own.
  }
  try {
    await collectUnreferencedChunks(storage, base);
  } catch {
    // The next trim collects them.
  }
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
  /** Enumerate keys where the engine offers it; collection needs a scan. */
  keys?: () => string[];
};

/**
 * True when `storage` routes bulk keys to IndexedDB.
 *
 * The synchronous shortcut below writes through localStorage directly and
 * cannot see that split. Running it for a moved library would put a chunk in the
 * local quota while the bulk store kept an older copy of the same key, which is
 * exactly the ceiling the move exists to remove.
 */
function routesBulkToIndexedDb(storage: LearningStorage): boolean {
  return (storage as { bulk?: 'indexeddb' | null }).bulk === 'indexeddb';
}

function browserStorage(): SyncStorage | null {
  if (typeof window === 'undefined') return null;
  try {
    const storage = window.localStorage;
    // Access can throw in private mode or when storage is blocked.
    const probe = '__memora_probe__';
    storage.setItem(probe, '1');
    storage.removeItem(probe);
    return {
      getItem: (key) => storage.getItem(key),
      setItem: (key, value) => storage.setItem(key, value),
      removeItem: (key) => storage.removeItem(key),
      keys: () => {
        const keys: string[] = [];
        for (let index = 0; index < storage.length; index += 1) {
          const key = storage.key(index);
          if (key !== null) keys.push(key);
        }
        return keys;
      },
    };
  } catch {
    return null;
  }
}

/**
 * Synchronous twin of `collectUnreferencedChunks`, for the answer path that
 * writes in one turn. It deletes only what no live root and no lease names, so
 * it cannot remove a chunk a reader is about to ask for.
 */
function collectSync(storage: SyncStorage, root: StorageV4): void {
  const keys = storage.keys?.();
  if (!keys) return;
  const live = new Set(progressChunkKeys(root.progress));
  const legacyPrefix = root.progress?.version === 1 ? root.progress.prefix : null;
  const pinned = new Set<string>();
  const now = Date.now();
  for (const key of keys) {
    if (!key.startsWith(V4_PROGRESS_LEASE_PREFIX)) continue;
    const lease = leaseOf(storage.getItem(key));
    if (!lease) continue;
    if (lease.snapshot) {
      for (const chunkKey of lease.keys ?? []) pinned.add(chunkKey);
      if (lease.generation) {
        const prefix = `${V4_PROGRESS_PREFIX}${lease.generation}:`;
        for (const candidate of keys) if (candidate.startsWith(prefix)) pinned.add(candidate);
      }
      continue;
    }
    if (now - lease.at <= PROGRESS_LEASE_TTL_MS) {
      for (const chunkKey of lease.keys ?? []) pinned.add(chunkKey);
    }
  }
  for (const key of keys) {
    if (!isChunkKey(key) || live.has(key) || pinned.has(key)) continue;
    if (legacyPrefix !== null && key.startsWith(legacyPrefix)) continue;
    try {
      storage.removeItem(key);
    } catch {
      // A key that cannot be removed is collected by the next save or trim.
    }
  }
}

/**
 * D-4.2: the root this tab last committed, held with the exact bytes it wrote.
 *
 * Every answer used to read the root and `JSON.parse` it before it could plan
 * the next write, even when the bytes on disk were the ones this tab had just
 * put there. The cache is keyed on the raw string rather than on the revision,
 * so it can only ever stand in for the exact bytes storage still holds: another
 * tab's commit, a restore, a migration or a cleared key changes the string and
 * the next save parses it again. A parse therefore happens once per change,
 * not once per answer, and `canCommit` still reads the revision and writer id
 * from the same bytes the read returned.
 */
let lastCommittedRoot: { raw: string; root: StorageV4 } | null = null;

/** Test seam: drop the cached root so a case starts from storage alone. */
export function resetCommittedRootCache(): void {
  lastCommittedRoot = null;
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
    let root: StorageV4 | null;
    if (raw === null) {
      lastCommittedRoot = null;
      root = freshRoot(new Date());
    } else if (lastCommittedRoot?.raw === raw) {
      root = lastCommittedRoot.root;
    } else {
      root = parseRoot(raw);
    }
    if (!root) return null;
    // This path reads and writes in one turn, so nothing can interleave with it;
    // the check here is the whole check, and there is no swap-time gap to close.
    if (!canCommit(root, expected, self)) {
      return conflictResult(root, root.progress ? 'chunked' : 'root', 0);
    }
    const fullRoot: StorageV4 = {
      ...baseRoot(root),
      learning: { ...state, memory: encodedMemory(state) } as AppState,
    };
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
    lastCommittedRoot = { raw: payload, root: next };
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

/**
 * The answer path with a chunked root, written in one turn.
 *
 * Only the chunks this save's change touched are written: the memory chunk that
 * holds the reviewed word and the review chunk the new event landed in. The
 * root that names them is swapped temp-then-root exactly as the monolithic path
 * does, so a quota failure leaves the previous root live.
 */
function persistChunkedSynchronously(
  storage: SyncStorage,
  base: StorageV4,
  state: AppState,
  rootBytes: number,
  self: string
): LearningSaveResult | null {
  const revision = rootRevision(base) + 1;
  const plan = planChunkSave(state, base.progress);
  const { descriptor, writes } = plan;
  const leaseKey = `${V4_PROGRESS_LEASE_PREFIX}${descriptor.id}`;

  try {
    storage.setItem(
      leaseKey,
      JSON.stringify({ writerId: self, at: Date.now(), keys: writes.map((write) => write.key) })
    );
    for (const write of writes) {
      logWrite(write.key, write.value);
      storage.setItem(write.key, write.value);
    }

    const shell = shellStateOf(state);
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
    lastCommittedRoot = { raw: payload, root: next };
    try {
      storage.removeItem(V4_ROOT_TEMP_KEY);
      storage.removeItem(leaseKey);
    } catch {
      // The new root is committed; leftover keys are collected by the next save.
    }
    // Best effort: a chunk the new root does not name is garbage, but nothing
    // about the committed save depends on collecting it now.
    try {
      collectSync(storage, next);
    } catch {
      // The next save or trim collects it.
    }
    return {
      ok: true,
      mode: 'chunked',
      rootBytes,
      payloadBytes: payload.length,
      chunkBytes: plan.chunkBytes,
      chunksWritten: writes.length,
      prunedBackup: false,
      revision,
      token: { revision, writerId: self },
      trimmed: EMPTY_TRIM,
    };
  } catch {
    // The live root still names the old chunks, so everything written above is
    // unreferenced once the lease is gone. The async path retries with its own
    // quota recovery and reports the failure.
    try {
      storage.removeItem(leaseKey);
    } catch {
      // It expires on its own.
    }
    try {
      collectSync(storage, base);
    } catch {
      // Best effort; the old root is untouched and fully readable.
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
  // The synchronous path is for a single-store library. A library that has moved
  // its chunks to IndexedDB goes through the split store below, which owns the
  // routing and removes the local copy once the bulk write lands.
  const synchronous = routesBulkToIndexedDb(storage)
    ? null
    : persistMonolithSynchronously(state, expected, self);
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
/**
 * How long a paused tab waits before probing storage again.
 *
 * The pause exists to stop serialising a doomed payload on every answer. It must
 * not last for the life of the tab: a learner who frees space, closes another
 * site or reconnects deserves a save without reloading — and a reload discards
 * the answers the notice promised to keep. After this window one save probes
 * storage; a failure re-arms the pause, a success resumes normal saving.
 */
export const SAVE_PAUSE_RETRY_MS = 30_000;
let consecutiveSaveFailures = 0;
let lastFailedRecords = 0;
let lastFailureAt = 0;

/** Test seam and the explicit-retry hook. */
export function resetLearningSaveBackoff(): void {
  consecutiveSaveFailures = 0;
  lastFailedRecords = 0;
  lastFailureAt = 0;
}

function recordCount(state: AppState): number {
  return Object.keys(state.memory).length;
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
    records >= lastFailedRecords &&
    Date.now() - lastFailureAt < SAVE_PAUSE_RETRY_MS
  ) {
    return Promise.resolve(pausedResult());
  }
  const self = options.writerId ?? writerId();
  const task = () => persist(state, storage, expected, self);
  const settle = (result: LearningSaveResult): LearningSaveResult => {
    if (result.ok) {
      consecutiveSaveFailures = 0;
      lastFailedRecords = 0;
      lastFailureAt = 0;
    } else if (!result.conflict) {
      consecutiveSaveFailures += 1;
      lastFailedRecords = records;
      lastFailureAt = Date.now();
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

export async function readChunkItems<T>(
  storage: LearningStorage,
  key: string,
  kind: 'memory' | 'reviews' | 'ledger' | RecordPartField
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
  if (!root.progress) return withLegacySkips(normalizeState(root.learning));

  // v1 names a prefix and a count; v2 names the exact keys, because a chunk
  // written by an earlier save is reused under its own key.
  const progress = root.progress;
  const memoryKeys =
    progress.version === 2
      ? progress.memory.keys
      : Array.from({ length: progress.memory.chunks }, (_, index) => `${progress.memory.prefix}${index}`);
  const reviewKeys =
    progress.version === 2
      ? progress.reviews.keys
      : Array.from({ length: progress.reviews.chunks }, (_, index) => `${progress.reviews.prefix}${index}`);

  // The store header carries the stamp once; a record that agrees with it was
  // stored without one, so it is put back here before any reader sees it.
  const storeStamp = storeStampOf(root.learning);
  const memory: Record<string, EngineRecord> = {};
  let memoryCount = 0;
  for (let index = 0; index < memoryKeys.length; index += 1) {
    const items = await readChunkItems<[string, unknown]>(storage, memoryKeys[index], 'memory');
    for (const item of items) {
      if (!Array.isArray(item) || item.length !== 2 || typeof item[0] !== 'string') {
        throw new Error(`Saved memory chunk ${index} has an invalid entry.`);
      }
      const value =
        item[1] && typeof item[1] === 'object'
          ? decodeStoredRecord(item[1] as Record<string, unknown>, storeStamp)
          : item[1];
      memory[item[0]] = asEngineRecord(item[0], value);
      memoryCount += 1;
    }
  }

  const reviews: ReviewEvent[] = [];
  for (let index = 0; index < reviewKeys.length; index += 1) {
    const items = await readChunkItems<ReviewEvent>(storage, reviewKeys[index], 'reviews');
    reviews.push(...items);
  }

  // An absent ledger part means the store predates the ledger; an empty one
  // means a ledger with no rows yet. The distinction drives the one-time seed.
  const ledgerPart = progress.version === 2 ? progress.ledger : undefined;
  const ledger: LedgerEvent[] = [];
  for (let index = 0; index < (ledgerPart?.keys.length ?? 0); index += 1) {
    const items = await readChunkItems<StoredLedgerRow>(storage, ledgerPart!.keys[index], 'ledger');
    // Decoded here and nowhere else, so every reader sees a whole row.
    ledger.push(...items.map(decodeLedgerRow));
  }

  if (
    memoryCount !== progress.memory.count ||
    reviews.length !== progress.reviews.count ||
    ledger.length !== (ledgerPart?.count ?? 0)
  ) {
    throw new Error('Saved progress is incomplete; the chunk counts do not match the root.');
  }

  // The cold collections (Phase 7). An absent part means the root predates the
  // partition and still carries them in its shell; a present one is authoritative
  // and the shell's copies are ignored, so a stale shell can never win.
  const recordsPart = progress.version === 2 ? progress.records : undefined;
  const cold: Partial<RecordFields> = {};
  if (recordsPart) {
    for (const field of RECORD_PART_FIELDS) {
      const refs = recordsPart[field];
      if (!refs) throw new Error(`Saved progress is missing the ${field} part.`);
      const items: unknown[] = [];
      for (const key of refs.keys) {
        items.push(...(await readChunkItems<unknown>(storage, key, field)));
      }
      if (items.length !== refs.count) {
        throw new Error(`Saved ${field} is incomplete; its chunk count does not match the root.`);
      }
      if (items.length === 0) continue;
      if (field === 'lessons' || field === 'newByDay') {
        cold[field] = Object.fromEntries(items as [string, never][]) as never;
      } else {
        cold[field] = items as never;
      }
    }
  }

  // An empty part adds nothing: a 5.1.0 store carries no review rows, and
  // putting an empty `reviews`/`mistakes`/`newByDay` back would write the
  // deleted collections into the next save.
  const hydrated: AppState = normalizeState({
    ...root.learning,
    memory,
    ...(reviews.length > 0 ? { reviews } : {}),
    ...cold,
  });
  return withLegacySkips(ledgerPart ? { ...hydrated, ledger } : hydrated);
}
