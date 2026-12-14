/**
 * Ledger backfill planner (Memory Engin 7.0, Phase 4).
 *
 * Phase 3 introduced the ledger where it was introduced, and left everything
 * answered before it in the review rows, reported as `history`. This module
 * plans the one-way move of that history into the ledger: a row per review row,
 * newest first.
 *
 * Why newest first, and why that is the whole safety story:
 *
 *   - the ledger's coverage must remain a contiguous run ending at the newest
 *     answer, with only older rows uncovered. Phase 3's audit already calls that
 *     "history is a strict prefix", and it stays true after every partial step;
 *   - an interrupted, bounded or refused run therefore never leaves "half a
 *     history that looks whole": whatever it covered is a suffix, what remains
 *     is counted, and the next run continues from the same place;
 *   - it makes a run resumable without a progress marker: the count of uncovered
 *     rows *is* the position.
 *
 * A backfilled row is a copy, not a derivation: id, word, instant, rating,
 * correctness and source are the review row's own values. The exercise is
 * `unknown` because a review row never recorded which exercise produced it, and
 * the key is `history:<reviewId>` because the original answer key was never
 * stored. `backfilled: true` keeps it distinguishable from an observed row.
 */

import { ledgerHead } from '../../engines/ledger';
import type { AppState, LedgerEvent, ReviewEvent } from '../../engines/types';
import type { EventLedgerAudit } from '../../engines/ledger';
import { auditEventLedger } from '../../engines/ledger';

/** The key a backfilled row is idempotent by. Never collides with an answer key. */
export function backfillKey(reviewId: string): string {
  return `history:${reviewId}`;
}

export type BackfillPlan = {
  state: AppState;
  /** Rows this plan would append. */
  rows: LedgerEvent[];
  /** Review rows still uncovered after this plan. */
  historyRemaining: number;
  /** Uncovered rows this plan could have covered. */
  historyBefore: number;
  /** Rows already covered by an existing ledger row. */
  covered: number;
  /** True when a ledger row already exists for every review row. */
  complete: boolean;
  /** The store's ledger is not a prefix and was left alone. */
  misaligned: boolean;
  /**
   * Why nothing can be planned: the ledger disagrees with the review rows, so
   * copying more rows would preserve a broken shape rather than fix it.
   */
  audit: EventLedgerAudit;
};

/** Review rows with no ledger row, oldest first. */
function uncoveredReviews(state: AppState): ReviewEvent[] {
  const covered = new Set(
    (state.ledger ?? [])
      .filter((row) => row.kind === 'answer' && row.id !== undefined)
      .map((row) => row.id)
  );
  return (state.reviews ?? [])
    .filter((review) => !covered.has(review.id))
    .sort((a, b) => Date.parse(a.at) - Date.parse(b.at) || a.id.localeCompare(b.id));
}

/**
 * Plan the backfill.
 *
 * `limit` bounds one run to the newest N uncovered rows, which is the mode a
 * store near the storage floor uses: it takes what fits, keeps the prefix
 * invariant, and leaves the rest counted and resumable.
 */
export function planLedgerBackfill(
  state: AppState,
  options: { limit?: number } = {}
): BackfillPlan {
  const audit = auditEventLedger(state);
  const uncovered = uncoveredReviews(state);
  const covered = (state.reviews ?? []).length - uncovered.length;
  const complete = uncovered.length === 0;

  const misaligned = !audit.aligned || !audit.historyIsPrefix;
  if (complete || misaligned) {
    return {
      state,
      rows: [],
      historyRemaining: uncovered.length,
      historyBefore: uncovered.length,
      covered,
      complete,
      misaligned,
      audit,
    };
  }

  const limit =
    options.limit === undefined || !Number.isFinite(options.limit)
      ? uncovered.length
      : Math.max(0, Math.floor(options.limit));
  // The newest end of the uncovered prefix: history stays a suffix of coverage.
  const selected = limit >= uncovered.length ? uncovered : uncovered.slice(uncovered.length - limit);

  let seq = ledgerHead(state);
  const rows: LedgerEvent[] = selected.map((review) => {
    seq += 1;
    return {
      seq,
      id: review.id,
      key: backfillKey(review.id),
      wordId: review.wordId,
      at: review.at,
      kind: 'answer',
      source: review.source,
      rating: review.rating,
      correct: review.correct,
      exercise: 'unknown',
      backfilled: true,
    } as LedgerEvent;
  });

  return {
    state:
      rows.length === 0
        ? state
        : { ...state, ledger: [...(state.ledger ?? []), ...rows], ledgerHead: seq },
    rows,
    historyRemaining: uncovered.length - rows.length,
    historyBefore: uncovered.length,
    covered,
    complete: false,
    misaligned: false,
    audit,
  };
}
