/**
 * The stored ledger row (WP-07).
 *
 * A row is written in a compact form: a field that equals its common value is
 * absent. `decodeLedgerRow` restores it, and every reader reads decoded rows, so
 * this file is the whole contract between what is on disk and what a projection
 * sees: encode, decode, and the object must come back unchanged.
 */
import test from 'node:test';
import assert from 'node:assert/strict';

import { decodeLedgerRow, encodeLedgerRow, type StoredLedgerRow } from './ledger';
import type { LedgerEvent } from './types';

const AT = '2026-12-05T12:00:00.000Z';

/** Every shape a row takes, each one whole on its own terms. */
const SHAPES: { name: string; row: LedgerEvent; compact: Partial<StoredLedgerRow> }[] = [
  {
    // The common row: an answer that went right on its scheduled review.
    name: 'a scheduled answer',
    row: {
      seq: 1,
      id: 'review-1',
      key: 'session:1:en-a1-0001:1',
      wordId: 'en-a1-0001',
      at: AT,
      kind: 'answer',
      source: 'review',
      rating: 3,
      correct: true,
      exercise: 'rate',
      stateBefore: 'Review',
    },
    // The defaults are gone from the stored row, and the grade implies the
    // rightness, so `correct` is gone too.
    compact: {
      kind: undefined,
      source: undefined,
      exercise: undefined,
      stateBefore: undefined,
      correct: undefined,
    },
  },
  {
    name: 'a lesson answer',
    row: {
      seq: 2,
      id: 'lesson-1',
      key: 'session:2:en-a1-0002:1',
      wordId: 'en-a1-0002',
      at: AT,
      kind: 'answer',
      source: 'lesson',
      rating: 4,
      correct: true,
      exercise: 'choice',
      stateBefore: 'Learning',
    },
    // Only the common values are dropped: `choice` is a lesson's own exercise and
    // `lesson` its own source, so both stay on the row.
    compact: { kind: undefined, correct: undefined },
  },
  {
    name: 'a wrong answer with both sides',
    row: {
      seq: 3,
      id: 'review-3',
      key: 'session:3:en-a1-0003:1',
      wordId: 'en-a1-0003',
      at: AT,
      kind: 'answer',
      source: 'review',
      rating: 1,
      correct: false,
      exercise: 'rate',
      detail: { chosen: 'apple', expected: 'orange' },
      stateBefore: 'Review',
    },
    compact: {
      kind: undefined,
      source: undefined,
      exercise: undefined,
      stateBefore: undefined,
      correct: undefined,
    },
  },
  {
    name: 'a row that introduced the word',
    row: {
      seq: 4,
      id: 'lesson-4',
      key: 'session:4:en-a1-0004:1',
      wordId: 'en-a1-0004',
      at: AT,
      kind: 'answer',
      source: 'lesson',
      rating: 3,
      correct: true,
      exercise: 'intro',
      newWord: true,
      stateBefore: 'New',
    },
    compact: { kind: undefined, correct: undefined },
  },
  {
    name: 'a replayed row from before the ledger',
    row: {
      seq: 5,
      id: 'review-5',
      key: 'backfill:5',
      wordId: 'en-a1-0005',
      at: AT,
      kind: 'answer',
      source: 'review',
      rating: 2,
      correct: false,
      exercise: 'rate',
      stateBefore: 'Review',
      backfilled: true,
    },
    compact: {
      kind: undefined,
      source: undefined,
      exercise: undefined,
      stateBefore: undefined,
      correct: undefined,
    },
  },
  {
    name: 'an undo',
    row: {
      seq: 6,
      id: 'undo-6',
      key: 'session:1:en-a1-0001:1:undo:6',
      wordId: 'en-a1-0001',
      at: AT,
      kind: 'undo',
      source: 'review',
      rating: null,
      correct: null,
      exercise: 'rate',
      voids: 1,
    },
    compact: { source: undefined, exercise: undefined, correct: undefined },
  },
  {
    name: 'a practice answer',
    row: {
      seq: 7,
      id: 'practice-7',
      key: 'session:7:en-a1-0006:1',
      wordId: 'en-a1-0006',
      at: AT,
      kind: 'answer',
      source: 'practice',
      rating: null,
      correct: false,
      exercise: 'choice-fa-en',
    },
    // The row is ungraded but wrong, so the grade implies nothing: `correct`
    // stays on it.
    compact: { kind: undefined, correct: false },
  },
];

test('every row shape survives the compact form whole', () => {
  for (const { name, row, compact } of SHAPES) {
    const stored = encodeLedgerRow(row);
    assert.deepEqual(decodeLedgerRow(stored), row, `${name} changed on the way back`);
    // The omitted fields are exactly the ones that equal their common value.
    for (const [field, value] of Object.entries(compact)) {
      assert.equal(
        (stored as Record<string, unknown>)[field],
        value,
        `${name} stored ${field} when it did not need to`
      );
    }
  }
});

test('a row whose rightness disagrees with its grade keeps the field', () => {
  const row: LedgerEvent = { ...SHAPES[0].row, rating: 3, correct: false };
  const stored = encodeLedgerRow(row);
  assert.equal(stored.correct, false, 'a grade of 3 cannot imply a wrong answer');
  assert.deepEqual(decodeLedgerRow(stored), row);
});

test('a row that carries a default keeps it when the default is not the common value', () => {
  // `Learning` is not omitted: only `Review` is.
  const stored = encodeLedgerRow({ ...SHAPES[1].row, stateBefore: 'Learning' });
  assert.equal(stored.stateBefore, 'Learning');
  assert.equal(decodeLedgerRow(stored).stateBefore, 'Learning');
});

test('an answer row that stored no state reads as a scheduled review', () => {
  const stored = encodeLedgerRow(SHAPES[0].row);
  assert.equal(stored.stateBefore, undefined);
  assert.equal(decodeLedgerRow(stored).stateBefore, 'Review');
});

test('the compact row is much smaller than the whole row', () => {
  const whole = JSON.stringify(SHAPES[0].row).length;
  const compact = JSON.stringify(encodeLedgerRow(SHAPES[0].row)).length;
  assert.ok(
    compact < whole - 60,
    `a scheduled answer is ${compact} bytes stored against ${whole} whole`
  );
});
