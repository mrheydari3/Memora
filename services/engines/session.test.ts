import test from 'node:test';
import assert from 'node:assert/strict';

import { buildReviewSession, dueCount } from './session';
import { emptyMemory, rateMemory } from './memory';
import {
  buildLessonSession,
  buildPracticeSession,
  continueSession,
  currentStep,
  expectedAnswer,
  noteSessionActivity,
  pauseSession,
  rateReview,
  revealAnswer,
  resumeSession,
  sessionActiveMs,
  sessionStudyEntries,
  submitAnswer,
  submitMatchRound,
  undoLastReview,
} from './session';
import type { AppState, Prefs, Step } from './types';
import { localDateKey } from './format';

const NOW = new Date('2026-12-05T12:00:00.000Z');
const DAY = 86_400_000;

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
    createdAt: NOW.toISOString(),
    ...overrides,
  };
}

function answer(stateIn: AppState, correct: boolean, now: Date = NOW): AppState {
  const session = stateIn.session;
  assert.ok(session, 'a session is open');
  const step = currentStep(session);
  assert.ok(step, 'a step is current');

  if (step.kind === 'intro') return continueSession(stateIn);
  if (step.kind === 'match') {
    return submitMatchRound(
      stateIn,
      step.pairs.map((pair) => ({ wordId: pair.id, correct })),
      now
    );
  }
  if (step.kind === 'rate') {
    return rateReview(revealAnswer(stateIn), correct ? 3 : 1, now);
  }
  const expected = expectedAnswer(step);
  return submitAnswer(stateIn, correct, correct ? expected : 'wrong', expected, now);
}

function drive(stateIn: AppState, correct: boolean, now: Date = NOW): AppState {
  let current = stateIn;
  for (let guard = 0; guard < 300 && current.session; guard += 1) {
    current = current.session.feedback
      ? continueSession(current)
      : answer(current, correct, now);
  }
  assert.equal(current.session, null, 'the session finished');
  return current;
}

test('a lesson is 24 steps but a denominator of 12 scored ones', () => {
  const session = buildLessonSession('l-a1-01', NOW);
  assert.ok(session);
  assert.equal(session.steps.length, 24);
  assert.equal(session.steps.filter((step) => step.kind === 'intro').length, 12);
  assert.equal(session.total, 12);
  assert.equal(session.done, 0);
});

test('a clean lesson credits each scored answer once and records 12 reviews', () => {
  const started = state({ session: buildLessonSession('l-a1-01', NOW) });
  const finished = drive(started, true);

  assert.ok(finished.lastResult);
  assert.equal(finished.lastResult.total, 12);
  assert.equal(finished.lastResult.correct, 12);
  assert.equal(finished.lastResult.newWords, 12);
  assert.equal(finished.reviews.length, 12);
  assert.equal(finished.studyLog.length, 1);
  assert.equal(finished.newByDay['2026-12-05'], 12);
  assert.equal(Object.keys(finished.memory).length, 12);
  assert.equal(finished.lessons['l-a1-01']?.completedAt !== null, true);
  assert.equal(finished.lessons['l-a1-01']?.introduced.length, 12);
});

test('an all-wrong lesson is scored over 12, not 24', () => {
  const finished = drive(state({ session: buildLessonSession('l-a1-01', NOW) }), false);
  assert.ok(finished.lastResult);
  assert.equal(finished.lastResult.total, 12);
  assert.equal(finished.lastResult.correct, 0);
  assert.equal(finished.mistakes.length, 12);
  assert.equal(finished.reviews.length, 12);
});

test('the same step cannot be answered twice', () => {
  const started = state({ session: buildLessonSession('l-a1-01', NOW) });
  let current = continueSession(started); // one intro
  const step = currentStep(current.session!);
  assert.ok(step && step.kind !== 'intro');

  const once = submitAnswer(current, true, 'x', 'x', NOW);
  const twice = submitAnswer(once, true, 'x', 'x', NOW);
  assert.equal(once.reviews.length, 1);
  assert.equal(twice.reviews.length, 1);
  assert.equal(twice.session?.answers.length, 1);
  current = once;
  assert.equal(current.session?.feedback?.correct, true);
});

test('continue cannot skip an unanswered recall step', () => {
  let current = state({ session: buildLessonSession('l-a1-01', NOW) });
  current = continueSession(current); // intro → first scored step
  const before = current.session!.index;
  const after = continueSession(current);
  assert.equal(after.session?.index, before);
  // Introductions never move the scored counter.
  assert.equal(after.session?.done, 0);
});

test('the scored counter never exceeds the denominator', () => {
  const started = state({ session: buildLessonSession('l-a1-01', NOW) });
  let current = started;
  let sawIntro = false;
  while (current.session) {
    const step = currentStep(current.session);
    assert.ok(step);
    if (step.kind === 'intro') sawIntro = true;
    assert.ok(current.session.done <= current.session.total, 'done passed total');
    current = current.session.feedback
      ? continueSession(current)
      : answer(current, true);
  }
  assert.equal(sawIntro, true);
  assert.equal(current.lastResult?.correct, 12);
});

test('a review step must be revealed before it can be rated, and undo restores it', () => {
  const past = new Date(NOW.getTime() - 3 * DAY);
  const base = emptyMemory(past);
  const memory = {
    ...base,
    introducedAt: past.toISOString(),
    due: new Date(NOW.getTime() - DAY).toISOString(),
    state: 'Review' as const,
    reps: 3,
  };
  const second = { ...memory, due: new Date(NOW.getTime() - 2 * DAY).toISOString() };
  let current = state({ memory: { 'en-a1-0001': memory, 'en-a1-0002': second } });
  const session = buildReviewSession(current, NOW);
  assert.ok(session);
  assert.equal(session.steps.length, 2);
  current = { ...current, session };

  assert.equal(rateReview(current, 3, NOW), current);
  const revealed = revealAnswer(current);
  assert.equal(revealed.session?.revealed, true);

  const first = session.steps[0];
  assert.equal(first.kind, 'rate');
  if (first.kind !== 'rate') return;
  const original = first.wordId === 'en-a1-0001' ? memory : second;

  const rated = rateReview(revealed, 4, NOW);
  assert.equal(rated.reviews.length, 1);
  assert.equal(rated.reviews[0].source, 'review');
  assert.notEqual(rated.memory[first.wordId].due, original.due);
  assert.equal(rated.session?.index, 1);

  const undone = undoLastReview(rated);
  assert.deepEqual(undone.memory[first.wordId], original);
  assert.equal(undone.reviews.length, 0);
  assert.equal(undone.session?.answers.length, 0);
  assert.equal(undone.session?.index, 0);
});

test('practice never writes a schedule, a review or a lesson completion', () => {
  const started = state();
  const session = buildPracticeSession(started, 'quick', NOW, 'A1');
  assert.ok(session);
  const finished = drive({ ...started, session }, true);

  assert.equal(finished.reviews.length, 0);
  assert.equal(finished.practice.length, 1);
  assert.equal(finished.practice[0].total, session.total);
  assert.equal(finished.practice[0].correct, session.total);
  assert.equal(Object.values(finished.lessons).length, 0);
  for (const memory of Object.values(finished.memory)) {
    assert.equal(memory.reps, 0);
    assert.equal(memory.due, emptyMemory(NOW).due);
  }
});

test('difficult practice uses scope distractors when weak words share a gloss', () => {
  const ids = ['en-a1-0001', 'en-a1-0002', 'en-a1-0003', 'en-a1-0004'];
  const memory = Object.fromEntries(
    ids.map((id) => [
      id,
      {
        ...emptyMemory(NOW),
        introducedAt: NOW.toISOString(),
        lapses: 1,
        wrong: 1,
      },
    ])
  );
  const session = buildPracticeSession(state({ memory }), 'difficult', NOW, 'A1');
  assert.ok(session);
  assert.equal(session.total, 4);
  for (const step of session.steps) {
    assert.equal(step.kind, 'choice');
    if (step.kind === 'choice') assert.equal(step.options.length, 4);
  }
});

test('matching counts once per pair', () => {
  let current = state();
  const session = buildPracticeSession(current, 'matching', NOW, 'A1');
  assert.ok(session);
  const step = session.steps[0];
  assert.equal(step.kind, 'match');
  if (step.kind !== 'match') return;
  assert.equal(session.total, step.pairs.length * session.steps.length);
  current = { ...current, session };
  const after = submitMatchRound(
    current,
    step.pairs.map((pair) => ({ wordId: pair.id, correct: true })),
    NOW
  );
  assert.equal(after.session?.done, step.pairs.length);
  assert.equal(after.session?.index, 1);
});

test('a matching round keeps a mistake for every missed pair', () => {
  const session = buildPracticeSession(state(), 'matching', NOW, 'A1');
  assert.ok(session);
  const step = session.steps[0];
  assert.equal(step.kind, 'match');
  if (step.kind !== 'match') return;
  const after = submitMatchRound(
    { ...state(), session },
    step.pairs.map((pair, index) => ({ wordId: pair.id, correct: index >= 2 })),
    NOW
  );
  assert.equal(after.mistakes.length, 2);
  assert.deepEqual(
    after.mistakes.map((entry) => entry.wordId),
    step.pairs.slice(0, 2).map((pair) => pair.id)
  );
});

test('matching fills both rounds when a four-word slice repeats glosses', () => {
  const ids = Array.from({ length: 40 }, (_, index) => `en-a1-${String(index + 1).padStart(4, '0')}`);
  const memory = Object.fromEntries(
    ids.map((id) => [id, { ...emptyMemory(NOW), introducedAt: NOW.toISOString() }])
  );
  // At this seed the old fixed-slice builder produced zero rounds: the first
  // four shuffled words contained duplicate Persian glosses.
  const session = buildPracticeSession(
    state({ memory }),
    'matching',
    new Date('2026-12-05T12:00:04.000Z'),
    'A1'
  );
  assert.ok(session);
  assert.equal(session.steps.length, 2);
  for (const step of session.steps) {
    assert.equal(step.kind, 'match');
    if (step.kind === 'match') assert.equal(step.pairs.length, 4);
  }
});

test('a session survives serialisation at the same step', () => {
  let current = state({ session: buildLessonSession('l-a1-01', NOW) });
  for (let index = 0; index < 4; index += 1) current = answer(current, true);
  const index = current.session?.index ?? -1;
  assert.ok(index > 0);
  const restored: AppState = JSON.parse(JSON.stringify(current));
  assert.equal(restored.session?.index, index);
  assert.equal(restored.session?.answers.length, current.session?.answers.length);
});

test('paused time is excluded and active time is split across local days', () => {
  const start = new Date(2026, 11, 5, 23, 59, 50);
  const session = buildPracticeSession(state(), 'quick', start, 'A1');
  assert.ok(session);
  let current: AppState = { ...state(), session };

  // Five active seconds, then a ten-minute pause over midnight.
  current = noteSessionActivity(current, new Date(2026, 11, 5, 23, 59, 55));
  current = pauseSession(current, new Date(2026, 11, 5, 23, 59, 55));
  const paused = current;
  current = pauseSession(current, new Date(2026, 11, 6, 0, 10, 0));
  assert.equal(current, paused, 'pausing an already paused session is a no-op');

  current = resumeSession(current, new Date(2026, 11, 6, 0, 10, 0));
  current = noteSessionActivity(current, new Date(2026, 11, 6, 0, 10, 3));
  const end = new Date(2026, 11, 6, 0, 10, 3);
  assert.ok(current.session);
  assert.equal(sessionActiveMs(current.session, end), 8_000);

  const entries = sessionStudyEntries(current.session, end);
  assert.deepEqual(
    entries.map((entry) => localDateKey(entry.at)),
    ['2026-12-05', '2026-12-06']
  );
  assert.equal(
    entries.reduce((sum, entry) => sum + entry.ms, 0),
    8_000
  );
  assert.equal(entries[0].ms, 5_000);
  assert.equal(entries[1].ms, 3_000);
});

test('finishing a paused review records active time, not wall-clock time', () => {
  const start = new Date(2026, 11, 5, 10, 0, 0);
  const memory = { ...emptyMemory(start) };
  memory.introducedAt = new Date(start.getTime() - 3 * DAY).toISOString();
  memory.due = new Date(start.getTime() - DAY).toISOString();
  memory.state = 'Review';
  memory.reps = 3;
  let current: AppState = state({ memory: { 'en-a1-0001': memory } });
  const session = buildReviewSession(current, start);
  assert.ok(session);

  current = { ...current, session };
  current = noteSessionActivity(current, new Date(start.getTime() + 5_000));
  current = pauseSession(current, new Date(start.getTime() + 5_000));
  // An hour away must not become study time.
  current = resumeSession(current, new Date(start.getTime() + 3_600_000));
  current = revealAnswer(current);
  current = rateReview(current, 3, new Date(start.getTime() + 3_603_000));

  assert.equal(current.session, null);
  assert.equal(current.lastResult?.durationMs, 8_000);
  assert.equal(current.studyLog[0].ms, 8_000);
});

test('due counts ignore words that were never introduced', () => {
  const earlier = new Date(NOW.getTime() - 3 * DAY);
  const session = state({ session: buildLessonSession('l-a1-01', earlier) });
  const finished = drive(session, true, earlier);
  assert.equal(dueCount(finished, NOW), 12);

  const neverIntroduced = state({
    memory: { 'en-a1-0001': { ...emptyMemory(NOW), due: new Date(NOW.getTime() - DAY).toISOString() } },
  });
  assert.equal(dueCount(neverIntroduced, NOW), 0);
});

test('the engine keeps a stable step type for every step', () => {
  const session = buildLessonSession('l-a1-01', NOW);
  assert.ok(session);
  const kinds = new Set(session.steps.map((step: Step) => step.kind));
  assert.ok(kinds.has('intro'));
  assert.ok(kinds.size >= 2);
});
