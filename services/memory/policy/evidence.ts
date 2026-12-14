/**
 * One evidence shape (WP-08).
 *
 * What one word's answers prove, counted once and read the same way by the
 * ranking, the weakness rule, the statistics view and a screen. Before this
 * file, four places counted `wrong` themselves: `weakWordIds`, the statistics
 * weakness list, the difficult screen and the record's own stored counters.
 *
 * Rules that hold here:
 *
 *   - a row an undo voided is not evidence: `wordEvidence` already drops it;
 *   - a wrong answer in recall and a wrong answer in practice are two different
 *     facts (`wrong` and `practiceMisses`) and nothing adds them together;
 *   - a store written before the ledger has no rows, so the record's counters
 *     are read through `countsOf`, never zeroed.
 */
import type { AppState, Rating } from '../../engines/types';
import { countsOf } from '../model/legacyStore';
import { wordEvidence } from '../model/projections';


export type Evidence = {
  readonly wordId: string;
  /** Graded answers that still stand. */
  readonly answers: number;
  readonly correct: number;
  /** Wrong answers in recall or review, with both sides where the row has them. */
  readonly wrong: number;
  /** Wrong answers in practice. Evidence, never a schedule. */
  readonly practiceMisses: number;
  readonly exposures: number;
  readonly lapses: number;
  readonly lastRating: Rating | null;
  readonly lastAt: string | null;
};

/**
 * A word with no rows keeps the counters its record saved. The rows are the
 * record once they exist; before that the record's own counters are all there
 * is, and reading a zero from an empty row list would erase them.
 */
function countsFor(
  record: import('../model/types').EngineRecord | undefined,
  rows: { answers: number; correct: number; wrong: number }
): { exposures: number; correct: number; wrong: number; lastRating: import('../../engines/types').Rating | null } {
  if (!record) return { exposures: 0, correct: 0, wrong: 0, lastRating: null };
  return rows.answers > 0
    ? countsOf(record, { exposures: rows.answers, correct: rows.correct, wrong: rows.wrong })
    : countsOf(record, null);
}

/** The practice misses of one state, counted once instead of once per word. */
const practiceMissCache = new WeakMap<AppState, ReadonlyMap<string, number>>();

function practiceMissesOf(state: AppState): ReadonlyMap<string, number> {
  const cached = practiceMissCache.get(state);
  if (cached) return cached;
  const counts = new Map<string, number>();
  for (const row of state.ledger ?? []) {
    if (row.kind !== 'answer' || row.source !== 'practice' || row.correct !== false) continue;
    counts.set(row.wordId, (counts.get(row.wordId) ?? 0) + 1);
  }
  practiceMissCache.set(state, counts);
  return counts;
}

/** What this word's own rows prove. */
export function evidenceOf(state: AppState, wordId: string): Evidence {
  const record = state.memory[wordId];
  const rows = wordEvidence(state, wordId);
  const counts = countsFor(record, rows);
  return {
    wordId,
    answers: rows.answers,
    correct: counts.correct,
    wrong: counts.wrong,
    practiceMisses: practiceMissesOf(state).get(wordId) ?? 0,
    exposures: counts.exposures,
    lapses: record?.lapses ?? 0,
    lastRating: counts.lastRating,
    lastAt: rows.lastAt,
  };
}

/** The same shape for many words, with the practice count read once. */
export function evidenceFor(state: AppState, wordIds: readonly string[]): Map<string, Evidence> {
  const practiceMisses = practiceMissesOf(state);
  const out = new Map<string, Evidence>();
  for (const wordId of wordIds) {
    const record = state.memory[wordId];
    const rows = wordEvidence(state, wordId);
    const counts = countsFor(record, rows);
    out.set(wordId, {
      wordId,
      answers: rows.answers,
      correct: counts.correct,
      wrong: counts.wrong,
      practiceMisses: practiceMisses.get(wordId) ?? 0,
      exposures: counts.exposures,
      lapses: record?.lapses ?? 0,
      lastRating: counts.lastRating,
      lastAt: rows.lastAt,
    });
  }
  return out;
}
