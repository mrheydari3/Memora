/**
 * D-2.4 — the daily new-word goal is advisory.
 *
 * Four statements the product decision makes, pinned here so a later change to
 * any of them has to be deliberate:
 *   1. learning may continue after the goal is reached;
 *   2. the goal's completion is displayed accurately;
 *   3. an active lesson is never interrupted because the goal is reached;
 *   4. the review limit is a separate mechanism and does not move with the goal.
 */

import test from 'node:test';
import assert from 'node:assert/strict';

import { localDateKey } from './format';
import { overview } from './stats';
import { recommend } from './recommendation';
import { buildLessonSession, introducedToday, reviewPlan } from './session';
import { stateWith } from '../storage/testSupport/fixtures';
import { ledgerOf } from '../memory/ledgerRows';

const NOW = new Date('2026-12-05T12:00:00.000Z');
const TODAY = localDateKey(NOW);

/** `count` introductions today, as the ledger rows that carry the flag. */
function introductions(count: number) {
  return ledgerOf(
    Array.from({ length: count }, (_, index) => ({
      id: `goal-intro-${index}`,
      wordId: `en-a1-${String(index + 1).padStart(4, '0')}`,
      at: NOW.toISOString(),
      rating: 3 as const,
      correct: true,
      source: 'lesson' as const,
      newWord: true as const,
    }))
  );
}

function withNewWords(count: number, overrides: Parameters<typeof stateWith>[2] = {}) {
  // No introduced words, so nothing is due and the recommendation reaches the
  // lesson rules; the goal is met through the day's new-word count.
  const state = stateWith(0, 0, overrides);
  return { ...state, ...introductions(count) };
}

/** A library with material in it, for the review-limit comparison. */
function withDueReviews(count: number, dailyNewGoal: number) {
  const state = stateWith(30, 30, {
    prefs: { ...stateWith(0).prefs, dailyNewGoal, dailyReviewLimit: 80 },
  });
  return { ...state, ...introductions(count) };
}

test('D-2.4 the goal is displayed accurately at, above and below the target', () => {
  const below = overview(withNewWords(3), NOW);
  assert.equal(below.goalComplete, false);
  assert.equal(below.goalRemaining, 17);
  assert.equal(below.newToday, 3);

  const at = overview(withNewWords(20), NOW);
  assert.equal(at.goalComplete, true);
  assert.equal(at.goalRemaining, 0);
  assert.equal(at.newToday, 20);

  // Past the goal the count is still reported truthfully rather than clamped.
  const above = overview(withNewWords(25), NOW);
  assert.equal(above.goalComplete, true);
  assert.equal(above.goalRemaining, 0);
  assert.equal(above.newToday, 25);
});

test('D-2.4 the recommendation keeps offering the next lesson once the goal is met', () => {
  const view = overview(withNewWords(22), NOW);
  const next = buildLessonSession('l-a1-02', NOW);
  assert.ok(next, 'a lesson exists to continue with');

  const rec = recommend(withNewWords(22), view);
  assert.equal(rec.action, 'lesson');
  assert.equal(rec.cta, 'Keep learning');
  assert.match(rec.reason, /goal is met/i);
  assert.ok(rec.lessonId, 'the next lesson is named');

  // Below the goal the same path is offered, framed as the remaining work.
  const earlier = recommend(withNewWords(4), overview(withNewWords(4), NOW));
  assert.equal(earlier.action, 'lesson');
  assert.equal(earlier.cta, 'Continue learning');
});

test('D-2.4 a new lesson can start when the goal is already met', () => {
  const state = withNewWords(40);
  assert.ok(introducedToday(state, NOW) >= state.prefs.dailyNewGoal);

  // Building a lesson takes no state at all: nothing about the goal can gate it.
  const session = buildLessonSession('l-a1-02', NOW);
  assert.ok(session);
  assert.ok(session.steps.length > 0);
});

test('D-2.4 the review limit does not move with the new-word goal', () => {
  // Goal met in both cases, with the same library and the same due reviews.
  const metLow = withDueReviews(1, 1);
  const metHigh = withDueReviews(200, 200);

  const a = reviewPlan(metLow, NOW);
  const b = reviewPlan(metHigh, NOW);
  assert.equal(a.limit, b.limit);
  assert.equal(a.sessionSize, b.sessionSize);
  assert.equal(a.allowance, b.allowance);

  const viewA = overview(metLow, NOW);
  const viewB = overview(metHigh, NOW);
  assert.equal(viewA.reviewLimit, viewB.reviewLimit);
  assert.equal(viewA.reviewRemaining, viewB.reviewRemaining);
  assert.equal(viewA.reviewSessionSize, viewB.reviewSessionSize);
});

test('D-2.4 reaching the goal does not end the day while a lesson remains', () => {
  const view = overview(withNewWords(30), NOW);
  assert.equal(view.goalComplete, true);
  const rec = recommend(withNewWords(30), view);
  assert.notEqual(rec.kind, 'complete');
  assert.notEqual(rec.eyebrow, 'Done for today');
});

test('B1 a fresh store is offered the first lesson, not a continuation', () => {
  const state = stateWith(0, 0);
  const rec = recommend(state, overview(state, NOW));
  assert.equal(rec.kind, 'learn');
  assert.equal(rec.title, 'Your first lesson');
  assert.equal(rec.cta, 'Start Lesson 1');
  assert.match(rec.meta, /^A1 · Lesson 1 · \d+ words · about \d+ min$/);
  const copy = `${rec.eyebrow} ${rec.title} ${rec.meta} ${rec.cta}`;
  assert.equal(/continue/i.test(copy), false, `first-run copy says continue: ${copy}`);
});
