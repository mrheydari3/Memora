/**
 * One ranking and one weakness rule (WP-08).
 *
 * There were four orders before this file: the due timestamp, `weakWordIds`'s
 * private score, the intelligence priority list and the offline tier list. A
 * word could be first for review and ninth for practice on the same morning.
 * Now there is one order, and every builder draws from it.
 *
 * The order is lexicographic, never a weighted sum:
 *
 *   tier 0  a due learning or relearning step, by due date
 *   tier 1  an overdue review, by forgetting risk
 *   tier 2  a review due today, by the same risk
 *   tier 3  new material, in curriculum order
 *   tier 4  not due, by the lowest risk first
 *
 * `weaknessOf` is the only definition of a weak word. It answers for one word
 * and for many from the same rows, so no screen computes weakness on its own.
 * Its score breaks ties inside one reason; `rank` never reads it.
 */
import type { AppState } from '../../engines/types';
import { ALL_WORDS } from '../../engines/curriculum';
import { recordIsDue, recordIsOverdue } from '../model/record';
import type { EngineRecord } from '../model/types';
import { evidenceOf, evidenceFor } from './evidence';

const DAY = 86_400_000;

/** Curriculum position, so two words with the same signals keep a stable order. */
const POSITION = new Map<string, number>(ALL_WORDS.map((word, index) => [word.id, index]));

function positionOf(wordId: string): number {
  return POSITION.get(wordId) ?? Number.MAX_SAFE_INTEGER;
}

/**
 * 0 a due learning step, 1 an overdue review, 2 a review due today,
 * 3 new material, 4 not due. A word the engine cannot place is filler (4).
 */
export function tierOf(record: EngineRecord | null | undefined, now: Date): 0 | 1 | 2 | 3 | 4 {
  if (!record || record.introducedAt === null) return 3;
  if (!recordIsDue(record, now)) return 4;
  const learning = record.state === 'learning' || record.state === 'relearning';
  if (learning) return 0;
  return recordIsOverdue(record, now) ? 1 : 2;
}

export type RankContext = {
  now: Date;
  /** Retrievability from the engine; absent when no engine is installed. */
  retrievability?: (wordId: string) => number | null;
};

/** Risk of forgetting, `1 − R`. An unassessed card has none and sorts last. */
function riskOf(wordId: string, context: RankContext): number | null {
  const value = context.retrievability?.(wordId) ?? null;
  if (value === null || !Number.isFinite(value)) return null;
  return 1 - value;
}

function compareNullsLast(a: number | null, b: number | null, direction: 1 | -1): number {
  if (a === null && b === null) return 0;
  if (a === null) return 1;
  if (b === null) return -1;
  return (a - b) * direction;
}

function overdueDaysOf(record: EngineRecord | null | undefined, now: Date): number {
  if (!record || record.dueAt === null) return 0;
  const due = Date.parse(record.dueAt);
  if (!Number.isFinite(due)) return 0;
  return Math.max(0, Math.floor((now.getTime() - due) / DAY));
}

/**
 * The order. `wordIds` is the candidate pool; the result holds only ids the
 * store has a record for, or that are new material the curriculum names.
 */
export function rank(state: AppState, wordIds: readonly string[], context: RankContext): string[] {
  const rows = wordIds.map((wordId) => {
    const record = state.memory[wordId];
    const tier = tierOf(record, context.now);
    return {
      wordId,
      tier,
      record,
      risk: riskOf(wordId, context),
      overdueDays: overdueDaysOf(record, context.now),
      position: positionOf(wordId),
      dueAt: record?.dueAt ? Date.parse(record.dueAt) : Number.MAX_SAFE_INTEGER,
    };
  });

  rows.sort((a, b) => {
    if (a.tier !== b.tier) return a.tier - b.tier;
    if (a.tier === 0) return a.dueAt - b.dueAt || a.position - b.position;
    if (a.tier === 1 || a.tier === 2) {
      return (
        compareNullsLast(a.risk, b.risk, -1) ||
        b.overdueDays - a.overdueDays ||
        (b.record?.difficulty ?? 0) - (a.record?.difficulty ?? 0) ||
        a.position - b.position
      );
    }
    if (a.tier === 3) return a.position - b.position;
    return (
      compareNullsLast(a.risk, b.risk, 1) ||
      (a.record?.stabilityFast ?? Number.MAX_SAFE_INTEGER) -
        (b.record?.stabilityFast ?? Number.MAX_SAFE_INTEGER) ||
      a.position - b.position
    );
  });

  return rows.map((row) => row.wordId);
}

export type WeakReason =
  | 'recent-lapse'
  | 'repeated-lapses'
  | 'high-difficulty'
  | 'short-stability'
  | 'practice-misses';

export type Weakness = {
  readonly wordId: string;
  readonly weak: boolean;
  /** Ordered by directness: observed lapses first, model estimates last. */
  readonly reasons: readonly WeakReason[];
  /** Tie-break inside one reason. `rank` never reads it. */
  readonly score: number;
};

/**
 * A word is weak on what was observed, never on a model estimate alone:
 * a lapse, a wrong answer in recall, or a wrong answer in practice. Difficulty
 * and a short stability are reported beside a weak word, so the screen can say
 * why, and they never make a word weak by themselves.
 */
function weaknessFrom(state: AppState, wordId: string): Weakness {
  const evidence = evidenceOf(state, wordId);
  const record = state.memory[wordId];
  const reasons: WeakReason[] = [];
  if (evidence.lapses > 0) reasons.push('recent-lapse');
  if (evidence.lapses >= 2) reasons.push('repeated-lapses');
  if (evidence.practiceMisses > 0) reasons.push('practice-misses');
  const observed = evidence.lapses > 0 || evidence.wrong > 0 || evidence.practiceMisses > 0;
  if (observed && (record?.difficulty ?? 0) >= 7) reasons.push('high-difficulty');
  if (observed && (record?.stability ?? 0) > 0 && (record?.stability ?? 0) < 3) {
    reasons.push('short-stability');
  }
  return {
    wordId,
    weak: observed,
    reasons,
    score: evidence.lapses * 2 + evidence.wrong + evidence.practiceMisses * 1.5,
  };
}

export function weaknessOf(state: AppState, wordId: string): Weakness;
export function weaknessOf(state: AppState, wordIds: readonly string[]): Map<string, Weakness>;
export function weaknessOf(
  state: AppState,
  wordIdOrIds: string | readonly string[]
): Weakness | Map<string, Weakness> {
  if (typeof wordIdOrIds === 'string') return weaknessFrom(state, wordIdOrIds);
  const ids = wordIdOrIds;
  evidenceFor(state, ids); // one pass over the practice misses for all of them
  const out = new Map<string, Weakness>();
  for (const wordId of ids) out.set(wordId, weaknessFrom(state, wordId));
  return out;
}

/** The weak words in rank order, which is what a screen shows. */
export function weakWords(state: AppState, limit: number, context: RankContext): string[] {
  // Every introduced word the store holds. The curriculum position only breaks
  // ties, so a word the bundle cannot name yet is still ranked, not dropped.
  const ids = Object.entries(state.memory)
    .filter(([, record]) => record.introducedAt !== null)
    .map(([wordId]) => wordId);
  const weaknesses = weaknessOf(state, ids);
  const weak = ids
    .filter((wordId) => weaknesses.get(wordId)?.weak === true)
    .sort((a, b) => {
      const scoreA = weaknesses.get(a)?.score ?? 0;
      const scoreB = weaknesses.get(b)?.score ?? 0;
      if (scoreA !== scoreB) return scoreB - scoreA;
      return positionOf(a) - positionOf(b);
    });
  // Weak first, then the one order: a weak word that is also due stays ahead of
  // a weak word that is not.
  const ranked = rank(state, weak, context);
  return ranked.slice(0, limit);
}
