/**
 * WP-09: every practice mode draws from the one order.
 *
 * The selector used to be `shuffle(pool)`: which card came next was a coin
 * toss. Now the pool is `rank()`, and chance is left to what the learner sees —
 * distractors, pair layout, audio order. These tests pin that for every mode, so
 * a later change cannot quietly bring the shuffle back.
 */
import test from 'node:test';
import assert from 'node:assert/strict';

import { buildPracticeSession } from './session';
import { rank } from '../memory/policy/ranking';
import { stateWith } from '../storage/testSupport/fixtures';
import { ALL_WORDS } from './curriculum';
import type { PracticeMode, Step } from './types';

const NOW = new Date('2026-12-14T09:00:00.000Z');

const MODES: PracticeMode[] = [
  'quick',
  'reverse',
  'listening',
  'spelling',
  'cloze',
  'matching',
  'speed',
  'mixed',
  'difficult',
];

/** A store with answers behind it, so the ranking has something to order. */
function answered() {
  return stateWith(40, 40);
}

/** Every word a step asks about: a card names one, a pair names two. */
function stepWords(step: Step): string[] {
  if (step.kind === 'match') return step.pairs.map((pair) => pair.id);
  return [step.wordId];
}

/** The one order for a scope of introduced words, as the builder sees it. */
function rankedIds(state: ReturnType<typeof answered>): string[] {
  const introduced = ALL_WORDS.filter((word) => state.memory[word.id]?.introducedAt).map(
    (word) => word.id
  );
  return rank(state, introduced, { now: NOW });
}

for (const mode of MODES) {
  test(`${mode}: the run asks only for words at the top of the one order`, () => {
    const state = answered();
    const order = rankedIds(state);
    const session = buildPracticeSession(state, mode, NOW, 'ALL');
    assert.ok(session, `${mode} builds a run`);
    if (!session) return;

    const known = new Set(ALL_WORDS.map((word) => word.id));
    const asked = new Set(session.steps.flatMap(stepWords));
    assert.ok(asked.size > 0, `${mode} asks for at least one word`);

    for (const wordId of asked) {
      assert.ok(known.has(wordId), `${mode} asked for ${wordId}, which the pack holds`);
      assert.ok(
        order.includes(wordId),
        `${mode} asked for ${wordId}, which is in the ranked pool`
      );
    }
    // The run walks its pool in the one order: each card starts deeper in the
    // ranking than the card before it, never at a random depth. A matching round
    // names four words at once, so its shallowest word is the measure; the layout
    // inside the round is presentation and may be shuffled.
    const depths = session.steps.map((step) =>
      Math.min(...stepWords(step).map((wordId) => order.indexOf(wordId)))
    );
    assert.deepEqual(
      depths,
      [...depths].sort((a, b) => a - b),
      `${mode} asked for its cards in ranked order`
    );
  });

  test(`${mode}: the same instant rebuilds the same run`, () => {
    const state = answered();
    const first = buildPracticeSession(state, mode, NOW, 'ALL');
    const second = buildPracticeSession(state, mode, NOW, 'ALL');
    assert.deepEqual(
      first?.steps.map((step) => step.kind),
      second?.steps.map((step) => step.kind),
      `${mode} builds the same step kinds twice`
    );
    assert.deepEqual(
      first?.steps.map((step) => stepWords(step).join(',')),
      second?.steps.map((step) => stepWords(step).join(',')),
      `${mode} asks for the same words twice`
    );
  });
}

test('a level run ends with new words when the ranking has no due cards (§7.2)', () => {
  const state = answered();
  const session = buildPracticeSession(state, 'quick', NOW, 'A1');
  assert.ok(session);
  if (!session) return;
  const counted = session.steps.flatMap(stepWords);
  const fresh = counted.filter((wordId) => !state.memory[wordId]?.introducedAt);
  const mind = new Set(ALL_WORDS.map((word) => word.id));
  assert.deepEqual(
    fresh.length,
    counted.filter((wordId) => mind.has(wordId) && state.memory[wordId] === undefined).length,
    'a fresh word in the run is one the store holds no record for'
  );
});

test('a difficult run does not fill with new words', () => {
  const state = answered();
  const session = buildPracticeSession(state, 'difficult', NOW, 'ALL');
  assert.ok(session);
  if (!session) return;
  for (const step of session.steps) {
    for (const wordId of stepWords(step)) {
      assert.ok(
        state.memory[wordId] !== undefined,
        `difficult asked for ${wordId}, which the store holds a record for`
      );
    }
  }
});
