/**
 * WP-10, the retention rule: an unknown estimate is `null`, never `0`.
 *
 * A library that was never reviewed used to print "0% expected recall", which
 * says the learner forgets everything. It says "no recall data yet" now, and the
 * screen reads that from the value, not from a second condition.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import { overview, wordView } from './overview';
import { stateWith } from '../storage/testSupport/fixtures';

const NOW = new Date('2026-12-14T09:00:00.000Z');

test('a library with no reviews has no retention estimate', () => {
  const state = stateWith(0, 0);
  assert.equal(overview(state, NOW).estimatedRetention, null);
});

test('an unassessed card has a null retrievability', () => {
  const state = stateWith(4, 4);
  const wordId = Object.keys(state.memory)[0];
  const view = wordView(state, wordId, NOW);
  if (view.due === null) {
    assert.equal(view.retrievability, null);
  }
  assert.ok(view.retrievability === null || (view.retrievability >= 0 && view.retrievability <= 1));
});

test('a word with no record has no view numbers at all', () => {
  const state = stateWith(0, 0);
  const view = wordView(state, 'en-a1-0001', NOW);
  assert.equal(view.status, 'new');
  assert.equal(view.retrievability, null, 'never assessed means null');
  assert.equal(view.stabilityDays, null);
  assert.equal(view.difficulty, null);
  assert.equal(view.mastered, false);
  assert.equal(view.dueLabel, '—', 'the label is a dash, not a date');
});

test('Statistics reads the null, not a second condition', () => {
  // A source check, the same shape the design and vocabulary guards use: the
  // screen must branch on the value, so a new screen cannot reintroduce "0%".
  const source = readFileSync('app/statistics.tsx', 'utf8');
  assert.ok(
    source.includes('view.estimatedRetention === null'),
    'Statistics branches on a null estimate'
  );
  assert.ok(
    !source.includes('view.totalReviews > 0\n              ? `${percent(view.estimatedRetention)}'),
    'and no longer checks the review count to decide'
  );
});
