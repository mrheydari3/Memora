/**
 * Demo scenarios — isolated simulated progress.
 *
 * Every scenario is built from the same fixed curriculum with a seeded PRNG, so
 * switching between them is instant, repeatable, and never reads the learner's
 * previous state. None of this touches production storage: the prototype keeps
 * everything under `memora.v4.proto.*`.
 */

import { LEVELS } from './curriculum';
import { buildLessonSession } from './session';
import { makeRng } from './exercises';
import { addDays, localDateKey, startOfDay } from './format';
import { seededMemory } from './memory';
import type {
  AppState,
  LevelCode,
  Memory,
  MistakeEvent,
  PracticeResult,
  Prefs,
  ReviewEvent,
  VocabWord,
} from './types';

export const SCENARIOS = [
  { id: 'new', label: 'New learner', blurb: 'Level chosen, nothing introduced yet.' },
  { id: 'active', label: 'Active learner', blurb: 'Three weeks in, 12 words due today.' },
  { id: 'advanced', label: 'Advanced learner', blurb: 'C1, long streak, high mastery.' },
  { id: 'overdue', label: 'Overdue reviews', blurb: '38 due, 12 of them overdue.' },
  { id: 'goal-complete', label: 'Goal completed', blurb: 'Daily goal met, queue cleared.' },
  { id: 'difficult', label: 'Difficult vocabulary', blurb: 'A set of words that keep slipping.' },
  { id: 'empty-history', label: 'Empty history', blurb: 'Words introduced, no reviews recorded.' },
  { id: 'interrupted', label: 'Interrupted session', blurb: 'A lesson paused at step 7 of 24.' },
  { id: 'offline', label: 'Offline', blurb: 'Device offline, 14 words due from cache.' },
] as const;

export type ScenarioId = (typeof SCENARIOS)[number]['id'];

export const DEFAULT_PREFS: Prefs = {
  level: 'A1',
  dailyNewGoal: 10,
  dailyReviewLimit: 60,
  voice: 'en-US',
  speechRate: 0.9,
  autoPronounce: false,
  sound: true,
  haptics: true,
  reducedMotion: false,
  offlineCache: true,
  onboardingComplete: true,
};

function levelWords(code: LevelCode): VocabWord[] {
  return LEVELS.find((level) => level.code === code)?.words ?? [];
}

/** Deterministic review history, newest last, covering `days` back from today. */
function buildHistory(options: {
  words: VocabWord[];
  days: number;
  streakDays: number;
  perDay: number;
  accuracy: number;
  seed: number;
  now: Date;
}): ReviewEvent[] {
  const { words, days, streakDays, perDay, accuracy, seed, now } = options;
  const rng = makeRng(seed);
  const events: ReviewEvent[] = [];
  const today = startOfDay(now);
  let counter = 0;

  for (let offset = days - 1; offset >= 0; offset -= 1) {
    // A gap before the current streak makes the streak chart honest.
    if (offset >= streakDays) {
      const skip = rng() < 0.35;
      if (skip) continue;
    }
    const date = addDays(today, -offset);
    const count = Math.max(1, Math.round(perDay * (0.55 + rng() * 0.9)));
    for (let i = 0; i < count && words.length > 0; i += 1) {
      const word = words[Math.floor(rng() * words.length)];
      const correct = rng() < accuracy;
      const at = new Date(date);
      at.setHours(8 + Math.floor(rng() * 12), Math.floor(rng() * 60), 0, 0);
      if (at.getTime() > now.getTime()) continue;
      counter += 1;
      events.push({
        id: `seed-review-${seed}-${counter}`,
        wordId: word.id,
        at: at.toISOString(),
        rating: correct ? (rng() < 0.3 ? 4 : 3) : 1,
        correct,
        source: 'review',
      });
    }
  }

  return events.sort((a, b) => a.at.localeCompare(b.at));
}

function buildMistakes(words: VocabWord[], count: number, seed: number, now: Date): MistakeEvent[] {
  const rng = makeRng(seed);
  const out: MistakeEvent[] = [];
  for (let i = 0; i < count && words.length > 0; i += 1) {
    const word = words[Math.floor(rng() * words.length)];
    out.push({
      id: `seed-mistake-${seed}-${i}`,
      wordId: word.id,
      at: addDays(now, -Math.floor(rng() * 12) - 1).toISOString(),
      exercise: ['choice', 'spell', 'cloze', 'match'][Math.floor(rng() * 4)],
      chosen: '—',
      expected: word.en,
    });
  }
  return out;
}

/**
 * Introduce `count` words with a spread of memory states.
 * `dueNow` forces that many words to be due right now; `overdue` pushes a
 * subset into the past so the overdue journey has real data behind it.
 */
function seedMemory(options: {
  words: VocabWord[];
  count: number;
  soFar: Record<string, Memory>;
  dueNow: number;
  overdue: number;
  masteredShare: number;
  seed: number;
  now: Date;
}): Record<string, Memory> {
  const { words, count, soFar, dueNow, overdue, masteredShare, seed, now } = options;
  const rng = makeRng(seed);
  const memory: Record<string, Memory> = { ...soFar };

  for (let i = 0; i < count && i < words.length; i += 1) {
    const word = words[i];
    const roll = rng();
    const isOverdue = i < overdue;
    const isDueNow = !isOverdue && i < overdue + dueNow;

    if (isOverdue || isDueNow) {
      memory[word.id] = seededMemory({
        state: 'Review',
        stability: 3 + rng() * 12,
        difficulty: 4 + rng() * 4,
        dueInDays: isOverdue ? -(1 + Math.floor(rng() * 3)) : 0,
        reps: 3 + Math.floor(rng() * 5),
        lapses: rng() < 0.25 ? 1 : 0,
        now,
      });
      continue;
    }

    if (roll < masteredShare) {
      memory[word.id] = seededMemory({
        state: 'Review',
        stability: 24 + rng() * 150,
        difficulty: 2.5 + rng() * 4,
        dueInDays: 2 + Math.floor(rng() * 40),
        reps: 5 + Math.floor(rng() * 8),
        lapses: 0,
        now,
        lastRating: 4,
      });
      continue;
    }

    if (roll < masteredShare + 0.3) {
      memory[word.id] = seededMemory({
        state: 'Learning',
        stability: 0.6 + rng() * 2.4,
        difficulty: 5 + rng() * 3,
        dueInDays: 0,
        reps: 1 + Math.floor(rng() * 2),
        lapses: rng() < 0.4 ? 1 : 0,
        now,
      });
      continue;
    }

    memory[word.id] = seededMemory({
      state: 'Relearning',
      stability: 1 + rng() * 3,
      difficulty: 7 + rng() * 2,
      dueInDays: 1 + Math.floor(rng() * 3),
      reps: 4 + Math.floor(rng() * 3),
      lapses: 2,
      now,
      lastRating: 1,
    });
  }

  return memory;
}

function baseState(scenario: string, prefs: Partial<Prefs>, now: Date): AppState {
  return {
    version: 1,
    scenario,
    prefs: { ...DEFAULT_PREFS, ...prefs },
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
  };
}

function practiceLog(mode: PracticeResult['mode'], days: number, count: number, seed: number, now: Date): PracticeResult[] {
  const rng = makeRng(seed);
  return Array.from({ length: count }, (_, index) => {
    const total = 8;
    return {
      id: `seed-practice-${seed}-${index}`,
      mode,
      at: addDays(now, -Math.floor(rng() * days)).toISOString(),
      total,
      correct: Math.round(total * (0.55 + rng() * 0.4)),
      durationMs: 90_000 + Math.floor(rng() * 120_000),
    };
  });
}

export function buildScenario(id: ScenarioId, now = new Date()): AppState {
  switch (id) {
    case 'new': {
      return baseState('new', { level: 'A1', dailyNewGoal: 10 }, now);
    }

    case 'active': {
      const words = levelWords('A2');
      const memory = seedMemory({
        words,
        count: 86,
        soFar: {},
        dueNow: 12,
        overdue: 0,
        masteredShare: 0.42,
        seed: 11,
        now,
      });
      const reviews = buildHistory({
        words: words.slice(0, 86),
        days: 42,
        streakDays: 9,
        perDay: 16,
        accuracy: 0.88,
        seed: 12,
        now,
      });
      return {
        ...baseState('active', { level: 'A2', dailyNewGoal: 10 }, now),
        memory,
        reviews,
        mistakes: buildMistakes(words.slice(0, 86), 9, 13, now),
        bookmarks: words.slice(4, 10).map((word) => word.id),
        lessons: seedLessons('A2', 6, now),
        practice: practiceLog('quick', 14, 5, 14, now),
        newByDay: {
          [localDateKey(now)]: 6,
          [localDateKey(addDays(now, -1))]: 10,
          [localDateKey(addDays(now, -2))]: 8,
        },
        studyLog: Array.from({ length: 12 }, (_, index) => ({
          at: addDays(now, -index).toISOString(),
          kind: 'review' as const,
          ms: 240_000 + index * 15_000,
          items: 18,
        })),
      };
    }

    case 'advanced': {
      const words = levelWords('C1');
      const memory = seedMemory({
        words,
        count: 140,
        soFar: {},
        dueNow: 5,
        overdue: 0,
        masteredShare: 0.62,
        seed: 21,
        now,
      });
      return {
        ...baseState('advanced', { level: 'C1', dailyNewGoal: 20, dailyReviewLimit: 80 }, now),
        memory,
        reviews: buildHistory({
          words: words.slice(0, 140),
          days: 70,
          streakDays: 34,
          perDay: 26,
          accuracy: 0.93,
          seed: 22,
          now,
        }),
        bookmarks: words.slice(2, 26).map((word) => word.id),
        lessons: seedLessons('C1', 10, now),
        practice: [
          ...practiceLog('speed', 30, 6, 23, now),
          ...practiceLog('mixed', 30, 4, 24, now),
        ],
        newByDay: { [localDateKey(now)]: 20 },
        studyLog: Array.from({ length: 20 }, (_, index) => ({
          at: addDays(now, -index).toISOString(),
          kind: 'review' as const,
          ms: 300_000 + index * 9_000,
          items: 24,
        })),
      };
    }

    case 'overdue': {
      const words = levelWords('B1');
      const memory = seedMemory({
        words,
        count: 96,
        soFar: {},
        dueNow: 26,
        overdue: 12,
        masteredShare: 0.3,
        seed: 31,
        now,
      });
      return {
        ...baseState('overdue', { level: 'B1', dailyNewGoal: 10 }, now),
        memory,
        reviews: buildHistory({
          words: words.slice(0, 96),
          days: 24,
          streakDays: 4,
          perDay: 14,
          accuracy: 0.82,
          seed: 32,
          now,
        }),
        mistakes: buildMistakes(words.slice(0, 96), 6, 33, now),
        lessons: seedLessons('B1', 5, now),
        newByDay: { [localDateKey(now)]: 3 },
      };
    }

    case 'goal-complete': {
      const words = levelWords('A2');
      const memory = seedMemory({
        words,
        count: 64,
        soFar: {},
        dueNow: 0,
        overdue: 0,
        masteredShare: 0.5,
        seed: 41,
        now,
      });
      return {
        ...baseState('goal-complete', { level: 'A2', dailyNewGoal: 10 }, now),
        memory,
        reviews: buildHistory({
          words: words.slice(0, 64),
          days: 30,
          streakDays: 12,
          perDay: 18,
          accuracy: 0.9,
          seed: 42,
          now,
        }),
        lessons: seedLessons('A2', 5, now),
        practice: practiceLog('quick', 10, 3, 43, now),
        newByDay: { [localDateKey(now)]: 10 },
        studyLog: [
          { at: now.toISOString(), kind: 'lesson', ms: 420_000, items: 12 },
          { at: addDays(now, -1).toISOString(), kind: 'review', ms: 260_000, items: 16 },
        ],
      };
    }

    case 'difficult': {
      const words = levelWords('B1');
      const memory = seedMemory({
        words,
        count: 72,
        soFar: {},
        dueNow: 4,
        overdue: 0,
        masteredShare: 0.3,
        seed: 51,
        now,
      });
      // Force a clearly weak cluster at the front of the level.
      words.slice(0, 9).forEach((word, index) => {
        memory[word.id] = seededMemory({
          state: index % 3 === 0 ? 'Relearning' : 'Learning',
          stability: 0.4 + index * 0.12,
          difficulty: 8.4,
          dueInDays: 0,
          reps: 6,
          lapses: 3 + (index % 3),
          now,
          lastRating: 1,
        });
      });
      return {
        ...baseState('difficult', { level: 'B1', dailyNewGoal: 10 }, now),
        memory,
        reviews: buildHistory({
          words: words.slice(0, 72),
          days: 28,
          streakDays: 6,
          perDay: 14,
          accuracy: 0.71,
          seed: 52,
          now,
        }),
        mistakes: buildMistakes(words.slice(0, 12), 18, 53, now),
        lessons: seedLessons('B1', 4, now),
        bookmarks: words.slice(30, 34).map((word) => word.id),
        newByDay: { [localDateKey(now)]: 2 },
      };
    }

    case 'empty-history': {
      const words = levelWords('A1');
      const memory = seedMemory({
        words,
        count: 24,
        soFar: {},
        dueNow: 0,
        overdue: 0,
        masteredShare: 0,
        seed: 61,
        now,
      });
      // Introduced, but every record has no review behind it yet.
      for (const key of Object.keys(memory)) {
        memory[key] = {
          ...memory[key],
          reps: 1,
          correct: 0,
          wrong: 0,
          lastReview: null,
          due: now.toISOString(),
        };
      }
      return {
        ...baseState('empty-history', { level: 'A1', dailyNewGoal: 10 }, now),
        memory,
        lessons: seedLessons('A1', 2, now),
      };
    }

    case 'interrupted': {
      const words = levelWords('A1');
      const memory = seedMemory({
        words,
        count: 18,
        soFar: {},
        dueNow: 2,
        overdue: 0,
        masteredShare: 0,
        seed: 71,
        now,
      });
      const state = {
        ...baseState('interrupted', { level: 'A1', dailyNewGoal: 10 }, now),
        memory,
        reviews: buildHistory({
          words: words.slice(0, 18),
          days: 4,
          streakDays: 4,
          perDay: 8,
          accuracy: 0.85,
          seed: 72,
          now,
        }),
        lessons: seedLessons('A1', 1, now),
      };
      const session = buildLessonSession('l-a1-02', new Date(now.getTime() - 22 * 60_000));
      if (session) {
        const reached = Math.min(7, session.steps.length);
        const doneSteps = session.steps.slice(0, reached);
        session.index = reached;
        session.done = doneSteps.reduce(
          (sum, step) => sum + (step.kind === 'match' ? step.pairs.length : 1),
          0
        );
        session.answers = doneSteps
          .filter((step) => step.kind === 'choice' || step.kind === 'spell' || step.kind === 'cloze')
          .map((step, index) => ({
            wordId: step.wordId,
            stepIndex: index,
            correct: index % 4 !== 0,
            chosen: '',
            expected: '',
            at: new Date(now.getTime() - 20 * 60_000).toISOString(),
          }));
      }
      return { ...state, session };
    }

    case 'offline': {
      const words = levelWords('A2');
      const memory = seedMemory({
        words,
        count: 58,
        soFar: {},
        dueNow: 14,
        overdue: 0,
        masteredShare: 0.35,
        seed: 81,
        now,
      });
      return {
        ...baseState('offline', { level: 'A2', dailyNewGoal: 10, offlineCache: true }, now),
        memory,
        reviews: buildHistory({
          words: words.slice(0, 58),
          days: 18,
          streakDays: 7,
          perDay: 12,
          accuracy: 0.86,
          seed: 82,
          now,
        }),
        lessons: seedLessons('A2', 4, now),
        simulatedOffline: true,
        newByDay: { [localDateKey(now)]: 4 },
      };
    }

    default:
      return baseState('new', {}, now);
  }
}

/** Mark the first `count` lessons of a level complete, with introductions. */
function seedLessons(code: LevelCode, count: number, now: Date): AppState['lessons'] {
  const level = LEVELS.find((entry) => entry.code === code);
  if (!level) return {};
  const out: AppState['lessons'] = {};
  level.lessons.slice(0, count).forEach((lesson, index) => {
    const startedAt = addDays(now, -(count - index) * 2);
    out[lesson.id] = {
      lessonId: lesson.id,
      startedAt: startedAt.toISOString(),
      completedAt: addDays(startedAt, 0.05).toISOString(),
      introduced: lesson.wordIds,
    };
  });
  return out;
}

