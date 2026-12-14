/**
 * Fixtures for the storage concurrency tests. TEST-ONLY.
 *
 * These build the same on-disk shapes the app writes: a monolithic root, a
 * chunked root with its generation keys, and the direct writes another tab
 * would perform. They are deliberately independent of the doubles inside the
 * existing test files so those files stay untouched.
 */

import { ALL_WORDS } from '../../engines/curriculum';
import type { AppState, LedgerEvent, ReviewEvent } from '../../engines/types';
import type { EngineRecord } from '../../memory/model/types';
import { PROGRESS_CHUNK_SIZE, V4_PROGRESS_PREFIX } from '../persistence';
import { V4_CHUNK_PREFIX } from '../migrate';
import { STORE_KEY_PREFIX, STORE_VERSION } from '../storeKeys';
import { V4_ROOT_KEY, type StorageV4, type V4ProgressDescriptor } from '../migrate';

export const NOW = new Date('2026-12-05T12:00:00.000Z');

export function memoryRecord(index: number): EngineRecord {
  const due = new Date(NOW.getTime() + index * 86_400_000).toISOString();
  return {
    introducedAt: due,
    lastReviewAt: due,
    dueAt: due,
    reps: 5,
    lapses: 1,
    // The record a 5.1.0 store writes: FSRS-7 wrote it, so it carries the fast
    // trace and the stamp, and no legacy counters (the ledger is the evidence).
      stability: 31.5,
      stabilityFast: 19.4,
      difficulty: 5.2,
      state: 'review',
      scheduledDays: 10,
      learningStep: 0,
    model: {
      engine: '7.0.0',
      model: 'FSRS-7',
      library: 'ts-fsrs@6.0.1',
      weights: 's:fixture',
      policy: 'pfixture',
    },
  };
}

export function stateWith(
  memoryCount: number,
  reviewCount = memoryCount,
  overrides: Partial<AppState> = {}
): AppState {
  const memory: Record<string, EngineRecord> = {};
  ALL_WORDS.slice(0, memoryCount).forEach((word, index) => {
    memory[word.id] = memoryRecord(index);
  });
  const reviews: ReviewEvent[] = Array.from({ length: reviewCount }, (_, index) => ({
    id: `review-${index}`,
    wordId: ALL_WORDS[index % ALL_WORDS.length].id,
    at: new Date(NOW.getTime() - index * 60_000).toISOString(),
    rating: 3,
    correct: true,
    source: 'review',
  }));

  // The same history in the ledger (WP-07 Step 2c). Same size, same instants,
  // same grades, same ids, so the audit pairs every row with the review row it
  // mirrors and a reader can use either while the field still exists.
  const ledger: LedgerEvent[] = reviews.map((review, index) => ({
    seq: index + 1,
    id: review.id,
    key: `k-${review.id}`,
    wordId: review.wordId,
    at: review.at,
    kind: 'answer',
    source: 'review',
    rating: review.rating,
    correct: review.correct,
    exercise: 'rate',
    stateBefore: 'Review',
  }));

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
    memory,
    reviews,
    ledger,
    ledgerHead: reviewCount,
    mistakes: [],
    bookmarks: [],
    lessons: {},
    practice: [],
    session: null,
    newByDay: {},
    simulatedOffline: false,
    studyLog: [],
    lastResult: null,
    createdAt: NOW.toISOString(),
    ...overrides,
  };
}

export function rootFor(state: AppState, revision = 0): StorageV4 {
  return {
    version: STORE_VERSION,
    migratedAt: NOW.toISOString(),
    source: 'v3',
    library: {
      decks: [],
      folders: [],
      gameRecords: {},
      cards: { key: 'memory:cards:all', count: 0, deckIds: [] },
    },
    learning: state,
    legacy: { reviewLog: [], streakSkips: [] },
    settings: null,
    starterPacks: null,
    initialized: true,
    revision,
    updatedAt: NOW.toISOString(),
  };
}

function chunk<T>(items: T[], size = PROGRESS_CHUNK_SIZE): T[][] {
  const chunks: T[][] = [];
  for (let index = 0; index < items.length; index += size) {
    chunks.push(items.slice(index, index + size));
  }
  return chunks;
}

/**
 * A chunked root plus the generation keys it points at, exactly as
 * `writeChunked` leaves storage: a shell learning object in the root and the
 * memory/review records in bounded `${STORE_KEY_PREFIX}:progress:<gen>:*` keys.
 */
export function chunkedRootFor(
  state: AppState,
  options: { revision?: number; generation?: string } = {}
): { root: StorageV4; chunks: [string, string][] } {
  const revision = options.revision ?? 0;
  const generation = options.generation ?? 'g0';
  const prefix = `${V4_PROGRESS_PREFIX}${generation}:`;
  const memoryPrefix = `${prefix}m:`;
  const reviewPrefix = `${prefix}r:`;
  const memoryChunks = chunk(Object.entries(state.memory));
  const reviewChunks = chunk((state.reviews ?? []));

  const chunks: [string, string][] = [];
  memoryChunks.forEach((items, index) => {
    chunks.push([`${memoryPrefix}${index}`, JSON.stringify({ items })]);
  });
  reviewChunks.forEach((items, index) => {
    chunks.push([`${reviewPrefix}${index}`, JSON.stringify({ items })]);
  });

  const descriptor: V4ProgressDescriptor = {
    version: 1,
    generation,
    prefix,
    memory: { prefix: memoryPrefix, chunks: memoryChunks.length, count: Object.keys(state.memory).length },
    reviews: { prefix: reviewPrefix, chunks: reviewChunks.length, count: (state.reviews ?? []).length },
  };

  const shell: AppState = { ...state, memory: {}, reviews: [] };
  const root: StorageV4 = { ...rootFor(shell, revision), progress: descriptor };
  return { root, chunks };
}

/** Seed a chunked install into a storage double. */
export function seedChunkedRoot(
  storage: { map: Map<string, string> },
  state: AppState,
  options: { revision?: number; generation?: string } = {}
): StorageV4 {
  const { root, chunks } = chunkedRootFor(state, options);
  for (const [key, value] of chunks) storage.map.set(key, value);
  storage.map.set(V4_ROOT_KEY, JSON.stringify(root));
  return root;
}

/**
 * Another tab's monolithic save: a complete root written straight to the map,
 * bypassing this context's write chain, the way a second JS context would.
 */
export function foreignMonolithSave(
  storage: { map: Map<string, string> },
  state: AppState,
  revision: number
): StorageV4 {
  const root = rootFor(state, revision);
  storage.map.set(V4_ROOT_KEY, JSON.stringify(root));
  return root;
}

/**
 * Another tab's chunked save, including the cleanup `writeChunked` performs:
 * write the new generation, swap the root, then delete the superseded
 * generation's keys.
 */
export function foreignChunkedSave(
  storage: { map: Map<string, string> },
  state: AppState,
  revision: number
): StorageV4 {
  const previousRaw = storage.map.get(V4_ROOT_KEY);
  let previous: StorageV4 | null = null;
  if (previousRaw) {
    try {
      previous = JSON.parse(previousRaw) as StorageV4;
    } catch {
      previous = null;
    }
  }

  const { root, chunks } = chunkedRootFor(state, {
    revision,
    generation: `foreign-${revision}`,
  });
  for (const [key, value] of chunks) storage.map.set(key, value);
  storage.map.set(V4_ROOT_KEY, JSON.stringify(root));

  if (previous?.progress) {
    // The generation this save replaced is garbage once its root is gone.
    const live = new Set(
      root.progress?.version === 2 ? [...root.progress.memory.keys, ...root.progress.reviews.keys] : []
    );
    const previousPrefix = previous.progress.version === 1 ? previous.progress.prefix : null;
    for (const key of [...storage.map.keys()]) {
      if (live.has(key)) continue;
      if (key.startsWith(V4_CHUNK_PREFIX)) storage.map.delete(key);
      else if (previousPrefix && key.startsWith(previousPrefix)) storage.map.delete(key);
    }
  }
  return root;
}

export function readRootFromMap(map: Map<string, string>): StorageV4 | null {
  const raw = map.get(V4_ROOT_KEY);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as StorageV4;
  } catch {
    return null;
  }
}
