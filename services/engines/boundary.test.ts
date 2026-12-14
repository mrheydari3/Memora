/**
 * Engine boundary regressions (Phase 11, area 2).
 *
 * Every engine entry point that takes caller input must validate it before it
 * mutates state. These tests drive the functions the way a buggy or hostile
 * caller would, and assert that a rejected input leaves the state object
 * unchanged.
 *
 * The legacy shims are used on purpose: `submitAnswer` and `submitMatchRound`
 * keep their old signatures for existing call sites, and the boolean they used
 * to trust is now ignored. A test that still passes a `true` flag is therefore
 * saying something useful: the flag has no effect.
 */

import test from 'node:test';
import assert from 'node:assert/strict';

import { ALL_WORDS } from './curriculum';
import {
  attemptAnswer,
  prepareSession,
  rateReview,
  revealAnswer,
  submitAnswer,
  submitMatchRound,
  undoLastReview,
} from './session';
import { createRecord } from '../memory/model/record';
import { countsOf } from '../memory/model/legacyStore';
import { wordEvidence } from '../memory/model/projections';
import { auditLedger, overview } from './stats';
import { bootEngine } from '../memory/model/bootstrap';
import { installSchedulingEngine } from '../memory/model/live';
import { mistakesFromLedger, newWordsByDay } from '../memory/ledgerProjections';
import type { ActiveSession, AppState, ReviewEvent, Step } from './types';
import type { EngineRecord, ModelIdentity } from '../memory/model/types';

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

// Same reason as session.test.ts: a new library schedules on FSRS-7, and the
// boundary tests are about validation, not about a missing engine.
test.before(async () => {
  const boot = await bootEngine();
  assert.ok(boot.ok, 'the shipped scheduler boots for the boundary tests');
  installSchedulingEngine(boot.ok ? boot.engine : null);
});
const WORD = ALL_WORDS[0];
const OTHER = ALL_WORDS[1];
const THIRD = ALL_WORDS[2];
const FOURTH = ALL_WORDS[3];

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

function sessionOf(kind: ActiveSession['kind'], steps: Step[]): ActiveSession {
  return {
    id: 'session-1',
    kind,
    label: 'test',
    steps,
    index: 0,
    answers: [],
    total: steps.reduce((sum, step) => sum + (step.kind === 'match' ? step.pairs.length : 1), 0),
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

function choiceStep(): Step {
  return {
    kind: 'choice',
    wordId: WORD.id,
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

// FSRS-7 wrote this card: the fast trace and the model stamp are part of the
// record now, and a review card without them is refused rather than converted.
function reviewMemory(): EngineRecord {
  return {
    introducedAt: NOW.toISOString(),
    lastReviewAt: new Date(NOW.getTime() - 3 * 86_400_000).toISOString(),
    dueAt: new Date(NOW.getTime() - 86_400_000).toISOString(),
    reps: 3,
    lapses: 0,
      stability: 12,
      stabilityFast: 7,
      difficulty: 5,
      state: 'review',
      scheduledDays: 3,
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

test('D-2.2 a forged correct flag cannot credit an answer that was never offered', () => {
  const state = baseState({ session: sessionOf('practice', [choiceStep()]) });

  const after = submitAnswer(state, true, 'not-an-option', WORD.fa, NOW);

  assert.equal(after, state, 'the state must be untouched');
  assert.equal(after.session?.answers.length, 0, 'no answer recorded');
  assert.equal(after.memory[WORD.id], undefined, 'no memory created');
  assert.equal(gradedRows(after).length, 0, 'no ledger entry');
});

test('D-2.2 an option id that is not in the step cannot be answered', () => {
  const state = baseState({ session: sessionOf('practice', [choiceStep()]) });

  const after = submitAnswer(state, true, 'en-a1-9999', 'x', NOW);

  assert.equal(after, state, 'the state must be untouched');
});

test('D-2.2 a real option is resolved by the engine, not by the flag', () => {
  const state = baseState({ session: sessionOf('lesson', [choiceStep()]) });

  const correct = submitAnswer(state, false, WORD.id, WORD.fa, NOW);
  assert.equal(correct.session?.answers[0]?.correct, true, 'the engine ignores a false flag');
  assert.equal(gradedRows(correct).length, 1, 'the ledger records the real outcome');

  const wrong = submitAnswer(baseState({ session: sessionOf('lesson', [choiceStep()]) }), true, OTHER.id, WORD.fa, NOW);
  assert.equal(wrong.session?.answers[0]?.correct, false, 'the engine ignores a true flag');
});

test('D-2.1 a matching round cannot credit a word outside the round', () => {
  const step: Step = {
    kind: 'match',
    wordId: WORD.id,
    pairs: [
      { id: WORD.id, en: WORD.en, fa: WORD.fa },
      { id: OTHER.id, en: OTHER.en, fa: OTHER.fa },
      { id: THIRD.id, en: THIRD.en, fa: THIRD.fa },
    ],
  };
  const state = baseState({ session: sessionOf('lesson', [step]) });

  const after = submitMatchRound(state, [{ side: 'en', pairId: FOURTH.id }], NOW);

  assert.equal(after, state, 'a foreign id must leave the round untouched');
  assert.equal(after.session?.done, 0, 'no completion credit');
  assert.equal(gradedRows(after).length, 0, 'no ledger entries');
});

test('D-2.1 a partial matching round cannot complete the step', () => {
  const step: Step = {
    kind: 'match',
    wordId: WORD.id,
    pairs: [
      { id: WORD.id, en: WORD.en, fa: WORD.fa },
      { id: OTHER.id, en: OTHER.en, fa: OTHER.fa },
      { id: THIRD.id, en: THIRD.en, fa: THIRD.fa },
    ],
  };
  const state = baseState({ session: sessionOf('lesson', [step]) });

  const after = submitMatchRound(state, [{ side: 'en', pairId: WORD.id }], NOW);

  assert.equal(after, state, 'three pairs require three results');
});

test('D-2.1 a duplicated pair in one round is counted once', () => {
  const step: Step = {
    kind: 'match',
    wordId: WORD.id,
    pairs: [
      { id: WORD.id, en: WORD.en, fa: WORD.fa },
      { id: OTHER.id, en: OTHER.en, fa: OTHER.fa },
      { id: THIRD.id, en: THIRD.en, fa: THIRD.fa },
    ],
  };
  const state = baseState({ session: sessionOf('lesson', [step]) });

  // Two joins complete only one pair, and the repeated id is inert.
  const after = submitMatchRound(
    state,
    [
      { side: 'en', pairId: WORD.id },
      { side: 'fa', pairId: WORD.id },
      { side: 'en', pairId: OTHER.id },
      { side: 'fa', pairId: OTHER.id },
    ],
    NOW
  );

  assert.equal(after, state, 'a repeated id is not a fourth pair');
});

test('D-2.1 a complete round credits the pairs that were matched', () => {
  const step: Step = {
    kind: 'match',
    wordId: WORD.id,
    pairs: [
      { id: WORD.id, en: WORD.en, fa: WORD.fa },
      { id: OTHER.id, en: OTHER.en, fa: OTHER.fa },
    ],
  };
  // A second step keeps the session open, so the credit is observable.
  const state = baseState({ session: sessionOf('lesson', [step, { kind: 'intro', wordId: THIRD.id }]) });

  // Both pairs are joined to their own partner. The round used to be described
  // by a per-word `correct` flag, which the engine trusted; correctness now
  // comes from the joins, so a two-pair round can only be all right or all
  // wrong — one wrong join confuses two words. The mixed case is the next test.
  const after = submitMatchRound(
    state,
    [
      { side: 'en', pairId: WORD.id },
      { side: 'fa', pairId: WORD.id },
      { side: 'en', pairId: OTHER.id },
      { side: 'fa', pairId: OTHER.id },
    ],
    NOW
  );

  assert.equal(after.session?.done, 2, 'two matched pairs, two points');
  assert.equal(gradedRows(after).length, 2, 'one ledger row per pair');
  // One matched pair, one advance of each per-word counter (D-2.8). The counter
  // is a reading now: the ledger holds the answer, the record holds the state.
  assert.equal(countsOf(after.memory[WORD.id]!, wordEvidence(after, WORD.id)).correct, 1);
  assert.equal(countsOf(after.memory[OTHER.id]!, wordEvidence(after, OTHER.id)).correct, 1);
  assert.equal(countsOf(after.memory[WORD.id]!, wordEvidence(after, WORD.id)).exposures, 1);
});

test('D-2.1 a wrong join is a miss for both words it joined', () => {
  const step: Step = {
    kind: 'match',
    wordId: WORD.id,
    pairs: [
      { id: WORD.id, en: WORD.en, fa: WORD.fa },
      { id: OTHER.id, en: OTHER.en, fa: OTHER.fa },
    ],
  };
  const state = baseState({ session: sessionOf('lesson', [step, { kind: 'intro', wordId: THIRD.id }]) });

  // OTHER's English is joined to WORD's Persian, then both are joined properly.
  const after = submitMatchRound(
    state,
    [
      { side: 'en', pairId: OTHER.id },
      { side: 'fa', pairId: WORD.id },
      { side: 'en', pairId: WORD.id },
      { side: 'fa', pairId: WORD.id },
      { side: 'en', pairId: OTHER.id },
      { side: 'fa', pairId: OTHER.id },
    ],
    NOW
  );

  assert.equal(after.session?.done, 2, 'both pairs still count once');
  assert.equal(countsOf(after.memory[WORD.id]!, wordEvidence(after, WORD.id)).wrong, 1, 'the confused word is a miss');
  assert.equal(countsOf(after.memory[OTHER.id]!, wordEvidence(after, OTHER.id)).wrong, 1, 'both sides of the join are');
  assert.equal(countsOf(after.memory[WORD.id]!, wordEvidence(after, WORD.id)).correct, 0);
});

test('D-2.5 an unknown word in a restored session does not discard the session', () => {
  const steps: Step[] = [
    { kind: 'spell', wordId: 'en-removed-0001', prompt: 'gone', hint: 'r' },
    { kind: 'spell', wordId: WORD.id, prompt: WORD.en, hint: 'x' },
  ];
  const state = baseState({ session: sessionOf('lesson', steps) });

  // Recovery drops the card it can no longer show and keeps the rest.
  const prepared = prepareSession(state);
  assert.deepEqual(
    prepared.session?.steps.map((step) => step.wordId),
    [WORD.id],
    'only the unanswerable step is dropped'
  );

  // A typed call refuses the card and leaves the session alone.
  const result = attemptAnswer(state, { kind: 'text', text: WORD.en });
  assert.equal(result.ok, false, 'the card cannot be answered');
  assert.equal(result.ok === false ? result.reason : 'accepted', 'unknown-word');
  assert.ok(result.state.session, 'the session survives an unanswerable card');
  assert.equal(result.state.memory['en-removed-0001'], undefined, 'no ghost memory');
});

test('D-2.3 undo restores exactly the step it undid', () => {
  const state = baseState({
    memory: {
      [WORD.id]: reviewMemory(),
      [OTHER.id]: reviewMemory(),
      [THIRD.id]: reviewMemory(),
    },
    session: sessionOf('review', [
      { kind: 'rate', wordId: WORD.id },
      { kind: 'rate', wordId: OTHER.id },
      { kind: 'rate', wordId: THIRD.id },
    ]),
  });

  const first = rateReview(revealAnswer(state), 3, NOW);
  const second = rateReview(revealAnswer(first), 1, NOW);
  const undone = undoLastReview(second);

  assert.equal(gradedRows(undone).length, 1, 'only the second ledger row is removed');
  assert.equal(gradedRows(undone)[0]?.wordId, WORD.id);
  assert.deepEqual(undone.memory[OTHER.id], first.memory[OTHER.id], 'the second card returns to its prior schedule');
  assert.deepEqual(undone.memory[WORD.id], second.memory[WORD.id], 'the first rating is untouched');
  assert.equal(undone.session?.index, 1, 'back to the second card');

  const twice = undoLastReview(undone);
  assert.equal(gradedRows(twice).length, 0, 'undoing again removes the first step, once');
  assert.equal(twice.session?.undo.length, 0);
});

test('D-2.3 a finished session cannot be undone back into existence', () => {
  const state = baseState({
    memory: { [WORD.id]: reviewMemory() },
    session: sessionOf('review', [{ kind: 'rate', wordId: WORD.id }]),
  });

  const rated = rateReview(revealAnswer(state), 3, NOW);
  assert.equal(rated.session, null, 'one rating finishes the session');
  const undone = undoLastReview(rated);

  assert.equal(undone.session, null, 'there is nothing to reopen');
  assert.equal(undone.studyLog.length, 1, 'study time is recorded once, not duplicated');
});

test('statistics reconcile with the ledger and report a mismatch', () => {
  const review: ReviewEvent = {
    id: 'review-1',
    wordId: WORD.id,
    at: NOW.toISOString(),
    rating: 3,
    correct: true,
    source: 'review',
  };
  const consistent = baseState({ memory: { [WORD.id]: reviewMemory() }, reviews: [review] });
  assert.equal(auditLedger(consistent).aligned, true, 'a review per scheduled word reconciles');

  const skewed = baseState({ memory: { [WORD.id]: reviewMemory() } });
  const audit = auditLedger(skewed);
  assert.equal(audit.aligned, false, 'a scheduled word with no ledger row is a difference');
  assert.equal(audit.unscheduled, 1);
  assert.match(audit.notes[0] ?? '', /ledger is authoritative/);
  assert.equal(overview(skewed, NOW).totalReviews, 0, 'the ledger wins for counts');
});
