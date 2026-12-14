/**
 * Derived statistics.
 *
 * Everything on the profile, statistics, progress and home screens comes from
 * here so one definition of "mastered", "weak" and "streak" applies everywhere.
 * No function writes: the caller passes state and gets a plain view back.
 */

import { LEVELS, WORDS_PER_LESSON, getLevel, getWord } from './curriculum';
import { addDays, localDateKey, startOfDay } from './format';
import { recordIsDue, recordStateName } from '../memory/model/record';
import { countsOf } from '../memory/model/legacyStore';
import { wordEvidence } from '../memory/model/projections';
import { introducedToday, reviewPlan } from './session';
import { weakWords, weaknessOf } from '../memory/policy/ranking';
import { evidenceOf } from '../memory/policy/evidence';
import { retrievabilityFor } from '../memory/policy/schedule';
import { computeStreakStatsForDays, normalizeStreakSkips } from '../../data/streak';
import { libraryTotals, masteryOf } from '../memory/model/projections';
import {
  answeredDays,
  lastAnswerAt,
  mistakeCountsByWord,
  reviewedWordIds,
  scheduledReviewsByDay,
} from '../memory/ledgerProjections';
import type { AppState, LevelCode, VocabWord } from './types';
import type { EngineRecord } from '../memory/model/types';

export type LevelProgress = {
  code: LevelCode;
  name: string;
  blurb: string;
  introduced: number;
  learning: number;
  mastered: number;
  due: number;
  total: number;
  /** Alias kept for the progress screen's label. */
  totalAvailable: number;
  coverage: number;
  lessons: number;
  completedLessons: number;
};

export type ForecastPoint = { key: string; label: string; count: number; date: Date };
export type ActivityPoint = { key: string; label: string; count: number; target: number };
export type WeakEntry = { word: VocabWord; memory: EngineRecord; reasons: string[]; score: number };

/**
 * Scheduling state and the review ledger, reconciled.
 *
 * The ledger is the record of what was actually answered, so where the two
 * disagree the ledger wins: a word whose scheduler says it was reviewed with no
 * matching row is reported, never averaged away.
 */
export type LedgerAudit = {
  aligned: boolean;
  /** Words the scheduler has advanced that the ledger has no review for. */
  unscheduled: number;
  /** Ledger rows whose word has no scheduling record. */
  orphaned: number;
  notes: string[];
};

export function auditLedger(state: AppState): LedgerAudit {
  const reviewed = reviewedWordIds(state);
  let unscheduled = 0;
  for (const [wordId, memory] of Object.entries(state.memory)) {
    if (!getWord(wordId)) continue;
    const scheduled = memory.reps > 0 || memory.lastReviewAt !== null;
    if (scheduled && !reviewed.has(wordId)) unscheduled += 1;
  }
  let orphaned = 0;
  for (const wordId of reviewed) {
    if (!state.memory[wordId]) orphaned += 1;
  }
  const notes: string[] = [];
  if (unscheduled > 0) {
    notes.push(
      `${unscheduled} word${unscheduled === 1 ? '' : 's'} scheduled without a review in the ledger; the ledger is authoritative.`
    );
  }
  if (orphaned > 0) {
    notes.push(
      `${orphaned} review${orphaned === 1 ? '' : 's'} in the ledger have no scheduling record; the ledger is authoritative.`
    );
  }
  return { aligned: notes.length === 0, unscheduled, orphaned, notes };
}

export type Overview = {
  streak: number;
  longestStreak: number;
  reviewsToday: number;
  due: number;
  overdue: number;
  /** What remains of today's scheduled-review allowance. */
  reviewRemaining: number;
  /** The size of the next scheduled review session. */
  reviewSessionSize: number;
  reviewUsed: number;
  reviewLimit: number;
  newToday: number;
  dailyNewGoal: number;
  goalRemaining: number;
  goalComplete: boolean;
  introduced: number;
  learning: number;
  mastered: number;
  /** The mastered set itself, so a list need not call the rule per row. */
  masteredIds: ReadonlySet<string>;
  /** Scheduled review answers only; lesson answers never enter this figure. */
  totalReviews: number;
  reviewAccuracy: number;
  practiceAccuracy: number;
  studyMs: number;
  lastStudiedAt: string | null;
  daysSinceStudy: number | null;
  /** Mean finite retrievability over introduced words; `null` when there is none. */
  estimatedRetention: number | null;
  forecast: ForecastPoint[];
  activity: ActivityPoint[];
  weakness: WeakEntry[];
  levels: LevelProgress[];
  /** Scheduling and ledger agreement; false means something was reported. */
  ledger: LedgerAudit;
};

export type Achievement = {
  id: string;
  title: string;
  blurb: string;
  icon: string;
  earned: boolean;
  progress: number;
  target: number;
};

/** Word id -> level code, built once: five screens ask per level, per render. */
const LEVEL_BY_WORD = new Map<string, LevelCode>();
for (const level of LEVELS) {
  for (const word of level.words) LEVEL_BY_WORD.set(word.id, level.code);
}

type LevelTally = { introduced: number; learning: number; mastered: number; due: number };

/**
 * One pass over the learned set per state, not one pass per level. The tally is
 * cached against the state object, so every level on every screen of that state
 * reads the same counts instead of rescanning up to 6,080 records each time.
 */
const talliesByState = new WeakMap<AppState, Map<LevelCode, LevelTally>>();

function levelTallies(state: AppState): Map<LevelCode, LevelTally> {
  const cached = talliesByState.get(state);
  if (cached) return cached;
  const tallies = new Map<LevelCode, LevelTally>();
  for (const level of LEVELS) {
    tallies.set(level.code, { introduced: 0, learning: 0, mastered: 0, due: 0 });
  }
  for (const [wordId, memory] of Object.entries(state.memory)) {
    const code = LEVEL_BY_WORD.get(wordId);
    if (!code || !memory.introducedAt) continue;
    const tally = tallies.get(code);
    if (!tally) continue;
    tally.introduced += 1;
    const stateName = recordStateName(memory);
    if (stateName === 'Learning' || stateName === 'Relearning') tally.learning += 1;
    if (masteryOf(state, wordId).mastered) tally.mastered += 1;
    if (recordIsDue(memory, new Date())) tally.due += 1;
  }
  talliesByState.set(state, tallies);
  return tallies;
}

export function levelProgress(state: AppState, code: LevelCode): LevelProgress {
  const level = getLevel(code);
  const words = level?.words ?? [];
  const tally = levelTallies(state).get(code);
  const introduced = tally?.introduced ?? 0;
  const learning = tally?.learning ?? 0;
  const mastered = tally?.mastered ?? 0;
  const due = tally?.due ?? 0;

  const lessons = level?.lessons ?? [];
  return {
    code,
    name: level?.name ?? code,
    blurb: level?.blurb ?? '',
    introduced,
    learning,
    mastered,
    due,
    total: words.length,
    totalAvailable: words.length,
    coverage: words.length > 0 ? introduced / words.length : 0,
    lessons: lessons.length,
    completedLessons: lessons.filter((lesson) => state.lessons[lesson.id]?.completedAt).length,
  };
}

/** A study day is any local date with a review, a practice result or a lesson. */
function studyDays(state: AppState): Set<string> {
  const days = new Set<string>();
  for (const at of answeredDays(state)) days.add(localDateKey(at));
  for (const result of state.practice) days.add(localDateKey(result.at));
  for (const entry of state.studyLog) days.add(localDateKey(entry.at));
  return days;
}

function streaks(state: AppState, now: Date): { streak: number; longestStreak: number } {
  const stats = computeStreakStatsForDays(
    [...studyDays(state)],
    now.getTime(),
    normalizeStreakSkips(state.streakSkips ?? [], now.getTime()).map((skip) => skip.date)
  );
  return { streak: stats.current, longestStreak: stats.longest };
}

function forecast(state: AppState, now: Date): ForecastPoint[] {
  const counts = new Map<string, number>();
  const todayStart = startOfDay(now).getTime();
  for (const [wordId, memory] of Object.entries(state.memory)) {
    if (!memory.introducedAt || !getWord(wordId) || memory.dueAt === null) continue;
    const dueStart = startOfDay(memory.dueAt).getTime();
    if (!Number.isFinite(dueStart) || dueStart <= todayStart) continue;
    const key = localDateKey(memory.dueAt);
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  // The actionable bucket includes every word due now, including overdue work,
  // so it uses the same reviewPlan count as Review and Home.
  const plan = reviewPlan(state, now);
  return Array.from({ length: 7 }, (_, index) => {
    const date = addDays(startOfDay(now), index);
    const key = localDateKey(date);
    return {
      key,
      label: index === 0 ? 'Today' : date.toLocaleDateString('en-US', { weekday: 'short' }),
      count: index === 0 ? plan.due : counts.get(key) ?? 0,
      date,
    };
  });
}

function activity(state: AppState, now: Date): ActivityPoint[] {
  const counts = new Map<string, number>();
  for (const [key, count] of Object.entries(scheduledReviewsByDay(state))) {
    counts.set(key, (counts.get(key) ?? 0) + count);
  }
  return Array.from({ length: 7 }, (_, index) => {
    const date = addDays(startOfDay(now), index - 6);
    const key = localDateKey(date);
    return {
      key,
      label: date.toLocaleDateString('en-US', { weekday: 'narrow' }),
      count: counts.get(key) ?? 0,
      target: state.prefs.dailyReviewLimit,
    };
  });
}

/**
 * D-2.4 — the one place the daily new-word goal becomes words.
 *
 * The goal is a target, never a quota: below it the copy names the distance to
 * reach, at or past it the copy reports what was done. Nothing here may read as
 * a limit the learner has run out of.
 */
export type GoalCopy = {
  headline: string;
  badge: string;
  /** Shown when the goal is met, where the page already had a line for it. */
  hint: string;
};

export function goalCopy(
  view: Pick<Overview, 'newToday' | 'dailyNewGoal' | 'goalRemaining' | 'goalComplete'>
): GoalCopy {
  const words = (count: number) => (count === 1 ? 'word' : 'words');
  return {
    headline: view.goalComplete
      ? `${view.newToday} new ${words(view.newToday)} today`
      : `${view.newToday} of ${view.dailyNewGoal} new words`,
    // Compact on purpose: the badge shares a row with the reviews count at
    // 320px and 200% text, where a longer phrase does not fit.
    badge: view.goalComplete ? 'Goal met' : `${view.goalRemaining} to the goal`,
    hint: view.goalComplete
      ? 'The goal is a target, not a limit — keep going if you have time.'
      : 'This is a target, not a limit; you can pass it.',
  };
}

/**
 * The overview, built in groups, each on first read (WP-13).
 *
 * The read was 304 ms cold because every group ran whether the screen showed it
 * or not, and one of them scanned the ledger per word. Home reads the plan and
 * the streak; Statistics reads the plan, the study totals and the forecast. A
 * group is built once per view and cached on it, so a screen pays for what it
 * shows and nothing else.
 */
function computeOverview(state: AppState, now: Date): Overview {
  const once = <T>(build: () => T): (() => T) => {
    let value: T;
    let built = false;
    return () => {
      if (!built) {
        value = build();
        built = true;
      }
      return value;
    };
  };

  const entries = Object.entries(state.memory).filter(([wordId]) => Boolean(getWord(wordId)));
  const introducedMemories = () =>
    entries.map(([, memory]) => memory).filter((memory) => memory.introducedAt !== null);

  const plan = once(() => reviewPlan(state, now));
  const mastery = once(() => {
    const ids = new Set(
      entries.filter(([wordId]) => masteryOf(state, wordId).mastered).map(([wordId]) => wordId)
    );
    const introduced = introducedMemories();
    // One pass for the count and the set: Dictionary filters and marks rows from
    // the same set, so a list of 5,746 words costs one mastery read per word once.
    return {
      masteredIds: ids,
      mastered: ids.size,
      introduced: introduced.length,
      learning: introduced.filter((memory) => {
        const stateName = recordStateName(memory);
        return stateName === 'Learning' || stateName === 'Relearning';
      }).length,
    };
  });
  const totals = once(() => {
    const library = libraryTotals(state);
    const practiceTotal = state.practice.reduce((sum, result) => sum + result.total, 0);
    const practiceCorrect = state.practice.reduce((sum, result) => sum + result.correct, 0);
    return {
      library,
      reviewsToday: scheduledReviewsByDay(state)[localDateKey(now)] ?? 0,
      practiceAccuracy: practiceTotal > 0 ? practiceCorrect / practiceTotal : 0,
    };
  });
  const retention = once(() => {
    const retentions = entries
      .filter(([, memory]) => memory.introducedAt !== null)
      .map(([wordId, memory]) => retrievabilityFor({ wordId, record: memory, now }))
      .filter((value): value is number => value !== null);
    // A library with no finite retrievability has no estimate. It used to default
    // to 0, which printed "0% expected recall" for a learner who had just started.
    return retentions.length > 0
      ? retentions.reduce((sum, value) => sum + value, 0) / retentions.length
      : null;
  });
  const study = once(() => {
    const studyMs = state.studyLog.reduce((sum, entry) => sum + entry.ms, 0);
    // The newest timestamp, without sorting tens of thousands of ISO strings on
    // every commit. ISO-8601 sorts lexicographically, so a max reduce is exact.
    let lastStudiedAt: string | null = null;
    const newest = (at: string) => {
      if (lastStudiedAt === null || at > lastStudiedAt) lastStudiedAt = at;
    };
    const newestAnswer = lastAnswerAt(state);
    if (newestAnswer !== null) newest(newestAnswer);
    for (const result of state.practice) newest(result.at);
    for (const entry of state.studyLog) newest(entry.at);
    return { studyMs, lastStudiedAt };
  });
  const weakness = once(() => {
    // The one weakness rule and the one order (WP-08). This screen used to build
    // its own score beside the ranking; now it reads the same rows and reasons.
    const weakIds = weakWords(state, 8, {
      now,
      retrievability: (wordId) => retrievabilityFor({ wordId, record: state.memory[wordId], now }),
    });
    const weaknesses = weaknessOf(state, weakIds);
    const list: WeakEntry[] = weakIds.flatMap((wordId) => {
      const word = getWord(wordId);
      const memory = state.memory[wordId];
      const weak = weaknesses.get(wordId);
      if (!word || !memory || !weak) return [];
      const evidence = evidenceOf(state, wordId);
      const reasons: string[] = [];
      if (evidence.lapses > 0) {
        reasons.push(`${evidence.lapses} lapse${evidence.lapses === 1 ? '' : 's'}`);
      }
      if (evidence.wrong > 0) reasons.push(`${evidence.wrong} missed in recall`);
      if (evidence.practiceMisses > 0) {
        reasons.push(`${evidence.practiceMisses} missed in practice`);
      }
      return [{ word, memory, reasons, score: weak.score }];
    });
    return list;
  });
  const streak = once(() => streaks(state, now));
  const forecastPoints = once(() => forecast(state, now));
  const activityPoints = once(() => activity(state, now));
  const levels = once(() => LEVELS.map((level) => levelProgress(state, level.code)));
  const ledgerAudit = once(() => auditLedger(state));

  const newToday = introducedToday(state, now);
  const dailyNewGoal = state.prefs.dailyNewGoal;
  const goalRemaining = Math.max(0, dailyNewGoal - newToday);

  return {
    get streak() {
      return streak().streak;
    },
    get longestStreak() {
      return streak().longestStreak;
    },
    get reviewsToday() {
      return totals().reviewsToday;
    },
    get due() {
      return plan().due;
    },
    get overdue() {
      return plan().overdue;
    },
    get reviewRemaining() {
      return plan().allowance;
    },
    get reviewSessionSize() {
      return plan().sessionSize;
    },
    get reviewUsed() {
      return plan().used;
    },
    get reviewLimit() {
      return plan().limit;
    },
    newToday,
    dailyNewGoal,
    goalRemaining,
    goalComplete: newToday >= dailyNewGoal,
    get introduced() {
      return mastery().introduced;
    },
    get learning() {
      return mastery().learning;
    },
    get mastered() {
      return mastery().mastered;
    },
    get masteredIds() {
      return mastery().masteredIds;
    },
    get totalReviews() {
      return totals().library.reviews;
    },
    get reviewAccuracy() {
      return totals().library.accuracy;
    },
    get practiceAccuracy() {
      return totals().practiceAccuracy;
    },
    get studyMs() {
      return study().studyMs;
    },
    get lastStudiedAt() {
      return study().lastStudiedAt;
    },
    get daysSinceStudy() {
      const at = study().lastStudiedAt;
      return at
        ? Math.round((startOfDay(now).getTime() - startOfDay(at).getTime()) / 86_400_000)
        : null;
    },
    get estimatedRetention() {
      return retention();
    },
    get forecast() {
      return forecastPoints();
    },
    get activity() {
      return activityPoints();
    },
    get weakness() {
      return weakness();
    },
    get levels() {
      return levels();
    },
    get ledger() {
      return ledgerAudit();
    },
  };
}

/**
 * The overview, shared per (state, instant).
 *
 * Home, Review, Practice, Profile and Statistics all derive the same view, and
 * a tab navigator keeps them mounted while a session commits an answer. Without
 * this cache the same whole-history scan runs once per mounted screen per
 * answer; with it, once per state. The inputs are the state object identity and
 * the clock, so the cache can never return a view computed from other data, and
 * the entries are held weakly against the state that produced them.
 */
const overviewByState = new WeakMap<AppState, { at: number; view: Overview }[]>();

export function overview(state: AppState, now: Date = new Date()): Overview {
  const at = now.getTime();
  const entries = overviewByState.get(state);
  if (entries) {
    for (const entry of entries) if (entry.at === at) return entry.view;
  }
  const view = computeOverview(state, now);
  const next = entries ?? [];
  next.push({ at, view });
  if (next.length > 4) next.shift();
  overviewByState.set(state, next);
  return view;
}

/** Milestones are earned from measured state, never from a tap. */
export function achievements(state: AppState, view: Overview): Achievement[] {
  const completedLessons = Object.values(state.lessons).filter((lesson) => lesson.completedAt).length;
  const perfectLesson = Object.values(state.lessons).some(
    (lesson) => lesson.completedAt !== null && lesson.introduced.length >= WORDS_PER_LESSON
  );
  const bestLevel = view.levels.reduce(
    (best, level) => (level.introduced > best.introduced ? level : best),
    view.levels[0]
  );

  return [
    {
      id: 'first-word',
      title: 'First word',
      blurb: 'Introduce your first word',
      icon: 'sparkle',
      earned: view.introduced >= 1,
      progress: Math.min(view.introduced, 1),
      target: 1,
    },
    {
      id: 'ten-words',
      title: 'Ten words',
      blurb: 'Introduce ten words',
      icon: 'book',
      earned: view.introduced >= 10,
      progress: Math.min(view.introduced, 10),
      target: 10,
    },
    {
      id: 'first-lesson',
      title: 'First lesson',
      blurb: 'Complete a lesson',
      icon: 'check',
      earned: completedLessons >= 1,
      progress: Math.min(completedLessons, 1),
      target: 1,
    },
    {
      id: 'first-review',
      title: 'First review',
      blurb: 'Complete a scheduled review',
      icon: 'clock',
      earned: view.totalReviews >= 1,
      progress: Math.min(view.totalReviews, 1),
      target: 1,
    },
    {
      id: 'streak-3',
      title: 'Three-day streak',
      blurb: 'Study three days in a row',
      icon: 'flame',
      earned: view.streak >= 3,
      progress: Math.min(view.streak, 3),
      target: 3,
    },
    {
      id: 'streak-7',
      title: 'Week streak',
      blurb: 'Study seven days in a row',
      icon: 'trophy',
      earned: view.streak >= 7,
      progress: Math.min(view.streak, 7),
      target: 7,
    },
    {
      id: 'hundred-reviews',
      title: '100 reviews',
      blurb: 'Record one hundred reviews',
      icon: 'chart',
      earned: view.totalReviews >= 100,
      progress: Math.min(view.totalReviews, 100),
      target: 100,
    },
    {
      id: 'level-mastered',
      title: 'Level complete',
      blurb: 'Introduce every word in a level',
      icon: 'layers',
      earned: view.levels.some((level) => level.total > 0 && level.coverage >= 1),
      progress: bestLevel ? bestLevel.introduced : 0,
      target: bestLevel ? Math.max(1, bestLevel.total) : 1,
    },
    {
      id: 'perfect-lesson',
      title: 'Clean sweep',
      blurb: 'Finish a lesson with every word answered',
      icon: 'target',
      earned: perfectLesson,
      progress: perfectLesson ? 1 : 0,
      target: 1,
    },
  ];
}
