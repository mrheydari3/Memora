/**
 * Session engine.
 *
 * One state machine for lessons, scheduled reviews and practice. Three rules
 * hold everywhere in this file:
 *
 *   1. the denominator is fixed when the session is built, so a score can never
 *      drift as the learner answers;
 *   2. only lesson and scheduled review call the FSRS scheduler — practice
 *      records mistakes and exposures but never reschedules a word;
 *   3. every transition is a pure function of the stored state, so a reload,
 *      an undo or a double tap cannot credit the same answer twice.
 */

import {
  ALL_WORDS,
  getLevel,
  getLesson,
  getWord,
  wordsByIds,
  type Lesson,
} from './curriculum';
import {
  buildChoice,
  buildClozeStep,
  buildLessonSteps,
  buildMatch,
  buildSpell,
  makeRng,
  shuffle,
  type Rng,
} from './exercises';
import { eventId, localDateKey, startOfDay } from './format';
import { appendLedger, undoLedger, type LedgerAnswer } from './ledger';
import { createRecord, recordIsDue, recordIsOverdue, recordStateName } from '../memory/model/record';
import { identityFromStamp } from '../memory/model/identity';
import type { EngineRecord } from '../memory/model/types';
import { retrievabilityFor, scheduleAnswer } from '../memory/policy/schedule';
import { rank, weakWords } from '../memory/policy/ranking';
import { answerMatches } from './persian';
import type {
  ActiveSession,
  Answer,
  AppState,
  LevelCode,
  MemoryState,
  PracticeMode,
  PracticeScope,
  Rating,
  SessionResult,
  Step,
  StudyEntry,
  VocabWord,
} from './types';
import { allowanceUsed, newWordsByDay } from '../memory/ledgerProjections';

const PRACTICE_SIZE = 12;
const SPEED_QUESTIONS = 6;
const MATCH_ROUNDS = 2;
const WEAK_LIMIT = 8;

/** A matching round counts once per pair; an introduction is unscored. */
export function stepWeight(step: Step): number {
  if (step.kind === 'match') return step.pairs.length;
  if (step.kind === 'intro') return 0;
  return 1;
}

export function sessionProgress(session: ActiveSession): number {
  if (session.total <= 0) return 0;
  return Math.min(1, session.done / session.total);
}

export function currentStep(session: ActiveSession): Step | null {
  return session.steps[session.index] ?? null;
}

export function stepWord(step: Step | null): VocabWord | null {
  if (!step) return null;
  return getWord(step.wordId) ?? null;
}

export function expectedAnswer(step: Step): string {
  switch (step.kind) {
    case 'choice':
      return step.options.find((option) => option.correct)?.text ?? '';
    case 'spell':
      return getWord(step.wordId)?.en ?? '';
    case 'cloze':
      return step.answer;
    case 'match':
      return 'all pairs';
    default:
      return '';
  }
}

export function evaluateText(step: Step, typed: string): boolean {
  if (step.kind === 'spell') return answerMatches(typed, expectedAnswer(step));
  if (step.kind === 'cloze') return answerMatches(typed, step.answer);
  if (step.kind === 'choice') {
    const value = typed.trim();
    const option =
      step.options.find((candidate) => candidate.id === value) ??
      step.options.find((candidate) => answerMatches(value, candidate.text));
    return option?.correct ?? false;
  }
  return false;
}

// ---- Builders ---------------------------------------------------------------

function sessionBase(input: {
  id: string;
  kind: ActiveSession['kind'];
  label: string;
  steps: Step[];
  now: Date;
  mode?: PracticeMode;
  lessonId?: string;
  scope?: PracticeScope;
}): ActiveSession {
  const total = Math.max(
    1,
    input.steps.reduce((sum, step) => sum + stepWeight(step), 0)
  );
  return {
    id: input.id,
    kind: input.kind,
    ...(input.mode ? { mode: input.mode } : {}),
    ...(input.lessonId ? { lessonId: input.lessonId } : {}),
    ...(input.scope ? { scope: input.scope } : {}),
    label: input.label,
    steps: input.steps,
    index: 0,
    answers: [],
    total,
    startedAt: input.now.toISOString(),
    activeMs: 0,
    activeSince: input.now.toISOString(),
    activeIntervals: [],
    revealed: false,
    feedback: null,
    done: 0,
    finished: false,
    undo: [],
    newlyIntroduced: 0,
  };
}

export function buildLessonSession(lessonId: string, now: Date = new Date()): ActiveSession | null {
  const lesson = getLesson(lessonId);
  if (!lesson) return null;
  const rng = makeRng(now.getTime() % 2_147_483_647);
  const steps = buildLessonSteps(lesson.wordIds, rng);
  if (!steps.some((step) => stepWeight(step) > 0)) return null;
  return sessionBase({
    id: eventId('lesson', now),
    kind: 'lesson',
    lessonId: lesson.id,
    label: `${lesson.level} · ${lesson.name}`,
    steps,
    now,
  });
}

/** An unreadable due date is due now, so it sorts before real dates. */
function dueOrder(due: string | null): number {
  const parsed = due === null ? Number.NaN : Date.parse(due);
  return Number.isFinite(parsed) ? parsed : Number.NEGATIVE_INFINITY;
}

/** Every introduced word that is due, soonest first. */
export function reviewQueue(state: AppState, now: Date = new Date()): string[] {
  const due = Object.entries(state.memory)
    .filter(
      ([wordId, memory]) =>
        Boolean(getWord(wordId)) && memory.introducedAt !== null && recordIsDue(memory, now)
    )
    .map(([wordId]) => wordId);
  // One order (WP-08): a due learning step first, then an overdue review by
  // forgetting risk, then a review that falls due today.
  return rank(state, due, {
    now,
    retrievability: (wordId) => retrievabilityFor({ wordId, record: state.memory[wordId], now }),
  });
}

/**
 * What a session is studying, in words the header and the result can print.
 *
 * The chosen scope lives on the session object, and this is the one place that
 * turns the stored value into the line both screens show, so they can never
 * disagree.
 */
export function sessionScopeLabel(input: {
  kind: ActiveSession['kind'];
  label: string;
  scope?: PracticeScope;
}): string {
  if (input.kind === 'practice') {
    // The saved shelf is a place, not a level code: it prints its own name
    // rather than the stored 'SAVED' token (B15).
    if (input.scope === 'SAVED') return 'Saved words';
    return input.scope && input.scope !== 'ALL' ? input.scope : 'All levels';
  }
  // A review draws from every due word, whatever level it came from.
  if (input.kind === 'review') return 'All levels';
  // A lesson's label is "<level> · <lesson name>", so the level is its scope.
  const level = input.label.split(' · ')[0]?.trim() ?? '';
  return /^[ABC][12]$/.test(level) ? level : 'All levels';
}

export type ReviewPlan = {
  /** Every known word that is due right now. */
  due: number;
  overdue: number;
  /** The configured day-level allowance. */
  limit: number;
  /** Scheduled reviews already recorded on this local day. */
  used: number;
  /** What remains of the daily allowance. */
  allowance: number;
  /** The quiz size the Review screen and the builder both use. */
  sessionSize: number;
  /** The exact due ids for this session. */
  ids: string[];
};

/** One source for the displayed count, the button and the built session. */
export function reviewPlan(state: AppState, now: Date = new Date()): ReviewPlan {
  const queue = reviewQueue(state, now);
  const limit = Math.max(1, state.prefs.dailyReviewLimit);
  // The day's used reviews come from the ledger, which exempts Learning and
  // Relearning steps by reading `stateBefore` on the row. A card in one of those
  // states is repeating an FSRS step, not being reviewed on its schedule; a
  // fresh lesson would otherwise spend the whole limit on two-minute steps and
  // leave a due card unreachable until tomorrow.
  const used = allowanceUsed(state, now);
  const allowance = Math.max(0, limit - used);
  const sessionSize = Math.min(queue.length, allowance);
  const overdue = queue.filter((wordId) => recordIsOverdue(state.memory[wordId], now)).length;
  return {
    due: queue.length,
    overdue,
    limit,
    used,
    allowance,
    sessionSize,
    ids: queue.slice(0, sessionSize),
  };
}

export function buildReviewSession(state: AppState, now: Date = new Date()): ActiveSession | null {
  const ids = reviewPlan(state, now).ids;
  if (ids.length === 0) return null;
  const steps: Step[] = ids.map((wordId) => ({ kind: 'rate', wordId }));
  return sessionBase({
    id: eventId('review', now),
    kind: 'review',
    label: 'Scheduled review',
    steps,
    now,
  });
}

/**
 * The words a scope names. `SAVED` reads the bookmark shelf the library already
 * holds, so a saved run needs no new stored field and no migration.
 */
function scopePool(scope: PracticeScope, state: AppState): VocabWord[] {
  if (scope === 'ALL') return ALL_WORDS;
  if (scope === 'SAVED') return wordsByIds(state.bookmarks);
  return getLevel(scope)?.words ?? ALL_WORDS;
}

/**
 * One order for every mode (WP-09): the pool `rank()` gives.
 *
 * Nothing about which card comes next is drawn from chance. The words are the
 * scope's words in the one order: a due learning step, then an overdue review by
 * forgetting risk, then today's reviews, then the rest. Randomness stays for
 * what the learner sees — distractors, pair layout, audio order.
 */
function rankedWords(state: AppState, pool: readonly VocabWord[], now: Date): VocabWord[] {
  const byId = new Map(pool.map((word) => [word.id, word] as const));
  const ordered = rank(
    state,
    pool.map((word) => word.id),
    { now, retrievability: (wordId) => retrievabilityFor({ wordId, record: state.memory[wordId], now }) }
  );
  return ordered.flatMap((wordId) => {
    const word = byId.get(wordId);
    return word ? [word] : [];
  });
}

/**
 * The new-word floor (§7.2): a level run ends with up to two un-introduced
 * words, so a learner who finished today's reviews still meets new material.
 * Only a level scope fills this way; `difficult` and `saved` are deliberate.
 */
function withNewWordFloor(
  state: AppState,
  ordered: readonly VocabWord[],
  scope: PracticeScope,
  mode: PracticeMode
): VocabWord[] {
  if (scope === 'SAVED' || mode === 'difficult') return [...ordered];
  const introduced = ordered.filter((word) => state.memory[word.id]?.introducedAt);
  const fresh = ordered.filter((word) => !state.memory[word.id]?.introducedAt);
  if (introduced.length < 4 || fresh.length === 0) return [...ordered];
  const head = introduced.slice(0, PRACTICE_SIZE - 2);
  const tail = fresh.slice(0, PRACTICE_SIZE - head.length);
  return [...head, ...tail, ...introduced.slice(head.length)];
}

/** Practise what has been introduced; fall back to the level's words when new. */
function practicePool(
  state: AppState,
  mode: PracticeMode,
  scope: PracticeScope,
  now: Date
): VocabWord[] {
  // A difficult run draws from the one weakness rule, weak words first and then
  // the one order: a weak word that is also due leads the run.
  if (mode === 'difficult') {
    return wordsByIds(weakWords(state, PRACTICE_SIZE, { now }));
  }
  const base = scopePool(scope, state);
  // A saved shelf is a deliberate choice, not a level to fill up: practise the
  // words the learner kept, introduced or not.
  if (scope === 'SAVED') return rankedWords(state, base, now);
  const introduced = base.filter((word) => state.memory[word.id]?.introducedAt);
  const ordered = rankedWords(state, introduced.length >= 4 ? introduced : base, now);
  return withNewWordFloor(state, ordered, scope, mode);
}

function choicesFor(
  words: VocabWord[],
  direction: 'en-fa' | 'fa-en',
  pool: VocabWord[],
  rng: Rng,
  audio = false
): Step[] {
  return words.flatMap((word) => {
    const step = buildChoice(word, direction, pool, rng, audio);
    return step ? [step] : [];
  });
}

export function buildPracticeSession(
  state: AppState,
  mode: PracticeMode,
  now: Date = new Date(),
  scope: PracticeScope = 'ALL'
): ActiveSession | null {
  const rng = makeRng(now.getTime() % 2_147_483_647);
  const pool = practicePool(state, mode, scope, now);
  if (pool.length < 4) return null;
  // The pool is already in the one order: no shuffle decides which card is next
  // (WP-09). `rng` is for distractors and presentation only.
  const picked = pool;
  // A weak-word pool can be too small for three distinct distractors (for
  // example hi/hello share the same Persian gloss). Keep the questions weak,
  // but draw their distractors from the whole mode scope.
  const distractorPool =
    scope === 'SAVED' && pool.length < PRACTICE_SIZE ? ALL_WORDS : scopePool(scope, state);

  let steps: Step[] = [];
  switch (mode) {
    case 'quick':
      steps = choicesFor(picked.slice(0, PRACTICE_SIZE), 'en-fa', pool, rng);
      break;
    case 'reverse':
      steps = choicesFor(picked.slice(0, PRACTICE_SIZE), 'fa-en', pool, rng);
      break;
    case 'listening':
      steps = choicesFor(picked.slice(0, PRACTICE_SIZE), 'en-fa', pool, rng, true);
      break;
    case 'spelling':
      steps = picked.slice(0, PRACTICE_SIZE).map((word) => buildSpell(word));
      break;
    case 'cloze':
      steps = picked.flatMap((word) => {
        const step = buildClozeStep(word);
        return step ? [step] : [];
      });
      steps = steps.slice(0, PRACTICE_SIZE);
      break;
    case 'matching': {
      const remaining = [...picked];
      for (let round = 0; round < MATCH_ROUNDS; round += 1) {
        // Draw from the whole remaining pool: a fixed four-word slice can
        // contain duplicate glosses and produce no round at all.
        const match = buildMatch(remaining, rng);
        if (!match || match.kind !== 'match') break;
        steps.push(match);
        const used = new Set(match.pairs.map((pair) => pair.id));
        for (let index = remaining.length - 1; index >= 0; index -= 1) {
          if (used.has(remaining[index].id)) remaining.splice(index, 1);
        }
      }
      break;
    }
    case 'speed':
      steps = choicesFor(picked.slice(0, SPEED_QUESTIONS), 'en-fa', pool, rng);
      break;
    case 'difficult':
      steps = choicesFor(picked.slice(0, PRACTICE_SIZE), 'en-fa', distractorPool, rng);
      break;
    case 'mixed': {
      const builders: ((word: VocabWord) => Step | null)[] = [
        (word) => buildChoice(word, 'en-fa', pool, rng),
        (word) => buildSpell(word),
        (word) => buildChoice(word, 'fa-en', pool, rng),
        (word) => buildClozeStep(word),
      ];
      picked.slice(0, PRACTICE_SIZE).forEach((word, index) => {
        const step = builders[index % builders.length](word);
        if (step) steps.push(step);
      });
      break;
    }
  }

  if (!steps.some((step) => stepWeight(step) > 0)) return null;
  return sessionBase({
    id: eventId('practice', now),
    kind: 'practice',
    mode,
    scope,
    // A saved run says what it studied, in the session header and in the
    // result, so the shelf stays the subject after the last card (B15).
    label: scope === 'SAVED' ? 'Saved words' : PRACTICE_LABELS_TITLE[mode],
    steps,
    now,
  });
}

const PRACTICE_LABELS_TITLE: Record<PracticeMode, string> = {
  quick: 'Quick Recall',
  reverse: 'Reverse Recall',
  spelling: 'Spelling',
  listening: 'Listening',
  matching: 'Word Matching',
  cloze: 'Fill in the Blank',
  speed: 'Speed Challenge',
  difficult: 'Difficult Words',
  mixed: 'Mixed Practice',
};

// ---- Answering --------------------------------------------------------------

type MemoryUpdate = {
  /** The record after the answer, or undefined when nothing should be written. */
  record: EngineRecord | undefined;
  firstIntroduction: boolean;
  /** False when no schedule was advanced (practice, or a refused engine). */
  scheduled: boolean;
  /**
   * True when the engine could not schedule the answer at all. A refusal writes
   * no answer row (STAB-015): it changes no due date, no counter and no day.
   * A learning step that advances without a grade is not a refusal.
   */
  refused: boolean;
  /** The stored schedule was unreadable and was repaired, history kept. */
  repaired?: boolean;
};

/** The saved counters plus one answer, without a grade: practice still counts. */
function countExposure(
  saved: EngineRecord['legacy'] | undefined,
  correct: boolean
): EngineRecord['legacy'] | undefined {
  if (!saved && !correct) return saved;
  return Object.freeze({
    exposures: (saved?.exposures ?? 0) + 1,
    correct: (saved?.correct ?? 0) + (correct ? 1 : 0),
    wrong: (saved?.wrong ?? 0) + (correct ? 0 : 1),
    lastRating: saved?.lastRating ?? null,
  }) as EngineRecord['legacy'];
}

/**
 * Lessons and reviews reschedule the word. Practice only records the exposure:
 * a lucky guess in a casual mode must never move a due date.
 */
function recordAnswer(
  state: AppState,
  wordId: string,
  memory: EngineRecord | undefined,
  correct: boolean,
  now: Date,
  scored: boolean
): MemoryUpdate {
  const firstIntroduction = !memory || memory.introducedAt === null;
  if (!scored) {
    // Practice is evidence, not a schedule. Its answer is written to the ledger
    // as an ungraded row, and the schedule is left exactly as it was: a practice
    // guess must never move a due date or a state.
    //
    // It is still an answer the learner gave, so the counters say so. The
    // counters belong to the learner, not to the schedule; a word that was
    // answered often must not look untouched because the answers came from a
    // casual mode. `lastRating` is not set: no grade was given.
    const legacy = memory ? countExposure(memory.legacy, correct) : undefined;
    return {
      record: memory && legacy ? { ...memory, legacy } : memory,
      firstIntroduction: false,
      scheduled: false,
      refused: false,
      repaired: false,
    };
  }

  const rating: Rating = correct ? 3 : 1;
  // The scheduler owns the exposure and correct/wrong counters. Building them
  // here as well double-counted every scored answer. Which engine schedules is
  // decided in `services/memory/model/live.ts`, not here.
  // The raw record, not the sanitised copy: `scheduleAnswer` must be able to see
  // that the stored schedule was corrupt before it repairs it.
  const scheduled = scheduleAnswer({ wordId, record: memory, rating, now });
  if (!scheduled.ok) {
    // An activated store whose engine is not installed records the answer and
    // its counters, but does not advance a schedule with the wrong model: the
    // word stays due and the next answer schedules it once the engine is back.
    //
    // It is also not an introduction (STAB-015). The old branch reported one,
    // so the day's new-word count and the session's "new words" total credited
    // a word that has no `introducedAt` and no schedule at all.
    return {
      record: memory,
      firstIntroduction: false,
      scheduled: false,
      refused: true,
      repaired: false,
    };
  }
  return {
    record: scheduled.record,
    firstIntroduction,
    scheduled: true,
    refused: false,
    repaired: scheduled.repaired,
  };
}

/** The state a word is in before this rating, for the allowance rule. */
function stateBeforeOf(memory: EngineRecord | undefined): MemoryState {
  return recordStateName(memory);
}

function withAnswer(
  state: AppState,
  answers: Answer[],
  updates: { wordId: string; memory: EngineRecord | undefined }[]
): AppState {
  const memory = { ...state.memory };
  for (const update of updates) {
    if (update.memory === undefined) continue;
    memory[update.wordId] = update.memory;
  }
  return {
    ...state,
    memory,
    session: state.session ? { ...state.session, answers } : state.session,
  };
}

// ---- Boundary ---------------------------------------------------------------

/**
 * What a caller may hand the engine. Nothing here says "correct": the engine
 * resolves the answer against the step it is running and decides that itself.
 */
export type AnswerSubmission =
  | { kind: 'option'; optionId: string }
  | { kind: 'text'; text: string }
  | { kind: 'legacy'; chosen: string; expected: string };

export type EngineFailure =
  | 'no-session'
  | 'session-finished'
  | 'wrong-step'
  | 'unknown-word'
  | 'invalid-option'
  | 'invalid-answer'
  | 'duplicate-answer'
  | 'round-incomplete'
  | 'round-invalid'
  | 'not-revealed'
  | 'nothing-to-undo'
  | 'engine-unavailable'
  // The scheduler's own codes travel through instead of all reading as
  // "reopen Memora" (STAB-014).
  | 'invalid-record'
  | 'invalid-input'
  | 'not-scheduled'
  | 'scheduler-failed'
  | 'model-unavailable'
  | 'policy-invalid';

export type EngineResult =
  | {
      ok: true;
      state: AppState;
      /** Set when this answer repaired an unreadable schedule; history was kept. */
      repairedWordId?: string;
    }
  | { ok: false; reason: EngineFailure; state: AppState };

/**
 * A rejected input leaves the state object itself: no partial mutation, no
 * throw, and the caller can show the reason.
 */
function reject(state: AppState, reason: EngineFailure): EngineResult {
  return { ok: false, reason, state };
}

/**
 * Idempotency key for one attempt: session id, card id and the step index that
 * says which appearance of that card this is. Timestamps are deliberately not
 * part of it -- a retry arrives with a new one and must still count once.
 */
function answerKey(sessionId: string, stepIndex: number, wordId: string): string {
  return `${sessionId}:${stepIndex}:${wordId}`;
}

function keyOfAnswer(sessionId: string, answer: Answer): string {
  return answer.key ?? answerKey(sessionId, answer.stepIndex, answer.wordId);
}

type ResolvedAnswer = { correct: boolean; chosen: string; expected: string };

/** Resolve a submission against the step. Null means "this is not an answer". */
function resolveSubmission(step: Step, submission: AnswerSubmission): ResolvedAnswer | null {
  const expected = expectedAnswer(step);

  if (step.kind === 'choice') {
    const wanted =
      submission.kind === 'option'
        ? submission.optionId.trim()
        : (submission.kind === 'text' ? submission.text : submission.chosen).trim();
    if (wanted.length === 0) return null;
    // An id from the UI is matched strictly. A legacy caller may pass the
    // rendered option text instead, so text is accepted only on that path, and
    // only as an exact answer match -- never as a guess at a first gloss.
    const byId = step.options.find((option) => option.id === wanted);
    const byText =
      byId || submission.kind === 'option'
        ? undefined
        : step.options.find((option) => answerMatches(wanted, option.text));
    const option = byId ?? byText;
    if (!option) return null;
    return { correct: option.correct, chosen: option.text, expected };
  }

  const typed =
    submission.kind === 'legacy' ? submission.chosen : submission.kind === 'text' ? submission.text : null;
  if (typed === null) return null;
  const trimmed = typed.trim();
  if (trimmed.length === 0) return null;
  return { correct: evaluateText(step, trimmed), chosen: trimmed, expected };
}

/**
 * Answer the current card. The engine decides correctness; the caller only says
 * what the learner entered.
 */
export function attemptAnswer(
  state: AppState,
  submission: AnswerSubmission,
  now: Date = new Date()
): EngineResult {
  const session = state.session;
  if (!session) return reject(state, 'no-session');
  if (session.finished) return reject(state, 'session-finished');
  const step = currentStep(session);
  if (!step) return reject(state, 'wrong-step');
  if (step.kind === 'intro' || step.kind === 'match' || step.kind === 'rate') {
    return reject(state, 'wrong-step');
  }
  if (!getWord(step.wordId)) return reject(state, 'unknown-word');

  const key = answerKey(session.id, session.index, step.wordId);
  if (session.answers.some((answer) => keyOfAnswer(session.id, answer) === key)) {
    return reject(state, 'duplicate-answer');
  }

  const resolved = resolveSubmission(step, submission);
  if (!resolved) {
    return reject(state, step.kind === 'choice' ? 'invalid-option' : 'invalid-answer');
  }

  const scored = session.kind !== 'practice';
  const update = recordAnswer(state, step.wordId, state.memory[step.wordId], resolved.correct, now, scored);
  const answers: Answer[] = [
    ...session.answers,
    {
      wordId: step.wordId,
      stepIndex: session.index,
      correct: resolved.correct,
      chosen: resolved.chosen,
      expected: resolved.expected,
      at: now.toISOString(),
      key,
    },
  ];

  const correct = resolved.correct;
  const chosen = resolved.chosen;
  const expected = resolved.expected;
  const stateBefore = stateBeforeOf(state.memory[step.wordId]);
  const rating = (correct ? 3 : 1) as Rating;
  // A lesson answer writes the review row it always wrote; a practice answer
  // writes only the ledger row. Both carry one id, which is what lets the audit
  // pair the two collections row for row.
  // A row is graded only when a schedule actually advanced (STAB-015). A
  // refused engine left the card due; writing a rated row would consume the
  // daily allowance and put a rating in the history that scheduled nothing.
  const graded = scored && update.scheduled;
  const reviewId = session.kind === 'lesson' && graded ? eventId('review', now) : null;
  // A refused schedule writes no answer row at all (STAB-015, WP-08): the row is
  // written only after the engine accepts it. A refusal changes no due date, no
  // counter and no day, so nothing about it belongs in history; a counter can
  // show refusals if a later screen needs them.
  const writeRow = !update.refused;
  const ledger = writeRow ? appendLedger(state, [
    {
      id: reviewId ?? eventId('answer', now),
      key,
      wordId: step.wordId,
      at: now.toISOString(),
      source: session.kind === 'lesson' ? 'lesson' : 'practice',
      rating: graded ? rating : null,
      correct,
      exercise: step.kind,
      ...(correct ? {} : { detail: { chosen, expected } }),
      ...(update.firstIntroduction ? { newWord: true as const } : {}),
      stateBefore,
    },
  ]) : {};

  const next: AppState = {
    ...state,
    ...ledger,
    session: {
      ...session,
      answers,
      done: session.done + 1,
      feedback: { correct, chosen, expected },
      newlyIntroduced: (session.newlyIntroduced ?? 0) + (update.firstIntroduction ? 1 : 0),
    },
  };
  return {
    ok: true,
    state: withAnswer(next, answers, [{ wordId: step.wordId, memory: update.record }]),
    ...(update.repaired ? { repairedWordId: step.wordId } : {}),
  };
}

/**
 * Legacy entry point kept for existing call sites. The boolean is ignored: the
 * engine resolves the answer from `chosen` exactly as `attemptAnswer` does, so a
 * caller cannot mark anything correct. New code should call `attemptAnswer`.
 */
export function submitAnswer(
  state: AppState,
  correct: boolean,
  chosen: string,
  expected: string,
  now: Date = new Date()
): AppState {
  void correct;
  const step = state.session ? currentStep(state.session) : null;
  // Legacy contract, kept for call sites written against it: a session sitting
  // on a word that is no longer bundled is discarded. The typed path rejects
  // instead, and hydration filters such steps out before they can be reached.
  if (step && !getWord(step.wordId)) return discardSession(state);
  return attemptAnswer(state, { kind: 'legacy', chosen, expected }, now).state;
}

export function continueSession(state: AppState, now: Date = new Date()): AppState {
  const session = state.session;
  if (!session || session.finished) return state;
  const step = currentStep(session);
  if (!step) return state;

  if (session.feedback) {
    return advance(state, { ...session, feedback: null }, now);
  }
  if (step.kind === 'intro') {
    // An introduction is unscored: advancing it must not move the scored
    // counter, or the bar reaches 12 of 12 before the first answer.
    return advance(state, session, now);
  }
  if (step.kind === 'rate') {
    // A review step is shown, then revealed, then rated — never skipped.
    if (!session.revealed) return { ...state, session: { ...session, revealed: true } };
    return state;
  }
  // A scored step with no answer cannot be continued past.
  return state;
}

function advance(state: AppState, session: ActiveSession, now: Date = new Date()): AppState {
  const nextIndex = session.index + 1;
  const finished = nextIndex >= session.steps.length;
  const next: ActiveSession = {
    ...session,
    index: Math.min(nextIndex, session.steps.length),
    revealed: false,
    feedback: null,
    finished,
  };
  const nextState: AppState = { ...state, session: next };
  return finished ? finishSession(nextState, next, now) : nextState;
}

/**
 * Complete a matching round. A round counts only when it reports exactly the
 * pairs on screen, each once; the step then credits the pairs it matched.
 */
/** One side of a match the learner joined. The engine replays these taps. */
export type MatchTap = { side: 'en' | 'fa'; pairId: string };

type MatchRound =
  | { status: 'complete'; missed: Set<string> }
  | { status: 'incomplete' }
  | { status: 'invalid' };

/**
 * Replay a matching round from the learner's taps.
 *
 * The round used to arrive as a per-word `correct` flag, which the engine
 * trusted: a caller that said every pair was right scheduled every word Good
 * (STAB-020). Correctness is derived here from the joins themselves — a pair is
 * correct only if it was never part of a wrong join.
 */
export function replayMatchRound(
  step: Extract<Step, { kind: 'match' }>,
  taps: readonly MatchTap[]
): MatchRound {
  const pairs = new Map(step.pairs.map((pair) => [pair.id, pair]));
  const matched = new Set<string>();
  const missed = new Set<string>();
  let english: string | null = null;
  let persian: string | null = null;

  for (const tap of taps) {
    if ((tap.side !== 'en' && tap.side !== 'fa') || !pairs.has(tap.pairId)) {
      return { status: 'invalid' };
    }
    // A matched pair is inert: tapping it again is a no-op, not a new join.
    if (matched.has(tap.pairId)) continue;
    if (tap.side === 'en') english = tap.pairId;
    else persian = tap.pairId;
    if (english && persian) {
      if (english === persian) matched.add(english);
      else {
        missed.add(english);
        missed.add(persian);
      }
      english = null;
      persian = null;
    }
  }

  if (english !== null || persian !== null) return { status: 'incomplete' };
  if (matched.size !== step.pairs.length) return { status: 'incomplete' };
  return { status: 'complete', missed };
}

export function attemptMatch(
  state: AppState,
  taps: readonly MatchTap[],
  now: Date = new Date()
): EngineResult {
  const session = state.session;
  if (!session) return reject(state, 'no-session');
  if (session.finished) return reject(state, 'session-finished');
  const step = currentStep(session);
  if (!step || step.kind !== 'match') return reject(state, 'wrong-step');
  if (session.answers.some((answer) => answer.stepIndex === session.index)) {
    return reject(state, 'duplicate-answer');
  }
  if (!Array.isArray(taps)) return reject(state, 'round-incomplete');
  for (const pair of step.pairs) {
    if (!getWord(pair.id)) return reject(state, 'unknown-word');
  }

  const round = replayMatchRound(step, taps);
  if (round.status === 'invalid') return reject(state, 'round-invalid');
  if (round.status === 'incomplete') return reject(state, 'round-incomplete');

  const scored = session.kind !== 'practice';
  const answers: Answer[] = [...session.answers];
  const updates: { wordId: string; memory: EngineRecord | undefined }[] = [];
  const ledgerAnswers: LedgerAnswer[] = [];

  let firstIntroductions = 0;

  // Every pair of the step is credited, in the step's own order, and its
  // correctness comes from the replay rather than from the caller.
  for (const pair of step.pairs) {
    const correct = !round.missed.has(pair.id);
    const update = recordAnswer(state, pair.id, state.memory[pair.id], correct, now, scored);
    updates.push({ wordId: pair.id, memory: update.record });
    if (update.firstIntroduction) firstIntroductions += 1;
    answers.push({
      wordId: pair.id,
      stepIndex: session.index,
      correct,
      chosen: 'matched pair',
      expected: 'matched pair',
      at: now.toISOString(),
      key: answerKey(session.id, session.index, pair.id),
    });
    const key = answerKey(session.id, session.index, pair.id);
    // A matching round credits one answer per pair, so it writes one row per
    // pair: the ledger counts matched pairs, not rounds. A pair whose schedule
    // was refused writes evidence without a grade (STAB-015).
    const graded = scored && update.scheduled;
    const reviewId = graded ? eventId('review', now) : null;
    const rating = (correct ? 3 : 1) as Rating;
    const stateBefore = stateBeforeOf(state.memory[pair.id]);
    ledgerAnswers.push({
      id: reviewId ?? eventId('answer', now),
      key,
      wordId: pair.id,
      at: now.toISOString(),
      source: scored ? 'lesson' : 'practice',
      rating: graded ? rating : null,
      correct,
      exercise: 'match',
      ...(correct ? {} : { detail: { chosen: 'wrong pair', expected: 'matched pair' } }),
      stateBefore,
    });
    if (!correct) {
      // Append to the in-progress list: a round can miss more than one pair,
      // and using the original state would keep only the last mistake.

    }
  }

  const next: AppState = {
    ...state,
    ...appendLedger(state, ledgerAnswers),
    session: {
      ...session,
      answers,
      // Credit the pairs that were matched, not the size of the step.
      done: session.done + step.pairs.length,
      newlyIntroduced: (session.newlyIntroduced ?? 0) + firstIntroductions,
    },
  };
  const withMemory = withAnswer(next, answers, updates);
  return { ok: true, state: advance(withMemory, withMemory.session as ActiveSession, now) };
}

/** Legacy name, same contract: the engine replays the taps and decides. */
export function submitMatchRound(
  state: AppState,
  taps: readonly MatchTap[],
  now: Date = new Date()
): AppState {
  const step = state.session ? currentStep(state.session) : null;
  // Legacy contract: an unanswerable card discards the session. The typed path
  // rejects and hydration filters the step out before it is reached.
  if (step && !getWord(step.wordId)) return discardSession(state);
  return attemptMatch(state, taps, now).state;
}

export function revealAnswer(state: AppState): AppState {
  const session = state.session;
  if (!session || session.finished || session.revealed) return state;
  const step = currentStep(session);
  // Introductions reveal the meaning; review steps reveal the answer. Scored
  // recall steps are answered, not revealed.
  if (!step || (step.kind !== 'rate' && step.kind !== 'intro')) return state;
  return { ...state, session: { ...session, revealed: true } };
}

export function attemptRating(
  state: AppState,
  rating: Rating,
  now: Date = new Date()
): EngineResult {
  const session = state.session;
  if (!session) return reject(state, 'no-session');
  if (session.finished) return reject(state, 'session-finished');
  if (session.kind !== 'review') return reject(state, 'wrong-step');
  const step = currentStep(session);
  // Rating before the answer is revealed would be guessing, not recall.
  if (!step || step.kind !== 'rate') return reject(state, 'wrong-step');
  if (!session.revealed) return reject(state, 'not-revealed');
  if (!getWord(step.wordId)) return reject(state, 'unknown-word');

  const key = answerKey(session.id, session.index, step.wordId);
  if (session.answers.some((answer) => keyOfAnswer(session.id, answer) === key)) {
    return reject(state, 'duplicate-answer');
  }

  const stored = state.memory[step.wordId];
  const scheduled = scheduleAnswer({ wordId: step.wordId, record: stored, rating, now });
  if (!scheduled.ok) return reject(state, scheduled.reason as EngineFailure);
  const after = scheduled.record;
  const identity = identityFromStamp(after.model);
  const before = stored ?? (identity ? createRecord({ now, identity }) : after);
  // Hard is a successful recall, and both schedulers already counted it as one
  // (`correct = rating === 1 ? 0 : 1`). The stored row said otherwise, so
  // accuracy read from `correct` disagreed with the counters for the same event.
  // Existing rows are not rewritten; the grade itself was always in `rating`.
  const correct = rating > 1;
  const reviewId = eventId('review', now);
  const answers: Answer[] = [
    ...session.answers,
    {
      wordId: step.wordId,
      stepIndex: session.index,
      correct,
      chosen: `rating ${rating}`,
      expected: 'self-rated',
      at: now.toISOString(),
      key,
    },
  ];
  const next: AppState = {
    ...state,
    ...appendLedger(state, [
      {
        id: reviewId,
        key,
        wordId: step.wordId,
        at: now.toISOString(),
        source: 'review',
        rating,
        correct,
        exercise: 'rate',
        stateBefore: stateBeforeOf(before),
      },
    ]),
    memory: { ...state.memory, [step.wordId]: after },
    session: {
      ...session,
      answers,
      done: session.done + 1,
      undo: [...session.undo, { wordId: step.wordId, before, after, key, reviewId }],
      revealed: false,
    },
  };
  return {
    ok: true,
    state: advance(next, next.session as ActiveSession, now),
    ...(scheduled.repaired ? { repairedWordId: step.wordId } : {}),
  };
}

/** Legacy shim; the typed result is available through `attemptRating`. */
export function rateReview(state: AppState, rating: Rating, now: Date = new Date()): AppState {
  const step = state.session ? currentStep(state.session) : null;
  if (step && !getWord(step.wordId)) return discardSession(state);
  return attemptRating(state, rating, now).state;
}

export function attemptUndo(state: AppState, now: Date = new Date()): EngineResult {
  const session = state.session;
  if (!session || session.kind !== 'review') return reject(state, 'wrong-step');
  if (session.undo.length === 0) return reject(state, 'nothing-to-undo');
  const last = session.undo[session.undo.length - 1];
  // The exact answer and ledger row this step wrote, not the newest row for the
  // word: two appearances of one card must not be confused.
  const key = last.key ?? answerKey(session.id, session.index - 1, last.wordId);
  const answerIndex = session.answers.findIndex(
    (answer) => keyOfAnswer(session.id, answer) === key
  );
  if (answerIndex < 0) return reject(state, 'nothing-to-undo');
  // The ledger records the undo itself, not only its effect: the answer row is
  // removed and a compensating row names the sequence it voided.
  const ledger = undoLedger(state, {
    id: last.reviewId,
    key,
    undoId: eventId('undo', now),
    at: now,
  });
  const next: AppState = {
    ...state,
    ...ledger,
    memory: { ...state.memory, [last.wordId]: last.before },
    session: {
      ...session,
      answers: session.answers.filter((_, index) => index !== answerIndex),
      done: Math.max(0, session.done - 1),
      index: Math.max(0, session.index - 1),
      undo: session.undo.slice(0, -1),
      // Back to an un-revealed card: rating always requires a fresh recall attempt.
      revealed: false,
      feedback: null,
      finished: false,
    },
  };
  return { ok: true, state: next };
}

/** Legacy shim; the typed result is available through `attemptUndo`. */
export function undoLastReview(state: AppState): AppState {
  return attemptUndo(state).state;
}

function appendActiveInterval(
  intervals: { start: string; end: string }[],
  start: string,
  end: string
): { start: string; end: string }[] {
  const last = intervals.at(-1);
  if (last && Date.parse(last.end) === Date.parse(start)) {
    return [...intervals.slice(0, -1), { start: last.start, end }];
  }
  return [...intervals, { start, end }];
}

/** Close the open active interval at `now` and start a new one. */
export function noteSessionActivity(state: AppState, now: Date = new Date()): AppState {
  const session = state.session;
  if (!session || session.finished || !session.activeSince) return state;
  const start = Date.parse(session.activeSince);
  const end = now.getTime();
  if (!Number.isFinite(start) || end <= start) return state;
  const interval = { start: session.activeSince, end: now.toISOString() };
  return {
    ...state,
    session: {
      ...session,
      activeMs: (session.activeMs ?? 0) + (end - start),
      activeSince: now.toISOString(),
      activeIntervals: appendActiveInterval(session.activeIntervals ?? [], interval.start, interval.end),
    },
  };
}

/** Stop the active clock while leaving the persisted session untouched. */
export function pauseSession(state: AppState, now: Date = new Date()): AppState {
  const active = noteSessionActivity(state, now);
  const session = active.session;
  if (!session || !session.activeSince) return active;
  return { ...active, session: { ...session, activeSince: null } };
}

/** Restart the active clock after a resume; never counts the gap before it. */
export function resumeSession(state: AppState, now: Date = new Date()): AppState {
  const session = state.session;
  if (!session || session.finished || session.activeSince) return state;
  return { ...state, session: { ...session, activeSince: now.toISOString() } };
}

/** Study time excludes paused/background gaps. */
export function sessionActiveMs(session: ActiveSession, now: Date = new Date()): number {
  let total = Math.max(0, session.activeMs ?? 0);
  if (session.activeSince) {
    const start = Date.parse(session.activeSince);
    if (Number.isFinite(start)) total += Math.max(0, now.getTime() - start);
  }
  return total;
}

/** One study-log entry per local day touched by the session's active time. */
export function sessionStudyEntries(
  session: ActiveSession,
  now: Date = new Date()
): StudyEntry[] {
  const intervals = [...(session.activeIntervals ?? [])];
  if (session.activeSince) {
    const start = Date.parse(session.activeSince);
    if (Number.isFinite(start) && now.getTime() > start) {
      intervals.push({ start: session.activeSince, end: now.toISOString() });
    }
  }

  if (intervals.length === 0) {
    const ms = Math.max(0, session.activeMs ?? 0);
    return [
      {
        at: new Date(now.getTime() - ms).toISOString(),
        kind: session.kind,
        ms,
        items: session.answers.length,
      },
    ];
  }

  const days = new Map<string, { at: string; ms: number }>();
  for (const interval of intervals) {
    const start = Date.parse(interval.start);
    const end = Date.parse(interval.end);
    if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) continue;
    let cursor = start;
    while (cursor < end) {
      const nextDay = startOfDay(cursor).getTime() + 86_400_000;
      const sliceEnd = Math.min(end, nextDay);
      const key = localDateKey(cursor);
      const day = days.get(key);
      days.set(key, {
        at: day?.at ?? new Date(cursor).toISOString(),
        ms: (day?.ms ?? 0) + (sliceEnd - cursor),
      });
      cursor = sliceEnd;
    }
  }

  const entries = [...days.entries()].map(([, day]) => ({
    at: day.at,
    kind: session.kind,
    ms: day.ms,
    items: 0,
  }));
  if (entries.length === 0) {
    return [{ at: now.toISOString(), kind: session.kind, ms: 0, items: session.answers.length }];
  }
  entries[entries.length - 1].items = session.answers.length;
  return entries;
}

export function discardSession(state: AppState): AppState {
  return { ...state, session: null };
}

/**
 * Drop steps whose word is no longer in the bundled curriculum. Called when a
 * persisted session is adopted: an interrupted session continues with the cards
 * it can still show instead of being discarded whole.
 */
export function prepareSession(state: AppState): AppState {
  const session = state.session;
  if (!session) return state;
  const steps = session.steps.filter((step) => Boolean(getWord(step.wordId)));
  if (steps.length === session.steps.length) return state;
  if (steps.length === 0) return { ...state, session: null };
  // `stepWeight`, not a second copy of it: the copy counted an `intro` as 1
  // while the engine credits it 0, so a repaired session reported a total it
  // could never reach (STAB-023).
  const total = Math.max(1, steps.reduce((sum, step) => sum + stepWeight(step), 0));
  return {
    ...state,
    session: {
      ...session,
      steps,
      total,
      index: Math.min(session.index, steps.length - 1),
      done: Math.min(session.done, total),
    },
  };
}

function finishSession(state: AppState, session: ActiveSession, now: Date = new Date()): AppState {
  const studyEntries = sessionStudyEntries(session, now);
  const durationMs = studyEntries.reduce((sum, entry) => sum + entry.ms, 0);
  const words = new Map<string, boolean>();
  for (const answer of session.answers) {
    words.set(answer.wordId, (words.get(answer.wordId) ?? true) && answer.correct);
  }
  const correct = session.answers.filter((answer) => answer.correct).length;
  const result: SessionResult = {
    kind: session.kind,
    label: session.label,
    ...(session.lessonId ? { lessonId: session.lessonId } : {}),
    ...(session.mode ? { mode: session.mode } : {}),
    // 5.0.12: the result names the scope the run studied, not only the mode.
    ...(session.scope ? { scope: session.scope } : {}),
    total: session.total,
    correct,
    durationMs,
    newWords: session.newlyIntroduced ?? 0,
    words: [...words].map(([wordId, ok]) => ({ wordId, correct: ok })),
    finishedAt: now.toISOString(),
  };

  let lessons = state.lessons;
  if (session.kind === 'lesson' && session.lessonId) {
    const existing = state.lessons[session.lessonId];
    const introduced = new Set(existing?.introduced ?? []);
    for (const answer of session.answers) introduced.add(answer.wordId);
    lessons = {
      ...state.lessons,
      [session.lessonId]: {
        lessonId: session.lessonId,
        startedAt: existing?.startedAt ?? session.startedAt,
        completedAt: now.toISOString(),
        introduced: [...introduced],
      },
    };
  }

  const practice =
    session.kind === 'practice' && session.mode
      ? [
          ...state.practice,
          {
            id: eventId('practice', now),
            mode: session.mode,
            at: now.toISOString(),
            total: session.total,
            correct,
            durationMs,
          },
        ]
      : state.practice;

  return {
    ...state,
    session: null,
    lastResult: result,
    lessons,
    practice,
    studyLog: [...state.studyLog, ...studyEntries],
  };
}

// ---- Queries ----------------------------------------------------------------

export function dueCount(state: AppState, now: Date = new Date()): number {
  return Object.entries(state.memory).filter(
    ([wordId, memory]) => Boolean(getWord(wordId)) && memory.introducedAt !== null && recordIsDue(memory, now)
  ).length;
}

export function introducedToday(state: AppState, now: Date = new Date()): number {
  return newWordsByDay(state)[localDateKey(now)] ?? 0;
}

/** The next uncompleted lesson in the level, or null when the level is done. */
export function pickNextLesson(state: AppState, code?: LevelCode): string | null {
  const level = code ?? state.prefs.level;
  const lessons: Lesson[] = getLevel(level)?.lessons ?? [];
  return lessons.find((lesson) => !state.lessons[lesson.id]?.completedAt)?.id ?? null;
}

export function nextLessonId(state: AppState, code?: LevelCode): string | null {
  return pickNextLesson(state, code);
}



