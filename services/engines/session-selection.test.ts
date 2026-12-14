/**
 * WP-09, first premise: practice draws from the one order.
 *
 * `buildPracticeSession` used to pick words at random inside a scope. The
 * difficult mode already draws from `weakWords`, which is the one weakness rule
 * built on `rank()`. This file pins that seam before the other modes are moved:
 * the pool the learner practises is the ranked pool, not an arbitrary slice, and
 * the only randomness left is which of those words is shown first.
 */
import test from 'node:test';
import assert from 'node:assert/strict';

import { buildPracticeSession } from './session';
import { rank, weakWords } from '../memory/policy/ranking';
import { stateWith } from '../storage/testSupport/fixtures';
import { ALL_WORDS } from './curriculum';

const NOW = new Date('2026-12-14T09:00:00.000Z');
const PRACTICE_SIZE = 12;

/** A store with answers behind it, so weakness has evidence to read. */
function answered() {
  const state = stateWith(40, 40);
  return state;
}

test('a difficult run draws from the ranked weak pool, not from the scope', () => {
  const state = answered();
  const pool = weakWords(state, PRACTICE_SIZE, { now: NOW });
  assert.ok(pool.length > 0, 'the fixture has weak words to practise');

  const session = buildPracticeSession(state, 'difficult', NOW, 'ALL');
  assert.ok(session, 'a difficult run is built');
  if (!session) return;

  const chosen = new Set(session.steps.map((step) => step.wordId));
  for (const wordId of chosen) {
    assert.ok(pool.includes(wordId), `${wordId} is in the ranked weak pool`);
  }
  assert.deepEqual(
    [...chosen].sort(),
    [...new Set(pool)].sort(),
    'and every word of the pool is in the run'
  );
});

test('the weak pool keeps the order `rank()` gives it', () => {
  const state = answered();
  const pool = weakWords(state, PRACTICE_SIZE, { now: NOW });
  assert.deepEqual(
    pool,
    rank(state, pool, { now: NOW }),
    'the pool is already in ranked order, so the run cannot reorder it by score'
  );
});

test('the same instant rebuilds the same run', () => {
  const state = answered();
  const first = buildPracticeSession(state, 'difficult', NOW, 'ALL');
  const second = buildPracticeSession(state, 'difficult', NOW, 'ALL');
  assert.deepEqual(
    first?.steps.map((step) => step.wordId),
    second?.steps.map((step) => step.wordId),
    'a seeded run is the same run'
  );
});

test('a run never asks for a word the pack does not hold', () => {
  const state = answered();
  const session = buildPracticeSession(state, 'difficult', NOW, 'ALL');
  assert.ok(session);
  if (!session) return;
  const known = new Set(ALL_WORDS.map((word) => word.id));
  for (const step of session.steps) {
    assert.ok(known.has(step.wordId), `${step.wordId} is a shipped word`);
  }
});
