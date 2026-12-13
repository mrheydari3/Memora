import test from 'node:test';
import assert from 'node:assert/strict';

import { createRecord } from '../memory/model/record';
import type { EngineRecord } from '../memory/model/types';
import { achievements, overview } from './stats';
import { reviewPlan } from './session';
import { recommend } from './recommendation';
import type { AppState, Prefs, ReviewEvent } from './types';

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

function state(overrides: Partial<AppState> = {}): AppState {
  return {
    version: 1,
    scenario: 'test',
    prefs: PREFS,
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
    createdAt: new Date(2026, 0, 1, 12).toISOString(),
    ...overrides,
  };
}

function reviewAt(wordId: string, at: Date, source: ReviewEvent['source'] = 'review'): ReviewEvent {
  return {
    id: `review-${wordId}-${at.getTime()}-${source}`,
    wordId,
    at: at.toISOString(),
    rating: 3,
    correct: true,
    source,
  };
}

function withTimeZone<T>(zone: string, run: () => T): T {
  const previous = process.env.TZ;
  process.env.TZ = zone;
  try {
    return run();
  } finally {
    if (previous === undefined) delete process.env.TZ;
    else process.env.TZ = previous;
  }
}

test('a 23:50 and a 00:10 session are two local calendar days', () => {
  const first = new Date(2026, 11, 4, 23, 50);
  const second = new Date(2026, 11, 5, 0, 10);
  const view = overview(
    state({
      reviews: [reviewAt('en-a1-0001', first), reviewAt('en-a1-0002', second)],
    }),
    new Date(2026, 11, 5, 12)
  );

  assert.equal(view.streak, 2);
  assert.equal(view.longestStreak, 2);
});

test('a gap breaks the streak, while a protected day bridges it without incrementing', () => {
  const dates = [
    new Date(2026, 10, 16, 12),
    new Date(2026, 10, 17, 12),
    new Date(2026, 10, 19, 12),
    new Date(2026, 10, 20, 12),
  ];
  const reviews = dates.map((date, index) => reviewAt(`en-a1-000${index + 1}`, date));
  const now = new Date(2026, 10, 20, 18);

  assert.equal(overview(state({ reviews }), now).streak, 2);
  const protectedView = overview(
    state({ reviews, streakSkips: [{ date: '2026-11-18' }] }),
    now
  );
  assert.equal(protectedView.streak, 4);
  assert.equal(protectedView.longestStreak, 4);

  const skipOnly = overview(
    state({ streakSkips: [{ date: '2026-11-20' }] }),
    now
  );
  assert.equal(skipOnly.streak, 0);
  assert.equal(skipOnly.longestStreak, 0);
});

test('Berlin spring and autumn DST transitions keep the calendar run intact', () => {
  withTimeZone('Europe/Berlin', () => {
    const spring = [
      new Date(2026, 2, 28, 23, 50),
      new Date(2026, 2, 29, 23, 50),
      new Date(2026, 2, 30, 12),
    ];
    const springView = overview(
      state({ reviews: spring.map((date, index) => reviewAt(`en-a1-000${index + 1}`, date)) }),
      new Date(2026, 2, 30, 18)
    );
    assert.equal(springView.streak, 3);
    assert.equal(springView.longestStreak, 3);

    const autumn = [
      new Date(2026, 9, 24, 23, 50),
      new Date(2026, 9, 25, 23, 50),
      new Date(2026, 9, 26, 12),
    ];
    const autumnView = overview(
      state({ reviews: autumn.map((date, index) => reviewAt(`en-a1-000${index + 1}`, date)) }),
      new Date(2026, 9, 26, 18)
    );
    assert.equal(autumnView.streak, 3);
    assert.equal(autumnView.longestStreak, 3);
  });
});

test('the same local-date history gives the same streak in every time zone', () => {
  for (const zone of ['Europe/Berlin', 'America/New_York', 'Asia/Tehran', 'Pacific/Auckland']) {
    withTimeZone(zone, () => {
      const dates = [
        new Date(2026, 2, 28, 12),
        new Date(2026, 2, 29, 12),
        new Date(2026, 2, 30, 12),
      ];
      const view = overview(
        state({ reviews: dates.map((date, index) => reviewAt(`en-a1-000${index + 1}`, date)) }),
        new Date(2026, 2, 30, 18)
      );
      assert.equal(view.streak, 3, zone);
      assert.equal(view.longestStreak, 3, zone);
    });
  }
});

test('scheduled reviews drive review figures; lesson answers do not', () => {
  const now = new Date(2026, 11, 5, 12);
  const lessonOnly = state({
    reviews: [reviewAt('en-a1-0001', new Date(2026, 11, 5, 9), 'lesson')],
  });
  const lessonView = overview(lessonOnly, now);
  assert.equal(lessonView.totalReviews, 0);
  assert.equal(lessonView.reviewsToday, 0);
  assert.equal(lessonView.reviewAccuracy, 0);
  assert.equal(lessonView.activity.reduce((sum, day) => sum + day.count, 0), 0);
  assert.equal(achievements(lessonOnly, lessonView).find((item) => item.id === 'first-review')?.earned, false);
  assert.equal(achievements(lessonOnly, lessonView).find((item) => item.id === 'hundred-reviews')?.earned, false);
  // A lesson answer still keeps the streak alive as study activity.
  assert.equal(lessonView.streak, 1);

  const mixed = state({
    reviews: [
      reviewAt('en-a1-0001', new Date(2026, 11, 5, 9), 'lesson'),
      reviewAt('en-a1-0002', new Date(2026, 11, 5, 10), 'review'),
      reviewAt('en-a1-0003', new Date(2026, 11, 5, 11), 'review'),
    ],
  });
  const mixedView = overview(mixed, now);
  assert.equal(mixedView.totalReviews, 2);
  assert.equal(mixedView.reviewsToday, 2);
  assert.equal(mixedView.reviewAccuracy, 1);
  assert.equal(mixedView.activity.reduce((sum, day) => sum + day.count, 0), 2);
  assert.equal(achievements(mixed, mixedView).find((item) => item.id === 'first-review')?.earned, true);
});

test('an overdue backlog is the actionable Today bucket, not seven zeroes', () => {
  const now = new Date(2026, 11, 5, 12);
  const yesterday = new Date(2026, 11, 4, 12).toISOString();
  const justDue = new Date(2026, 11, 5, 11).toISOString();
  const memory: Record<string, EngineRecord> = Object.fromEntries(
    Array.from({ length: 24 }, (_, index) => [
      `en-a1-${String(index + 1).padStart(4, '0')}`,
      {
        ...blankRecord(now),
        introducedAt: new Date(2026, 10, 1, 12).toISOString(),
        lastReviewAt: new Date(2026, 11, 2, 12).toISOString(),
        dueAt: index < 16 ? yesterday : justDue,
        reps: 3,
        schedule: {
          stability: 10,
          stabilityFast: 6.5,
          difficulty: 5,
          state: 'review',
          scheduledDays: 10,
          learningStep: 0,
        },
      },
    ])
  );
  const backlog = state({ memory });
  const view = overview(backlog, now);
  const plan = reviewPlan(backlog, now);

  assert.equal(plan.overdue, 16);
  assert.equal(plan.due, 24);
  assert.equal(view.due, 24);
  assert.equal(view.forecast[0].label, 'Today');
  assert.equal(view.forecast[0].count, 24);
  assert.equal(view.forecast[0].count, plan.due);
  assert.notEqual(recommend(backlog, view).kind, 'complete');

  const noToday = state({
    memory: {
      'en-a1-0001': {
        ...blankRecord(now),
        introducedAt: new Date(2026, 10, 1, 12).toISOString(),
        lastReviewAt: new Date(2026, 11, 2, 12).toISOString(),
        dueAt: yesterday,
        reps: 3,
        schedule: {
          stability: 10,
          stabilityFast: 7,
          difficulty: 5,
          state: 'review',
          scheduledDays: 10,
          learningStep: 0,
        },
      },
    },
  });
  const noTodayView = overview(noToday, now);
  assert.equal(noTodayView.due, 1);
  assert.equal(noTodayView.forecast[0].count, 1);
  assert.equal(noTodayView.forecast.slice(1).every((day) => day.count === 0), true);
});
