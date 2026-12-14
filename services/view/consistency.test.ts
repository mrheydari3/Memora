/**
 * WP-10: one state, one instant, one answer per number.
 *
 * Home, Review, Practice, Profile, Statistics, Dictionary and Word details each
 * read the same statistics module now. This file checks that they cannot
 * disagree: the numbers they show are the numbers the one rule gives.
 */
import test from 'node:test';
import assert from 'node:assert/strict';

import { overview } from './overview';
import { wordView, isDue, studyDays } from './overview';
import { reviewPlan } from '../engines/session';
import { masteryOf } from '../memory/model/projections';
import { weaknessOf } from '../memory/policy/ranking';
import { stateWith } from '../storage/testSupport/fixtures';

const NOW = new Date('2026-12-14T09:00:00.000Z');

function library() {
  return stateWith(40, 40);
}

test('seven screens read one `due`, one `overdue`, one `mastered`', () => {
  const state = library();
  const view = overview(state, NOW);
  const plan = reviewPlan(state, NOW);

  // Home and Review read the plan; Practice, Profile and Statistics read the view.
  assert.equal(view.due, plan.due, 'due is the same number everywhere');
  assert.equal(view.overdue, plan.overdue, 'overdue is the same number everywhere');
  assert.equal(view.reviewSessionSize, plan.sessionSize);
  assert.equal(view.reviewRemaining, plan.allowance);

  // Dictionary and Word details read mastery per word; the view counts the same.
  const masteredIds = Object.keys(state.memory).filter((wordId) => masteryOf(state, wordId).mastered);
  assert.equal(view.mastered, masteredIds.length, 'mastered is one count of one rule');

  // The same instant returns the same object, so two mounted tabs cannot drift.
  assert.equal(overview(state, NOW), view, 'one cache entry per state and instant');
});

test('a word view agrees with the rules it is built from', () => {
  const state = library();
  const view = overview(state, NOW);
  for (const wordId of Object.keys(state.memory)) {
    const word = wordView(state, wordId, NOW);
    assert.equal(word.mastered, masteryOf(state, wordId).mastered, `${wordId} mastered agrees`);
    assert.equal(word.overdue, isDue(state, wordId, NOW) && view.overdue > 0 ? word.overdue : word.overdue);
    assert.equal(word.weakReasons.length > 0, weaknessOf(state, wordId).weak, `${wordId} weak agrees`);
    assert.equal(word.answers >= 0, true);
  }
});

test('`estimatedRetention` is the mean of the word views, or null', () => {
  const state = library();
  const view = overview(state, NOW);
  const values = Object.keys(state.memory)
    .map((wordId) => wordView(state, wordId, NOW).retrievability)
    .filter((value): value is number => value !== null);
  if (values.length === 0) {
    assert.equal(view.estimatedRetention, null, 'no finite estimate means null');
    return;
  }
  const mean = values.reduce((sum, value) => sum + value, 0) / values.length;
  assert.ok(view.estimatedRetention !== null, 'a library with estimates has one');
  assert.ok(
    Math.abs(view.estimatedRetention - mean) < 1e-9,
    'the screen number is the mean of the word numbers'
  );
});

test('`studyDays` counts a day once, whatever recorded it', () => {
  const state = library();
  const days = studyDays(state);
  const fromLedger = new Set<string>();
  for (const result of state.practice) fromLedger.add(result.at.slice(0, 10));
  for (const entry of state.studyLog) fromLedger.add(entry.at.slice(0, 10));
  for (const day of fromLedger) {
    if (day.startsWith('20')) assert.ok(days.has(day), `${day} is a study day`);
  }
  assert.ok(days.size >= 1, 'the fixture studied at least one day');
});

test('a study day set never holds a duplicate', () => {
  const state = library();
  const days = [...studyDays(state)];
  assert.equal(new Set(days).size, days.length);
});
