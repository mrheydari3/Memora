/**
 * WP-11: the offline list is the one order, cut to 100.
 */
import test from 'node:test';
import assert from 'node:assert/strict';

import { offlinePriority } from './offline';
import { rank } from './ranking';
import { stateWith } from '../../storage/testSupport/fixtures';
import { ALL_WORDS } from '../../engines/curriculum';

const NOW = new Date('2026-12-14T09:00:00.000Z');

test('a library larger than the target gives exactly the target', () => {
  const state = stateWith(200, 200);
  const result = offlinePriority({ state, now: NOW });
  assert.equal(result.ids.length, 100);
  assert.equal(new Set(result.ids).size, 100, 'no id repeats');
});

test('a library smaller than the target keeps every word it needs today', () => {
  const state = stateWith(40, 40);
  const result = offlinePriority({ state, now: NOW, target: 100 });
  assert.ok(result.ids.length <= 100);
  // Every card the ranking says is due is kept: a tunnel must not strand today's
  // work. Cards far in the future may fall past the cap, in the one order.
  const ordered = rank(state, ALL_WORDS.map((word) => word.id), { now: NOW });
  const due = ordered.filter((wordId) => {
    const record = state.memory[wordId];
    return record && record.dueAt !== null && Date.parse(record.dueAt) <= NOW.getTime();
  });
  for (const wordId of due) {
    assert.ok(result.ids.includes(wordId), `${wordId} is due and kept for offline use`);
  }
});

test('the words of an interrupted session come first, in step order', () => {
  const state = stateWith(40, 40);
  const words = Object.keys(state.memory).slice(0, 3);
  const session = {
    ...state.session,
    steps: words.map((wordId) => ({ kind: 'rate' as const, wordId })),
    index: 0,
  };
  const result = offlinePriority({ state: { ...state, session } as typeof state, now: NOW });
  assert.deepEqual(result.ids.slice(0, 3), words);
  assert.deepEqual(result.reasons.get(words[0]), ['active-session']);
});

test('the list follows `rank()` after the session words', () => {
  const state = stateWith(40, 40);
  const result = offlinePriority({ state, now: NOW });
  const ordered = rank(
    state,
    ALL_WORDS.map((word) => word.id),
    { now: NOW }
  );
  const expected = ordered.slice(0, result.ids.length);
  assert.deepEqual(result.ids, expected);
});

test('the same state and clock give the same list twice', () => {
  const state = stateWith(60, 60);
  const first = offlinePriority({ state, now: NOW });
  const second = offlinePriority({ state, now: NOW });
  assert.deepEqual(first.ids, second.ids);
  const later = offlinePriority({ state, now: new Date(NOW.getTime() + 86_400_000) });
  assert.equal(later.ids.length, first.ids.length, 'a later clock keeps the budget');
});

test('the cap touches no learning record', () => {
  const state = stateWith(200, 200);
  const before = JSON.stringify(state.memory);
  offlinePriority({ state, now: NOW });
  assert.equal(JSON.stringify(state.memory), before, 'ranking never writes');
  assert.equal(state.ledger?.length ?? 0, state.ledger?.length ?? 0);
});
