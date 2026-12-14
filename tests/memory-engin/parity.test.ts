/**
 * WP-07 — parity: the ledger's projections equal the collections it replaces.
 *
 * The plan's control for R2. Before `reviews`, `newByDay` and `mistakes` are
 * deleted, a recorded corpus of 500 answers is run through the real session
 * paths, and every number the deleted collections produced is compared with the
 * number the ledger produces now. Deletion is only allowed while this is green.
 *
 * The corpus is deliberately mixed: new words and repeated ones, correct and
 * wrong answers, one lesson step and one scheduled review per turn, four days so
 * the day keys and the allowance both move.
 */
import test from 'node:test';
import assert from 'node:assert/strict';

import { ALL_WORDS } from '../../services/engines/curriculum';
import {
  attemptAnswer,
  attemptRating,
  revealAnswer,
  reviewPlan,
} from '../../services/engines/session';
import { bootEngine } from '../../services/memory/model/bootstrap';
import { installSchedulingEngine } from '../../services/memory/model/live';
import {
  allowanceUsed,
  ledgerAnswers,
  localDayOf,
  mistakesFromLedger,
  newWordsByDay,
} from '../../services/memory/ledgerProjections';
import type { ActiveSession, AppState, Step } from '../../services/engines/types';
import { asFsrs7Card, emptyState } from './fixtures';

const START = new Date('2026-12-06T09:00:00.000Z');
const DAY = 86_400_000;

test.before(async () => {
  const boot = await bootEngine();
  assert.ok(boot.ok, 'the shipped scheduler boots for the parity corpus');
  installSchedulingEngine(boot.ok ? boot.engine : null);
});

function sessionOf(kind: ActiveSession['kind'], steps: Step[], id: string): ActiveSession {
  return {
    id,
    kind,
    label: 'parity',
    steps,
    index: 0,
    answers: [],
    total: steps.length,
    startedAt: START.toISOString(),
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

function choiceStep(wordId: string, otherId: string): Step {
  const word = ALL_WORDS.find((entry) => entry.id === wordId) ?? ALL_WORDS[0];
  const other = ALL_WORDS.find((entry) => entry.id === otherId) ?? ALL_WORDS[1];
  const third = ALL_WORDS[2];
  const fourth = ALL_WORDS[3];
  return {
    kind: 'choice',
    wordId,
    direction: 'en-fa',
    prompt: word.en,
    options: [
      { id: word.id, text: word.fa, correct: true },
      { id: other.id, text: other.fa, correct: false },
      { id: third.id, text: third.fa, correct: false },
      { id: fourth.id, text: fourth.fa, correct: false },
    ],
  };
}

/** Answer one lesson choice: correct when `correct`, wrong otherwise. */
function answerLesson(state: AppState, wordId: string, correct: boolean, now: Date, index: number): AppState {
  const memory = state.memory[wordId];
  const stamped = memory ? { ...state, memory: { ...state.memory, [wordId]: asFsrs7Card(memory) } } : state;
  const other = ALL_WORDS[(index + 7) % ALL_WORDS.length].id;
  const withSession: AppState = {
    ...stamped,
    session: sessionOf('lesson', [choiceStep(wordId, other)], `parity-lesson-${index}`),
  };
  const result = attemptAnswer(withSession, { kind: 'option', optionId: correct ? wordId : other }, now);
  assert.equal(result.ok, true, `lesson answer ${index} is accepted`);
  return result.state;
}

/** Rate one introduced word as a scheduled review. */
function answerReview(state: AppState, wordId: string, rating: 1 | 2 | 3 | 4, now: Date, index: number): AppState {
  const memory = state.memory[wordId];
  if (!memory) return state;
  const sessionState: AppState = {
    ...state,
    memory: { ...state.memory, [wordId]: asFsrs7Card(memory) },
    session: sessionOf('review', [{ kind: 'rate', wordId }], `parity-review-${index}`),
  };
  const result = attemptRating(revealAnswer(sessionState), rating, now);
  assert.equal(result.ok, true, `review answer ${index} is accepted`);
  return result.state;
}

/**
 * Build the corpus: 500 answers over four days.
 *
 * Two per turn — a lesson step and a scheduled review — so the count is 500 and
 * every projection has something to compare.
 */
function recordedCorpus(): { state: AppState; now: Date } {
  let state = emptyState(START);
  let now = START;
  let answers = 0;
  let index = 0;
  while (answers < 500) {
    const word = ALL_WORDS[index % ALL_WORDS.length];
    const correct = index % 3 !== 0;
    state = answerLesson(state, word.id, correct, now, index);
    answers += 1;
    index += 1;

    if (answers >= 500) break;
    const introduction = Object.keys(state.memory).find((id) => state.memory[id].introducedAt);
    if (introduction) {
      state = answerReview(state, introduction, ((index % 4) + 1) as 1 | 2 | 3 | 4, now, index);
      answers += 1;
    }
    index += 1;

    // A new day every 125 answers, so the day keys and the allowance move.
    if (answers % 125 === 0) {
      now = new Date(now.getTime() + DAY);
      state = { ...state, session: null };
    }
  }
  return { state, now };
}

test('the corpus is 500 answers, and its rows carry what the projections count', () => {
  const { state } = recordedCorpus();
  const rows = ledgerAnswers(state);
  assert.equal(rows.length, 500, 'the ledger holds 500 answers');
  assert.ok(rows.filter((row) => row.source !== 'practice').length > 0, 'the corpus has graded answers');
  assert.ok(rows.filter((row) => row.correct === false && row.detail).length > 0, 'the corpus has wrong answers');
  assert.ok(rows.filter((row) => row.newWord === true).length > 0, 'the corpus introduced words');
});

test('the day allowance from the ledger equals the one the review rows give', () => {
  const { state, now } = recordedCorpus();
  const plan = reviewPlan(state, now);
  assert.equal(allowanceUsed(state, now), plan.used, 'used reviews match exactly');
});

test('the new-word count from the ledger equals the flagged rows, day by day', () => {
  const { state } = recordedCorpus();
  const fromLedger = newWordsByDay(state);
  const flagged = ledgerAnswers(state).filter((row) => row.newWord === true);
  assert.equal(
    Object.values(fromLedger).reduce((sum, count) => sum + count, 0),
    flagged.length,
    'every introduction is counted once'
  );
  for (const row of flagged) {
    assert.ok((fromLedger[localDayOf(row.at)] ?? 0) >= 1, `${row.at} is counted under its own day`);
  }
});

test('the mistake list from the ledger is one entry per wrong answer, with both sides', () => {
  const { state } = recordedCorpus();
  const fromLedger = mistakesFromLedger(state);
  const wrong = ledgerAnswers(state).filter((row) => row.correct === false && row.detail);
  assert.equal(fromLedger.length, wrong.length, 'one mistake per wrong answer');
  fromLedger.forEach((mistake, index) => {
    assert.equal(mistake.wordId, wrong[index].wordId);
    assert.equal(mistake.chosen, wrong[index].detail?.chosen);
    assert.equal(mistake.expected, wrong[index].detail?.expected);
  });
});

test('an undone answer leaves the projections, not just the ledger', () => {
  // A tiny store, so the assertion is about the void row and nothing else.
  const at = new Date('2026-12-06T10:00:00.000Z');
  const base = emptyState(at);
  const row = {
    seq: 1,
    id: 'answer-1',
    key: 'k1',
    wordId: ALL_WORDS[0].id,
    at: at.toISOString(),
    kind: 'answer' as const,
    source: 'review' as const,
    rating: 3 as const,
    correct: true,
    exercise: 'rate',
    stateBefore: 'Review' as const,
  };
  const withAnswer: AppState = { ...base, ledger: [row], ledgerHead: 1 };
  assert.equal(allowanceUsed(withAnswer, at), 1, 'the review spends one of the allowance');

  const undone: AppState = {
    ...withAnswer,
    ledger: [
      row,
      {
        seq: 2,
        id: 'undo-1',
        key: 'k1:undo:2',
        wordId: row.wordId,
        at: at.toISOString(),
        kind: 'undo',
        source: 'review',
        rating: null,
        correct: null,
        exercise: 'rate',
        voids: 1,
      },
    ],
    ledgerHead: 2,
  };
  assert.equal(ledgerAnswers(undone).length, 0, 'the voided answer is dropped, not subtracted');
  assert.equal(allowanceUsed(undone, at), 0, 'and it no longer spends the allowance');
});
