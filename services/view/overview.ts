/**
 * The one statistics surface (WP-10).
 *
 * Every screen reads its numbers from here. A screen may decide how to say a
 * number; it may not compute one. `overview` keeps its existing shape so the
 * screens change as little as possible; `wordView` replaces the four separate
 * reads a word page used to make.
 *
 * Rules this module holds:
 * - retrievability comes from the engine only, and is `null` when the card was
 *   never assessed — never a number, never `0%`;
 * - mastered and difficult come from the one rule each;
 * - a study day, a study millisecond and a practice answer are counted once,
 *   here, from the events that record them.
 */

import { getWord } from '../engines/curriculum';
import { formatDueIn } from './labels';
import { recordIsDue, recordIsOverdue, recordStateName } from '../memory/model/record';
import { masteryOf } from '../memory/model/projections';
import { weaknessOf } from '../memory/policy/ranking';
import { evidenceOf } from '../memory/policy/evidence';
import { retrievabilityFor } from '../memory/policy/schedule';
import { answeredDays } from '../memory/ledgerProjections';
import { localDateKey } from '../engines/format';
import type { AppState } from '../engines/types';

export type WordView = {
  wordId: string;
  status: 'new' | 'learning' | 'review' | 'relearning';
  mastered: boolean;
  due: string | null;
  /** "Due in" as the one formatter says it; `—` when there is no due date. */
  dueLabel: string;
  overdue: boolean;
  /** From the engine; `null` means never assessed. Never render it as a number. */
  retrievability: number | null;
  stabilityDays: number | null;
  difficulty: number | null;
  lapses: number;
  answers: number;
  lastAnswerAt: string | null;
  /** Why the one weakness rule calls this word weak; empty when it does not. */
  weakReasons: readonly string[];
};

const STATUS: Record<string, WordView['status']> = {
  New: 'new',
  Learning: 'learning',
  Review: 'review',
  Relearning: 'relearning',
};

function statusOf(state: AppState, wordId: string): WordView['status'] {
  const record = state.memory[wordId];
  if (!record || record.introducedAt === null) return 'new';
  return STATUS[recordStateName(record)] ?? 'new';
}

/**
 * One word view per (state, instant, word).
 *
 * The cache is bounded and held weakly against the state that produced it, so a
 * stale entry cannot outlive its evidence. A dictionary of 6,080 rows and a word
 * page then cost the same read (WP-13).
 */
const WORD_CACHE_LIMIT = 500;
const wordCache = new WeakMap<AppState, Map<string, WordView>>();

/** Everything a word page, a saved row or a difficult row says about one word. */
export function wordView(state: AppState, wordId: string, now: Date = new Date()): WordView {
  let byKey = wordCache.get(state);
  if (!byKey) {
    byKey = new Map();
    wordCache.set(state, byKey);
  }
  const key = `${wordId}@${now.getTime()}`;
  const cached = byKey.get(key);
  if (cached) return cached;
  const view = buildWordView(state, wordId, now);
  byKey.set(key, view);
  if (byKey.size > WORD_CACHE_LIMIT) {
    const oldest = byKey.keys().next().value;
    if (oldest !== undefined) byKey.delete(oldest);
  }
  return view;
}

function buildWordView(state: AppState, wordId: string, now: Date): WordView {
  const record = state.memory[wordId];
  const mastered = getWord(wordId) ? masteryOf(state, wordId).mastered : false;
  const weak = weaknessOf(state, wordId);
  const evidence = evidenceOf(state, wordId);
  const due = record?.dueAt ?? null;
  return {
    wordId,
    status: statusOf(state, wordId),
    mastered,
    due,
    dueLabel: due === null ? '—' : formatDueIn(due, now),
    overdue: record ? recordIsOverdue(record, now) : false,
    // A card with no record, or no schedule, has no estimate: `null`, and every
    // screen prints `—`. This is the rule that stops "0% expected recall".
    retrievability: record ? retrievabilityFor({ wordId, record, now }) : null,
    stabilityDays: record?.stability ?? null,
    difficulty: record?.difficulty ?? null,
    lapses: evidence.lapses,
    answers: evidence.answers,
    lastAnswerAt: evidence.lastAt,
    weakReasons: weak.weak ? weak.reasons : [],
  };
}

/** A word is due when it has a record and that record is due. One reading. */
export function isDue(state: AppState, wordId: string, now: Date = new Date()): boolean {
  const record = state.memory[wordId];
  return record ? recordIsDue(record, now) : false;
}

/**
 * Study days: every local day with an answer, a practice result or a study
 * entry. Statistics used to build this set by hand; the set lives here now, so
 * the number is one number.
 */
export function studyDays(state: AppState): ReadonlySet<string> {
  const days = new Set<string>();
  for (const at of answeredDays(state)) days.add(localDateKey(at));
  for (const result of state.practice) days.add(localDateKey(result.at));
  for (const entry of state.studyLog) days.add(localDateKey(entry.at));
  return days;
}

export { overview } from '../engines/stats';
export type { Overview } from '../engines/stats';
