import test from 'node:test';
import assert from 'node:assert/strict';

import { createCardSpeech } from './card-speech';

test('a card that opens is read once', () => {
  const gate = createCardSpeech();
  assert.equal(gate.opened('en-a1-0360', true), true);
  assert.equal(gate.read, 'en-a1-0360');
});

test('the same card never speaks twice, however often the screen re-renders', () => {
  const gate = createCardSpeech();
  gate.opened('en-a1-0360', true);
  // An answer, a save result and a reveal all re-render the card; the reveal in
  // particular must not read it again.
  assert.equal(gate.opened('en-a1-0360', true), false);
  assert.equal(gate.opened('en-a1-0360', true), false);
});

test('the next card is read, and only it', () => {
  const gate = createCardSpeech();
  gate.opened('en-a1-0360', true);
  assert.equal(gate.opened('en-a1-0002', true), true);
  assert.equal(gate.opened('en-a1-0360', true), true, 'returning to a card reads it again');
  assert.equal(gate.opened('en-a1-0360', true), false);
});

test('speech that is off speaks nothing and does not consume the card', () => {
  const gate = createCardSpeech();
  assert.equal(gate.opened('en-a1-0360', false), false);
  assert.equal(gate.read, null, 'a card shown while muted is still unread');
  // Turning speech on with that card open reads it.
  assert.equal(gate.opened('en-a1-0360', true), true);
});

test('the first real tap unlocks speech, and only the first one counts', () => {
  const gate = createCardSpeech();
  assert.equal(gate.unlocked, false);
  assert.equal(gate.gesture(), true);
  assert.equal(gate.unlocked, true);
  assert.equal(gate.gesture(), false);
});

test('an open card is read whether or not the engine is unlocked', () => {
  // The decision does not depend on the lock: Chrome and Android speak without
  // a gesture, and iOS is unlocked by the tap that opened the session.
  const locked = createCardSpeech();
  assert.equal(locked.opened('en-a1-0360', true), true);
  const unlocked = createCardSpeech();
  unlocked.gesture();
  assert.equal(unlocked.opened('en-a1-0360', true), true);
});
