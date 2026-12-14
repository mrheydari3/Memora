/**
 * The one-time conversion (WP-08).
 *
 * A store written before the ledger keeps its answers in review rows. When such
 * a store loads, those rows become ledger rows once, and the review rows are
 * never written back. Nothing is dropped:
 *
 *   - every row keeps its `id`, `wordId`, `at`, `rating`, `correct` and `source`;
 *   - the first answer of a word in time is its introduction, so it carries
 *     `newWord: true` and the new-word days survive;
 *   - a wrong answer stays a wrong graded row. A review row never stored the
 *     two sides of the answer, so `detail` is absent rather than invented, and
 *     the mistake list reads the row without them.
 *
 * The order is by instant, then id, so two runs over the same rows produce the
 * same sequence numbers and the same bytes.
 */
import type { AppState, LedgerEvent, ReviewEvent } from '../../engines/types';

export type Converted = {
  readonly ledger: LedgerEvent[];
  readonly ledgerHead: number;
  /** Answer rows the conversion wrote. */
  readonly answers: number;
  /** Words whose first answer became an introduction. */
  readonly introductions: number;
};

/** Rows in the order history happened: oldest first, id breaks a tie. */
function inTimeOrder(rows: readonly ReviewEvent[]): ReviewEvent[] {
  return [...rows].sort((a, b) => Date.parse(a.at) - Date.parse(b.at) || a.id.localeCompare(b.id));
}

export function ledgerFromReviewRows(rows: readonly ReviewEvent[]): Converted {
  const ordered = inTimeOrder(rows);
  const introduced = new Set<string>();
  let introductions = 0;
  const ledger: LedgerEvent[] = ordered.map((review, index) => {
    const first = !introduced.has(review.wordId);
    if (first) {
      introduced.add(review.wordId);
      introductions += 1;
    }
    const row: LedgerEvent = {
      seq: index + 1,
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
      ...(first ? { newWord: true as const } : {}),
    };
    return row;
  });
  return { ledger, ledgerHead: ledger.length, answers: ledger.length, introductions };
}

/**
 * The same state with its history in the ledger.
 *
 * A store that already has a ledger is returned unchanged: the conversion runs
 * once, and a second launch writes nothing new. The review rows are dropped
 * here because the field they belong to is gone from this package; the storage
 * part that held them is read one last time by the loader, which is what calls
 * this function.
 */
export function convertReviewRows(state: AppState): AppState {
  if (Array.isArray(state.ledger)) return state;
  const rows = state.reviews ?? [];
  if (rows.length === 0) return state;
  const { ledger, ledgerHead } = ledgerFromReviewRows(rows);
  const { reviews: _reviews, ...rest } = state as AppState & { reviews?: readonly ReviewEvent[] };
  return { ...rest, ledger, ledgerHead } as AppState;
}
