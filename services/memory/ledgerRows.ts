/**
 * The ledger, read the way a test needs it (WP-07).
 *
 * `reviews`, `mistakes` and `newByDay` are gone: a premise that counted them
 * asserted nothing. These are the same three answers taken from the rows, plus
 * `ledgerOf`, which seeds a state's history from the review rows a premise used
 * to write.
 */
import type { AppState, LedgerEvent, ReviewEvent } from '../engines/types';
import { ledgerAnswers, localDayOf, mistakesFromLedger, type LedgerMistake } from './ledgerProjections';

/** Answer rows that were graded: lesson and review, never practice. */
export function gradedRows(state: AppState): LedgerEvent[] {
  return ledgerAnswers(state).filter((row) => row.source !== 'practice');
}

/** Wrong answers, newest last. */
export function mistakeRows(state: AppState): LedgerMistake[] {
  return mistakesFromLedger(state);
}

/** Words introduced per local day. */
export function newWordsByDay(state: AppState): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const row of ledgerAnswers(state)) {
    if (row.newWord !== true) continue;
    const day = localDayOf(row.at);
    counts[day] = (counts[day] ?? 0) + 1;
  }
  return counts;
}

/**
 * A review row, plus the two facts only a ledger row carries: an introduction's
 * flag and a wrong answer's two sides.
 */
export type LedgerSeed = ReviewEvent & {
  newWord?: true;
  detail?: { chosen: string; expected: string };
};

function rowsAsLedger(reviews: readonly LedgerSeed[], firstSeq: number): LedgerEvent[] {
  return reviews.map((review, index) => {
    const row: LedgerEvent = {
      seq: firstSeq + index,
      id: review.id,
      key: `k-${review.id}`,
      wordId: review.wordId,
      at: review.at,
      kind: 'answer',
      source: review.source,
      rating: review.rating,
      correct: review.correct,
      exercise: review.source === 'review' ? 'rate' : 'choice',
      stateBefore: review.stateBefore ?? 'Review',
    };
    const seeded: LedgerEvent = review.detail ? { ...row, detail: review.detail } : row;
    return review.newWord === true ? { ...seeded, newWord: true } : seeded;
  });
}

/**
 * The same history as ledger rows.
 *
 * A premise that used to write `reviews: [...]` spreads this instead, so the app
 * sees the answers it is meant to see and the count stays the same.
 */
export function ledgerOf(
  reviews: readonly LedgerSeed[]
): { ledger: LedgerEvent[]; ledgerHead: number } {
  const ledger = rowsAsLedger(reviews, 1);
  return { ledger, ledgerHead: ledger.length };
}

/**
 * The state's history, with these rows after it.
 *
 * A premise that adds a session to history appends: replacing the rows would
 * forget the answers the state already had.
 */
export function ledgerAfter(
  state: AppState,
  reviews: readonly LedgerSeed[]
): { ledger: LedgerEvent[]; ledgerHead: number } {
  const before = state.ledger ?? [];
  const head = state.ledgerHead ?? before.length;
  const ledger = [...before, ...rowsAsLedger(reviews, head + 1)];
  return { ledger, ledgerHead: ledger.length };
}
