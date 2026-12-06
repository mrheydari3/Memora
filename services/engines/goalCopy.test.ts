/**
 * D-2.4 remainder — the goal copy is generated once, and it is honest.
 *
 * The copy never calls the goal a quota: below the target it names the number
 * still to reach, at or past it names what was done and says the goal is a
 * target, not a limit.
 */

import test from 'node:test';
import assert from 'node:assert/strict';

import { goalCopy } from './stats';

function view(newToday: number, dailyNewGoal: number) {
  return { newToday, dailyNewGoal, goalRemaining: Math.max(0, dailyNewGoal - newToday), goalComplete: newToday >= dailyNewGoal };
}

test('D-2.4 below the goal the copy names the distance, not a quota', () => {
  const copy = goalCopy(view(3, 20));
  assert.equal(copy.headline, '3 of 20 new words');
  assert.equal(copy.badge, '17 to the goal');
  assert.match(copy.hint, /target, not a limit/i);
  assert.doesNotMatch(`${copy.headline} ${copy.badge} ${copy.hint}`, /left|remaining|quota/i);
});

test('D-2.4 at the goal the copy reports what was done', () => {
  const copy = goalCopy(view(20, 20));
  assert.equal(copy.headline, '20 new words today');
  assert.equal(copy.badge, 'Goal met');
  assert.match(copy.hint, /keep going/i);
  assert.doesNotMatch(`${copy.headline} ${copy.badge}`, /of 20/);
});

test('D-2.4 past the goal the copy keeps the real count', () => {
  const copy = goalCopy(view(25, 20));
  assert.equal(copy.headline, '25 new words today');
  assert.equal(copy.badge, 'Goal met');
  assert.doesNotMatch(copy.headline, /20/);
});

test('D-2.4 a single word is not pluralised', () => {
  const copy = goalCopy(view(19, 20));
  assert.equal(copy.badge, '1 to the goal');
});
