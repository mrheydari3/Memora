import test from 'node:test';
import assert from 'node:assert/strict';

import { overview } from './stats';
import { recommend } from './recommendation';
import { weakWordIds } from './session';
import { createRecord } from '../memory/model/record';
import type { EngineRecord } from '../memory/model/types';
import { ALL_LESSONS } from './curriculum';
import type { AppState, MistakeEvent, Prefs, ReviewEvent } from './types';

const TEST_IDENTITY = {
  engine: '7.0.0',
  model: 'FSRS-7',
  library: 'ts-fsrs@6.0.1',
  weights: 's:test',
  policy: 'ptest',
};

function blankRecord(now: Date): EngineRecord {
  return createRecord({ wordId: 'en-a1-0001', now, identity: TEST_IDENTITY });
}


const NOW = new Date('2026-12-05T12:00:00.000Z');
const DAY = 86_400_000;
const iso = (offsetDays: number) => new Date(NOW.getTime() + offsetDays * DAY).toISOString();

const PREFS: Prefs = {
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

const review = (wordId: string, daysAgo: number, rating = 3): ReviewEvent => ({
  id: `review-${wordId}-${daysAgo}`,
  wordId,
  at: iso(-daysAgo),
  rating: rating as ReviewEvent['rating'],
  correct: rating >= 3,
  source: 'review',
});

function seeded(): AppState {
  const due: EngineRecord = {
    ...blankRecord(NOW),
    introducedAt: iso(-10),
    dueAt: iso(-1),
    reps: 4,
    lapses: 1,
    lastReviewAt: iso(-2),
    schedule: {
      stability: 4,
      stabilityFast: 2.6,
      difficulty: 5,
      state: 'review',
      scheduledDays: 4,
      learningStep: 0,
    },
  };
  const mastered: EngineRecord = {
    ...blankRecord(NOW),
    introducedAt: iso(-40),
    dueAt: iso(20),
    reps: 9,
    lastReviewAt: iso(-5),
    schedule: {
      stability: 120,
      stabilityFast: 74,
      difficulty: 3,
      state: 'review',
      scheduledDays: 120,
      learningStep: 0,
    },
  };
  return {
    version: 1,
    scenario: 'test',
    prefs: PREFS,
    memory: { 'en-a1-0001': due, 'en-a1-0002': mastered },
    reviews: [
      review('en-a1-0001', 0, 1),
      review('en-a1-0001', 0, 3),
      review('en-a1-0002', 0, 4),
      review('en-a1-0002', 1, 4),
      review('en-a1-0001', 6, 2),
    ],
    mistakes: [
      {
        id: 'mistake-1',
        wordId: 'en-a1-0001',
        at: iso(0),
        exercise: 'choice-fa-en',
        chosen: 'wrong',
        expected: 'right',
      } satisfies MistakeEvent,
    ],
    bookmarks: [],
    lessons: {},
    practice: [],
    session: null,
    newByDay: { '2026-12-05': 2, '2026-12-04': 1 },
    simulatedOffline: false,
    studyLog: [],
    lastResult: null,
    createdAt: iso(-60),
  };
}

test('overview counts reviews, introductions and due words from real records', () => {
  const view = overview(seeded(), NOW);
  assert.equal(view.totalReviews, 5);
  assert.equal(view.reviewsToday, 3);
  assert.equal(view.introduced, 2);
  assert.equal(view.newToday, 2);
  assert.equal(view.due, 1);
  assert.equal(view.mastered, 1);
  assert.equal(view.levels.find((level) => level.code === 'A1')?.total, 929);
});

test('activity covers the last seven days, not the whole history', () => {
  const view = overview(seeded(), NOW);
  assert.equal(view.activity.length, 7);
  assert.equal(view.activity[view.activity.length - 1].count, 3);
  assert.equal(view.activity.reduce((sum, day) => sum + day.count, 0), 5);
});

test('streak counts consecutive studied days and stops at the gap', () => {
  const view = overview(seeded(), NOW);
  assert.equal(view.streak, 2);
});

test('weak words are ranked by real lapses and mistakes', () => {
  const ids = weakWordIds(seeded(), 8);
  assert.equal(ids[0], 'en-a1-0001');
  assert.equal(ids.includes('en-a1-0002'), false);
});

test('a new learner is offered a lesson', () => {
  const state: AppState = {
    ...seeded(),
    memory: {},
    reviews: [],
    mistakes: [],
    newByDay: {},
  };
  const advice = recommend(state, overview(state, NOW));
  assert.equal(advice.kind, 'learn');
  assert.equal(advice.action, 'lesson');
  assert.ok(advice.lessonId);
});

test('an open session outranks everything else', () => {
  const advice = recommend(
    {
      ...seeded(),
      session: {
        id: 's1',
        kind: 'lesson',
        label: 'A1 · Lesson 1',
        lessonId: 'l-a1-01',
        startedAt: iso(0),
        steps: [],
        index: 0,
        total: 12,
        done: 0,
        answers: [],
        undo: [],
        revealed: false,
        feedback: null,
        finished: false,
      },
    },
    overview(seeded(), NOW)
  );
  assert.equal(advice.kind, 'resume');
  assert.equal(advice.action, 'resume');
});

test('offline prefers work that needs no network', () => {
  const state = { ...seeded(), simulatedOffline: true };
  const advice = recommend(state, overview(state, NOW));
  assert.ok(advice.kind === 'offline-review' || advice.kind === 'offline-learn');
});

test('a cleared curriculum recommends practice, not a new lesson', () => {
  const state: AppState = {
    ...seeded(),
    memory: {},
    reviews: [],
    newByDay: {},
    practice: [],
    // Pretend every lesson in the pack is complete.
    lessons: Object.fromEntries(
      ALL_LESSONS.map((lesson) => [
        lesson.id,
        {
          lessonId: lesson.id,
          startedAt: iso(-2),
          completedAt: iso(-1),
          introduced: lesson.wordIds,
        },
      ])
    ),
  };
  const advice = recommend(state, overview(state, NOW));
  assert.equal(advice.kind, 'complete');
  assert.equal(advice.action, 'practice');
});
