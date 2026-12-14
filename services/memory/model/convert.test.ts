import test from 'node:test';
import assert from 'node:assert/strict';

import { convertReviewRows, ledgerFromReviewRows } from './convert';
import { localDayOf, mistakeCountsByWord } from '../ledgerProjections';
import { saveLearningStateToStorage } from '../../storage/persistence';
import { V4_ROOT_KEY } from '../../storage/migrate';
import { stateWith } from '../../storage/testSupport/fixtures';
import { ALL_WORDS } from '../../engines/curriculum';
import { createInterleavingStorage } from '../../storage/testSupport/interleaving';
import type { AppState, ReviewEvent } from '../../engines/types';

const NOW = new Date('2026-12-14T09:00:00.000Z');
const DAY = 86_400_000;
const iso = (offsetDays: number) => new Date(NOW.getTime() + offsetDays * DAY).toISOString();

/** A 5.0-era store: review rows, no ledger. */
function oldStore(rows: ReviewEvent[]): AppState {
  const base = stateWith(8, 0);
  const { ledger: _ledger, ...rest } = base as AppState & { ledger?: unknown };
  return { ...rest, reviews: rows } as AppState;
}

const ROWS: ReviewEvent[] = [
  { id: 'r3', wordId: 'en-a1-0002', at: iso(-1), rating: 3, correct: true, source: 'review' },
  { id: 'r1', wordId: 'en-a1-0001', at: iso(-3), rating: 1, correct: false, source: 'lesson' },
  { id: 'r2', wordId: 'en-a1-0001', at: iso(-2), rating: 3, correct: true, source: 'review' },
];

test('every answer keeps its id, its word and its instant', () => {
  const { ledger } = ledgerFromReviewRows(ROWS);
  assert.equal(ledger.length, ROWS.length);
  assert.deepEqual(
    ledger.map((row) => row.id).sort(),
    ROWS.map((row) => row.id).sort()
  );
  for (const row of ledger) {
    const source = ROWS.find((review) => review.id === row.id);
    assert.ok(source);
    assert.equal(row.wordId, source.wordId);
    assert.equal(row.at, source.at);
    assert.equal(row.rating, source.rating);
    assert.equal(row.correct, source.correct);
    assert.equal(row.source, source.source);
    assert.equal(row.kind, 'answer');
  }
  // Oldest first, and the sequence numbers follow that order.
  assert.deepEqual(
    ledger.map((row) => row.seq),
    [1, 2, 3]
  );
  assert.equal(ledger[0].id, 'r1');
});

test('the same rows convert to the same bytes twice', () => {
  const once = convertReviewRows(oldStore(ROWS));
  const twice = convertReviewRows(oldStore([...ROWS].reverse()));
  assert.deepEqual(once.ledger, twice.ledger);
});

test('the first answer of a word is its introduction, and no other row is', () => {
  const { ledger, introductions } = ledgerFromReviewRows(ROWS);
  assert.equal(introductions, 2);
  const flagged = ledger.filter((row) => row.newWord === true);
  assert.deepEqual(
    flagged.map((row) => row.wordId).sort(),
    ['en-a1-0001', 'en-a1-0002']
  );
  assert.equal(flagged.find((row) => row.wordId === 'en-a1-0001')?.id, 'r1');
});

test('a wrong answer stays a wrong answer, without invented sides', () => {
  const converted = convertReviewRows(oldStore(ROWS));
  assert.equal(mistakeCountsByWord(converted).get('en-a1-0001'), 1);
  const wrong = (converted.ledger ?? []).filter((row) => row.correct === false);
  assert.equal(wrong.length, 1);
  assert.equal(wrong[0].detail, undefined);
});

test('a store that already has a ledger is converted once', () => {
  const first = convertReviewRows(oldStore(ROWS));
  const second = convertReviewRows(first);
  assert.equal(second, first, 'the second conversion writes nothing new');
  assert.equal(second.ledger?.length, 3);
});

test('a store with no history converts to itself', () => {
  const empty = oldStore([]);
  assert.equal(convertReviewRows(empty), empty);
});

test('the days that introduced a word survive the conversion', async () => {
  const converted = convertReviewRows(oldStore(ROWS));
  const introducedDays = (converted.ledger ?? [])
    .filter((row) => row.newWord === true)
    .map((row) => localDayOf(row.at))
    .sort();
  assert.deepEqual(introducedDays, [localDayOf(iso(-3)), localDayOf(iso(-1))].sort());
});

/**
 * A 5.0-era history at full curriculum size: 6,080 words, 18,250 answers over
 * five years, every ninth answer wrong. This is the store the conversion has to
 * carry without losing a row.
 */
function oldHistory(): ReviewEvent[] {
  return Array.from({ length: 18_250 }, (_, index) => {
    const wrong = index % 9 === 0;
    return {
      id: `review-${index}`,
      wordId: ALL_WORDS[index % ALL_WORDS.length].id,
      at: new Date(NOW.getTime() - index * 2 * 60 * 60 * 1000).toISOString(),
      rating: (wrong ? 1 : 3) as ReviewEvent['rating'],
      correct: !wrong,
      source: 'review' as const,
    };
  });
}

test('a 5.0-era store of the whole library and 18,250 answers converts inside the floor', async () => {
  const rows = oldHistory();
  assert.equal(rows.length, 18_250, 'the premise is a full five-year history');
  const oldState = { ...oldStore(rows), memory: stateWith(ALL_WORDS.length, 0).memory };
  assert.equal(
    Object.keys(oldState.memory).length,
    ALL_WORDS.length,
    'the premise is the whole shipped library'
  );

  const converted = convertReviewRows(oldState);
  assert.equal(converted.ledger?.length, 18_250, 'not one answer is lost');
  assert.equal(
    (converted.ledger ?? []).filter((row) => row.correct === false).length,
    2_028,
    'every wrong answer stays a wrong answer'
  );
  assert.deepEqual(
    new Set((converted.ledger ?? []).map((row) => row.id)),
    new Set(rows.map((row) => row.id))
  );

  // The review rows are not written again, so the bytes measured here are the
  // bytes of the converted store: the records, the answers and the root.
  const { reviews: _reviews, ...withoutReviewRows } = converted as AppState & {
    reviews?: readonly ReviewEvent[];
  };
  const storage = createInterleavingStorage();
  const saved = await saveLearningStateToStorage(withoutReviewRows as AppState, storage);
  assert.equal(saved.ok, true);
  const bytes = [...storage.map.entries()].reduce((sum, [key, value]) => sum + key.length + value.length, 0);
  const root = JSON.parse(storage.map.get(V4_ROOT_KEY) ?? '{}');
  assert.equal(root.progress.ledger.count, 18_250, 'the ledger part holds every answer');
  assert.equal(root.progress.reviews.count, 0, 'no review part is written');

  console.log(
    `converted store: ${bytes} bytes, ${18_250} answers, ${Object.keys(oldState.memory).length} words`
  );
  assert.ok(bytes <= 5_242_880, `the converted store is ${bytes} bytes, over the 5 MiB floor`);
});
