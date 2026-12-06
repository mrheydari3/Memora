/**
 * Policy tests.
 *
 * The policy is the Phase 12 seam, so these tests pin three things: today's
 * values are the declared defaults, invalid settings never become a policy, and
 * a deck's values resolve into the same object shape the shipped policy has —
 * without the adapter ever seeing a deck.
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import {
  FSRS7_WEIGHTS_COUNT,
  resolveDeckPolicy,
  resolvePolicy,
  SHIPPED_POLICY,
  SHIPPED_POLICY_ID,
} from '../../services/memory-engin/policy';

test('the shipped policy keeps the v4 values', () => {
  assert.equal(SHIPPED_POLICY.desiredRetention, 0.9);
  assert.equal(SHIPPED_POLICY.maximumIntervalDays, 36500);
  assert.deepEqual([...SHIPPED_POLICY.learningSteps], ['1m', '10m']);
  assert.deepEqual([...SHIPPED_POLICY.relearningSteps], ['10m']);
  assert.equal(SHIPPED_POLICY.enableFuzz, true);
  assert.equal(SHIPPED_POLICY.enableShortTerm, true);
  assert.equal(SHIPPED_POLICY.graduatingIntervalDays, 1);
  // FSRS-7 would otherwise let a long model interval skip the 1m/10m steps.
  assert.equal(SHIPPED_POLICY.allowModelOverride, false);
  assert.deepEqual({ ...SHIPPED_POLICY.weights }, { kind: 'shipped' });
});

test('resolving nothing returns the shipped policy with a stable id', () => {
  const first = resolvePolicy();
  const second = resolvePolicy();
  assert.equal(first.ok, true);
  assert.equal(second.ok, true);
  if (!first.ok || !second.ok) return;
  assert.equal(first.policy.id, SHIPPED_POLICY_ID);
  assert.equal(first.policy.id, second.policy.id);
  assert.deepEqual({ ...first.policy.origin }, { kind: 'shipped' });
  assert.equal(Object.isFrozen(first.policy), true);
  assert.equal(Object.isFrozen(first.policy.learningSteps), true);
});

test('a partial policy keeps every other default', () => {
  const resolved = resolvePolicy({ desiredRetention: 0.85 });
  assert.equal(resolved.ok, true);
  if (!resolved.ok) return;
  assert.equal(resolved.policy.desiredRetention, 0.85);
  assert.equal(resolved.policy.maximumIntervalDays, 36500);
  assert.deepEqual([...resolved.policy.learningSteps], ['1m', '10m']);
  assert.notEqual(resolved.policy.id, SHIPPED_POLICY_ID);
});

test('the resolved policy does not alias its input arrays', () => {
  const learningSteps = ['1m', '10m'];
  const resolved = resolvePolicy({ learningSteps });
  assert.equal(resolved.ok, true);
  learningSteps.push('1d');
  if (!resolved.ok) return;
  assert.deepEqual([...resolved.policy.learningSteps], ['1m', '10m']);
});

test('invalid values are rejected with a field and a code', () => {
  const cases: { input: Parameters<typeof resolvePolicy>[0]; field: string; code: string }[] = [
    { input: { desiredRetention: 0.4 }, field: 'desiredRetention', code: 'out-of-range' },
    { input: { desiredRetention: 0.99 }, field: 'desiredRetention', code: 'out-of-range' },
    { input: { maximumIntervalDays: 0 }, field: 'maximumIntervalDays', code: 'out-of-range' },
    { input: { maximumIntervalDays: 40000 }, field: 'maximumIntervalDays', code: 'out-of-range' },
    { input: { maximumIntervalDays: 1.5 }, field: 'maximumIntervalDays', code: 'out-of-range' },
    { input: { learningSteps: ['1x'] }, field: 'learningSteps[0]', code: 'bad-step' },
    { input: { learningSteps: ['1d'] }, field: 'learningSteps[0]', code: 'step-too-long' },
    { input: { learningSteps: ['1m', '1m'] }, field: 'learningSteps[1]', code: 'duplicate-step' },
    { input: { relearningSteps: ['ten minutes'] }, field: 'relearningSteps[0]', code: 'bad-step' },
    { input: { graduatingIntervalDays: 0 }, field: 'graduatingIntervalDays', code: 'out-of-range' },
    { input: { graduatingIntervalDays: 40000 }, field: 'graduatingIntervalDays', code: 'out-of-range' },
  ];
  for (const item of cases) {
    const resolved = resolvePolicy(item.input);
    assert.equal(resolved.ok, false, JSON.stringify(item.input));
    if (resolved.ok) continue;
    const first = resolved.issues[0];
    assert.equal(first.field, item.field, JSON.stringify(item.input));
    assert.equal(first.code, item.code, JSON.stringify(item.input));
  }
});

test('a custom weights set must match the pinned FSRS-7 model', () => {
  const short = resolvePolicy({ weights: { kind: 'custom', values: [0.1, 0.2], source: 'test' } });
  assert.equal(short.ok, false);
  if (!short.ok) assert.equal(short.issues[0].code, 'weights-length');

  const values = Array.from({ length: FSRS7_WEIGHTS_COUNT }, (_, index) => index / 100);
  const emptySource = resolvePolicy({ weights: { kind: 'custom', values, source: '  ' } });
  assert.equal(emptySource.ok, false);
  if (!emptySource.ok) assert.equal(emptySource.issues[0].code, 'weights-source');

  const accepted = resolvePolicy({ weights: { kind: 'custom', values, source: 'test-optimizer' } });
  assert.equal(accepted.ok, true);
  if (!accepted.ok) return;
  assert.notEqual(accepted.policy.id, SHIPPED_POLICY_ID);
  assert.equal(Object.isFrozen(accepted.policy.weights), true);
});

test('a deck resolves its own values and shares an id only when they match', () => {
  const quiet = resolveDeckPolicy('deck-a', { desiredRetention: 0.8 });
  const same = resolveDeckPolicy('deck-b', { desiredRetention: 0.8 });
  const loud = resolveDeckPolicy('deck-b', { desiredRetention: 0.95 });
  assert.equal(quiet.ok, true);
  assert.equal(same.ok, true);
  assert.equal(loud.ok, true);
  if (!quiet.ok || !same.ok || !loud.ok) return;

  assert.deepEqual({ ...quiet.policy.origin }, { kind: 'deck', deckId: 'deck-a' });
  assert.deepEqual({ ...same.policy.origin }, { kind: 'deck', deckId: 'deck-b' });
  // Values, not the deck id, decide the id: two decks with the same settings
  // share one scheduler instance.
  assert.equal(quiet.policy.id, same.policy.id);
  assert.notEqual(quiet.policy.id, loud.policy.id);
  assert.equal(quiet.policy.learningSteps.length, 2);
});

test('a deck policy without an id is rejected', () => {
  const resolved = resolveDeckPolicy('', { desiredRetention: 0.8 });
  assert.equal(resolved.ok, false);
  if (!resolved.ok) assert.equal(resolved.issues[0].code, 'missing-deck');
});
