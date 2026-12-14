/**
 * Memory Engin 7 — Phase 0 fixtures.
 *
 * Ten storage states, each built from an empty store by a pure function of
 * (id, now). They exist so every later phase can measure the same device twice:
 * the sentinel records what the fixture contains and a stable digest of the
 * exact bytes, so a migration that silently changes the shape of the store
 * fails a test instead of looking like a scheduling improvement.
 *
 * Rules this module keeps:
 *   - no wall clock and no randomness: the only input is `now`;
 *   - the real save path writes F1–F5, F7, F8 and F9, so a fixture cannot
 *     describe a layout the application would never produce;
 *   - transient keys are removed and volatile root fields are pinned to `now`,
 *     because a lease id or `updatedAt` must not change a digest;
 *   - `node:crypto` is used here and nowhere in the app: this file is imported
 *     by tests only and is never part of the bundle.
 *
 * F0–F9 are deliberately a superset of the UI fixtures in `tests/ui/fixtures.ts`:
 * those seed the v3 collection repository, these seed the v4 learning state.
 */

import { createHash } from 'node:crypto';
import {
  ALL_LESSONS,
  ALL_WORDS,
  WORDS_PER_LESSON,
} from '../../services/engines/curriculum';
import { STORE_KEY_PREFIX } from '../../services/storage/storeKeys';
import type {
  ActiveSession,
  AppState,
  LessonProgress,
  MemoryState,
  PracticeMode,
  PracticeResult,
  Prefs,
  Rating,
  ReviewEvent,
  SessionResult,
  StudyEntry,
} from '../../services/engines/types';
import { stampModelName } from '../../services/memory/model/identity';
import { ledgerFromReviewRows } from '../../services/memory/model/convert';
import type { EngineRecord, ModelIdentity } from '../../services/memory/model/types';
import { fromV4Record, LEGACY_IDENTITY, type StoredV4Record } from '../../services/memory/model/legacyStore';
import { STORAGE_KEYS as K } from '../../data/storageKeys';
import type { Deck, DeckFolder, Flashcard, Settings } from '../../data/types';
import { buildEnglishDecks, ENGLISH_LEVELS } from '../../data/englishVocab/index';
import {
  V4_BACKUP_KEY,
  V4_ROOT_KEY,
  ensureV4Root,
  type StorageV3Snapshot,
} from '../../services/storage/migrate';
import {
  hydrateLearningState,
  resetLearningSaveBackoff,
  rootToken,
  saveLearningStateToStorage,
  type LearningStorage,
  type RootToken,
} from '../../services/storage/persistence';

const DAY = 86_400_000;
const HOUR = 3_600_000;

/** A fixed writer id, so a rebuilt fixture is byte-identical to the first. */
export const FIXTURE_WRITER = 'memory-engin-fixture';

export type FixtureId = 'F0' | 'F1' | 'F2' | 'F3' | 'F4' | 'F5' | 'F6' | 'F7' | 'F8' | 'F9';

export const FIXTURE_IDS: readonly FixtureId[] = [
  'F0',
  'F1',
  'F2',
  'F3',
  'F4',
  'F5',
  'F6',
  'F7',
  'F8',
  'F9',
];

export type StorageLayout = 'none' | 'monolith' | 'chunked';

export type FixtureCounts = {
  /** Words with a memory row. */
  words: number;
  reviews: number;
  lessons: number;
  practiceResults: number;
  studyLog: number;
  mistakes: number;
  bookmarks: number;
  /** Every key this fixture writes. */
  keys: number;
  /** `${STORE_KEY_PREFIX}:c:*` chunk keys. */
  chunkKeys: number;
  /** Bytes of the root value itself. */
  rootBytes: number;
  /** Bytes of every key plus every value. */
  totalBytes: number;
};

export type FixtureSentinel = {
  counts: FixtureCounts;
  layout: StorageLayout;
  /** SHA-256 over the canonical entries; the diff anchor for later phases. */
  digest: string;
  /** Root revision the fixture ends on, when it has a root. */
  revision: number | null;
  /** Index a reloaded session must resume at, for F5. */
  sessionIndex: number | null;
  /** One line per claim this fixture makes, asserted by its test. */
  notes: string[];
};

export type FixtureSpec = {
  id: FixtureId;
  label: string;
  /** Why this state exists, in one sentence. */
  description: string;
  entries: Record<string, string>;
  sentinel: FixtureSentinel;
  /** The learning state the fixture represents, for later phases to diff. */
  state: AppState | null;
  /**
   * The state that was handed to the save path. Hydrating the fixture must
   * reproduce exactly this, which is how F7 proves the chunk round-trip.
   */
  savedState: AppState | null;
};

export type StorageLike = {
  readonly length: number;
  key(index: number): string | null;
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
};

// ---- Deterministic builders -------------------------------------------------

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

export function emptyState(now: Date): AppState {
  return {
    version: 1,
    scenario: 'live',
    prefs: { ...DEFAULT_PREFS },
    memory: {},
    bookmarks: [],
    lessons: {},
    practice: [],
    session: null,
    simulatedOffline: false,
    studyLog: [],
    lastResult: null,
    createdAt: now.toISOString(),
  };
}

const STATES: readonly MemoryState[] = ['New', 'Learning', 'Review', 'Relearning'];

type MemoryOptions = {
  state?: MemoryState;
  stability?: number;
  difficulty?: number;
  dueInMs?: number;
  reps?: number;
  lapses?: number;
  learningSteps?: number;
  introducedDaysAgo?: number | null;
  lastRating?: Rating | null;
  exposures?: number;
  correct?: number;
  wrong?: number;
};

const FSRS7_IDENTITY: ModelIdentity = {
  engine: '7.0.0',
  model: 'FSRS-7',
  library: 'ts-fsrs@6.0.1',
  weights: 's:fixture',
  policy: 'pfixture',
};

function scheduleStateOf(state: MemoryState): 'learning' | 'review' | 'relearning' {
  return state === 'Learning' ? 'learning' : state === 'Review' ? 'review' : 'relearning';
}

/**
 * One word's record. Every field is derived from the index or the options, so
 * the same (index, now) always produces the same bytes.
 *
 * These fixtures model pre-5.1.0 libraries on purpose, so a record has a
 * schedule, no fast trace, and an FSRS-6 stamp. The four counters a 5.0.10 store
 * kept in the record are kept in `legacy`, exactly as a real old store would
 * give them back through `fromV4Record`.
 */
function memoryRecord(
  wordId: string,
  index: number,
  now: number,
  options: MemoryOptions = {}
): EngineRecord {
  const state = options.state ?? 'Review';
  const stability = options.stability ?? 4 + (index % 40);
  const due = options.dueInMs ?? (index % 9) * DAY - 2 * DAY;
  const introducedDaysAgo = options.introducedDaysAgo ?? 30 + (index % 120);
  const scheduled = state !== 'New';
  return {
    introducedAt:
      scheduled && introducedDaysAgo !== null
        ? new Date(now - introducedDaysAgo * DAY).toISOString()
        : null,
    lastReviewAt: scheduled ? new Date(now - (2 + (index % 6)) * DAY).toISOString() : null,
    dueAt: scheduled ? new Date(now + due).toISOString() : null,
    reps: options.reps ?? 3 + (index % 8),
    lapses: options.lapses ?? index % 3,
    state: scheduled ? scheduleStateOf(state) : null,
    stability: scheduled ? stability : null,
    stabilityFast: null,
    difficulty: scheduled ? (options.difficulty ?? 3 + (index % 7) / 2) : null,
    scheduledDays: scheduled ? Math.max(1, Math.round(stability)) : null,
    learningStep: scheduled ? (options.learningSteps ?? 0) : null,
    model: LEGACY_IDENTITY,
    legacy: {
      exposures: options.exposures ?? 4 + (index % 10),
      correct: options.correct ?? 4 + (index % 7),
      wrong: options.wrong ?? index % 3,
      lastRating: options.lastRating ?? (((index % 4) + 1) as Rating),
    },
  };
}

/**
 * The same card, as launch leaves it after the 5.1.0 upgrade.
 *
 * The fixtures model pre-5.1.0 libraries on purpose — activation and migration
 * tests need exactly that. Any test that rates one of their cards after launch
 * must pass the stamped record, because a card with a schedule and no FSRS-7
 * state is refused by the one boundary rather than converted (ADR 0002).
 */
export function asFsrs7Card(record: EngineRecord): EngineRecord {
  if (record.state === null || stampModelName(record.model) === 'FSRS-7') return record;
  return {
    ...record,
    stabilityFast: Math.max(0.1, (record.stability ?? 1) * 0.6),
    model: FSRS7_IDENTITY,
  };
}

/** A memory row whose state cycles through all four, for mixed-state fixtures. */
function mixedMemory(wordId: string, index: number, now: number): EngineRecord {
  const state = STATES[index % STATES.length];
  if (state === 'New') {
    // A New row means "known to the app, never answered": no schedule yet.
    return memoryRecord(wordId, index, now, {
      state: 'New',
      stability: 0,
      difficulty: 0,
      reps: 0,
      lapses: 0,
      introducedDaysAgo: null,
      lastRating: null,
    });
  }
  return memoryRecord(wordId, index, now, {
    state,
    stability: state === 'Learning' ? 0.5 + (index % 3) / 10 : 4 + (index % 40),
    dueInMs: state === 'Learning' ? -HOUR : (index % 9) * DAY - 2 * DAY,
    learningSteps: state === 'Learning' || state === 'Relearning' ? 1 : 0,
  });
}

function reviewEvent(
  index: number,
  wordId: string,
  at: number,
  rating: Rating,
  source: 'lesson' | 'review' = 'review'
): ReviewEvent {
  return {
    id: `review-${index}`,
    wordId,
    at: new Date(at).toISOString(),
    rating,
    correct: rating >= 3,
    source,
  };
}

function lessonRecord(wordIds: string[], startedAt: number, completedAt: number): LessonProgress {
  return {
    lessonId: '',
    startedAt: new Date(startedAt).toISOString(),
    completedAt: new Date(completedAt).toISOString(),
    introduced: wordIds,
  };
}

function practiceResult(index: number, mode: PracticeMode, at: number): PracticeResult {
  return {
    id: `practice-${index}`,
    mode,
    at: new Date(at).toISOString(),
    total: 12,
    correct: 8 + (index % 5),
    durationMs: 90_000 + (index % 7) * 1_000,
  };
}

function studyEntry(at: number, kind: StudyEntry['kind'], items: number): StudyEntry {
  return { at: new Date(at).toISOString(), kind, ms: 240_000, items };
}

function sessionResult(total: number, correct: number, finishedAt: number): SessionResult {
  return {
    kind: 'review',
    label: 'Review',
    total,
    correct,
    durationMs: 180_000,
    newWords: 0,
    words: [],
    finishedAt: new Date(finishedAt).toISOString(),
  };
}

/**
 * One record from the fields a test wants to state, in the flat 5.0.10 names.
 *
 * The tests below describe a stored word as `due`, `state`, `stability`, … —
 * the names a pre-5.1.0 store used. This turns exactly that into the one stored
 * record, through `fromV4Record`, so a test never hand-builds a schedule.
 */
export function recordOf(
  input: Partial<StoredV4Record> & { wordId: string }
): EngineRecord {
  return fromV4Record(input.wordId, {
    due: input.due ?? '2026-12-06T12:00:00.000Z',
    stability: input.stability ?? 0,
    difficulty: input.difficulty ?? 0,
    elapsedDays: input.elapsedDays ?? 0,
    scheduledDays: input.scheduledDays ?? 0,
    reps: input.reps ?? 0,
    lapses: input.lapses ?? 0,
    state: input.state ?? 'New',
    lastReview: input.lastReview ?? null,
    learningSteps: input.learningSteps ?? 0,
    exposures: input.exposures,
    correct: input.correct,
    wrong: input.wrong,
    introducedAt: input.introducedAt ?? null,
    lastRating: input.lastRating,
    stabilityFast: input.stabilityFast,
    model: input.model,
  });
}

// ---- Storage double ---------------------------------------------------------

type FailPolicy = {
  /** Throw a quota error once this many values have been written. */
  quotaAfterWrites?: number;
  /** Only fail values whose key starts with this prefix. */
  failPrefix?: string;
};

/**
 * An in-memory LearningStorage with an optional quota wall. It is
 * promise-based because that is the interface the real save path uses, and it
 * keeps the raw map so a fixture can serialise exactly what was stored.
 */
export class FixtureStorage implements LearningStorage {
  readonly map = new Map<string, string>();
  writes = 0;
  private policy: FailPolicy;

  constructor(policy: FailPolicy = {}) {
    this.policy = policy;
  }

  async getItem(key: string): Promise<string | null> {
    return this.map.get(key) ?? null;
  }

  /** Arm the quota wall after a fixture's first committed save. */
  armQuota(afterWrites: number, failPrefix?: string): void {
    this.policy = { quotaAfterWrites: this.writes + afterWrites, failPrefix };
  }

  async setItem(key: string, value: string): Promise<void> {
    if (this.policy.quotaAfterWrites !== undefined) {
      if (this.writes >= this.policy.quotaAfterWrites) {
        const prefix = this.policy.failPrefix;
        if (!prefix || key.startsWith(prefix)) {
          this.writes += 1;
          throw new DOMException('The quota has been exceeded.', 'QuotaExceededError');
        }
      }
    }
    this.writes += 1;
    this.map.set(key, value);
  }

  async removeItem(key: string): Promise<void> {
    this.map.delete(key);
  }

  async getAllKeys(): Promise<readonly string[]> {
    return [...this.map.keys()];
  }

  async multiRemove(keys: readonly string[]): Promise<void> {
    for (const key of keys) this.map.delete(key);
  }
}

// ---- Saving and normalising -------------------------------------------------

function isTransientKey(key: string): boolean {
  // Leases are locks, not content: they expire and are deleted after a commit.
  return key.startsWith(`${STORE_KEY_PREFIX}:lease:`) || key === `${STORE_KEY_PREFIX}:root:tmp`;
}

/**
 * Pin the volatile root fields to the fixture clock.
 *
 * `migratedAt`, `updatedAt` and `writerId` are honest runtime facts, but they
 * are wall-clock facts: leaving them in would make two builds of the same
 * fixture differ. Everything that describes the learner stays untouched.
 */
function normaliseRoot(root: Record<string, unknown>, now: Date): void {
  root.migratedAt = now.toISOString();
  root.updatedAt = now.toISOString();
  root.writerId = FIXTURE_WRITER;
  const progress = root.progress as
    | {
        version?: number;
        memory?: { keys?: string[] };
        reviews?: { keys?: string[] };
        ledger?: { keys?: string[] };
        id?: string;
      }
    | undefined;
  // The chunk descriptor's id is minted from the clock and randomness at save
  // time; nothing reads it through the keys it names. Pinning it to the chunk
  // set keeps the fixture reproducible without changing the layout.
  if (progress && progress.version === 2) {
    progress.id = `fixture-${createHash('sha256')
      .update(
        [
          ...(progress.memory?.keys ?? []),
          ...(progress.reviews?.keys ?? []),
          ...(progress.ledger?.keys ?? []),
        ].join('\u0000')
      )
      .digest('hex')
      .slice(0, 12)}`;
  }
}

function normaliseEntries(storage: FixtureStorage, now: Date): Record<string, string> {
  for (const key of [...storage.map.keys()]) {
    if (isTransientKey(key)) storage.map.delete(key);
  }
  const raw = storage.map.get(V4_ROOT_KEY);
  if (raw !== undefined) {
    try {
      const parsed = JSON.parse(raw) as Record<string, unknown>;
      normaliseRoot(parsed, now);
      storage.map.set(V4_ROOT_KEY, JSON.stringify(parsed));
    } catch {
      // A fixture that stores a corrupt root keeps it exactly as written.
    }
  }
  return Object.fromEntries([...storage.map.entries()].sort(([a], [b]) => a.localeCompare(b)));
}

async function seedState(
  state: AppState,
  now: Date,
  options: { expected?: RootToken | number; storage?: FixtureStorage; writerId?: string } = {}
) {
  resetLearningSaveBackoff();
  const storage = options.storage ?? new FixtureStorage();
  const result = await saveLearningStateToStorage(state, storage, options.expected, {
    writerId: options.writerId ?? FIXTURE_WRITER,
  });
  return { storage, result, entries: normaliseEntries(storage, now) };
}

// ---- Counts, layout and digest ---------------------------------------------

function asRecord(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function asArray(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

function parse(raw: string | undefined): unknown {
  if (raw === undefined) return null;
  try {
    return JSON.parse(raw) as unknown;
  } catch {
    return null;
  }
}

/** Byte length of a string in UTF-8, which is what the quota counts. */
function byteLength(value: string): number {
  return Buffer.byteLength(value, 'utf8');
}

export function layoutFromEntries(entries: Record<string, string>): StorageLayout {
  const root = asRecord(parse(entries[V4_ROOT_KEY]));
  if (Object.keys(root).length === 0) return 'none';
  return root.progress ? 'chunked' : 'monolith';
}

/**
 * Counts read straight from the stored bytes, without hydrating.
 *
 * A chunked root carries its own record counts in the descriptor, and those
 * counts are what a later phase diffs. F7 additionally proves the descriptor
 * agrees with the hydrated state, so this shortcut is checked where it matters.
 */
export function countsFromEntries(entries: Record<string, string>): FixtureCounts {
  const keys = Object.keys(entries);
  const rootRaw = entries[V4_ROOT_KEY];
  const root = asRecord(parse(rootRaw));
  const progress = asRecord(root.progress);
  const learning = asRecord(root.learning);

  // History rows: the ledger part is where they live now (WP-08). The review
  // part is read too, so a fixture written before the conversion still counts.
  let words = Object.keys(asRecord(learning.memory)).length;
  let reviews = asArray((learning.reviews ?? learning.ledger ?? [])).length;
  if (progress.memory) {
    words = Number(asRecord(progress.memory).count ?? 0);
    reviews =
      Number(asRecord(progress.reviews).count ?? 0) || Number(asRecord(progress.ledger).count ?? 0);
  }

  // The cold collections live in their own part once the store is saved under
  // Phase 7; before that they are in the root's shell. Read whichever is there,
  // so the count is the store's, not a layout's.
  const records = asRecord(progress.records);
  const coldCount = (field: string, fallback: number): number =>
    records[field] ? Number(asRecord(records[field]).count ?? 0) : fallback;

  return {
    words,
    reviews,
    lessons: coldCount('lessons', Object.keys(asRecord(learning.lessons)).length),
    practiceResults: coldCount('practice', asArray(learning.practice).length),
    studyLog: coldCount('studyLog', asArray(learning.studyLog).length),
    mistakes: coldCount('mistakes', asArray((learning.mistakes ?? [])).length),
    bookmarks: coldCount('bookmarks', asArray(learning.bookmarks).length),
    keys: keys.length,
    chunkKeys: keys.filter((key) => key.startsWith(`${STORE_KEY_PREFIX}:c:`)).length,
    rootBytes: rootRaw === undefined ? 0 : byteLength(rootRaw),
    totalBytes: keys.reduce((sum, key) => sum + byteLength(key) + byteLength(entries[key]), 0),
  };
}

/** Recursively sort object keys so a digest never depends on insertion order. */
function canonical(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonical);
  if (value !== null && typeof value === 'object') {
    const record = value as Record<string, unknown>;
    const out: Record<string, unknown> = {};
    for (const key of Object.keys(record).sort()) out[key] = canonical(record[key]);
    return out;
  }
  return value;
}

/**
 * A digest of the durable fixture, not of its punctuation.
 *
 * Values that parse as JSON are canonicalised; roots additionally drop the
 * volatile fields `normaliseRoot` pins, so the digest describes the learner's
 * data and the storage layout, and nothing that would differ between two
 * machines running the same phase.
 */
export function digestEntries(entries: Record<string, string>): string {
  const hash = createHash('sha256');
  for (const key of Object.keys(entries).sort()) {
    const raw = entries[key];
    const parsed = parse(raw);
    let value: unknown = parsed;
    if (parsed !== null && typeof parsed === 'object') {
      if (key === V4_ROOT_KEY) {
        const root = { ...(parsed as Record<string, unknown>) };
        delete root.migratedAt;
        delete root.updatedAt;
        delete root.writerId;
        value = root;
      }
      value = canonical(value);
    } else {
      value = raw;
    }
    hash.update(key);
    hash.update('\u0000');
    hash.update(typeof value === 'string' ? value : JSON.stringify(value));
    hash.update('\u0001');
  }
  return hash.digest('hex');
}

function rootRevisionOf(entries: Record<string, string>): number | null {
  const root = asRecord(parse(entries[V4_ROOT_KEY]));
  return typeof root.revision === 'number' ? root.revision : null;
}

function sentinelFor(
  entries: Record<string, string>,
  options: {
    sessionIndex?: number | null;
    notes: string[];
  }
): FixtureSentinel {
  return {
    counts: countsFromEntries(entries),
    layout: layoutFromEntries(entries),
    digest: digestEntries(entries),
    revision: rootRevisionOf(entries),
    sessionIndex: options.sessionIndex ?? null,
    notes: options.notes,
  };
}

// ---- Fixture states ---------------------------------------------------------

/** F1: the first completed lesson, plus the reviews it produced. */
function beginnerState(now: number): AppState {
  const words = ALL_WORDS.slice(0, WORDS_PER_LESSON);
  const memory: Record<string, EngineRecord> = {};
  const reviews: ReviewEvent[] = [];
  words.forEach((word, index) => {
    memory[word.id] = memoryRecord(word.id, index, now, {
      state: index < 8 ? 'Review' : 'Learning',
      stability: index < 8 ? 3 + index / 2 : 0.6,
      dueInMs: index < 8 ? (index % 3) * DAY : HOUR,
      reps: index < 8 ? 3 : 2,
      lapses: 0,
      learningSteps: index < 8 ? 0 : 1,
      introducedDaysAgo: 1,
    });
    reviews.push(reviewEvent(index, word.id, now - DAY + index * 60_000, 3));
  });
  const lesson: LessonProgress = {
    ...lessonRecord(
      words.map((word) => word.id),
      now - DAY,
      now - DAY + 12 * 60_000
    ),
    lessonId: ALL_LESSONS[0].id,
  };
  return {
    ...emptyState(new Date(now)),
    prefs: { ...DEFAULT_PREFS, dailyReviewLimit: 40 },
    memory,
    ...ledgerFromReviewRows(reviews),
    lessons: { [lesson.lessonId]: lesson },
    studyLog: [studyEntry(now - DAY + 12 * 60_000, 'lesson', WORDS_PER_LESSON)],
    lastResult: {
      kind: 'lesson',
      label: 'Lesson 1',
      lessonId: ALL_LESSONS[0].id,
      total: WORDS_PER_LESSON,
      correct: 10,
      durationMs: 12 * 60_000,
      newWords: WORDS_PER_LESSON,
      words: words.map((word, index) => ({ wordId: word.id, correct: index !== 3 })),
      finishedAt: new Date(now - DAY + 12 * 60_000).toISOString(),
    },
    session: {
      ...finishedSession(now - DAY + 12 * 60_000, words.map((word) => word.id)),
      lessonId: ALL_LESSONS[0].id,
    },
  };
}

function finishedSession(finishedAt: number, wordIds: string[]): ActiveSession {
  return {
    id: 'session-fixture',
    kind: 'lesson',
    label: 'Lesson 1',
    steps: wordIds.map((wordId) => ({ kind: 'rate' as const, wordId })),
    index: wordIds.length,
    answers: wordIds.map((wordId, index) => ({
      wordId,
      stepIndex: index,
      correct: index !== 3,
      chosen: 'fixture',
      expected: 'fixture',
      at: new Date(finishedAt).toISOString(),
    })),
    total: wordIds.length,
    startedAt: new Date(finishedAt - 12 * 60_000).toISOString(),
    revealed: false,
    feedback: null,
    done: wordIds.length,
    finished: true,
    undo: [],
  };
}

/** F2: a learner with months of history across all five levels. */
function experiencedState(now: number): AppState {
  const count = 600;
  const words = ALL_WORDS.slice(0, count);
  const memory: Record<string, EngineRecord> = {};
  words.forEach((word, index) => {
    memory[word.id] = mixedMemory(word.id, index, now);
  });

  const reviews: ReviewEvent[] = [];
  for (let index = 0; index < 2_400; index += 1) {
    reviews.push(
      reviewEvent(
        index,
        words[index % words.length].id,
        now - (index % 120) * DAY - (index % 17) * HOUR,
        ((index % 4) + 1) as Rating,
        index % 9 === 0 ? 'lesson' : 'review'
      )
    );
  }

  const lessons: Record<string, LessonProgress> = {};
  for (let index = 0; index < 40; index += 1) {
    const lesson = ALL_LESSONS[index];
    lessons[lesson.id] = {
      ...lessonRecord(
        lesson.wordIds,
        now - (index + 2) * DAY,
        now - (index + 2) * DAY + 11 * 60_000
      ),
      lessonId: lesson.id,
    };
  }

  const practice = Array.from({ length: 24 }, (_, index) =>
    practiceResult(index, (['quick', 'spelling', 'matching', 'mixed'] as PracticeMode[])[index % 4], now - (index % 20) * DAY)
  );

  const mistakes = Array.from({ length: 18 }, (_, index) => ({
    id: `mistake-${index}`,
    wordId: words[(index * 7) % words.length].id,
    at: new Date(now - (index % 30) * DAY).toISOString(),
    exercise: 'quick',
    chosen: 'fixture',
    expected: 'fixture',
  }));

  const newByDay: Record<string, number> = {};
  for (let day = 0; day < 120; day += 1) {
    newByDay[new Date(now - (day + 1) * DAY).toISOString().slice(0, 10)] = 5;
  }

  return {
    ...emptyState(new Date(now)),
    prefs: { ...DEFAULT_PREFS, level: 'B1', dailyNewGoal: 15 },
    memory,
    ...ledgerFromReviewRows(reviews),
    bookmarks: words.slice(0, 12).map((word) => word.id),
    lessons,
    practice,
    studyLog: Array.from({ length: 120 }, (_, index) =>
      studyEntry(now - (120 - index) * DAY + 18 * HOUR, 'review', 20)
    ),
    lastResult: sessionResult(20, 17, now - DAY),
  };
}

/** F3: the whole 6,080-word curriculum introduced and every lesson completed. */
function fullCurriculumState(now: number): AppState {
  const memory: Record<string, EngineRecord> = {};
  ALL_WORDS.forEach((word, index) => {
    memory[word.id] = memoryRecord(word.id, index, now, {
      state: STATES[index % STATES.length] === 'New' ? 'Learning' : STATES[index % STATES.length],
      stability: 2 + (index % 60),
      dueInMs: (index % 14) * DAY - 3 * DAY,
      reps: 2 + (index % 9),
      introducedDaysAgo: 10 + (index % 200),
    });
  });

  const reviews: ReviewEvent[] = ALL_WORDS.map((word, index) =>
    reviewEvent(index, word.id, now - (index % 200) * DAY - (index % 13) * HOUR, ((index % 4) + 1) as Rating)
  );

  const lessons: Record<string, LessonProgress> = {};
  for (const [index, lesson] of ALL_LESSONS.entries()) {
    lessons[lesson.id] = {
      ...lessonRecord(
        lesson.wordIds,
        now - (index + 3) * DAY,
        now - (index + 3) * DAY + 10 * 60_000
      ),
      lessonId: lesson.id,
    };
  }

  return {
    ...emptyState(new Date(now)),
    prefs: { ...DEFAULT_PREFS, level: 'C1', dailyNewGoal: 30 },
    memory,
    ...ledgerFromReviewRows(reviews),
    lessons,
    bookmarks: ALL_WORDS.slice(0, 40).map((word) => word.id),
    studyLog: Array.from({ length: 200 }, (_, index) =>
      studyEntry(now - (200 - index) * DAY + 19 * HOUR, 'review', 30)
    ),
    lastResult: sessionResult(30, 27, now - DAY),
  };
}

/**
 * F4: the worst case the phase brief names — a full curriculum plus five years
 * of daily reviews, the study log and practice history those years imply.
 */
function longHistoryState(now: number): AppState {
  const base = fullCurriculumState(now);
  const reviews: ReviewEvent[] = [];
  const days = 5 * 365;
  let counter = 0;
  // 1,825 days at 10 reviews is 18,250 ledger rows: the number the batch 7
  // report measured, kept identical so the two documents can be compared.
  for (let day = days; day >= 1; day -= 1) {
    const at = now - day * DAY;
    for (let n = 0; n < 10; n += 1) {
      reviews.push(
        reviewEvent(counter, ALL_WORDS[counter % ALL_WORDS.length].id, at + n * 60_000, 3)
      );
      counter += 1;
    }
  }

  return {
    ...base,
    ...ledgerFromReviewRows(reviews),
    studyLog: Array.from({ length: days }, (_, index) =>
      studyEntry(now - (days - index) * DAY + 18 * HOUR, 'review', 10)
    ),
    practice: Array.from({ length: 2_000 }, (_, index) =>
      practiceResult(index, 'quick', now - (index % days) * DAY)
    ),
  };
}

/** F5: a review session stopped mid-card, exactly as a reload resumes it. */
function interruptedSessionState(now: number): AppState {
  const words = ALL_WORDS.slice(0, 12);
  const memory: Record<string, EngineRecord> = {};
  words.forEach((word, index) => {
    memory[word.id] = memoryRecord(word.id, index, now, {
      state: 'Review',
      stability: 2 + index,
      dueInMs: -HOUR,
      reps: 3,
      introducedDaysAgo: 20,
    });
  });

  const answersSoFar = words.slice(0, 3).map((word, index) => ({
    wordId: word.id,
    stepIndex: index,
    correct: index !== 1,
    chosen: 'fixture',
    expected: 'fixture',
    at: new Date(now - (3 - index) * 60_000).toISOString(),
  }));
  const before = memoryRecord(words[3].id, 3, now, { state: 'Review', dueInMs: -HOUR * 2, reps: 3 });
  const session: ActiveSession = {
    id: 'session-interrupted',
    kind: 'review',
    label: 'Review',
    steps: words.map((word) => ({ kind: 'rate' as const, wordId: word.id })),
    index: 3,
    answers: answersSoFar,
    total: words.length,
    startedAt: new Date(now - 6 * 60_000).toISOString(),
    activeMs: 4 * 60_000,
    activeSince: new Date(now - 2 * 60_000).toISOString(),
    revealed: false,
    feedback: null,
    done: 3,
    finished: false,
    undo: [
      {
        wordId: words[2].id,
        before,
        after: memory[words[2].id],
        key: 'session-interrupted:2:' + words[2].id,
        reviewId: 'review-interrupted-2',
      },
    ],
  };

  return {
    ...emptyState(new Date(now)),
    prefs: { ...DEFAULT_PREFS, dailyReviewLimit: 40 },
    memory,
    ...ledgerFromReviewRows([
      reviewEvent(0, words[0].id, now - 5 * 60_000, 3),
      reviewEvent(1, words[1].id, now - 4 * 60_000, 1),
      reviewEvent(2, words[2].id, now - 3 * 60_000, 4),
    ]),
    session,
  };
}

/** F6: a v3 install, ready for the real migration to read. */
function v3Snapshot(now: number): { snapshot: StorageV3Snapshot; entries: Record<string, string> } {
  const decks: Deck[] = buildEnglishDecks(now).slice(0, 2);
  const cardsByDeck: Record<string, Flashcard[]> = {};
  for (const deck of decks) cardsByDeck[deck.id] = [];

  // Twenty answered cards and ten untouched ones: enough for the migration to
  // have to decide, per card, whether a memory row belongs in the state.
  ALL_WORDS.slice(0, 30).forEach((word, index) => {
    const level = ENGLISH_LEVELS[index % decks.length];
    const cards = cardsByDeck[level.deckId];
    if (cards.length >= 15) return;
    const answered = index < 20;
    cards.push({
      id: word.id,
      deckId: level.deckId,
      front: { text: word.en, direction: 'ltr' },
      back: { text: word.fa, direction: 'rtl' },
      createdAt: now - 40 * DAY + index * 1_000,
      marked: index % 9 === 0,
      fsrs: answered
        ? {
            due: new Date(now + (index % 5) * DAY).toISOString(),
            stability: 3 + index,
            difficulty: 4 + (index % 4),
            elapsed_days: 2,
            scheduled_days: 3 + index,
            reps: 2 + (index % 4),
            lapses: index % 2,
            state: index % 3 === 0 ? 'Learning' : 'Review',
            last_review: new Date(now - 3 * DAY).toISOString(),
            learning_steps: 0,
          }
        : {
            due: new Date(now).toISOString(),
            stability: 0,
            difficulty: 0,
            elapsed_days: 0,
            scheduled_days: 0,
            reps: 0,
            lapses: 0,
            state: 'New',
            last_review: null,
            learning_steps: 0,
          },
    });
  });

  const folders: DeckFolder[] = [
    { id: 'folder-en', name: 'English', createdAt: now - 60 * DAY, icon: 'translate' },
  ];
  const reviewLog = ALL_WORDS.slice(0, 20).flatMap((word, index) =>
    Array.from({ length: 1 + (index % 3) }, (_, n) => ({
      cardId: word.id,
      deckId: ENGLISH_LEVELS[index % decks.length].deckId,
      rating: (((index + n) % 4) + 1) as Rating,
      reviewedAt: now - (index + n + 1) * DAY,
      elapsedMs: 3_000 + index * 10,
      stateBefore: 'Learning' as const,
    }))
  );
  const settings: Settings = {
    ttsEnabled: true,
    ttsReadWholeCard: false,
    ttsAutoPlay: false,
    ttsFrontVoiceLang: 'en-US',
    ttsBackVoiceLang: 'fa-IR',
    offlineCacheEnabled: false,
    pwaInstalled: false,
    soundEnabled: true,
    hapticsEnabled: true,
  };

  const snapshot: StorageV3Snapshot = {
    decks,
    folders,
    cardsByDeck,
    reviewLog,
    streakSkips: [],
    settings,
    gameRecords: {},
    starterPacks: null,
    initialized: true,
  };

  const entries: Record<string, string> = {
    [K.decks]: JSON.stringify(decks),
    [K.folders]: JSON.stringify(folders),
    [K.allCards]: JSON.stringify(cardsByDeck),
    [K.reviewLog]: JSON.stringify(reviewLog),
    [K.settings]: JSON.stringify(settings),
    [K.streakSkips]: JSON.stringify([]),
    [K.gameRecords]: JSON.stringify({}),
    [K.initialized]: '1',
  };
  return { snapshot, entries };
}

// ---- Build ------------------------------------------------------------------

/**
 * Build one fixture from an empty store.
 *
 * F1–F5, F7 and F9 go through `saveLearningStateToStorage`, so their layouts are
 * the ones the application really writes; F6 goes through `ensureV4Root`; F8
 * proves the failure path leaves the previous root live; F0 writes nothing.
 */
export async function buildFixture(id: FixtureId, now: Date): Promise<FixtureSpec> {
  const at = now.getTime();
  switch (id) {
    case 'F0': {
      const entries: Record<string, string> = {};
      return {
        id,
        label: 'Fresh learner',
        description: 'An empty store: no root, no memory, nothing to migrate.',
        entries,
        sentinel: sentinelFor(entries, {
          notes: ['empty store', 'no root', 'no keys'],
        }),
        state: emptyState(now),
        savedState: null,
      };
    }

    case 'F1': {
      const state = beginnerState(at);
      const saved = await seedState(state, now);
      if (!saved.result.ok) throw new Error(`F1 save failed: ${saved.result.error.message}`);
      return {
        id,
        label: 'Beginner',
        description: 'One completed 12-word lesson and the reviews it produced.',
        entries: saved.entries,
        sentinel: sentinelFor(saved.entries, {
          notes: [
            'monolith root',
            '12 introduced words',
            'one completed lesson',
            'a finished session and its result',
          ],
        }),
        state,
        savedState: state,
      };
    }

    case 'F2': {
      const state = experiencedState(at);
      const saved = await seedState(state, now);
      if (!saved.result.ok) throw new Error(`F2 save failed: ${saved.result.error.message}`);
      return {
        id,
        label: 'Experienced learner',
        description: '600 words across five levels, mixed FSRS states, 2,400 reviews over 120 days.',
        entries: saved.entries,
        sentinel: sentinelFor(saved.entries, {
          notes: [
            'chunked root: 600 records no longer fit one monolith',
            'all four memory states present',
            '40 completed lessons',
            '24 practice results and 18 mistakes',
          ],
        }),
        state,
        savedState: state,
      };
    }

    case 'F3': {
      const state = fullCurriculumState(at);
      const saved = await seedState(state, now);
      if (!saved.result.ok) throw new Error(`F3 save failed: ${saved.result.error.message}`);
      return {
        id,
        label: 'Full curriculum',
        description: 'All 6,080 words introduced and every lesson in the course completed.',
        entries: saved.entries,
        sentinel: sentinelFor(saved.entries, {
          notes: ['chunked root', '6,080 words', '508 lessons', 'one review per word'],
        }),
        state,
        savedState: state,
      };
    }

    case 'F4': {
      const state = longHistoryState(at);
      const saved = await seedState(state, now);
      if (!saved.result.ok) throw new Error(`F4 save failed: ${saved.result.error.message}`);
      return {
        id,
        label: 'Long review history',
        description:
          'A full curriculum plus five years of daily reviews, 1,825 study-log entries and 2,000 practice results.',
        entries: saved.entries,
        sentinel: sentinelFor(saved.entries, {
          notes: [
            'chunked root',
            '18,250 reviews over 1,825 days',
            '1,825 study-log entries',
            '2,000 practice results',
          ],
        }),
        state,
        savedState: state,
      };
    }

    case 'F5': {
      const state = interruptedSessionState(at);
      const saved = await seedState(state, now);
      if (!saved.result.ok) throw new Error(`F5 save failed: ${saved.result.error.message}`);
      return {
        id,
        label: 'Interrupted session',
        description: 'A review session persisted at step 3 of 12, with its answers and one undo entry.',
        entries: saved.entries,
        sentinel: sentinelFor(saved.entries, {
          sessionIndex: state.session?.index ?? null,
          notes: [
            'monolith root',
            'session resumes at index 3 of 12',
            'three answers already recorded',
            'one undo entry with its pre-review memory',
          ],
        }),
        state,
        savedState: state,
      };
    }

    case 'F6': {
      const { snapshot, entries: v3Entries } = v3Snapshot(at);
      const storage = new FixtureStorage();
      for (const [key, value] of Object.entries(v3Entries)) storage.map.set(key, value);
      resetLearningSaveBackoff();
      const migrated = await ensureV4Root({
        storage,
        readSnapshot: async () => snapshot,
        now,
      });
      if (migrated.status !== 'migrated') {
        throw new Error(`F6 migration failed: ${migrated.status === 'failed' ? migrated.reason : migrated.status}`);
      }
      const entries = normaliseEntries(storage, now);
      const root = JSON.parse(entries[V4_ROOT_KEY]) as Record<string, unknown>;
      const learning = root.learning as AppState;
      return {
        id,
        label: 'v3-migrated store',
        description: 'A v3 collection install migrated through the real ensureV4Root path.',
        entries,
        sentinel: sentinelFor(entries, {
          notes: [
            'monolith root written by the migration',
            'v3 backup preserved',
            'answered cards became memory rows',
            'untouched cards stay out of memory',
          ],
        }),
        state: learning,
        savedState: learning,
      };
    }

    case 'F7': {
      const state = experiencedState(at);
      // Grow the history until the save path itself chooses chunks; the fixture
      // must not hand-write a layout the application would not produce.
      Object.assign(
        state,
        ledgerFromReviewRows(
          Array.from({ length: 3_000 }, (_, index) =>
            reviewEvent(index, ALL_WORDS[index % 600].id, at - (index % 120) * DAY, 3)
          )
        )
      );
      const saved = await seedState(state, now);
      if (!saved.result.ok) throw new Error(`F7 save failed: ${saved.result.error.message}`);
      if (saved.result.mode !== 'chunked') {
        throw new Error(`F7 expected the chunked path, got ${saved.result.mode}`);
      }
      const root = JSON.parse(saved.entries[V4_ROOT_KEY]) as never;
      const hydrated = await hydrateLearningState(root, saved.storage);
      return {
        id,
        label: 'Existing v4 store',
        description: 'A content-addressed chunked v4 root, hydrated back to the state it saved.',
        entries: saved.entries,
        sentinel: sentinelFor(saved.entries, {
          notes: ['chunked root', 'content-addressed chunk keys', 'hydration equals the saved state'],
        }),
        state: hydrated,
        savedState: state,
      };
    }

    case 'F8': {
      // First commit succeeds, so there is a previous root for the failure to
      // leave alone; the second save runs into a quota wall on chunk writes.
      const base = experiencedState(at);
      const quotaStorage = new FixtureStorage();
      const first = await seedState(base, now, { storage: quotaStorage });
      if (!first.result.ok) throw new Error(`F8 seed save failed: ${first.result.error.message}`);
      // From here on every new chunk write is refused: the next save has to
      // fail without touching the root that already committed.
      quotaStorage.armQuota(0, `${STORE_KEY_PREFIX}:c:`);

      const bigger = fullCurriculumState(at);
      Object.assign(
        bigger,
        ledgerFromReviewRows(
          Array.from({ length: 1_200 }, (_, index) =>
            reviewEvent(index, ALL_WORDS[index % 1_000].id, at - (index % 90) * DAY, 3)
          )
        )
      );
      resetLearningSaveBackoff();
      const quota = await saveLearningStateToStorage(bigger, quotaStorage, undefined, {
        writerId: FIXTURE_WRITER,
        force: true,
      });
      if (quota.ok) throw new Error('F8 expected the quota save to fail');
      if (!quota.error.quotaExceeded) {
        throw new Error(`F8 expected a quota error, got ${quota.error.name}/${quota.error.stage}`);
      }
      const entries = normaliseEntries(first.storage, now);
      const root = JSON.parse(entries[V4_ROOT_KEY]) as never;
      const hydrated = await hydrateLearningState(root, first.storage);
      return {
        id,
        label: 'Quota failure',
        description:
          'A chunk write refused by the browser quota, after a committed root that must survive it.',
        entries,
        sentinel: sentinelFor(entries, {
          notes: [
            'the failed save reported a quota error',
            'the previous root is still the live root',
            'the previous root still hydrates to the first state',
          ],
        }),
        state: hydrated,
        // The quota save failed, so the honest expectation is the state that
        // did commit: the 600-word beginner-plus history, not the bigger one.
        savedState: base,
      };
    }

    case 'F9': {
      // Two writers: A commits twice, B saves against the token it read before
      // A's second commit, so B must lose without touching A's root.
      resetLearningSaveBackoff();
      const storage = new FixtureStorage();
      const tabA = 'tab-a';
      const tabB = 'tab-b';
      const stateA1 = beginnerState(at);
      const first = await saveLearningStateToStorage(stateA1, storage, undefined, { writerId: tabA });
      if (!first.ok) throw new Error(`F9 first save failed: ${first.error.message}`);

      const readByB = rootToken(JSON.parse(storage.map.get(V4_ROOT_KEY) as string) as never);

      const stateA2 = experiencedState(at);
      stateA2.ledger = (stateA2.ledger ?? []).slice(0, 300);
      stateA2.ledgerHead = stateA2.ledger.length;
      const second = await saveLearningStateToStorage(stateA2, storage, rootToken(
        JSON.parse(storage.map.get(V4_ROOT_KEY) as string) as never
      ), { writerId: tabA });
      if (!second.ok) throw new Error(`F9 second save failed: ${second.error.message}`);

      const stateB = experiencedState(at);
      stateB.ledger = (stateB.ledger ?? []).slice(0, 40);
      stateB.ledgerHead = stateB.ledger.length;
      const conflict = await saveLearningStateToStorage(stateB, storage, readByB, { writerId: tabB });
      if (conflict.ok) throw new Error('F9 expected a cross-tab conflict');
      if (!conflict.conflict) throw new Error('F9 expected the result to be a conflict, not a failure');

      const entries = normaliseEntries(storage, now);
      const root = JSON.parse(entries[V4_ROOT_KEY]) as never;
      const hydrated = await hydrateLearningState(root, storage);
      return {
        id,
        label: 'Cross-tab conflict',
        description:
          'Two tabs saving the same root: the stale writer is refused and the winning state stays live.',
        entries,
        sentinel: sentinelFor(entries, {
          notes: [
            'the stale save reported a conflict',
            "the winning tab's root is still the live root",
            'the winning state hydrates unchanged',
          ],
        }),
        state: hydrated,
        savedState: stateA2,
      };
    }
  }
}

// ---- Install ----------------------------------------------------------------

/**
 * Write a fixture into an empty store.
 *
 * Installation is deliberately dumb: it clears `memory:` keys, writes the
 * fixture's entries, and proves the stored bytes match the sentinel before a
 * measurement starts.
 */
export function installFixture(storage: StorageLike, spec: FixtureSpec): FixtureCounts {
  for (let index = storage.length - 1; index >= 0; index -= 1) {
    const key = storage.key(index);
    if (key && key.startsWith('memory:')) storage.removeItem(key);
  }
  for (const [key, value] of Object.entries(spec.entries)) storage.setItem(key, value);
  const counts = countsFromEntries(spec.entries);
  assertFixtureSentinel(counts, spec);
  return counts;
}

export function assertFixtureSentinel(actual: FixtureCounts, spec: FixtureSpec): void {
  const expected = spec.sentinel.counts;
  const keys = Object.keys(expected) as (keyof FixtureCounts)[];
  const mismatch = keys.filter((key) => actual[key] !== expected[key]);
  if (mismatch.length > 0) {
    const detail = mismatch.map(
      (key) => `${key} ${String(actual[key])} ≠ ${String(expected[key])}`
    );
    throw new Error(`fixture ${spec.id} sentinel mismatch: ${detail.join(', ')}`);
  }
  const storedDigest = digestEntries(spec.entries);
  if (storedDigest !== spec.sentinel.digest) {
    throw new Error(`fixture ${spec.id} digest changed: ${storedDigest} ≠ ${spec.sentinel.digest}`);
  }
}

/** Shipped decks the v3 fixture expects the migration to carry across. */
export const V3_FIXTURE_DECK_IDS: readonly string[] = buildEnglishDecks(0)
  .slice(0, 2)
  .map((deck) => deck.id);
export { V4_ROOT_KEY, V4_BACKUP_KEY };
