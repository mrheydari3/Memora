import test from 'node:test';
import assert from 'node:assert/strict';

import { attemptRating, buildReviewSession, dueCount, reviewPlan, reviewQueue } from './session';
import { createRecord, recordStateName } from '../memory/model/record';
import { countsOf } from '../memory/model/legacyStore';
import { wordEvidence } from '../memory/model/projections';
import { scheduleAnswer } from '../memory/policy/schedule';
import {
  buildLessonSession,
  buildPracticeSession,
  continueSession,
  currentStep,
  discardSession,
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
import type { ActiveSession, AppState, Prefs, Step } from './types';
import type { EngineRecord, ModelIdentity } from '../memory/model/types';
import { bootEngine } from '../memory/model/bootstrap';
import { installSchedulingEngine } from '../memory/model/live';
import { localDateKey } from './format';
import { mistakesFromLedger, newWordsByDay } from '../memory/ledgerProjections';
import { ledgerAfter, ledgerOf } from '../memory/ledgerRows';

/**
 * The ledger's rows for a state (WP-07).
 *
 * 5.1.0 writes no review rows, so "records 12 reviews" and "keeps one entry per
 * mistake" are read from the ledger: `gradedRows` counts answers that were
 * graded (lesson or review), and the projections name the other two.
 */
const answerRows = (state: AppState) => (state.ledger ?? []).filter((row) => row.kind === 'answer');
const gradedRows = (state: AppState) => answerRows(state).filter((row) => row.source !== 'practice');

const NOW = new Date('2026-12-05T12:00:00.000Z');

// A new library is scheduled by FSRS-7 (STAB-016), so an engine has to be
// installed the way hydration installs it. Without one the engine refuses to
// schedule and, by design, credits no introduction (STAB-015).
let booted: Parameters<typeof installSchedulingEngine>[0] = null;

test.before(async () => {
  const boot = await bootEngine();
  assert.ok(boot.ok, 'the shipped scheduler boots for the engine-backed tests');
  booted = boot.ok ? boot.engine : null;
  installSchedulingEngine(booted);
});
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
    bookmarks: [],
    lessons: {},
    practice: [],
    session: null,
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

  if (step.kind === 'intro') return continueSession(stateIn, now);
  if (step.kind === 'match') {
    // A round is a sequence of joins, not a verdict: a wrong answer is a join of
    // two different pairs, followed by the real ones.
    const taps = step.pairs.flatMap((pair, index) =>
      correct
        ? [
            { side: 'en' as const, pairId: pair.id },
            { side: 'fa' as const, pairId: pair.id },
          ]
        : [
            { side: 'en' as const, pairId: pair.id },
            { side: 'fa' as const, pairId: step.pairs[(index + 1) % step.pairs.length].id },
            { side: 'en' as const, pairId: pair.id },
            { side: 'fa' as const, pairId: pair.id },
          ]
    );
    return submitMatchRound(stateIn, taps, now);
  }
  if (step.kind === 'rate') {
    return rateReview(revealAnswer(stateIn), correct ? 3 : 1, now);
  }
  const expected = expectedAnswer(step);
  if (!correct && step.kind === 'choice') {
    // A wrong answer has to be an option the learner was actually offered; the
    // engine now rejects anything else instead of crediting it.
    const distractor = step.options.find((option) => !option.correct);
    assert.ok(distractor, 'a choice step has a distractor');
    return submitAnswer(stateIn, false, distractor.id, expected, now);
  }
  return submitAnswer(stateIn, correct, correct ? expected : 'wrong', expected, now);
}

function drive(stateIn: AppState, correct: boolean, now: Date = NOW): AppState {
  let current = stateIn;
  for (let guard = 0; guard < 300 && current.session; guard += 1) {
    current = current.session.feedback
      ? continueSession(current, now)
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
  assert.equal(gradedRows(finished).length, 12);
  assert.equal(finished.studyLog.length, 1);
  assert.equal(newWordsByDay(finished)['2026-12-05'], 12);
  assert.equal(Object.keys(finished.memory).length, 12);
  assert.equal(finished.lessons['l-a1-01']?.completedAt !== null, true);
  assert.equal(finished.lessons['l-a1-01']?.introduced.length, 12);
});

test('an all-wrong lesson is scored over 12, not 24', () => {
  const finished = drive(state({ session: buildLessonSession('l-a1-01', NOW) }), false);
  assert.ok(finished.lastResult);
  assert.equal(finished.lastResult.total, 12);
  assert.equal(finished.lastResult.correct, 0);
  assert.equal(mistakesFromLedger(finished).length, 12);
  assert.equal(gradedRows(finished).length, 12);
});

test('the same step cannot be answered twice', () => {
  const started = state({ session: buildLessonSession('l-a1-01', NOW) });
  let current = continueSession(started); // one intro
  const step = currentStep(current.session!);
  assert.ok(step && step.kind !== 'intro');

  const answer = expectedAnswer(step);
  const once = submitAnswer(current, true, answer, answer, NOW);
  const twice = submitAnswer(once, true, answer, answer, NOW);
  assert.equal(gradedRows(once).length, 1);
  assert.equal(gradedRows(twice).length, 1);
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
  const base: EngineRecord = {
    introducedAt: past.toISOString(),
    lastReviewAt: past.toISOString(),
    dueAt: new Date(NOW.getTime() - DAY).toISOString(),
    reps: 3,
    lapses: 0,
      stability: 10,
      stabilityFast: 6,
      difficulty: 5,
      state: 'review',
      scheduledDays: 4,
      learningStep: 0,
    model: FIXTURE_IDENTITY,
  };
  const memory = base;
  const second = { ...memory, dueAt: new Date(NOW.getTime() - 2 * DAY).toISOString() };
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
  assert.equal(gradedRows(rated).length, 1);
  assert.equal(gradedRows(rated)[0].source, 'review');
  assert.notEqual(rated.memory[first.wordId].dueAt, original.dueAt);
  assert.equal(rated.session?.index, 1);

  const undone = undoLastReview(rated);
  assert.deepEqual(undone.memory[first.wordId], original);
  assert.equal(gradedRows(undone).length, 0);
  assert.equal(undone.session?.answers.length, 0);
  assert.equal(undone.session?.index, 0);
});

test('practice never writes a schedule, a review or a lesson completion', () => {
  const started = state();
  const session = buildPracticeSession(started, 'quick', NOW, 'A1');
  assert.ok(session);
  const finished = drive({ ...started, session }, true);

  assert.equal(gradedRows(finished).length, 0);
  assert.equal(finished.practice.length, 1);
  assert.equal(finished.practice[0].total, session.total);
  assert.equal(finished.practice[0].correct, session.total);
  assert.equal(Object.values(finished.lessons).length, 0);
  // Practice is evidence, not a schedule: it writes an ungraded ledger row and
  // no record at all, because the counters it used to keep in the record are a
  // reading now.
  assert.deepEqual(Object.keys(finished.memory), [], 'practice creates no record');
  assert.ok((finished.ledger ?? []).length > 0, 'the practice answers are evidence');
  for (const row of finished.ledger ?? []) {
    assert.equal(row.rating, null);
    assert.equal(row.source, 'practice');
  }
});

test('difficult practice uses scope distractors when weak words share a gloss', () => {
  const ids = ['en-a1-0001', 'en-a1-0002', 'en-a1-0003', 'en-a1-0004'];
  const memory = Object.fromEntries(
    ids.map((id) => [
      id,
      {
        ...recordFor(id),
        introducedAt: NOW.toISOString(),
        lapses: 1,
        legacy: { wrong: 1 },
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
    step.pairs.flatMap((pair) => [
      { side: 'en' as const, pairId: pair.id },
      { side: 'fa' as const, pairId: pair.id },
    ]),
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
  // The first pair's English is joined to the second pair's Persian, which is
  // the miss for both of them; everything else is joined correctly.
  const after = submitMatchRound(
    { ...state(), session },
    step.pairs.flatMap((pair, index) => {
      if (index === 0) {
        return [
          { side: 'en' as const, pairId: pair.id },
          { side: 'fa' as const, pairId: step.pairs[1].id },
          { side: 'en' as const, pairId: pair.id },
          { side: 'fa' as const, pairId: pair.id },
        ];
      }
      return [
        { side: 'en' as const, pairId: pair.id },
        { side: 'fa' as const, pairId: pair.id },
      ];
    }),
    NOW
  );
  assert.equal(mistakesFromLedger(after).length, 2);
  assert.deepEqual(
    mistakesFromLedger(after).map((entry) => entry.wordId),
    step.pairs.slice(0, 2).map((pair) => pair.id)
  );
});

test('matching fills both rounds when a four-word slice repeats glosses', () => {
  const ids = Array.from({ length: 40 }, (_, index) => `en-a1-${String(index + 1).padStart(4, '0')}`);
  const memory = Object.fromEntries(
    ids.map((id) => [id, { ...recordFor(id), introducedAt: NOW.toISOString() }])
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
  const memory: EngineRecord = {
    ...dueMemory(new Date(start.getTime() - DAY)),
    introducedAt: new Date(start.getTime() - 3 * DAY).toISOString(),
    lastReviewAt: new Date(start.getTime() - DAY).toISOString(),
    reps: 3,
  };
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

test('due counts ignore words that were never introduced', async () => {
  // The app installs the scheduler when a session starts, so a lesson on a new
  // library schedules through FSRS-7 from its first scored answer. Without it,
  // answers are recorded but no due date advances (recordAnswer's refusal).
  const boot = await bootEngine();
  assert.equal(boot.ok, true);
  if (!boot.ok) return;
  installSchedulingEngine(boot.engine);
  try {
    const earlier = new Date(NOW.getTime() - 3 * DAY);
    const session = state({ session: buildLessonSession('l-a1-01', earlier) });
    const finished = drive(session, true, earlier);
    assert.equal(dueCount(finished, NOW), 12);

    const neverIntroduced = state({
      memory: {
        'en-a1-0001': {
          ...createRecord({ now: NOW, identity: FIXTURE_IDENTITY }),
          dueAt: new Date(NOW.getTime() - DAY).toISOString(),
        },
      },
    });
    assert.equal(dueCount(neverIntroduced, NOW), 0);
  } finally {
    // Restore the store's engine, not `null`: with no engine every later answer
    // in this file is refused and the failure looks like a bug in the caller.
    installSchedulingEngine(booted);
  }
});

/**
 * A due review card as FSRS-7 wrote it.
 *
 * The fast trace and the model stamp are required, not decorative: a record with
 * a schedule and no FSRS-7 state is refused by the one scheduling boundary
 * rather than converted, so a fixture without them models a card the app will
 * never produce.
 */
const FIXTURE_IDENTITY: ModelIdentity = {
  engine: '7.0.0',
  model: 'FSRS-7',
  library: 'ts-fsrs@6.0.1',
  weights: 's:fixture',
  policy: 'pfixture',
};

/** An introduced record with no schedule: the shape a lesson writes first. */
function recordFor(wordId: string): EngineRecord {
  return createRecord({

    now: NOW,
    introducedAt: NOW,
    identity: FIXTURE_IDENTITY,
  });
}

/** A card FSRS-7 rated recently, due at the instant given. */
function dueMemory(due: Date): EngineRecord {
  return {
    introducedAt: new Date(NOW.getTime() - 10 * DAY).toISOString(),
    lastReviewAt: new Date(NOW.getTime() - 3 * DAY).toISOString(),
    dueAt: due.toISOString(),
    reps: 4,
    lapses: 0,
      stability: 10,
      stabilityFast: 6,
      difficulty: 5,
      state: 'review',
      scheduledDays: 6,
      learningStep: 0,
    model: FIXTURE_IDENTITY,
  };
}

function reviewState(dueWords: number, usedToday: number, limit = 20): AppState {
  const ids = Array.from({ length: dueWords }, (_, index) => `en-a1-${String(index + 1).padStart(4, '0')}`);
  const memory = Object.fromEntries(ids.map((id) => [id, dueMemory(new Date(NOW.getTime() - DAY))]));
  const reviews = Array.from({ length: usedToday }, (_, index) => ({
    id: `review-today-${index}`,
    wordId: 'en-a1-0001',
    at: new Date(NOW.getTime() - index * 1000).toISOString(),
    rating: 3 as const,
    correct: true,
    source: 'review' as const,
  }));
  // The allowance counts the ledger's rows, so the history both fixtures write is
  // the same list, as ledger answers.
  return state({ prefs: { ...PREFS, dailyReviewLimit: limit }, memory, ...ledgerOf(reviews) });
}

test('the daily review limit is a day-level allowance across sessions', () => {
  const started = reviewState(24, 12, 20);
  const plan = reviewPlan(started, NOW);
  assert.equal(plan.due, 24);
  assert.equal(plan.used, 12);
  assert.equal(plan.allowance, 8);
  assert.equal(plan.sessionSize, 8);
  assert.equal(plan.ids.length, 8);

  const built = buildReviewSession(started, NOW);
  assert.ok(built);
  assert.equal(built.steps.length, 8);
  assert.equal(built.total, 8);

  // Lessons also create review events, but only scheduled reviews consume the
  // daily review allowance.
  const withLesson = {
    ...started,
    ...ledgerAfter(started, [
      {
        id: 'lesson-today',
        wordId: 'en-a1-0001',
        at: NOW.toISOString(),
        rating: 3 as const,
        correct: true,
        source: 'lesson' as const,
      },
    ]),
  };
  assert.equal(reviewPlan(withLesson, NOW).sessionSize, 8);

  const afterFirstSession = {
    ...started,
    ...ledgerAfter(
      started,
      Array.from({ length: 8 }, (_, index) => ({
        id: `review-first-session-${index}`,
        wordId: `en-a1-${String(index + 1).padStart(4, '0')}`,
        at: new Date(NOW.getTime() - 500 - index).toISOString(),
        rating: 3 as const,
        correct: true,
        source: 'review' as const,
      }))
    ),
  };
  const second = reviewPlan(afterFirstSession, NOW);
  assert.equal(second.due, 24);
  assert.equal(second.used, 20);
  assert.equal(second.allowance, 0);
  assert.equal(second.sessionSize, 0);
  assert.equal(buildReviewSession(afterFirstSession, NOW), null);
});

test('learning steps do not consume the daily review allowance', () => {
  const wordId = 'en-a1-0001';
  const learning: EngineRecord = {
    ...dueMemory(new Date(NOW.getTime() - DAY)),
    dueAt: new Date(NOW.getTime() - 60_000).toISOString(),
    state: 'learning',
    stability: 0.4,
    difficulty: 5,
  };
  const rows = (stateBefore?: 'Learning' | 'Review') =>
    Array.from({ length: 20 }, (_, index) => ({
      id: `step-${index}`,
      wordId,
      at: new Date(NOW.getTime() - index * 1000).toISOString(),
      rating: 3 as const,
      correct: true,
      source: 'review' as const,
      ...(stateBefore ? { stateBefore } : {}),
    }));

  // Twenty scheduled reviews today: the allowance is spent, so a Review card
  // waits until tomorrow — that is the limit working.
  const blocked = state({
    prefs: { ...PREFS, dailyReviewLimit: 20 },
    memory: { [wordId]: learning },
    ...ledgerOf(rows('Review')),
  });
  assert.equal(reviewPlan(blocked, NOW).used, 20);
  assert.equal(reviewPlan(blocked, NOW).sessionSize, 0);

  // Rows written before the pre-review state existed cannot be classified, so
  // they keep counting: no library loses reviews it already had.
  const legacy = state({
    prefs: { ...PREFS, dailyReviewLimit: 20 },
    memory: { [wordId]: learning },
    ...ledgerOf(rows()),
  });
  assert.equal(reviewPlan(legacy, NOW).used, 20);

  // A card repeating a Learning step is honouring its 1m/10m schedule. It must
  // stay reachable after the scheduled-review allowance is spent.
  const exempt = state({
    prefs: { ...PREFS, dailyReviewLimit: 20 },
    memory: { [wordId]: learning },
    ...ledgerOf(rows('Learning')),
  });
  const plan = reviewPlan(exempt, NOW);
  assert.equal(plan.used, 0);
  assert.equal(plan.allowance, 20);
  assert.equal(plan.sessionSize, 1);
  const built = buildReviewSession(exempt, NOW);
  assert.ok(built);
  assert.equal(built.steps.length, 1);
});

test('a rating records the state it replaced', () => {
  const wordId = 'en-a1-0001';
  const memory = {
    [wordId]: dueMemory(new Date(NOW.getTime() - DAY)),
  };
  const started = state({ memory });
  const session = buildReviewSession(started, NOW);
  assert.ok(session);
  const after = rateReview({ ...started, session: { ...session, revealed: true } }, 3, NOW);
  assert.equal(gradedRows(after).length, 1);
  assert.equal(gradedRows(after)[0].stateBefore, 'Review');
});

test('practice over unseen words changes exposure but not introduction or FSRS state', () => {
  // Three introductions today, as the ledger rows that carry the flag.
  const started = state({
    ...ledgerOf(
      Array.from({ length: 3 }, (_, index) => ({
        id: `intro-${index}`,
        wordId: `en-a1-000${index + 1}`,
        at: NOW.toISOString(),
        rating: 3 as const,
        correct: true,
        source: 'lesson' as const,
        newWord: true as const,
      }))
    ),
  });
  const session = buildPracticeSession(started, 'quick', NOW, 'A1');
  assert.ok(session);
  const step = currentStep(session);
  assert.ok(step && step.kind !== 'intro' && step.kind !== 'match' && step.kind !== 'rate');

  const after = submitAnswer({ ...started, session }, true, expectedAnswer(step), expectedAnswer(step), NOW);
  assert.deepEqual(newWordsByDay(after), { '2026-12-05': 3 });
  assert.equal(gradedRows(after).length, gradedRows(started).length, 'practice adds no graded row');
  assert.equal(gradedRows(after).length, 3);
  assert.equal(after.session?.newlyIntroduced ?? 0, 0);

  // An unseen word practised once is still unseen: no record, no introduction,
  // and one ungraded row of evidence.
  assert.equal(after.memory[step.wordId], undefined, 'practice creates no record');
  // The word may already carry the lesson's introduction row: the run is now
  // ranked, so an introduced word leads. What practice adds is exactly one
  // ungraded row for the card it asked.
  const rows = (after.ledger ?? []).filter(
    (row) => row.wordId === step.wordId && row.source === 'practice'
  );
  assert.equal(rows.length, 1);
  assert.equal(rows[0].rating, null, 'practice carries no grade');
  assert.equal(rows[0].source, 'practice');
});

test('practice preserves the schedule of an introduced word', () => {
  const ids = Array.from({ length: 12 }, (_, index) => `en-a1-${String(index + 1).padStart(4, '0')}`);
  const memory = Object.fromEntries(
    ids.map((id) => {
      const rated = scheduleAnswer({
        wordId: id,
        record: { ...dueMemory(new Date(NOW.getTime() - DAY)) },
        rating: 3,
        now: NOW,
      });
      assert.equal(rated.ok, true, 'the fixture card schedules');
      if (!rated.ok) throw new Error('fixture did not schedule');
      return [id, rated.record];
    })
  );
  const started = state({ memory });
  const session = buildPracticeSession(started, 'quick', NOW, 'A1');
  assert.ok(session);
  const step = currentStep(session);
  assert.ok(step && step.kind === 'choice');
  const before = memory[step.wordId];
  assert.ok(before);
  const current = answer({ ...started, session }, true);
  const after = current.memory[step.wordId];
  assert.ok(after);
  // The schedule does not move: a practice answer never reschedules a word.
  assert.equal(after.dueAt, before.dueAt, 'the due date is untouched');
  assert.equal(after.state, before.state, 'the state is untouched');
  assert.equal(after.stability, before.stability, 'stability is untouched');
  assert.equal(after.difficulty, before.difficulty, 'difficulty is untouched');
  assert.equal(after.scheduledDays, before.scheduledDays, 'the interval is untouched');
  assert.equal(after.reps, before.reps, 'no repetition is counted');
  assert.equal(after.lapses, before.lapses, 'no lapse is counted');
  // The counters do move: one practice answer is one answer the learner gave,
  // and the counters belong to the learner, not to the schedule.
  const kept = countsOf(before, null);
  const counted = countsOf(after, null);
  assert.equal(counted.exposures, kept.exposures + 1, 'the practice answer is counted');
  assert.equal(counted.correct, kept.correct + 1, 'a right practice answer is correct');
  assert.equal(counted.wrong, kept.wrong, 'a right practice answer is not wrong');
  assert.equal(counted.lastRating, kept.lastRating, 'practice gives no grade');
});

test('a corrupt session id is discarded without writing memory', () => {
  const session: ActiveSession = {
    id: 'corrupt',
    kind: 'review',
    label: 'Scheduled review',
    startedAt: NOW.toISOString(),
    steps: [{ kind: 'rate', wordId: 'not-a-word' }],
    index: 0,
    total: 1,
    done: 0,
    answers: [],
    undo: [],
    revealed: true,
    feedback: null,
    finished: false,
  };
  const after = rateReview(state({ session }), 3, NOW);
  assert.equal(after.session, null);
  assert.deepEqual(after.memory, {});
});

test('unknown ids are excluded from the queue and an empty pool builds no session', () => {
  const orphan = state({
    memory: {
      'not-a-word': dueMemory(new Date(NOW.getTime() - DAY)),
    },
  });
  const plan = reviewPlan(orphan, NOW);
  assert.equal(plan.due, 0);
  assert.equal(plan.sessionSize, 0);
  assert.equal(buildReviewSession(orphan, NOW), null);
  assert.equal(dueCount(orphan, NOW), 0);
});

test('the engine keeps a stable step type for every step', () => {
  const session = buildLessonSession('l-a1-01', NOW);
  assert.ok(session);
  const kinds = new Set(session.steps.map((step: Step) => step.kind));
  assert.ok(kinds.has('intro'));
  assert.ok(kinds.size >= 2);
});

test('a Hard rating is recorded as a successful recall and keeps its grade', () => {
  const wordId = 'en-a1-0001';
  const memory = { [wordId]: dueMemory(new Date(NOW.getTime() - DAY)) };
  const started = state({ memory });
  const built = buildReviewSession(started, NOW);
  assert.ok(built);
  const result = attemptRating(revealAnswer({ ...started, session: built }), 2, NOW);
  assert.equal(result.ok, true);
  if (!result.ok) return;

  const review = gradedRows(result.state).at(-1);
  assert.ok(review);
  // Hard is a successful recall. The row used to say `correct: false` while both
  // schedulers counted it as a success, so accuracy and the counters disagreed
  // about the same event. The grade itself is still `rating: 2`.
  assert.equal(review.rating, 2);
  assert.equal(review.correct, true);
  const rated = result.state.memory[wordId];
  assert.ok(rated);
  const after = countsOf(rated, wordEvidence(result.state, wordId));
  const before = countsOf(memory[wordId], wordEvidence(started, wordId));
  assert.equal(after.correct, before.correct + 1);
  assert.equal(after.wrong, before.wrong);
});

test('an Again rating is still a failed recall', () => {
  const wordId = 'en-a1-0001';
  const memory = { [wordId]: dueMemory(new Date(NOW.getTime() - DAY)) };
  const started = state({ memory });
  const built = buildReviewSession(started, NOW);
  assert.ok(built);
  const result = attemptRating(revealAnswer({ ...started, session: built }), 1, NOW);
  assert.equal(result.ok, true);
  if (!result.ok) return;
  const review = gradedRows(result.state).at(-1);
  assert.equal(review?.correct, false);
  const wrongAfter = countsOf(result.state.memory[wordId]!, wordEvidence(result.state, wordId));
  const wrongBefore = countsOf(memory[wordId], wordEvidence(started, wordId));
  assert.equal(wrongAfter.wrong, wrongBefore.wrong + 1);
});

test('a corrupt schedule is repaired in the session, reported, and its history kept', () => {
  const wordId = 'en-a1-0001';
  const base = dueMemory(new Date(NOW.getTime() - DAY));
  const corrupt: EngineRecord = {
    ...base,
    reps: 12,
    lapses: 1,
    state: 'learning',
    stability: 0,
    difficulty: 0,
  };
  const started = state({ memory: { [wordId]: corrupt } });
  const built = buildReviewSession(started, NOW);
  assert.ok(built);
  const result = attemptRating(revealAnswer({ ...started, session: built }), 3, NOW);
  assert.equal(result.ok, true);
  if (!result.ok) return;
  assert.equal(result.repairedWordId, wordId);
  const after = result.state.memory[wordId];
  assert.ok(after);
  assert.equal(after.reps, 13);
  assert.equal(after.lapses, 1);
  assert.equal(after.introducedAt, corrupt.introducedAt);
});

test('a card with an unreadable due date is still in the review queue', () => {
  const wordId = 'en-a1-0001';
  const memory = { [wordId]: { ...dueMemory(new Date(NOW.getTime() - DAY)), dueAt: 'not-a-date' } };
  assert.deepEqual(reviewQueue(state({ memory }), NOW), [wordId]);
});

test('closing a practice run changes no schedule, and Review still opens immediately', () => {
  const ids = Array.from({ length: 12 }, (_, index) => `en-a1-${String(index + 1).padStart(4, '0')}`);
  const memory = Object.fromEntries(ids.map((id) => [id, dueMemory(new Date(NOW.getTime() - DAY))]));
  const started = state({ memory });
  const practice = buildPracticeSession(started, 'quick', NOW, 'A1');
  assert.ok(practice);
  const step = currentStep(practice);
  assert.ok(step && step.kind === 'choice');

  // Answer wrong, then close the run — the path PR #20 repaired.
  const answered = { ...started, session: practice };
  const wrong = practice.steps.find((s) => s.kind === 'choice')!;
  const after = answer(
    { ...answered, session: { ...practice, steps: practice.steps, index: practice.steps.indexOf(wrong) } },
    false
  );
  const closed = discardSession(after);
  assert.equal(closed.session, null);

  // Practice is exposure only: no review row, no scheduling field moved.
  assert.equal(gradedRows(closed).length, 0);
  for (const id of ids) {
    const before = memory[id];
    const afterWord = closed.memory[id];
    assert.ok(afterWord);
    // Practice changes no field of the record at all.
    assert.deepEqual(afterWord, before, `the record of ${id}`);
  }

  // Review opens from the same state, and the practiced card is still due.
  const review = buildReviewSession(closed, NOW);
  assert.ok(review);
  assert.notEqual(review.steps.length, 0);
});
