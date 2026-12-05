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
import { emptyMemory, isDue, isOverdue, rateMemory, sanitizeMemory } from './memory';
import { answerMatches } from './persian';
import type {
  ActiveSession,
  Answer,
  AppState,
  LevelCode,
  Memory,
  PracticeMode,
  Rating,
  SessionResult,
  Step,
  StudyEntry,
  VocabWord,
} from './types';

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
  scope?: LevelCode | 'ALL';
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

/** Every introduced word that is due, soonest first. */
export function reviewQueue(state: AppState, now: Date = new Date()): string[] {
  return Object.entries(state.memory)
    .filter(
      ([wordId, memory]) =>
        Boolean(getWord(wordId)) && memory.introducedAt !== null && isDue(memory, now)
    )
    .sort((a, b) => Date.parse(a[1].due) - Date.parse(b[1].due))
    .map(([wordId]) => wordId);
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
  const today = localDateKey(now);
  const used = state.reviews.filter(
    (review) => review.source === 'review' && localDateKey(review.at) === today
  ).length;
  const allowance = Math.max(0, limit - used);
  const sessionSize = Math.min(queue.length, allowance);
  const overdue = queue.filter((wordId) => isOverdue(state.memory[wordId], now)).length;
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

function scopePool(scope: LevelCode | 'ALL'): VocabWord[] {
  if (scope === 'ALL') return ALL_WORDS;
  return getLevel(scope)?.words ?? ALL_WORDS;
}

/** Practise what has been introduced; fall back to the level's words when new. */
function practicePool(state: AppState, mode: PracticeMode, scope: LevelCode | 'ALL'): VocabWord[] {
  if (mode === 'difficult') return wordsByIds(weakWordIds(state, PRACTICE_SIZE));
  const base = scopePool(scope);
  const introduced = base.filter((word) => state.memory[word.id]?.introducedAt);
  return introduced.length >= 4 ? introduced : base;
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
  scope: LevelCode | 'ALL' = 'ALL'
): ActiveSession | null {
  const rng = makeRng(now.getTime() % 2_147_483_647);
  const pool = practicePool(state, mode, scope);
  if (pool.length < 4) return null;
  const picked = shuffle(pool, rng);
  // A weak-word pool can be too small for three distinct distractors (for
  // example hi/hello share the same Persian gloss). Keep the questions weak,
  // but draw their distractors from the whole mode scope.
  const distractorPool = scopePool(scope);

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
    label: PRACTICE_LABELS_TITLE[mode],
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
  memory: Memory;
  firstIntroduction: boolean;
};

/**
 * Lessons and reviews reschedule the word. Practice only records the exposure:
 * a lucky guess in a casual mode must never move a due date.
 */
function recordAnswer(
  memory: Memory | undefined,
  correct: boolean,
  now: Date,
  scored: boolean
): MemoryUpdate {
  const current = sanitizeMemory(memory ?? emptyMemory(now), now);
  const firstIntroduction = current.introducedAt === null;
  const base: Memory = {
    ...current,
    introducedAt: current.introducedAt ?? now.toISOString(),
    exposures: current.exposures + 1,
    correct: current.correct + (correct ? 1 : 0),
    wrong: current.wrong + (correct ? 0 : 1),
  };
  if (!scored) {
    // Practice is exposure, not introduction: it may update its own counters
    // but never assigns introducedAt or touches an FSRS field.
    return {
      memory: {
        ...current,
        exposures: current.exposures + 1,
        correct: current.correct + (correct ? 1 : 0),
        wrong: current.wrong + (correct ? 0 : 1),
      },
      firstIntroduction: false,
    };
  }

  const rating: Rating = correct ? 3 : 1;
  const scheduled = rateMemory(base, rating, now);
  return {
    memory: { ...scheduled.memory, lastRating: rating },
    firstIntroduction,
  };
}

function withAnswer(
  state: AppState,
  answers: Answer[],
  updates: { wordId: string; memory: Memory }[]
): AppState {
  const memory = { ...state.memory };
  for (const update of updates) memory[update.wordId] = update.memory;
  return {
    ...state,
    memory,
    session: state.session ? { ...state.session, answers } : state.session,
  };
}

function bumpNewDay(state: AppState, now: Date, by: number): Record<string, number> {
  if (by <= 0) return state.newByDay;
  const key = localDateKey(now);
  return { ...state.newByDay, [key]: (state.newByDay[key] ?? 0) + by };
}

function mistake(
  existing: AppState['mistakes'],
  wordId: string,
  step: Step,
  chosen: string,
  expected: string,
  now: Date
): AppState['mistakes'] {
  return [
    ...existing,
    {
      id: eventId('mistake', now),
      wordId,
      at: now.toISOString(),
      exercise: step.kind,
      chosen,
      expected,
    },
  ];
}

export function submitAnswer(
  state: AppState,
  correct: boolean,
  chosen: string,
  expected: string,
  now: Date = new Date()
): AppState {
  const session = state.session;
  if (!session || session.finished) return state;
  const step = currentStep(session);
  if (!step) return state;
  if (!getWord(step.wordId)) return discardSession(state);
  if (step.kind === 'intro' || step.kind === 'match' || step.kind === 'rate') return state;
  // One answer per step: a double tap cannot credit or penalise twice.
  if (session.feedback || session.answers.some((answer) => answer.stepIndex === session.index)) {
    return state;
  }

  const scored = session.kind !== 'practice';
  const update = recordAnswer(state.memory[step.wordId], correct, now, scored);
  const answers: Answer[] = [
    ...session.answers,
    {
      wordId: step.wordId,
      stepIndex: session.index,
      correct,
      chosen,
      expected,
      at: now.toISOString(),
    },
  ];

  const reviews =
    session.kind === 'lesson' && scored
      ? [
          ...state.reviews,
          {
            id: eventId('review', now),
            wordId: step.wordId,
            at: now.toISOString(),
            rating: (correct ? 3 : 1) as Rating,
            correct,
            source: 'lesson' as const,
          },
        ]
      : state.reviews;

  const mistakes = correct
    ? state.mistakes
    : mistake(state.mistakes, step.wordId, step, chosen, expected, now);

  const next: AppState = {
    ...state,
    reviews,
    mistakes,
    newByDay: bumpNewDay(state, now, update.firstIntroduction ? 1 : 0),
    session: {
      ...session,
      answers,
      done: session.done + 1,
      feedback: { correct, chosen, expected },
      newlyIntroduced: (session.newlyIntroduced ?? 0) + (update.firstIntroduction ? 1 : 0),
    },
  };
  return withAnswer(next, answers, [{ wordId: step.wordId, memory: update.memory }]);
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

export function submitMatchRound(
  state: AppState,
  results: { wordId: string; correct: boolean }[],
  now: Date = new Date()
): AppState {
  const session = state.session;
  if (!session || session.finished) return state;
  const step = currentStep(session);
  if (!step || step.kind !== 'match') return state;
  if (results.some((result) => !getWord(result.wordId))) return discardSession(state);
  if (session.answers.some((answer) => answer.stepIndex === session.index)) return state;

  const scored = session.kind !== 'practice';
  const answers: Answer[] = [...session.answers];
  const updates: { wordId: string; memory: Memory }[] = [];
  let reviews = state.reviews;
  let mistakes = state.mistakes;
  let firstIntroductions = 0;

  for (const result of results) {
    const update = recordAnswer(state.memory[result.wordId], result.correct, now, scored);
    updates.push({ wordId: result.wordId, memory: update.memory });
    if (update.firstIntroduction) firstIntroductions += 1;
    answers.push({
      wordId: result.wordId,
      stepIndex: session.index,
      correct: result.correct,
      chosen: 'matched pair',
      expected: 'matched pair',
      at: now.toISOString(),
    });
    if (scored) {
      reviews = [
        ...reviews,
        {
          id: eventId('review', now),
          wordId: result.wordId,
          at: now.toISOString(),
          rating: (result.correct ? 3 : 1) as Rating,
          correct: result.correct,
          source: 'lesson',
        },
      ];
    }
    if (!result.correct) {
      // Append to the in-progress list: a round can miss more than one pair,
      // and using the original state would keep only the last mistake.
      mistakes = mistake(mistakes, result.wordId, step, 'wrong pair', 'matched pair', now);
    }
  }

  const next: AppState = {
    ...state,
    reviews,
    mistakes,
    newByDay: bumpNewDay(state, now, firstIntroductions),
    session: {
      ...session,
      answers,
      done: session.done + step.pairs.length,
      newlyIntroduced: (session.newlyIntroduced ?? 0) + firstIntroductions,
    },
  };
  const withMemory = withAnswer(next, answers, updates);
  return advance(withMemory, withMemory.session as ActiveSession, now);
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

export function rateReview(state: AppState, rating: Rating, now: Date = new Date()): AppState {
  const session = state.session;
  if (!session || session.finished || session.kind !== 'review') return state;
  const step = currentStep(session);
  // Rating before the answer is revealed would be guessing, not recall.
  if (!step || step.kind !== 'rate' || !session.revealed) return state;
  if (!getWord(step.wordId)) return discardSession(state);

  const before = state.memory[step.wordId] ?? emptyMemory(now);
  const after = { ...rateMemory(before, rating, now).memory, lastRating: rating };
  const correct = rating >= 3;
  const answers: Answer[] = [
    ...session.answers,
    {
      wordId: step.wordId,
      stepIndex: session.index,
      correct,
      chosen: `rating ${rating}`,
      expected: 'self-rated',
      at: now.toISOString(),
    },
  ];
  const reviews = [
    ...state.reviews,
    {
      id: eventId('review', now),
      wordId: step.wordId,
      at: now.toISOString(),
      rating,
      correct,
      source: 'review' as const,
    },
  ];
  const next: AppState = {
    ...state,
    reviews,
    memory: { ...state.memory, [step.wordId]: after },
    session: {
      ...session,
      answers,
      done: session.done + 1,
      undo: [...session.undo, { wordId: step.wordId, before, after }],
      revealed: false,
    },
  };
  return advance(next, next.session as ActiveSession, now);
}

export function undoLastReview(state: AppState): AppState {
  const session = state.session;
  if (!session || session.kind !== 'review' || session.undo.length === 0) return state;
  const last = session.undo[session.undo.length - 1];
  let answerIndex = -1;
  for (let index = session.answers.length - 1; index >= 0; index -= 1) {
    const answer = session.answers[index];
    if (answer.wordId === last.wordId && answer.stepIndex === session.index - 1) {
      answerIndex = index;
      break;
    }
  }
  let reviewIndex = -1;
  for (let index = state.reviews.length - 1; index >= 0; index -= 1) {
    const review = state.reviews[index];
    if (review.wordId === last.wordId && review.source === 'review') {
      reviewIndex = index;
      break;
    }
  }
  const answers =
    answerIndex >= 0 ? session.answers.filter((_, index) => index !== answerIndex) : session.answers;
  const reviews =
    reviewIndex >= 0 ? state.reviews.filter((_, index) => index !== reviewIndex) : state.reviews;
  const next: AppState = {
    ...state,
    reviews,
    memory: { ...state.memory, [last.wordId]: last.before },
    session: {
      ...session,
      answers,
      done: Math.max(0, session.done - 1),
      index: Math.max(0, session.index - 1),
      undo: session.undo.slice(0, -1),
      // Back to an un-revealed card: rating always requires a fresh recall attempt.
      revealed: false,
      feedback: null,
      finished: false,
    },
  };
  return next;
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
    ([wordId, memory]) => Boolean(getWord(wordId)) && memory.introducedAt !== null && isDue(memory, now)
  ).length;
}

export function overdueCount(state: AppState, now: Date = new Date()): number {
  return Object.entries(state.memory).filter(
    ([wordId, memory]) => Boolean(getWord(wordId)) && memory.introducedAt !== null && isOverdue(memory, now)
  ).length;
}

export function introducedToday(state: AppState, now: Date = new Date()): number {
  return state.newByDay[localDateKey(now)] ?? 0;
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

/** Words worth practising: lapses, wrong answers and recorded mistakes. */
export function weakWordIds(state: AppState, limit = WEAK_LIMIT): string[] {
  return Object.entries(state.memory)
    .flatMap(([wordId, memory]) => {
      if (!memory.introducedAt || !getWord(wordId)) return [];
      const mistakes = state.mistakes.filter((entry) => entry.wordId === wordId).length;
      const score = memory.lapses * 2 + memory.wrong + mistakes * 1.5;
      return score > 0 ? [{ wordId, score }] : [];
    })
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map((entry) => entry.wordId);
}

