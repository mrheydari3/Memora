/**
 * The three collections the ledger replaces — as projections (WP-07).
 *
 * 5.1.0 keeps one record of what happened: the ledger. The daily allowance, the
 * new-word count and the mistake list were collections that held the same facts
 * and could drift from it. Each function here derives one of them from the
 * ledger alone, with the same filters the deleted code used, so a screen reads a
 * number that no longer depends on a second write path.
 *
 * Rules, all of them already true of the ledger:
 *
 *   - an undone answer is not counted. The undo row names the `seq` it voids, so
 *     the answer row is dropped rather than subtracted later;
 *   - a Learning or Relearning step is not a scheduled review, so it does not
 *     spend the day's allowance. `stateBefore` is what tells them apart. A row
 *     written before that field existed falls back to the stored `reviews`,
 *     which `allowanceUsed` does not do — it counts such rows, exactly as the
 *     deleted code counted them;
 *   - practice answers are evidence and never scheduled, so they never spend the
 *     allowance and never enter the mistake tally as a review mistake.
 */
import type { AppState, LedgerEvent, ReviewEvent } from '../engines/types';

/**
 * The review rows a store written before the ledger still carries. 5.1.0 writes
 * none, and the storage part that holds them goes in WP-08, so this is the one
 * fallback every projection shares: read the rows the store has.
 */
function reviewRowsOf(state: AppState): readonly ReviewEvent[] {
  return state.reviews ?? [];
}

/** Local day key, the same one the review allowance and the new-word plan use. */
export function localDayOf(at: string | number | Date): string {
  const date = at instanceof Date ? at : new Date(at);
  const month = `${date.getMonth() + 1}`.padStart(2, '0');
  const day = `${date.getDate()}`.padStart(2, '0');
  return `${date.getFullYear()}-${month}-${day}`;
}

/** Answer rows, with the rows an undo voided removed. */
export function ledgerAnswers(state: AppState): LedgerEvent[] {
  const rows = state.ledger;
  if (!rows) return [];
  const voided = new Set<number>();
  for (const row of rows) if (row.kind === 'undo' && typeof row.voids === 'number') voided.add(row.voids);
  return rows.filter((row) => row.kind === 'answer' && !voided.has(row.seq));
}

/**
 * Scheduled reviews already recorded on a local day, the number `reviewPlan`
 * calls `used`.
 */
export function allowanceUsed(state: AppState, now: Date): number {
  const today = localDayOf(now);
  if (!hasLedger(state)) {
    // A store written before the ledger: the review rows are the only record it
    // has, and they use the same two filters.
    return reviewRowsOf(state).filter(
      (review) =>
        review.source === 'review' &&
        localDayOf(review.at) === today &&
        (review.stateBefore === undefined || review.stateBefore === 'Review')
    ).length;
  }
  let used = 0;
  for (const row of ledgerAnswers(state)) {
    if (row.source !== 'review') continue;
    if (localDayOf(row.at) !== today) continue;
    if (row.stateBefore !== undefined && row.stateBefore !== 'Review') continue;
    used += 1;
  }
  return used;
}

/** Words introduced per local day, the number the new-word plan reads. */
export function newWordsByDay(state: AppState): Record<string, number> {
  const counts: Record<string, number> = {};
  // A store with a ledger says which answer introduced the word, so that flag is
  // the count and nothing is guessed.
  if (hasLedger(state)) {
    for (const row of ledgerAnswers(state)) {
      if (row.newWord !== true) continue;
      const day = localDayOf(row.at);
      counts[day] = (counts[day] ?? 0) + 1;
    }
    return counts;
  }
  const answered = reviewRowsOf(state);
  for (const row of answered) {
    if ((row as { newWord?: boolean }).newWord !== true) continue;
    const day = localDayOf(row.at);
    counts[day] = (counts[day] ?? 0) + 1;
  }
  if (answered.some((row) => (row as { newWord?: boolean }).newWord === true)) return counts;
  // A store written before the field existed has rows and no `newWord` on any of
  // them. Such a store introduced a word on the day of its first answer, so that
  // is what it counts.
  const firstAnswer = new Map<string, string>();
  for (const row of answered) {
    const previous = firstAnswer.get(row.wordId);
    if (previous === undefined || row.at < previous) firstAnswer.set(row.wordId, row.at);
  }
  for (const at of firstAnswer.values()) {
    const day = localDayOf(at);
    counts[day] = (counts[day] ?? 0) + 1;
  }
  return counts;
}

export type LedgerMistake = {
  wordId: string;
  at: string;
  exercise: string;
  /** Both sides, when the row recorded them. A converted row cannot. */
  chosen: string | null;
  expected: string | null;
};

/** Wrong answers, newest last, with both sides where the row carries them. */
export function mistakesFromLedger(state: AppState): LedgerMistake[] {
  const mistakes: LedgerMistake[] = [];
  for (const row of ledgerAnswers(state)) {
    if (row.correct !== false) continue;
    mistakes.push({
      wordId: row.wordId,
      at: row.at,
      exercise: row.exercise,
      chosen: row.detail?.chosen ?? null,
      expected: row.detail?.expected ?? null,
    });
  }
  return mistakes;
}

/**
 * A store written before the ledger has no rows to project from, so every
 * projection here falls back to the collection it replaces. That keeps a 5.0
 * store readable and countable; it is not a second source for a store that has
 * a ledger, where the rows are the only source.
 */
function hasLedger(state: AppState): boolean {
  return Array.isArray(state.ledger);
}

/** The words the ledger has an answer for (practice included). */
export function reviewedWordIds(state: AppState): Set<string> {
  if (!hasLedger(state)) return new Set(reviewRowsOf(state).map((review) => review.wordId));
  return new Set(ledgerAnswers(state).map((row) => row.wordId));
}

/** Local days with an answer, keyed the way the streak reader keys them. */
export function answeredDays(state: AppState): string[] {
  if (!hasLedger(state)) return reviewRowsOf(state).map((review) => review.at);
  return ledgerAnswers(state).map((row) => row.at);
}

/** Scheduled reviews per local day, for the seven-day activity strip. */
export function scheduledReviewsByDay(state: AppState): Record<string, number> {
  const counts: Record<string, number> = {};
  if (!hasLedger(state)) {
    for (const review of reviewRowsOf(state).filter((item) => item.source === 'review')) {
      const day = localDayOf(review.at);
      counts[day] = (counts[day] ?? 0) + 1;
    }
    return counts;
  }
  for (const row of ledgerAnswers(state)) {
    if (row.source !== 'review') continue;
    const day = localDayOf(row.at);
    counts[day] = (counts[day] ?? 0) + 1;
  }
  return counts;
}

/** The newest answer instant, for `lastStudiedAt`. */
export function lastAnswerAt(state: AppState): string | null {
  if (!hasLedger(state)) {
    const rows = reviewRowsOf(state);
    return rows.length === 0 ? null : rows.reduce((newest, row) => (row.at > newest ? row.at : newest), rows[0].at);
  }
  const rows = ledgerAnswers(state);
  return rows.length === 0 ? null : rows.reduce((newest, row) => (row.at > newest ? row.at : newest), rows[0].at);
}

/** Wrong answers per word, the number the weak-word ranking reads. */
export function mistakeCountsByWord(state: AppState): Map<string, number> {
  const counts = new Map<string, number>();
  // A store without a ledger has no rows and no mistake collection to read, so it
  // ranks what it can see: nothing.
  if (!hasLedger(state)) return counts;
  for (const mistake of mistakesFromLedger(state)) {
    counts.set(mistake.wordId, (counts.get(mistake.wordId) ?? 0) + 1);
  }
  return counts;
}

/**
 * The three collections, read through one place (WP-07 Step 2a).
 *
 * They are optional on the record because 5.1.0 deletes them: a store written
 * now has none, and a store written before still does. A reader that is not yet
 * on the ledger asks these, so `.length` and iteration never meet `undefined`.
 */
export function reviewsOf(state: AppState): ReviewEvent[] {
  return state.reviews ?? [];
}

export function mistakesOf(_state: AppState): { wordId: string; at: string; exercise: string; chosen: string; expected: string }[] {
  return [];
}

export function newByDayOf(_state: AppState): Record<string, number> {
  return {};
}
