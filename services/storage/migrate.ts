/**
 * Versioned storage root and the v3 → v4 migration.
 *
 * v3 kept one AsyncStorage key per collection (`data/storageKeys.ts`). v4 adds
 * a single versioned root with the learning state the engines use, plus a
 * manifest of the existing collections. Card bodies stay in their v3 key: 6,080
 * bundled cards are already a multi-megabyte value, and copying them into the
 * root would make every progress save rewrite the library. The learning state
 * itself moves to bounded chunks once it grows (see persistence.ts).
 *
 * Safety rules, in order:
 *   1. read the whole v3 snapshot before writing anything;
 *   2. write the backup (metadata plus cards in bounded chunks) and verify it;
 *   3. write the v4 root and verify its counts against the snapshot;
 *   4. on any verification failure, restore the previous root and report failure.
 * The migration never throws for data reasons and never deletes v3 data.
 *
 * Rollback rebuilds every v3 collection from the backup, including card chunks,
 * then removes the v4 root. It is lossless for the snapshot taken at upgrade
 * time; activity added after the upgrade is not merged back (documented).
 */

import type {
  Deck,
  DeckFolder,
  Flashcard,
  GameRecord,
  ReviewLogEntry,
  Settings,
  StreakSkip,
} from '../../data/types';
import { STORAGE_KEYS } from '../../data/storageKeys';
import { localDateKey } from '../engines/format';
import type { AppState, Prefs, Rating, ReviewEvent } from '../engines/types';
import type { EngineRecord } from '../memory/model/types';
import { fromV4Record } from '../memory/model/legacyStore';
import { ledgerFromReviewRows } from '../memory/model/convert';
import { readStorageV4 } from './schema';

import {
  STORE_BACKUP_CARDS_PREFIX,
  STORE_BACKUP_KEY,
  STORE_CHUNK_PREFIX,
  STORE_RESTORE_BACKUP_KEY,
  STORE_ROOT_KEY,
  STORE_VERSION,
} from './storeKeys';

export const V4_STORAGE_VERSION = STORE_VERSION;
export const V4_ROOT_KEY = STORE_ROOT_KEY;
export const V4_BACKUP_KEY = STORE_BACKUP_KEY;
export const V4_BACKUP_CARDS_PREFIX = STORE_BACKUP_CARDS_PREFIX;
/** The root replaced by an explicit restore; kept for a manual recovery. */
export const V4_RESTORE_BACKUP_KEY = STORE_RESTORE_BACKUP_KEY;
/** Small enough that one chunk stays far below Android's per-entry budget. */
export const BACKUP_CARD_CHUNK_SIZE = 100;

/** The smallest storage surface both AsyncStorage and a test double satisfy. */
export type StorageKV = {
  getItem: (key: string) => Promise<string | null>;
  setItem: (key: string, value: string) => Promise<void>;
  removeItem: (key: string) => Promise<void>;
};

/** Everything a v3 install owns, read in one pass. */
export type StorageV3Snapshot = {
  decks: Deck[];
  folders: DeckFolder[];
  cardsByDeck: Record<string, Flashcard[]>;
  reviewLog: ReviewLogEntry[];
  streakSkips: StreakSkip[];
  settings: Settings | null;
  /** Raw corrupt settings JSON, preserved in the migration backup instead of lost. */
  settingsRaw?: string | null;
  gameRecords: Record<string, GameRecord>;
  starterPacks: unknown;
  initialized: boolean;
};

export type CardsDescriptor = {
  /** Where the card bodies live until Phase 4 moves them into the root. */
  key: string;
  count: number;
  /** Deck ids, so an empty deck can be restored with an explicit empty list. */
  deckIds: string[];
};

/**
 * Where a chunked root keeps its records: one immutable key per 100 records.
 * `hashes` is aligned with `keys`, so a save can tell which chunks its change
 * touched without reading a single chunk back.
 */
export type V4ChunkRefs = {
  keys: string[];
  hashes: string[];
  count: number;
};

/** Batch 7 layout: one prefix per save, every chunk rewritten together. */
export type V4ProgressDescriptorV1 = {
  version: 1;
  generation: string;
  prefix: string;
  memory: { prefix: string; chunks: number; count: number };
  reviews: { prefix: string; chunks: number; count: number };
};

/**
 * Batch 9 layout: immutable content-addressed chunks named by the root, so an
 * answer rewrites only the chunks it touched. Hydration and the record shapes
 * are identical to v1; only the addressing changed.
 */
/**
 * The cold half of a library (Phase 7): the collections that are written when a
 * session ends, a wrong answer is recorded or a word is introduced, and read when
 * a screen asks for them. One content-addressed chunk set per collection, so a
 * wrong answer rewrites the mistakes chunks and nothing else, and a root no
 * longer grows with a learner's history.
 *
 * Absent means the root predates this partition and still carries the
 * collections in its own `learning` shell; hydration reads whichever it finds.
 */
export type V4RecordsRefs = {
  lessons: V4ChunkRefs;
  practice: V4ChunkRefs;
  studyLog: V4ChunkRefs;
  newByDay: V4ChunkRefs;
  mistakes: V4ChunkRefs;
  bookmarks: V4ChunkRefs;
  streakSkips: V4ChunkRefs;
};

export type V4ProgressDescriptorV2 = {
  version: 2;
  id: string;
  memory: V4ChunkRefs;
  /**
   * The review part is deleted (WP-08): a 5.1.0 store writes none, and a store
   * that still has one is read once at launch and converted to the ledger.
   */
  reviews?: V4ChunkRefs;
  /** The cold collections. Absent until the store's first chunked save here. */
  records?: V4RecordsRefs;
  /**
   * The learning event ledger's chunks. Absent until the store has answered
   * something under Phase 3: an absent part means "no ledger", an empty one
   * means "a ledger with no rows yet".
   */
  ledger?: V4ChunkRefs;
};

/**
 * A root whose learning state lives in bounded chunks.
 * The root keeps a lightweight `learning` shell so older readers still see an
 * AppState, while `hydrateLearningState` repairs memory and reviews from chunks.
 */
export type V4ProgressDescriptor = V4ProgressDescriptorV1 | V4ProgressDescriptorV2;

/** Content-addressed chunk keys: written once, never edited, never rewritten. */
export const V4_CHUNK_PREFIX = STORE_CHUNK_PREFIX;

export type StorageV4 = {
  version: typeof V4_STORAGE_VERSION;
  migratedAt: string;
  /** `fresh` is used when a first install writes its first learning root. */
  source: 'v3' | 'fresh';
  /** Library manifest; card bodies stay under `library.cards.key`. */
  library: {
    decks: Deck[];
    folders: DeckFolder[];
    gameRecords: Record<string, GameRecord>;
    cards: CardsDescriptor;
  };
  learning: AppState;
  /** Raw v3 rows kept for audit and for later re-derivation. */
  legacy: {
    reviewLog: ReviewLogEntry[];
    streakSkips: StreakSkip[];
  };
  settings: Settings | null;
  starterPacks: unknown;
  initialized: boolean;
  /** Present when learning memory/reviews live in progress chunks. */
  progress?: V4ProgressDescriptor;
  /**
   * Revision of this writer's chain. It is not a global clock: see
   * `canCommit` in persistence.ts for the invariant that makes it safe.
   */
  revision?: number;
  /** Id of the tab that committed this root. Absent on pre-token roots. */
  writerId?: string;
  updatedAt?: string;
  /** Set after a quota recovery pruned the v3 migration backup. */
  backupPrunedAt?: string;
};

export type MigrationCounts = {
  decks: number;
  cards: number;
  reviews: number;
  introduced: number;
};

export type MigrationResult =
  | { status: 'fresh' }
  | { status: 'current'; root: StorageV4 }
  | { status: 'migrated'; root: StorageV4; counts: MigrationCounts }
  | { status: 'failed'; reason: string };

export type RollbackResult =
  | { status: 'no-backup' }
  | { status: 'rolled-back'; counts: MigrationCounts }
  | { status: 'failed'; reason: string };

type SnapshotWithoutCards = Omit<StorageV3Snapshot, 'cardsByDeck'>;

type BackupManifest = {
  version: 3;
  createdAt: string;
  /** Collections other than cards, stored whole (decks and logs are small). */
  snapshot: SnapshotWithoutCards;
  cards: {
    prefix: string;
    chunks: number;
    count: number;
    deckIds: string[];
  };
  /** Any root that existed before the upgrade, so a failure is reversible too. */
  previousRoot: string | null;
};

const DEFAULT_PREFS: Prefs = {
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
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function parseJson(raw: string | null): unknown {
  if (raw === null) return null;
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

/**
 * The full schema gate (D-5.1). Every read of a stored root passes through it,
 * so a malformed root is refused before any reader can touch a field.
 */
function isStorageV4(value: unknown): value is StorageV4 {
  return readStorageV4(value) !== null;
}

export type StoredRootInspection =
  | { status: 'missing' }
  | { status: 'current'; root: StorageV4 }
  | { status: 'unsupported'; version: unknown; raw: string }
  | { status: 'corrupt'; raw: string };

/**
 * Classify an existing root without writing anything. A root from a newer (or
 * otherwise unknown) version is not "missing": it is data this build must not
 * replace with a legacy migration.
 */
export function inspectStoredV4Root(raw: string | null): StoredRootInspection {
  if (raw === null) return { status: 'missing' };
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw) as unknown;
  } catch {
    return { status: 'corrupt', raw };
  }
  if (!isRecord(parsed)) return { status: 'corrupt', raw };
  if (parsed.version !== V4_STORAGE_VERSION) {
    return { status: 'unsupported', version: parsed.version, raw };
  }
  if (!isStorageV4(parsed)) return { status: 'corrupt', raw };
  return { status: 'current', root: parsed };
}

/** A first run has nothing to preserve; the store seeds it right after load. */
export function hasExistingInstall(snapshot: StorageV3Snapshot): boolean {
  return (
    snapshot.initialized ||
    snapshot.decks.length > 0 ||
    snapshot.reviewLog.length > 0 ||
    Object.values(snapshot.cardsByDeck).some((cards) => cards.length > 0)
  );
}

export function countSnapshot(snapshot: StorageV3Snapshot): MigrationCounts {
  const cards = Object.values(snapshot.cardsByDeck).reduce((sum, list) => sum + list.length, 0);
  const introduced = Object.values(snapshot.cardsByDeck)
    .flat()
    .filter((card) => card.fsrs.reps > 0 || card.fsrs.state !== 'New').length;
  return { decks: snapshot.decks.length, cards, reviews: snapshot.reviewLog.length, introduced };
}

function prefsFrom(settings: Settings | null): Prefs {
  return {
    ...DEFAULT_PREFS,
    sound: settings?.soundEnabled ?? true,
    haptics: settings?.hapticsEnabled ?? true,
    offlineCache: settings?.offlineCacheEnabled ?? false,
    voice: settings?.ttsFrontVoiceLang === 'en-GB' ? 'en-GB' : 'en-US',
  };
}

/**
 * Rebuild the learning state from cards and the review log.
 *
 * A card that was never answered stays out of `memory`: it is still New, and a
 * memory row would make the review queue treat it as introduced. A card with a
 * schedule keeps its exact FSRS numbers, so due dates and intervals survive the
 * upgrade. Review events preserve every logged rating, including entries whose
 * card was later deleted.
 */
export function buildLearningState(snapshot: StorageV3Snapshot, now: Date): AppState {
  const cards = Object.values(snapshot.cardsByDeck).flat();
  const logsByCard = new Map<string, ReviewLogEntry[]>();
  for (const entry of [...snapshot.reviewLog].sort((a, b) => a.reviewedAt - b.reviewedAt)) {
    const list = logsByCard.get(entry.cardId) ?? [];
    list.push(entry);
    logsByCard.set(entry.cardId, list);
  }

  const memory: Record<string, EngineRecord> = {};
  const newByDay: Record<string, number> = {};
  for (const card of cards) {
    const fsrs = card.fsrs;
    if (fsrs.reps === 0 && fsrs.state === 'New') continue;
    const logs = logsByCard.get(card.id) ?? [];
    const introducedMs = logs[0]?.reviewedAt ?? card.createdAt;
    const introducedAt = new Date(introducedMs).toISOString();
    const lastLog = logs[logs.length - 1];
    memory[card.id] = fromV4Record(card.id, {
      due: fsrs.due,
      stability: fsrs.stability,
      difficulty: fsrs.difficulty,
      elapsedDays: fsrs.elapsed_days,
      scheduledDays: fsrs.scheduled_days,
      reps: fsrs.reps,
      lapses: fsrs.lapses,
      state: fsrs.state,
      lastReview: fsrs.last_review,
      learningSteps: fsrs.learning_steps ?? 0,
      exposures: fsrs.reps,
      correct: logs.filter((entry) => entry.rating >= 3).length,
      wrong: logs.filter((entry) => entry.rating < 3).length,
      introducedAt,
      lastRating: lastLog ? (lastLog.rating as Rating) : null,
    });
    const key = localDateKey(introducedMs);
    newByDay[key] = (newByDay[key] ?? 0) + 1;
  }

  const reviews: ReviewEvent[] = snapshot.reviewLog.map((entry, index) => ({
    id: `v3-review-${index}-${entry.cardId}-${entry.reviewedAt}`,
    wordId: entry.cardId,
    at: new Date(entry.reviewedAt).toISOString(),
    rating: entry.rating as Rating,
    correct: entry.rating >= 3,
    source: 'review',
  }));

  const timestamps = [
    ...snapshot.decks.map((deck) => deck.createdAt),
    ...cards.map((card) => card.createdAt),
  ].filter((value) => Number.isFinite(value) && value > 0);
  const createdAt = new Date(
    timestamps.length > 0 ? Math.min(...timestamps) : now.getTime()
  ).toISOString();

  return {
    version: 1,
    scenario: 'production',
    prefs: prefsFrom(snapshot.settings),
    memory,
    // The v3 review log becomes the ledger (WP-08): the same answers, one record.
    ...ledgerFromReviewRows(reviews),
    bookmarks: cards.filter((card) => card.marked === true).map((card) => card.id),
    lessons: {},
    practice: [],
    session: null,
    simulatedOffline: false,
    studyLog: [],
    lastResult: null,
    createdAt,
  };
}

export function buildStorageV4(snapshot: StorageV3Snapshot, now: Date): StorageV4 {
  const counts = countSnapshot(snapshot);
  return {
    version: V4_STORAGE_VERSION,
    migratedAt: now.toISOString(),
    source: 'v3',
    library: {
      decks: snapshot.decks,
      folders: snapshot.folders,
      gameRecords: snapshot.gameRecords,
      cards: {
        key: STORAGE_KEYS.allCards,
        count: counts.cards,
        deckIds: Object.keys(snapshot.cardsByDeck),
      },
    },
    learning: buildLearningState(snapshot, now),
    legacy: { reviewLog: snapshot.reviewLog, streakSkips: snapshot.streakSkips },
    settings: snapshot.settings,
    starterPacks: snapshot.starterPacks,
    initialized: snapshot.initialized,
  };
}

/** Write every v3 collection back exactly, removing keys that were absent. */
export async function writeV3Snapshot(
  storage: StorageKV,
  snapshot: StorageV3Snapshot
): Promise<void> {
  await storage.setItem(STORAGE_KEYS.decks, JSON.stringify(snapshot.decks));
  await storage.setItem(STORAGE_KEYS.folders, JSON.stringify(snapshot.folders));
  await storage.setItem(STORAGE_KEYS.allCards, JSON.stringify(snapshot.cardsByDeck));
  await storage.setItem(STORAGE_KEYS.reviewLog, JSON.stringify(snapshot.reviewLog));
  await storage.setItem(STORAGE_KEYS.streakSkips, JSON.stringify(snapshot.streakSkips));
  await storage.setItem(STORAGE_KEYS.gameRecords, JSON.stringify(snapshot.gameRecords));

  if (snapshot.settings === null) await storage.removeItem(STORAGE_KEYS.settings);
  else await storage.setItem(STORAGE_KEYS.settings, JSON.stringify(snapshot.settings));

  if (snapshot.starterPacks === null) await storage.removeItem(STORAGE_KEYS.starterPacks);
  else await storage.setItem(STORAGE_KEYS.starterPacks, JSON.stringify(snapshot.starterPacks));

  if (snapshot.initialized) await storage.setItem(STORAGE_KEYS.initialized, '1');
  else await storage.removeItem(STORAGE_KEYS.initialized);
}

function chunkCards(snapshot: StorageV3Snapshot): Flashcard[][] {
  const cards = Object.values(snapshot.cardsByDeck).flat();
  const chunks: Flashcard[][] = [];
  for (let index = 0; index < cards.length; index += BACKUP_CARD_CHUNK_SIZE) {
    chunks.push(cards.slice(index, index + BACKUP_CARD_CHUNK_SIZE));
  }
  return chunks;
}

async function writeBackup(
  storage: StorageKV,
  snapshot: StorageV3Snapshot,
  previousRoot: string | null,
  now: Date
): Promise<BackupManifest> {
  const { cardsByDeck, ...rest } = snapshot;
  const chunks = chunkCards(snapshot);
  for (let index = 0; index < chunks.length; index += 1) {
    await storage.setItem(
      `${V4_BACKUP_CARDS_PREFIX}${index}`,
      JSON.stringify({ cards: chunks[index] })
    );
  }
  const manifest: BackupManifest = {
    version: 3,
    createdAt: now.toISOString(),
    snapshot: rest,
    cards: {
      prefix: V4_BACKUP_CARDS_PREFIX,
      chunks: chunks.length,
      count: chunks.reduce((sum, chunk) => sum + chunk.length, 0),
      deckIds: Object.keys(cardsByDeck),
    },
    previousRoot,
  };
  await storage.setItem(V4_BACKUP_KEY, JSON.stringify(manifest));
  return manifest;
}

async function restoreCards(
  storage: StorageKV,
  manifest: BackupManifest
): Promise<Record<string, Flashcard[]> | null> {
  const cardsByDeck: Record<string, Flashcard[]> = {};
  for (const deckId of manifest.cards.deckIds) cardsByDeck[deckId] = [];
  let count = 0;
  for (let index = 0; index < manifest.cards.chunks; index += 1) {
    const raw = await storage.getItem(`${manifest.cards.prefix}${index}`);
    const parsed = parseJson(raw);
    if (!isRecord(parsed) || !Array.isArray(parsed.cards)) return null;
    for (const card of parsed.cards as Flashcard[]) {
      (cardsByDeck[card.deckId] ??= []).push(card);
      count += 1;
    }
  }
  return count === manifest.cards.count ? cardsByDeck : null;
}

function verifyCounts(snapshot: StorageV3Snapshot, root: StorageV4): boolean {
  const expected = countSnapshot(snapshot);
  return (
    root.version === V4_STORAGE_VERSION &&
    root.library.decks.length === expected.decks &&
    root.library.cards.count === expected.cards &&
    root.legacy.reviewLog.length === (expected.reviews ?? []) &&
    Object.keys(root.learning.memory).length === expected.introduced
  );
}

export async function ensureV4Root(input: {
  storage: StorageKV;
  readSnapshot: () => Promise<StorageV3Snapshot>;
  now?: Date;
}): Promise<MigrationResult> {
  const now = input.now ?? new Date();
  const previousRoot = await input.storage.getItem(V4_ROOT_KEY);
  const stored = inspectStoredV4Root(previousRoot);
  if (stored.status === 'current') return { status: 'current', root: stored.root };
  if (stored.status === 'unsupported') {
    return {
      status: 'failed',
      reason: `This library was written by an unsupported Memora version (root version ${String(
        stored.version
      )}). It has been preserved; restore a compatible backup instead of migrating it.`,
    };
  }
  if (stored.status === 'corrupt') {
    return {
      status: 'failed',
      reason:
        'This library root is corrupt. It has been preserved; restore a compatible backup instead of migrating it.',
    };
  }

  let snapshot: StorageV3Snapshot;
  try {
    snapshot = await input.readSnapshot();
  } catch {
    return { status: 'failed', reason: 'The v3 snapshot could not be read.' };
  }

  if (!hasExistingInstall(snapshot)) return { status: 'fresh' };

  let manifest: BackupManifest;
  try {
    manifest = await writeBackup(input.storage, snapshot, previousRoot, now);
    if ((await input.storage.getItem(V4_BACKUP_KEY)) === null) {
      return { status: 'failed', reason: 'The backup could not be read back.' };
    }
    if ((await restoreCards(input.storage, manifest)) === null) {
      return { status: 'failed', reason: 'The backed-up cards could not be read back.' };
    }
  } catch {
    return { status: 'failed', reason: 'The backup could not be written.' };
  }

  const root = buildStorageV4(snapshot, now);
  if (!verifyCounts(snapshot, root)) {
    return { status: 'failed', reason: 'The migrated snapshot does not match the source counts.' };
  }

  try {
    await input.storage.setItem(V4_ROOT_KEY, JSON.stringify(root));
    const written = parseJson(await input.storage.getItem(V4_ROOT_KEY));
    if (!isStorageV4(written) || !verifyCounts(snapshot, written)) {
      if (previousRoot === null) await input.storage.removeItem(V4_ROOT_KEY);
      else await input.storage.setItem(V4_ROOT_KEY, previousRoot);
      return { status: 'failed', reason: 'The v4 root did not verify after writing.' };
    }
    return { status: 'migrated', root: written, counts: countSnapshot(snapshot) };
  } catch {
    return { status: 'failed', reason: 'The v4 root could not be written.' };
  }
}

export async function rollbackV4(input: { storage: StorageKV }): Promise<RollbackResult> {
  const parsed = parseJson(await input.storage.getItem(V4_BACKUP_KEY));
  if (!isRecord(parsed) || parsed.version !== 3 || !isRecord(parsed.snapshot)) {
    return { status: 'no-backup' };
  }
  const manifest = parsed as unknown as BackupManifest;
  try {
    const cardsByDeck = await restoreCards(input.storage, manifest);
    if (cardsByDeck === null) {
      return { status: 'failed', reason: 'The backed-up cards are incomplete.' };
    }
    await writeV3Snapshot(input.storage, { ...manifest.snapshot, cardsByDeck });
    if (manifest.previousRoot === null) await input.storage.removeItem(V4_ROOT_KEY);
    else await input.storage.setItem(V4_ROOT_KEY, manifest.previousRoot);
    return {
      status: 'rolled-back',
      counts: countSnapshot({ ...manifest.snapshot, cardsByDeck }),
    };
  } catch {
    return { status: 'failed', reason: 'The v3 snapshot could not be restored.' };
  }
}
