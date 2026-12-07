/**
 * The dedupe bound.
 *
 * The engine this replaces kept a Map that only `reset()` could empty, and its
 * public API accepted any string as a key. These tests are the proof that the
 * replacement cannot grow: a fixed ceiling, a time ceiling, and a closed key
 * namespace.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { createDedupe, isLegalKey, keyFor, DEDUPE_MAX_ENTRIES, DEDUPE_TTL_MS } from './dedupe';

test('a key is intent plus a local target', () => {
  assert.equal(keyFor('nav.goto', 'tab:home'), 'nav.goto|tab:home');
  assert.equal(keyFor('action.activate', 'button'), 'action.activate|button');
  assert.equal(isLegalKey(keyFor('nav.goto', 'tab:home')), true);
  assert.equal(isLegalKey(keyFor('review.rate', 'rating:3')), true);
});

test('a key built from content is not legal', () => {
  for (const key of ['nav.goto|bonjour le monde', 'answer.select|سلام', 'a b', '|tab:home', 'Tab:Home']) {
    assert.equal(isLegalKey(key), false, key);
  }
});

test('two deliveries inside the cooldown collapse into one', () => {
  let clock = 0;
  const dedupe = createDedupe({ now: () => clock });

  assert.equal(dedupe.shouldDispatch('review.rate|rating:3', 90), true);
  clock = 40;
  assert.equal(dedupe.shouldDispatch('review.rate|rating:3', 90), false);
  clock = 91;
  assert.equal(dedupe.shouldDispatch('review.rate|rating:3', 90), true);
});

test('different targets never suppress each other', () => {
  let clock = 0;
  const dedupe = createDedupe({ now: () => clock });
  assert.equal(dedupe.shouldDispatch('nav.goto|tab:home', 80), true);
  clock = 1;
  assert.equal(dedupe.shouldDispatch('nav.goto|tab:review', 80), true);
  assert.equal(dedupe.size(), 2);
});

test('the cache has a hard ceiling under sustained churn', () => {
  let clock = 0;
  const dedupe = createDedupe({ max: 8, now: () => clock });

  for (let index = 0; index < 10_000; index += 1) {
    clock += 2;
    dedupe.shouldDispatch(`action.activate|target:${index}`, 40);
    assert.ok(dedupe.size() <= 8, `grew to ${dedupe.size()} at ${index}`);
  }
  assert.ok(dedupe.size() <= 8);
});

test('the default ceiling is the documented one', () => {
  let clock = 0;
  const dedupe = createDedupe({ now: () => clock });
  for (let index = 0; index < 200; index += 1) {
    clock += 1;
    dedupe.shouldDispatch(`action.activate|row:${index}`, 10);
  }
  assert.ok(dedupe.size() <= DEDUPE_MAX_ENTRIES);
});

test('entries expire with time even when nothing new arrives', () => {
  let clock = 0;
  const dedupe = createDedupe({ now: () => clock });
  dedupe.shouldDispatch('action.activate|button', 40);
  dedupe.shouldDispatch('action.complete|button', 200);
  assert.equal(dedupe.size(), 2);

  // Any touch prunes first, so a quiet screen cannot keep history alive: the two
  // stale entries are dropped and only the new delivery is recorded.
  clock = DEDUPE_TTL_MS + 1;
  dedupe.shouldDispatch('nav.goto|tab:home', 80);
  assert.equal(dedupe.size(), 1, 'both stale entries were pruned');

  // And the pruned keys are genuinely free again rather than merely invisible.
  assert.equal(dedupe.shouldDispatch('action.activate|button', 40), true);
  assert.equal(dedupe.size(), 2);
});

test('a stale entry no longer suppresses its own key', () => {
  let clock = 0;
  const dedupe = createDedupe({ now: () => clock });
  assert.equal(dedupe.shouldDispatch('nav.goto|tab:home', 80), true);
  clock = DEDUPE_TTL_MS + 5;
  assert.equal(dedupe.shouldDispatch('nav.goto|tab:home', 80), true);
});

test('reset empties it', () => {
  let clock = 0;
  const dedupe = createDedupe({ now: () => clock });
  for (let index = 0; index < 5; index += 1) dedupe.shouldDispatch(`nav.goto|tab:${index}`, 10);
  assert.equal(dedupe.size(), 5);
  dedupe.reset();
  assert.equal(dedupe.size(), 0);
});

test('a cooldown of zero never records a suppression window', () => {
  let clock = 0;
  const dedupe = createDedupe({ now: () => clock });
  assert.equal(dedupe.shouldDispatch('none|button', 0), true);
  assert.equal(dedupe.shouldDispatch('none|button', 0), true);
});
