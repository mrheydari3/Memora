/**
 * The deterministic library fixture.
 *
 * Every later 5.1.0 package needs the same thing: a library at the size the
 * product cares about (the whole bundled pack), built from the real word ids and
 * the real record shapes, with no clock of its own and no randomness. Two calls
 * with the same inputs produce byte-identical output, so a benchmark, a storage
 * test and a screen test can all speak about "the 6,080-word library" and mean
 * the same object.
 *
 * This replaces `data/devFixture.ts` (WP-05 deletes it). The builder is written
 * against the *facts* an answer produces — a word, a time, a rating — so the
 * assembly can follow the storage schema through WP-05 and WP-07 without the
 * generator changing.
 */

import { ALL_WORDS } from '../../services/engines/curriculum';
import type { AppState, Memory, ReviewEvent } from '../../services/engines/types';

/** A fixed clock: 12:00 UTC, so a test in any timezone sees the same local day shape. */
export const LIBRARY_NOW = new Date('2026-12-13T12:00:00.000Z');
const DAY = 86_400_000;

/** How many words the bundled pack holds. Read from the pack, never guessed. */
export const LIBRARY_SIZE = ALL_WORDS.length;

export type LibraryAnswer = {
  readonly wordId: string;
  readonly at: string;
  readonly rating: 1 | 2 | 3 | 4;
  readonly source: 'lesson' | 'review';
  readonly correct: boolean;
};

export type LibraryRecord = { readonly wordId: string; readonly memory: Memory };

export type Library = {
  readonly now: Date;
  readonly words: string[];
  readonly answers: LibraryAnswer[];
  readonly records: LibraryRecord[];
};

/**
 * One memory record, deterministic in `index`.
 *
 * The mix is deliberate: about a quarter of the introduced words are due, a
 * tenth are overdue, some are in learning, a few have lapsed twice. A fixture
 * where everything is "Review, due tomorrow" makes every ranking test pass by
 * accident.
 */
export function memoryFor(index: number, now: Date, overrides: Partial<Memory> = {}): Memory {
  const introduced = now.getTime() - ((index * 37) % 900) * DAY;
  const offsetDays = ((index % 41) - 10) * 0.75;
  const state = (['Review', 'Review', 'Learning', 'Review', 'Relearning'] as const)[index % 5];
  return {
    due: new Date(now.getTime() + offsetDays * DAY).toISOString(),
    stability: 4.2 + (index % 300) / 10,
    difficulty: 4 + (index % 60) / 10,
    elapsedDays: 1 + (index % 30),
    scheduledDays: 1 + (index % 120),
    reps: 3 + (index % 9),
    lapses: index % 3 === 0 ? 2 : index % 3 === 1 ? 0 : 1,
    state,
    lastReview: new Date(introduced).toISOString(),
    learningSteps: index % 2,
    exposures: 6 + (index % 11),
    correct: 4 + (index % 7),
    wrong: index % 4,
    introducedAt: new Date(introduced).toISOString(),
    lastRating: (1 + (index % 4)) as 1 | 2 | 3 | 4,
    // The shipped library is FSRS-7: every rated card carries the fast trace and
    // the model stamp, exactly as an answer writes them.
    stabilityFast: (4.2 + (index % 300) / 10) * 0.7,
    model: {
      engine: '7.0.0',
      model: 'FSRS-7',
      library: 'ts-fsrs@6.0.1',
      weights: 's:library',
      policy: 'plibrary',
    },
    ...overrides,
  };
}

export type BuildLibraryOptions = {
  /** How many words to introduce. Defaults to the whole pack. */
  words?: number;
  now?: Date;
  /** How many scheduled answers to record. Two per introduced word by default. */
  answers?: number;
};

/** Build the facts of a library: words, their records, and their answers. */
export function buildFacts(options: BuildLibraryOptions = {}): Library {
  const now = options.now ?? LIBRARY_NOW;
  const size = Math.max(1, Math.min(options.words ?? LIBRARY_SIZE, LIBRARY_SIZE));
  const ids = ALL_WORDS.slice(0, size).map((word) => word.id);
  const records = ids.map((wordId, index) => ({ wordId, memory: memoryFor(index, now) }));

  const target = options.answers ?? Math.min(ids.length * 2, 20_000);
  const answers: LibraryAnswer[] = [];
  for (let index = 0; index < target; index += 1) {
    const wordId = ids[index % ids.length];
    const daysAgo = Math.min(900, 1 + Math.floor(index / Math.max(1, ids.length / 40)));
    const rating = ((index % 7) === 0 ? 1 : (3 + (index % 2))) as 1 | 2 | 3 | 4;
    answers.push({
      wordId,
      at: new Date(now.getTime() - daysAgo * DAY).toISOString(),
      rating,
      source: index % 3 === 0 ? 'lesson' : 'review',
      correct: rating > 1,
    });
  }
  return { now, words: ids, answers, records };
}

/**
 * The same facts as the app's state, ready to hydrate a screen.
 *
 * The ledger and the review rows both describe `answers`, because the storage
 * layer holds both until WP-07 makes the ledger the only one.
 */
export function buildLibraryState(options: BuildLibraryOptions = {}): AppState {
  const facts = buildFacts(options);
  const memory: Record<string, Memory> = {};
  for (const record of facts.records) memory[record.wordId] = record.memory;

  const reviews: ReviewEvent[] = [];
  const ledger = [];
  for (const [index, answer] of facts.answers.entries()) {
    const id = `fixture-review-${index}`;
    reviews.push({
      id,
      wordId: answer.wordId,
      at: answer.at,
      rating: answer.rating,
      correct: answer.correct,
      source: answer.source,
      stateBefore: answer.source === 'lesson' ? 'New' : 'Review',
    });
    ledger.push({
      seq: index + 1,
      id,
      key: `fixture:${index}:${answer.wordId}`,
      wordId: answer.wordId,
      at: answer.at,
      kind: 'answer' as const,
      source: answer.source,
      rating: answer.rating,
      correct: answer.correct,
      exercise: answer.source === 'lesson' ? 'choice' : 'rate',
      stateBefore: answer.source === 'lesson' ? ('New' as const) : ('Review' as const),
    });
  }

  return {
    version: 1,
    scenario: 'fixture',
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
    mistakes: facts.answers
      .filter((answer) => !answer.correct)
      .slice(0, 500)
      .map((answer, index) => ({
        id: `fixture-mistake-${index}`,
        wordId: answer.wordId,
        at: answer.at,
        exercise: 'choice',
        chosen: 'wrong',
        expected: 'right',
      })),
    bookmarks: facts.words.slice(0, 12),
    lessons: {},
    practice: [],
    session: null,
    newByDay: {},
    simulatedOffline: false,
    studyLog: [],
    lastResult: null,
    createdAt: new Date(facts.now.getTime() - 900 * DAY).toISOString(),
    ledger,
    ledgerHead: ledger.length,
  };
}
