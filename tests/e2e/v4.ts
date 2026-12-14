import { expect, type Page } from '@playwright/test';
import { STORE_KEY_PREFIX, STORE_VERSION } from '../../services/storage/storeKeys';
import { ALL_WORDS } from '../../services/engines/curriculum';
import { ledgerOf, type LedgerSeed } from '../../services/memory/ledgerRows';
import type { Rating } from '../../services/engines/types';
type RootPart = { prefix: string; keys: string[]; count: number };

/**
 * Deterministic v4 learning seed for the rewritten Phase 4 e2e suite.
 *
 * Only bundled curriculum ids are used. The seed is installed once per browser
 * context, before the first app read, so a reload resumes the session the app
 * wrote rather than resetting the fixture.
 */
export const V4_KEY = `${STORE_KEY_PREFIX}:root`;
export const DAY = 86_400_000;

export type SeededResult = {
  kind: 'lesson' | 'review' | 'practice';
  label: string;
  total: number;
  correct: number;
  durationMs: number;
  newWords: number;
  words: { wordId: string; correct: boolean }[];
  finishedAt: string;
};

export type V4SeedOptions = {
  /** Stored CEFR level preference. */
  level?: 'A1' | 'A2' | 'B1' | 'B2' | 'C1';
  /** Number of words already introduced. */
  introduced?: number;
  /** Number of introduced words due right now. */
  due?: number;
  /** How many of the due words are overdue (due before today). */
  overdue?: number;
  /** Recorded review events, spread across the last week. */
  reviews?: number;
  /** Review events already recorded today, for the day-level allowance. */
  todayReviews?: number;
  /** Lesson review events, which must not count as scheduled reviews. */
  lessonReviews?: number;
  /** Configured daily scheduled-review allowance. */
  dailyReviewLimit?: number;
  /** Put every review this many days ago (for the inactive state). */
  reviewDaysAgo?: number;
  /** Study-log entries, so the time figure has something to measure. */
  study?: { daysAgo: number; ms: number }[];
  /** Words counted as introduced today for the daily goal. */
  newToday?: number;
  /** Give this many words lapses/misses so practice is recommended. */
  weak?: number;
  /**
   * Give every introduced word at least one review event.
   *
   * A real store cannot contain a word that was introduced and never answered:
   * the answer that introduces it is also the review that records it. Seeds that
   * leave words unanswered are not stores the app can produce, and since 5.1.0
   * launch cannot rebuild such a word into FSRS-7 state.
   */
  coverIntroduced?: boolean;
  /**
   * Write a pre-5.1.0 store instead of a 5.1.0 one: no engine marker, no FSRS-7
   * state on the cards.
   *
   * Only the activation specs ask for this, because a store that has already
   * moved cannot demonstrate the move.
   */
  legacy?: boolean;
  offline?: boolean;
  lastResult?: SeededResult | null;
};

/**
 * The identity every seeded card carries.
 *
 * The e2e seeds are 5.1.0 stores: their cards were written by FSRS-7, so they
 * carry the fast trace and the model stamp, and the root carries the marker.
 * A seed without them would be a pre-5.1.0 store, which launch has to rebuild
 * from answers — and a hand-written seed's answers do not reproduce its own due
 * dates, so the screens would show numbers the seed never set.
 */
const SEED_IDENTITY = {
  engine: '7.0.0',
  model: 'FSRS-7',
  library: 'ts-fsrs@6.0.1',
  weights: 's:b5bdeec7',
  policy: 'pf207e78b',
} as const;

function memoryRecord(now: number, due: number, weak: boolean, legacy = false) {
  return {
    ...(legacy ? {} : { stabilityFast: 14, model: SEED_IDENTITY }),
    due: new Date(due).toISOString(),
    stability: 20,
    difficulty: 5,
    elapsedDays: 3,
    scheduledDays: 10,
    reps: 4,
    lapses: weak ? 2 : 0,
    state: 'Review',
    lastReview: new Date(now - DAY).toISOString(),
    learningSteps: 0,
    exposures: 6,
    correct: weak ? 3 : 5,
    wrong: weak ? 2 : 0,
    introducedAt: new Date(now - 10 * DAY).toISOString(),
    lastRating: 3,
  };
}

export function buildV4Root(options: V4SeedOptions = {}): string {
  const now = Date.now();
  const introduced = options.introduced ?? 40;
  const due = options.due ?? 4;
  const overdue = Math.min(options.overdue ?? due, due);
  const reviews = options.reviews ?? 28;
  const todayReviews = options.todayReviews ?? 0;
  const lessonReviews = options.lessonReviews ?? 0;
  const reviewDaysAgo = options.reviewDaysAgo ?? 0;
  const weak = options.weak ?? 0;
  // Use the real curriculum order so a >586-word history spans levels instead
  // of naming ids that do not exist. The first 40 ids are the A1 words the
  // older fixtures already used.
  const ids = ALL_WORDS.slice(0, Math.min(introduced, ALL_WORDS.length)).map((word) => word.id);

  const memory: Record<string, ReturnType<typeof memoryRecord>> = {};
  ids.forEach((id, index) => {
    let dueAt = now + (index + 2) * DAY;
    if (index < overdue) dueAt = now - (index + 1) * DAY;
    else if (index < due) dueAt = now - 5 * 60_000;
    memory[id] = memoryRecord(now, dueAt, index < weak, options.legacy ?? false);
  });

  const todayReviewEvents = Array.from({ length: todayReviews }, (_, index) => ({
    id: `seed-review-today-${index}`,
    wordId: ids[index % Math.max(1, ids.length)] ?? 'en-a1-0360',
    at: new Date(now - index * 1000).toISOString(),
    rating: 3,
    correct: true,
    source: 'review',
  }));
  const reviewEvents = [
    ...todayReviewEvents,
    ...Array.from({ length: lessonReviews }, (_, index) => ({
      id: `seed-lesson-review-${index}`,
      wordId: ids[index % Math.max(1, ids.length)] ?? 'en-a1-0360',
      at: new Date(now - index * 1000).toISOString(),
      rating: 3,
      correct: true,
      source: 'lesson',
    })),
    ...(reviews > 0
      ? Array.from({ length: reviews }, (_, index) => ({
          id: `seed-review-${index}`,
          wordId: ids[index % Math.max(1, ids.length)] ?? 'en-a1-0360',
          at: new Date(now - (reviewDaysAgo + (index % 7)) * DAY).toISOString(),
          rating: 3,
          correct: index % 9 !== 0,
          source: 'review',
        }))
      : []),
  ];

  // A word that was introduced was answered. Seeds that need every word to be
  // rebuildable ask for the missing answers explicitly instead of relying on a
  // review count that leaves some words without one.
  if (options.coverIntroduced) {
    const answered = new Set(reviewEvents.map((event) => event.wordId));
    ids.forEach((id, index) => {
      if (answered.has(id)) return;
      reviewEvents.push({
        id: `seed-review-cover-${index}`,
        wordId: id,
        at: new Date(now - (reviewDaysAgo + 3) * DAY).toISOString(),
        rating: 3,
        correct: true,
        source: 'lesson',
      });
    });
  }

  // A 5.1.0 store's history is the ledger. The seed writes one from the same
  // answers, so a screen reads the rows a real store would have: a wrong answer
  // keeps both sides, and the first answer of a word is its introduction.
  const seeds: LedgerSeed[] = reviewEvents.map(
    (event): LedgerSeed =>
      event.correct
        ? { ...event, source: event.source as 'review' | 'lesson', rating: event.rating as Rating }
        : {
            ...event,
            source: event.source as 'review' | 'lesson',
            rating: event.rating as Rating,
            detail: { chosen: 'wrong', expected: 'right' },
          }
  );
  if (options.newToday) {
    const introducedToday = new Set<string>();
    const ordered = [...seeds].sort((a, b) => a.at.localeCompare(b.at) || a.wordId.localeCompare(b.wordId));
    for (const seed of ordered) {
      if (introducedToday.size >= options.newToday) break;
      if (introducedToday.has(seed.wordId)) continue;
      introducedToday.add(seed.wordId);
      seed.newWord = true;
      // A word credited to today was introduced today: the row moves with it, so
      // the count and the history cannot disagree.
      seed.at = new Date(now - introducedToday.size * 1000).toISOString();
    }
  }

  const lessons = Object.fromEntries(
    Array.from({ length: 8 }, (_, index) => {
      const number = String(index + 1).padStart(2, '0');
      return [
        `l-a1-${number}`,
        {
          lessonId: `l-a1-${number}`,
          startedAt: new Date(now - (9 - index) * DAY).toISOString(),
          completedAt: new Date(now - (8 - index) * DAY).toISOString(),
          introduced: ids.slice(index * 12, (index + 1) * 12),
        },
      ];
    })
  );

  const today = new Date(now);
  const dayKey = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(
    today.getDate()
  ).padStart(2, '0')}`;

  return JSON.stringify({
    version: STORE_VERSION,
    migratedAt: new Date(now - DAY).toISOString(),
    source: 'v3',
    library: {
      decks: [],
      folders: [],
      gameRecords: {},
      cards: { key: 'memory:cards:all', count: 0, deckIds: [] },
    },
    learning: {
      version: 1,
      scenario: 'live',
      prefs: {
        level: options.level ?? 'A1',
        dailyNewGoal: 20,
        dailyReviewLimit: options.dailyReviewLimit ?? 80,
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
      ...(options.legacy
        ? {}
        : {
            engine: {
              id: 'FSRS-7',
              ...SEED_IDENTITY,
              migratedAt: new Date(now - DAY).toISOString(),
              from: 'FSRS-6',
            },
          }),
      reviews: reviewEvents,
      ...ledgerOf(seeds),
      bookmarks: ids.slice(0, 9),
      lessons,
      practice:
        reviewDaysAgo > 2
          ? []
          : ['quick', 'spelling', 'matching', 'mixed'].map((mode, index) => ({
              id: `seed-practice-${index}`,
              mode,
              at: new Date(now - (index + 1) * DAY).toISOString(),
              total: 12,
              correct: 9 + (index % 3),
              durationMs: 180_000 + index * 30_000,
            })),
      session: null,
      simulatedOffline: options.offline ?? false,
      // A study entry is `at` + `kind` + `ms` + `items`; the screens read all
      // four (5.1.0 keeps the shape 5.0 wrote).
      studyLog: (options.study ?? []).map((entry) => ({
        at: new Date(now - entry.daysAgo * DAY).toISOString(),
        kind: 'review' as const,
        ms: entry.ms,
        items: 12,
      })),
      lastResult:
        options.lastResult === undefined
          ? null
          : options.lastResult,
      createdAt: new Date(now - 20 * DAY).toISOString(),
    },
    legacy: { reviewLog: [], streakSkips: [] },
    settings: null,
    starterPacks: null,
    initialized: true,
  });
}

export async function seedV4(page: Page, options: V4SeedOptions = {}): Promise<void> {
  const root = buildV4Root(options);
  await page.addInitScript(
    ({ key, value }) => {
      if (!localStorage.getItem(key)) localStorage.setItem(key, value);
    },
    { key: V4_KEY, value: root }
  );
}

export async function openV4(page: Page, path: string): Promise<void> {
  await page.goto(path);
  await waitForLaunch(page);
}

/** Wait for the real launch document and AppSplash to finish. */
export async function waitForLaunch(page: Page): Promise<void> {
  await page.waitForFunction(
    () =>
      Array.from(document.querySelectorAll('[data-testid="screen-body"]')).some(
        (element) => (element.textContent ?? '').trim().length > 0
      ),
    null,
    { timeout: 30_000 }
  );
  await page.waitForFunction(
    () =>
      !document.querySelector('#boot-splash') &&
      !document.querySelector('[aria-label="Loading Memora"]'),
    null,
    { timeout: 30_000 }
  );
  await page.waitForTimeout(300);
}

type StoredPart = { prefix?: string; chunks?: number; keys?: string[] };

/**
 * Read the library the app actually wrote.
 *
 * Phase 9 moves the web library into IndexedDB on first load (verified copy; the
 * localStorage copy stays as the rollback). Assertions therefore have to read
 * the same store the app chose: IndexedDB when it holds the root, localStorage
 * otherwise — e.g. in a browser that refused IndexedDB.
 */
export async function readRoot<T = Record<string, unknown>>(page: Page): Promise<T> {
  return page.evaluate(async (key) => {
    const readIdbEntries = async (): Promise<Array<[string, string]>> => {
      try {
        const db = await new Promise<IDBDatabase>((resolve, reject) => {
          const open = indexedDB.open('memora-storage', 1);
          open.onupgradeneeded = () => {
            if (!open.result.objectStoreNames.contains('kv')) open.result.createObjectStore('kv');
          };
          open.onsuccess = () => resolve(open.result);
          open.onerror = () => reject(open.error);
        });
        if (!db.objectStoreNames.contains('kv')) {
          db.close();
          return [];
        }
        const entries = await new Promise<Array<[string, string]>>((resolve, reject) => {
          const tx = db.transaction('kv', 'readonly');
          const request = tx.objectStore('kv').openCursor();
          const out: Array<[string, string]> = [];
          request.onsuccess = () => {
            const cursor = request.result;
            if (cursor) {
              out.push([String(cursor.key), String(cursor.value)]);
              cursor.continue();
            } else {
              resolve(out);
            }
          };
          request.onerror = () => reject(request.error);
        });
        db.close();
        return entries;
      } catch {
        return [];
      }
    };
    // Phase 9 split: the root stays in localStorage (synchronous commit) and the
    // content-addressed chunks live in IndexedDB. Read local first, then overlay
    // the bulk keys.
    const map = new Map<string, string>();
    for (let index = 0; index < localStorage.length; index += 1) {
      const entryKey = localStorage.key(index);
      if (entryKey === null) continue;
      map.set(entryKey, localStorage.getItem(entryKey) ?? '');
    }
    for (const [entryKey, value] of await readIdbEntries()) map.set(entryKey, value);
    const get = (entryKey: string): string | null => map.get(entryKey) ?? null;
    const root = JSON.parse(get(key) ?? '{}') as {
      progress?: {
        memory?: StoredPart;
        reviews?: StoredPart;
        /** Phase 7: the cold collections, one chunk set per collection. */
        records?: Record<string, StoredPart>;
      };
      learning?: Record<string, unknown>;
    };
    const readPart = (part: StoredPart | undefined): unknown[] => {
      if (!part) return [];
      const keys =
        part.keys ??
        Array.from({ length: part.chunks ?? 0 }, (_, index) => `${part.prefix}${index}`);
      const items: unknown[] = [];
      for (const chunkKey of keys) {
        const raw = get(chunkKey);
        const chunk = JSON.parse(raw ?? '{"items":[]}') as { items: unknown[] };
        items.push(...chunk.items);
      }
      return items;
    };
    // A large session switches the app to content-addressed chunks: memory,
    // reviews, the ledger and (Phase 7) the cold collections. Rebuild the
    // logical root here so the tests assert persisted state, not a layout.
    if (root.progress && root.learning) {
      const memory: Record<string, unknown> = {};
      for (const item of readPart(root.progress.memory) as [string, unknown][]) {
        memory[item[0]] = item[1];
      }
      root.learning.memory = memory;
      root.learning.reviews = readPart(root.progress.reviews);
      const ledgerPart = (root.progress as { ledger?: RootPart }).ledger;
      if (ledgerPart) root.learning.ledger = readPart(ledgerPart);
      for (const [field, part] of Object.entries(root.progress.records ?? {})) {
        const items = readPart(part);
        root.learning[field] =
          field === 'lessons' || field === 'newByDay'
            ? Object.fromEntries(items as [string, unknown][])
            : items;
      }
    }
    return root;
  }, V4_KEY) as Promise<T>;
}

export function reviewResult(overrides: Partial<SeededResult> = {}): SeededResult {
  return {
    kind: 'review',
    label: 'Scheduled review',
    total: 4,
    correct: 3,
    durationMs: 241_000,
    newWords: 0,
    words: [
      { wordId: 'en-a1-0360', correct: true },
      { wordId: 'en-a1-0002', correct: true },
      { wordId: 'en-a1-0355', correct: false },
      { wordId: 'en-a1-0004', correct: true },
    ],
    finishedAt: new Date(Date.now() - 3_600_000).toISOString(),
    ...overrides,
  };
}

/** Finish a four-card scheduled review with the real rating buttons. */
export async function finishReview(page: Page, rating = /^Good/): Promise<void> {
  await expect(page.getByRole('button', { name: 'Show answer' })).toBeVisible();
  await page.getByRole('button', { name: 'Show answer' }).click();
  await page.getByRole('button', { name: rating }).click();
  for (let index = 0; index < 3; index += 1) {
    await expect(page.getByRole('button', { name: 'Show answer' })).toBeVisible();
    await page.getByRole('button', { name: 'Show answer' }).click();
    await page.getByRole('button', { name: rating }).click();
  }
  await expect(page).toHaveURL(/\/results$/, { timeout: 10_000 });
}
