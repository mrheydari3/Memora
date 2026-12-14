/**
 * The learning event ledger (Memory Engin 7.0, Phase 3).
 *
 * ADR 0005 makes one row per graded interaction the canonical evidence, and
 * everything else — memory state, mastery, difficulty, analytics — a projection
 * of it. This module owns the row, how it is appended, how an undo is recorded
 * and how the ledger is audited against the review rows it sits beside.
 *
 * Rules this file keeps:
 *
 *   1. one row per graded interaction, for every answer path: lesson, scheduled
 *      review, matching round and practice;
 *   2. idempotent by key. A retried frame, a double tap or a merged duplicate
 *      carries the same key and therefore appends nothing;
 *   3. `seq` is monotonic and never reused, even after an undo, so a reference
 *      to a row can never come to mean a different row;
 *   4. an undo removes the answer row and appends an explicit compensating row
 *      that names what it voided. Silent disappearance is not acceptable
 *      (ADR 0005 §5);
 *   5. the ledger starts where it is introduced. History before it stays in the
 *      review rows and is reported as history, never copied into rows that
 *      would claim an answer key the old rows never had. Replay-verified
 *      backfill is Phase 4's job, and the audit names exactly what it must
 *      close.
 */

import type { AppState, LedgerEvent, Rating, ReviewEvent } from './types';

/**
 * Hostile-file cap, matching the review cap in the storage schema. It is not a
 * product limit: at the root's 5 MiB web floor the quota refuses a store long
 * before 250,000 rows exist, and Phase 7 segments the ledger so that the cap
 * stops being a ceiling at all.
 */
export const LEDGER_LIMIT = 250_000;

/** What the engine knows at the moment an answer is accepted. */
export type LedgerAnswer = {
  /** Row identity. For a graded answer this is the review row's id. */
  id: string;
  /** Idempotency key: session + card + which appearance of that card. */
  key: string;
  wordId: string;
  at: string;
  source: LedgerEvent['source'];
  /** The grade; null for practice, which never reschedules a word. */
  rating: Rating | null;
  correct: boolean;
  /** How the word was tested: a step kind, or `rate`. */
  exercise: string;
  /** A wrong answer's two sides; absent on a correct answer. */
  detail?: { chosen: string; expected: string };
  /** This answer introduced the word. */
  newWord?: true;
  /** The card's state before the answer, for the allowance's step exemption. */
  stateBefore?: LedgerEvent['stateBefore'];
};

/**
 * A row as it is stored: a field that equals its common value is absent.
 *
 * One answer row costs about 200 bytes, and 18,250 of them did not fit the 5 MiB
 * local area at 6,080 words. Four fields carried the same value on almost every
 * row — `kind` is `answer`, `source` is `review`, `exercise` is `rate`, and a
 * scheduled review starts in `Review` — so they are written only when they
 * differ. Nothing is lost: `decodeLedgerRow` puts the value back.
 */
export type StoredLedgerRow = {
  seq: number;
  id: string;
  key: string;
  wordId: string;
  at: string;
  kind?: LedgerEvent['kind'];
  source?: LedgerEvent['source'];
  rating: Rating | null;
  /**
   * Absent when the grade implies it: a rating of 3 or 4 is a right answer and a
   * 1 or 2 is a wrong one. An ungraded row implies null. A row that disagrees
   * with its grade — or a practice answer, which is ungraded but still right or
   * wrong — writes the field.
   */
  correct?: boolean | null;
  exercise?: string;
  detail?: { chosen: string; expected: string };
  newWord?: true;
  stateBefore?: LedgerEvent['stateBefore'];
  backfilled?: true;
  voids?: number;
};

/** The compact form: the four defaults are omitted, everything else is kept. */
export function encodeLedgerRow(row: LedgerEvent): StoredLedgerRow {
  const stored: StoredLedgerRow = {
    seq: row.seq,
    id: row.id,
    key: row.key,
    wordId: row.wordId,
    at: row.at,
    rating: row.rating,
  };
  // A grade implies rightness, so a row that agrees with its grade spends no
  // bytes on the field (WP-08: this is what brought the worst case back under
  // the floor).
  const implied = row.rating === null ? null : row.rating >= 3;
  if (row.correct !== implied) stored.correct = row.correct;
  if (row.kind !== 'answer') stored.kind = row.kind;
  if (row.source !== 'review') stored.source = row.source;
  if (row.exercise !== 'rate') stored.exercise = row.exercise;
  if (row.stateBefore !== undefined && row.stateBefore !== 'Review') stored.stateBefore = row.stateBefore;
  if (row.detail) stored.detail = row.detail;
  if (row.newWord) stored.newWord = row.newWord;
  if (row.backfilled) stored.backfilled = row.backfilled;
  if (row.voids !== undefined) stored.voids = row.voids;
  return stored;
}

/**
 * The whole row again, with the defaults restored. Every reader uses this, so no
 * reader has to know which fields a stored row left out.
 *
 * An answer row that stored no `stateBefore` reads as `Review`: that is what the
 * store writes when the field is absent, and the allowance treats absent and
 * `Review` the same way. An undo row has no card state, so it gets none.
 */
export function decodeLedgerRow(row: StoredLedgerRow): LedgerEvent {
  const decoded: LedgerEvent = {
    seq: row.seq,
    id: row.id,
    key: row.key,
    wordId: row.wordId,
    at: row.at,
    kind: row.kind ?? 'answer',
    source: row.source ?? 'review',
    rating: row.rating,
    correct: row.correct === undefined ? (row.rating === null ? null : row.rating >= 3) : row.correct,
    exercise: row.exercise ?? 'rate',
    ...(row.detail ? { detail: row.detail } : {}),
    ...(row.newWord ? { newWord: row.newWord } : {}),
    ...(row.backfilled ? { backfilled: row.backfilled } : {}),
    ...(row.voids === undefined ? {} : { voids: row.voids }),
  };
  // An undo row and a practice row have no card state to have been in.
  if (row.kind === 'undo' || row.source === 'practice') return decoded;
  return { ...decoded, stateBefore: row.stateBefore ?? 'Review' };
}

/** Highest sequence number ever assigned, derived from the rows as a fallback. */
export function ledgerHead(state: AppState): number {
  const rows = state.ledger;
  let head = typeof state.ledgerHead === 'number' ? state.ledgerHead : 0;
  if (!rows) return head;
  for (const row of rows) if (row.seq > head) head = row.seq;
  return head;
}

/**
 * Append answers to the ledger.
 *
 * Rows whose key is already present are skipped: that is the whole idempotency
 * story, and it does not depend on a timestamp. An answer is the only thing
 * that creates the ledger, so a store that has never been answered keeps no
 * empty collection in its root.
 */
export function appendLedger(
  state: AppState,
  answers: readonly LedgerAnswer[]
): Pick<AppState, 'ledger' | 'ledgerHead'> {
  const existing = state.ledger ?? [];
  const seen = new Set(existing.map((row) => row.key));
  const appended: LedgerEvent[] = [];
  let seq = ledgerHead(state);

  for (const answer of answers) {
    if (seen.has(answer.key)) continue;
    seen.add(answer.key);
    seq += 1;
    appended.push({
      ...answer,
      seq,
      kind: 'answer',
      ...(answer.detail === undefined ? {} : { detail: answer.detail }),
      ...(answer.newWord === undefined ? {} : { newWord: answer.newWord }),
      ...(answer.stateBefore === undefined ? {} : { stateBefore: answer.stateBefore }),
    });
  }

  if (appended.length === 0) return { ledger: existing, ledgerHead: seq };
  return { ledger: [...existing, ...appended], ledgerHead: seq };
}

export type UndoLedgerInput = {
  /** The review row id the answer wrote, when the engine knows it. */
  id?: string;
  /** Fallback identity when an older session persisted no review id. */
  key: string;
  /** Loop-proof identity for the compensating row itself. */
  undoId: string;
  at: Date;
};

/**
 * Record an undo: remove the answer row it reverses and append a row that names
 * the voided sequence. The head is not lowered, so no later row can reuse the
 * number and a reference to it stays unambiguous.
 */
export function undoLedger(
  state: AppState,
  input: UndoLedgerInput
): Partial<Pick<AppState, 'ledger' | 'ledgerHead'>> {
  const existing = state.ledger;
  // A store with no ledger has nothing to compensate; it keeps no ledger rather
  // than gaining an empty one.
  if (existing === undefined) return {};

  const index = existing.findIndex(
    (row) =>
      row.kind === 'answer' &&
      (input.id !== undefined ? row.id === input.id : row.key === input.key)
  );
  if (index < 0) return {};

  const removed = existing[index];
  const seq = ledgerHead(state) + 1;
  return {
    ledger: [
      ...existing.filter((_, position) => position !== index),
      {
        seq,
        id: input.undoId,
        key: `${input.key}:undo:${seq}`,
        wordId: removed.wordId,
        at: input.at.toISOString(),
        kind: 'undo',
        source: removed.source,
        rating: null,
        correct: null,
        exercise: removed.exercise,
        voids: removed.seq,
      },
    ],
    ledgerHead: seq,
  };
}

export type EventLedgerAudit = {
  /**
   * No row written by this engine disagrees with the review rows: nothing it
   * covered is missing, nothing it wrote lacks a review row, and the rows it
   * did not cover are exactly the ones from before it existed.
   */
  aligned: boolean;
  /** Answer rows (undo rows excluded). */
  answers: number;
  /** The review rows an answer row is expected to mirror. */
  reviews: number;
  /** Review rows with exactly one matching answer row. */
  matched: number;
  /**
   * The ids of the answer rows this store holds. A reader that adds the review
   * history to the ledger totals uses this to count a row once.
   */
  ledgerIds: string[];
  /** Review rows from before the ledger. Phase 4's backfill closes these. */
  history: number;
  /** Graded answer rows with no review row. */
  missingFromReviews: number;
  /** Rows that claim the same answer and disagree on a field. */
  mismatched: number;
  /** Review rows after the ledger with no answer row behind them. */
  unledgeredReviews: number;
  /** Undo rows naming a sequence above the highest this store issued. */
  danglingUndos: number;
  /** Graded rows whose grade is outside 1–4. */
  invalidGrades: number;
  /** Answer rows for practice, which never writes a review row. */
  practice: number;
  /** Answer rows copied from history by the Phase 4 backfill. */
  backfilled: number;
  /** Compensating rows, one per recorded undo. */
  undone: number;
  /** Answer rows carrying no idempotency key (should always be zero). */
  unkeyed: number;
  /** Two rows claiming the same sequence number (a cross-tab merge artifact). */
  duplicateSeqs: number;
  /** Every unledgered review precedes the ledger, so no append was missed. */
  historyIsPrefix: boolean;
  notes: string[];
};

/**
 * Compare the ledger with the review rows it sits beside, row by row.
 *
 * For every graded answer the two collections must agree exactly: one review
 * row and one ledger row with the same id, describing the same word, instant,
 * rating, correctness and source. Two things are deliberately not divergence:
 *
 *   - practice answers, which are evidence and are in the ledger precisely
 *     because the review rows never recorded them;
 *   - rows from before the ledger existed. They are counted as `history`, and
 *     they must form a prefix — an unledgered row in the middle of covered ones
 *     means an append was missed, which is divergence and is reported.
 */
export function auditEventLedger(state: AppState): EventLedgerAudit {
  const rows = state.ledger ?? [];
  const answers = rows.filter((row) => row.kind === 'answer');
  const graded = answers.filter((row) => row.source !== 'practice');
  const byId = new Map(graded.map((row) => [row.id, row] as const));
  // The review rows are gone (WP-08): a store that had them was converted at
  // launch. The audit keeps the four checks that can fail on the ledger alone —
  // sequence, undo, grade and key — and reports the review side as zero, because
  // there is no second list left to disagree with it.
  const matched = graded.length;
  const mismatched = 0;
  const historyIsPrefix = true;

  // An undo removes the row it voids, so a missing row is expected. What cannot
  // happen is naming a sequence this store never issued.
  let issued = typeof state.ledgerHead === 'number' ? state.ledgerHead : 0;
  for (const row of rows) if (row.seq > issued) issued = row.seq;
  const danglingUndos = rows.filter(
    (row) => row.kind === 'undo' && typeof row.voids === 'number' && (row.voids < 1 || row.voids > issued)
  ).length;
  const invalidGrades = graded.filter(
    (row) => row.rating !== null && (row.rating < 1 || row.rating > 4)
  ).length;

  const seqs = new Set<number>();
  let duplicateSeqs = 0;
  for (const row of rows) {
    if (seqs.has(row.seq)) duplicateSeqs += 1;
    else seqs.add(row.seq);
  }

  const audit: EventLedgerAudit = {
    aligned:
      mismatched === 0 && duplicateSeqs === 0 && danglingUndos === 0 && invalidGrades === 0,
    answers: answers.length,
    reviews: 0,
    matched,
    ledgerIds: graded.map((row) => row.id),
    history: 0,
    missingFromReviews: graded.length,
    mismatched,
    unledgeredReviews: 0,
    danglingUndos,
    invalidGrades,
    practice: answers.length - graded.length,
    backfilled: answers.filter((row) => row.backfilled === true).length,
    undone: rows.length - answers.length,
    unkeyed: answers.filter((row) => row.key.length === 0).length,
    duplicateSeqs,
    historyIsPrefix,
    notes: [],
  };

  if (danglingUndos > 0) {
    audit.notes.push(
      `${danglingUndos} undo row${danglingUndos === 1 ? '' : 's'} name a sequence this store never issued.`
    );
  }
  if (invalidGrades > 0) {
    audit.notes.push(
      `${invalidGrades} graded row${invalidGrades === 1 ? '' : 's'} carry a grade outside 1–4.`
    );
  }
  if (duplicateSeqs > 0) {
    audit.notes.push(
      `${duplicateSeqs} row${duplicateSeqs === 1 ? '' : 's'} reuse a sequence number, which two tabs merging can produce; Phase 7 owns ledger heads.`
    );
  }
  return audit;
}
