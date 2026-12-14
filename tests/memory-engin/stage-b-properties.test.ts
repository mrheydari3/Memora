/**
 * Stage B — Memory Engin 7 boundary and property coverage.
 *
 * These tests answer questions the phase suites do not: is scheduling
 * deterministic for identical inputs, does an exact millisecond difference
 * stay exact across a DST change, does a card already at the interval ceiling
 * still preview and rate, what happens to NaN/Infinity/garbage, and does one
 * accepted review produce exactly one scheduling update that undo can reverse
 * byte for byte. They also re-assert, through the public entry points, that a
 * rating before reveal or a duplicate submission writes nothing, that an
 * interrupted session leaves one review behind and no duplicate, and that
 * practice cannot move any field the scheduler owns.
 *
 * The scheduler under test is the real booted FSRS-7 engine, not a double.
 */

import assert from 'node:assert/strict';
import test from 'node:test';

import { bootEngine, resetEngineBoot, type BootedEngine } from '../../services/memory/model/bootstrap';
import { installSchedulingEngine } from '../../services/memory/model/live';
import type { EngineRating, EngineRecord } from '../../services/memory/model/types';
import { scheduleAnswer } from '../../services/memory/policy/schedule';
import {
  attemptAnswer,
  attemptRating,
  attemptUndo,
  buildReviewSession,
  discardSession,
  revealAnswer,
  reviewQueue,
} from '../../services/engines/session';
import type { ActiveSession, AppState, Step } from '../../services/engines/types';
import type { StoredV4Record } from '../../services/memory/model/legacyStore';
import { ALL_WORDS } from '../../services/engines/curriculum';
import { mistakesFromLedger } from '../../services/memory/ledgerProjections';
import { recordOf } from './fixtures';
const WORD_UNDER_TEST = 'en-a1-0001';

const NOW = new Date('2026-12-07T09:00:00.000Z');
const WORD = ALL_WORDS[0];
const OTHER = ALL_WORDS[1];
const THIRD = ALL_WORDS[2];
const FOURTH = ALL_WORDS[3];

let cached: BootedEngine | null = null;

async function scheduler(): Promise<BootedEngine> {
  if (cached) return cached;
  resetEngineBoot();
  const boot = await bootEngine();
  assert.equal(boot.ok, true, 'the shipped FSRS-7 scheduler must boot');
  if (!boot.ok) throw new Error('the scheduler did not boot');
  cached = boot.engine;
  return boot.engine;
}

// A new library schedules on FSRS-7, and an answer without an installed engine
// is kept but not scheduled (STAB-015). Hydration installs it; so does this.
test.before(async () => {
  installSchedulingEngine(await scheduler());
});

function baseState(overrides: Partial<AppState> = {}): AppState {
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

function sessionOf(steps: Step[], kind: ActiveSession['kind'] = 'review'): ActiveSession {
  return {
    id: 'session-b',
    kind,
    label: 'test',
    steps,
    index: 0,
    answers: [],
    total: steps.length,
    startedAt: NOW.toISOString(),
    activeMs: 0,
    activeSince: null,
    activeIntervals: [],
    revealed: false,
    feedback: null,
    done: 0,
    finished: false,
    undo: [],
    newlyIntroduced: 0,
  };
}

// A review card as FSRS-7 wrote it: the fast trace and the stamp are part of the
// record, and a card without them is refused rather than converted.
function scheduledMemory(
  overrides: Partial<StoredV4Record> = {},
  wordId = 'corrupt-card'
): EngineRecord {
  return recordOf({
    wordId,
    due: new Date(NOW.getTime() - 3_600_000).toISOString(),
    state: 'Review',
    stability: 12,
    difficulty: 5,
    reps: 3,
    lapses: 0,
    stabilityFast: 7,
    model: {
      engine: '7.0.0',
      model: 'FSRS-7',
      library: 'ts-fsrs@6.0.1',
      weights: 's:fixture',
      policy: 'pfixture',
    },
    lastReview: new Date(NOW.getTime() - 4 * 86_400_000).toISOString(),
    introducedAt: new Date(NOW.getTime() - 10 * 86_400_000).toISOString(),
    ...overrides,
  });
}

function choiceStep(wordId = WORD.id): Step {
  return {
    kind: 'choice',
    wordId,
    direction: 'en-fa',
    prompt: WORD.en,
    options: [
      { id: WORD.id, text: WORD.fa, correct: true },
      { id: OTHER.id, text: OTHER.fa, correct: false },
      { id: THIRD.id, text: THIRD.fa, correct: false },
      { id: FOURTH.id, text: FOURTH.fa, correct: false },
    ],
  };
}

async function createdRecord(at: Date, wordId = WORD.id): Promise<EngineRecord> {
  const engine = await scheduler();
  const created = engine.adapter.create({ wordId, now: at, introducedAt: at });
  assert.equal(created.ok, true);
  if (!created.ok) throw new Error('create failed');
  return created.record;
}

async function reviewRecord(at: Date): Promise<EngineRecord> {
  const engine = await scheduler();
  let record = await createdRecord(at);
  for (const rating of [3, 3, 3] as EngineRating[]) {
    const rated = engine.adapter.rate(WORD_UNDER_TEST, record, rating, at);
    assert.equal(rated.ok, true);
    if (!rated.ok) throw new Error('rate failed');
    record = rated.record;
  }
  return record;
}

function json(value: unknown): string {
  return JSON.stringify(value);
}

test('B-1 the same record, rating and instant produce byte-identical results', async () => {
  const engine = await scheduler();
  const record = await reviewRecord(NOW);

  const first = engine.adapter.rate(WORD_UNDER_TEST, record, 3, NOW);
  const second = engine.adapter.rate(WORD_UNDER_TEST, record, 3, NOW);

  assert.equal(first.ok && second.ok, true);
  if (!first.ok || !second.ok) return;
  assert.equal(json(first.record), json(second.record), 'records differ between identical runs');
  assert.equal(json(first.event), json(second.event), 'events differ between identical runs');
  assert.equal(json(first.log), json(second.log), 'logs differ between identical runs');

  const previewOne = engine.adapter.preview(WORD_UNDER_TEST, record, NOW);
  const previewTwo = engine.adapter.preview(WORD_UNDER_TEST, record, NOW);
  assert.equal(previewOne.ok && previewTwo.ok, true);
  if (!previewOne.ok || !previewTwo.ok) return;
  assert.equal(json(previewOne.items), json(previewTwo.items), 'previews are not deterministic');
});

test('B-2 exact millisecond time survives the day DST changes', async () => {
  const engine = await scheduler();
  // 2026-03-29 is the European spring-forward day: the local day is 23 hours
  // long. The engine must measure exactly 23 hours, not snap to one calendar
  // day, and must record the instant it was given.
  const lastReview = new Date('2026-03-28T10:00:00.000Z');
  const nextMorning = new Date('2026-03-29T09:00:00.000Z');
  const record = await reviewRecord(lastReview);
  assert.equal(record.lastReviewAt, lastReview.toISOString());

  const measured = engine.adapter.retrievability(WORD_UNDER_TEST, record, nextMorning);
  assert.equal(measured.ok, true);
  if (!measured.ok) return;
  assert.ok(
    Math.abs(measured.elapsedDays - 23 / 24) < 1e-9,
    `expected exactly 23 hours of elapsed time, measured ${measured.elapsedDays} days`,
  );

  const previewed = engine.adapter.preview(WORD_UNDER_TEST, record, nextMorning);
  assert.equal(previewed.ok, true);
  if (!previewed.ok) return;
  for (const item of previewed.items) {
    assert.equal(Number.isFinite(Date.parse(item.dueAt)), true);
    assert.ok(item.intervalDays > 0, 'every preview must schedule into the future');
  }

  const rated = engine.adapter.rate(WORD_UNDER_TEST, record, 3, nextMorning);
  assert.equal(rated.ok, true);
  if (!rated.ok) return;
  assert.equal(rated.record.lastReviewAt, nextMorning.toISOString(), 'the exact instant must be recorded');
  assert.equal(
    rated.intervalDays,
    (Date.parse(rated.event.dueAt) - nextMorning.getTime()) / 86_400_000,
    'intervalDays must be exactly the due delta',
  );

  // A ten-minute learning step is fractional days, not one calendar day.
  const fresh = await createdRecord(lastReview);
  const firstRating = engine.adapter.rate(WORD_UNDER_TEST, fresh, 3, lastReview);
  assert.equal(firstRating.ok, true);
  if (!firstRating.ok) return;
  assert.ok(
    firstRating.intervalDays > 0 && firstRating.intervalDays < 1,
    'a 10m step must be a fraction of a day',
  );
});

test('B-3 a card at the interval ceiling still previews and rates, finitely', async () => {
  const engine = await scheduler();
  const ceiling = engine.policy.maximumIntervalDays;
  let record = await reviewRecord(NOW);
  let at = NOW;
  let intervalDays = 0;

  for (let round = 0; round < 40; round += 1) {
    const previewed = engine.adapter.preview(WORD_UNDER_TEST, record, at);
    assert.equal(previewed.ok, true, `preview failed at round ${round}`);
    if (!previewed.ok) return;
    for (const item of previewed.items) {
      assert.equal(Number.isFinite(Date.parse(item.dueAt)), true);
      assert.equal(item.intervalDays <= ceiling, true, `preview promised ${item.intervalDays} > ${ceiling}`);
    }

    const rated = engine.adapter.rate(WORD_UNDER_TEST, record, 4, at);
    assert.equal(rated.ok, true, `rate failed at round ${round}`);
    if (!rated.ok) return;
    intervalDays = rated.intervalDays;
    assert.equal(Number.isFinite(Date.parse(rated.record.dueAt as string)), true);
    assert.equal(rated.intervalDays <= ceiling, true, `rated ${rated.intervalDays} > ${ceiling}`);
    record = rated.record;
    at = new Date(rated.record.dueAt as string);
    if (intervalDays >= ceiling) break;
  }

  assert.equal(intervalDays >= ceiling - 1, true, `never reached the ceiling (last ${intervalDays})`);
});

test('B-4 NaN, Infinity and garbage are refused or repaired, never written as non-finite', async () => {
  const engine = await scheduler();
  const record = await reviewRecord(NOW);
  assert.notEqual(record.state, null);
  if (!record.state) return;

  const corruptions: { label: string; record: EngineRecord }[] = [
    { label: 'NaN stability', record: { ...record, stability: NaN } },
    { label: 'Infinity difficulty', record: { ...record, difficulty: Infinity } },
    { label: 'unparseable due', record: { ...record, dueAt: 'not-a-date' } },
    { label: 'missing reps', record: { ...record, reps: undefined as unknown as number } },
  ];

  for (const corruption of corruptions) {
    const rated = engine.adapter.rate(WORD_UNDER_TEST, corruption.record, 3, NOW);
    const previewed = engine.adapter.preview(WORD_UNDER_TEST, corruption.record, NOW);
    assert.equal(rated.ok, false, `${corruption.label} must not be rescheduled`);
    assert.equal(previewed.ok, false, `${corruption.label} must not be previewed`);
    if (!rated.ok) assert.equal(rated.error.code, 'invalid-record', corruption.label);
  }

  // The answer path repairs a corrupt stored schedule instead of refusing it, and
  // the record it returns carries real dates.
  const repaired = scheduleAnswer({
    wordId: 'corrupt-card',
    record: scheduledMemory({ stability: NaN, difficulty: Infinity, due: 'not-a-date' }),
    rating: 3,
    now: NOW,
  });
  assert.equal(repaired.ok, true);
  if (!repaired.ok) return;
  assert.equal(repaired.repaired, true, 'the repair is reported, not silent');
  assert.equal(Number.isFinite(Date.parse(repaired.record.dueAt ?? '')), true, 'repaired due must be a real date');
  assert.equal(Number.isFinite(repaired.record.stability), true);
  assert.equal(Number.isFinite(repaired.record.difficulty), true);
});

test('B-5 a rating before reveal is rejected and writes nothing', async () => {
  const memory = scheduledMemory();
  const state = baseState({
    memory: { [WORD.id]: memory },
    session: sessionOf([{ kind: 'rate', wordId: WORD.id }]),
  });

  const attempt = attemptRating(state, 3, NOW);

  assert.equal(attempt.ok, false);
  if (attempt.ok) return;
  assert.equal(attempt.reason, 'not-revealed');
  assert.equal(attempt.state, state, 'a rejected rating must return the state it was given');
  assert.equal((attempt.state.reviews ?? []).length, 0);
  assert.equal(json(attempt.state.memory[WORD.id]), json(memory));

  const revealed = revealAnswer(state);
  const rated = attemptRating(revealed, 3, NOW);
  assert.equal(rated.ok, true);
});

/**
 * The ledger's answer rows for a state (WP-07).
 *
 * The review rows are deleted in 5.1.0, so "exactly one of everything" is read
 * from the ledger: one answer row per accepted answer, and a graded row only
 * where the answer was graded.
 */
const answerRows = (state: AppState) => (state.ledger ?? []).filter((row) => row.kind === 'answer');
const gradedRows = (state: AppState) => answerRows(state).filter((row) => row.source !== 'practice');

test('B-6 the same answer submitted twice writes exactly one of everything', async () => {
  const state = baseState({ session: sessionOf([choiceStep()], 'lesson') });
  const submission = { kind: 'option' as const, optionId: WORD.id };

  const first = attemptAnswer(state, submission, NOW);
  assert.equal(first.ok, true);
  if (!first.ok) return;
  assert.equal(answerRows(first.state).length, 1, 'one answer row');
  assert.equal(first.state.ledger?.length, 1);
  assert.equal(first.state.session?.answers.length, 1);

  // A second tap on the same screen is refused by the answer's idempotency key
  // (session, step and word), so it cannot write a second review or a second
  // answer even though the session is still on that step.
  const second = attemptAnswer(first.state, submission, NOW);
  assert.equal(second.ok, false);
  if (second.ok) return;
  assert.equal(second.reason, 'duplicate-answer');
  assert.equal(second.state, first.state, 'a second tap must not write anything');

  // The same guard protects a retry after a save that kept the answer but not
  // the step position: the pair is refused even with the cursor rewound.
  const rewound: AppState = {
    ...first.state,
    session: { ...first.state.session!, index: 0, finished: false },
  };
  const retried = attemptAnswer(rewound, submission, NOW);
  assert.equal(retried.ok, false);
  if (retried.ok) return;
  assert.equal(retried.reason, 'duplicate-answer');
  assert.equal(answerRows(retried.state).length, 1, 'still one answer row');
  assert.equal(retried.state.ledger?.length, 1);
  assert.equal(retried.state.session?.answers.length, 1);
});

test('B-7 an interrupted session leaves one review and no duplicate step', async () => {
  const state = baseState({
    memory: { [WORD.id]: scheduledMemory(), [OTHER.id]: scheduledMemory() },
    session: sessionOf([
      { kind: 'rate', wordId: WORD.id },
      { kind: 'rate', wordId: OTHER.id },
    ]),
  });

  const revealed = revealAnswer(state);
  const rated = attemptRating(revealed, 3, NOW);
  assert.equal(rated.ok, true);
  if (!rated.ok) return;
  assert.equal(gradedRows(rated.state).length, 1, 'one graded row');
  const repsAfterOne = rated.state.memory[WORD.id].reps;
  assert.equal(repsAfterOne, state.memory[WORD.id].reps + 1, 'one rating must advance reps once');

  const interrupted = discardSession(rated.state);
  assert.equal(interrupted.session, null);

  const queue = reviewQueue(interrupted, NOW);
  assert.equal(queue.includes(WORD.id), false, 'the rated card must no longer be due');
  assert.equal(queue.includes(OTHER.id), true, 'the unrated card must stay due');

  const next = buildReviewSession(interrupted, NOW);
  assert.notEqual(next, null);
  if (!next) return;
  const ids = next.steps.map((step) => (step.kind === 'rate' ? step.wordId : ''));
  assert.equal(ids.includes(WORD.id), false, 'the new session must not repeat the rated card');
  assert.equal(answerRows(interrupted).length, 1, 'discarding must not add or remove an answer row');
  assert.equal(interrupted.memory[WORD.id].reps, repsAfterOne, 'discarding must not reschedule');
});

test('B-8 one accepted review is one review, one ledger row and one update undo reverses', async () => {
  const memory = scheduledMemory();
  const untouched = json(memory);
  const state = baseState({
    memory: { [WORD.id]: memory, [OTHER.id]: scheduledMemory() },
    session: sessionOf([
      { kind: 'rate', wordId: WORD.id },
      { kind: 'rate', wordId: OTHER.id },
    ]),
  });
  const answersBefore = gradedRows(state).length;
  const ledgerBefore = state.ledger?.length ?? 0;

  const rated = attemptRating(revealAnswer(state), 2, NOW);
  assert.equal(rated.ok, true);
  if (!rated.ok) return;

  assert.equal(gradedRows(rated.state).length, answersBefore + 1, 'one graded row per review');
  assert.equal(rated.state.ledger?.length, ledgerBefore + 1);
  assert.notEqual(json(rated.state.memory[WORD.id]), untouched, 'the schedule must move');

  const undone = attemptUndo(rated.state, NOW);
  assert.equal(undone.ok, true);
  if (!undone.ok) return;
  assert.equal(json(undone.state.memory[WORD.id]), untouched, 'undo must restore the record byte for byte');
  assert.equal(gradedRows(undone.state).length, answersBefore, 'the answer row is dropped');
  assert.equal(
    (undone.state.ledger ?? []).filter((row) => row.kind === 'undo').length,
    1,
    'and the undo names what it voided'
  );
});

test('B-9 practice cannot move a schedule field, even on a wrong answer', async () => {
  const memory = scheduledMemory({ due: new Date(NOW.getTime() + 86_400_000).toISOString() });
  // The schedule a practice answer must not touch, in the stored record's names.
  const schedulingFields = (value: EngineRecord) => ({
    dueAt: value.dueAt,
    stability: value.stability,
    stabilityFast: value.stabilityFast,
    difficulty: value.difficulty,
    state: value.state,
    reps: value.reps,
    lapses: value.lapses,
    lastReviewAt: value.lastReviewAt,
    scheduledDays: value.scheduledDays,
    learningStep: value.learningStep,
    introducedAt: value.introducedAt,
  });
  const before = schedulingFields(memory);
  const practice: ActiveSession = { ...sessionOf([choiceStep(OTHER.id)]), kind: 'practice' };
  const state = baseState({ memory: { [OTHER.id]: memory }, session: practice });

  const wrong = attemptAnswer(state, { kind: 'option', optionId: THIRD.id }, NOW);
  assert.equal(wrong.ok, true);
  if (!wrong.ok) return;

  assert.deepEqual(schedulingFields(wrong.state.memory[OTHER.id]), before);
  assert.equal(gradedRows(wrong.state).length, 0, 'practice must write no graded row');
  assert.equal(wrong.state.ledger?.length, 1, 'practice still records its answer in the ledger');
  assert.equal(mistakesFromLedger(wrong.state).length, 1, 'a wrong practice answer still records a mistake');
  assert.equal(wrong.state.session?.feedback?.correct, false);
});
