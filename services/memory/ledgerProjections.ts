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
import type { AppState, LedgerEvent } from '../engines/types';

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
  for (const row of ledgerAnswers(state)) {
    if (row.newWord !== true) continue;
    const day = localDayOf(row.at);
    counts[day] = (counts[day] ?? 0) + 1;
  }
  return counts;
}

export type LedgerMistake = {
  wordId: string;
  at: string;
  exercise: string;
  chosen: string;
  expected: string;
};

/** Wrong answers, newest last, with both sides the mistake list showed. */
export function mistakesFromLedger(state: AppState): LedgerMistake[] {
  const mistakes: LedgerMistake[] = [];
  for (const row of ledgerAnswers(state)) {
    if (row.correct !== false || !row.detail) continue;
    mistakes.push({
      wordId: row.wordId,
      at: row.at,
      exercise: row.exercise,
      chosen: row.detail.chosen,
      expected: row.detail.expected,
    });
  }
  return mistakes;
}
