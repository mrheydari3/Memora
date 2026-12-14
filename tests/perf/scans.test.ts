/**
 * WP-13: one commit costs one full-library pass.
 *
 * Every screen reads the same projections. Without a cache the same ledger walk
 * runs once per mounted screen per answer, on a library of 6,080 words and
 * 18,250 rows. This file counts the passes and fails if a second reader pays for
 * a scan another reader already made.
 */
import test from 'node:test';
import assert from 'node:assert/strict';

import {
  projectionPassCount,
  resetProjectionPasses,
} from '../../services/memory/model/projections';
import { overview, wordView, studyDays } from '../../services/view/overview';
import { reviewPlan } from '../../services/engines/session';
import { buildLibraryState, LIBRARY_NOW } from '../fixtures/library';
import { ALL_WORDS } from '../../services/engines/curriculum';

/** A pass is the totals build plus the mastery build: two, at most. */
const ONE_PASS = 2;

test('the first read of a library costs at most one pass of each projection', () => {
  const state = buildLibraryState();
  resetProjectionPasses();
  overview(state, LIBRARY_NOW);
  const first = projectionPassCount();
  assert.ok(first <= ONE_PASS, `one read cost ${first} passes, expected at most ${ONE_PASS}`);
});

test('the second read of the same state and instant costs nothing', () => {
  const state = buildLibraryState();
  overview(state, LIBRARY_NOW);
  resetProjectionPasses();
  overview(state, LIBRARY_NOW);
  assert.equal(projectionPassCount(), 0, 'a cached overview rescanned the library');
});

test('seven readers of one state pay for one pass, not seven', () => {
  const state = buildLibraryState();
  resetProjectionPasses();
  // Home and Review.
  reviewPlan(state, LIBRARY_NOW);
  // Practice, Profile, Statistics, Settings.
  overview(state, LIBRARY_NOW);
  overview(state, LIBRARY_NOW);
  studyDays(state);
  // Dictionary and Word details, one row at a time.
  for (const word of ALL_WORDS.slice(0, 200)) wordView(state, word.id, LIBRARY_NOW);
  const passes = projectionPassCount();
  assert.ok(passes <= ONE_PASS, `seven readers cost ${passes} passes, expected at most ${ONE_PASS}`);
});

test('a word view is read once per state, instant and word', () => {
  const state = buildLibraryState();
  const wordId = ALL_WORDS[0].id;
  const first = wordView(state, wordId, LIBRARY_NOW);
  const second = wordView(state, wordId, LIBRARY_NOW);
  assert.equal(second, first, 'the same word view is the same object');
});

test('a new answer is a new state, and costs one pass of its own', () => {
  const state = buildLibraryState();
  overview(state, LIBRARY_NOW);
  // A commit never mutates: it returns a new state object.
  const next = { ...state, memory: { ...state.memory } };
  resetProjectionPasses();
  overview(next, LIBRARY_NOW);
  const passes = projectionPassCount();
  assert.ok(passes <= ONE_PASS, `a commit cost ${passes} passes`);
  // And the old state still reads from its own cached projections.
  resetProjectionPasses();
  overview(state, LIBRARY_NOW);
  assert.equal(projectionPassCount(), 0);
});
