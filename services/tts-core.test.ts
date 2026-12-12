import test from 'node:test';
import assert from 'node:assert/strict';

import { createTtsController, pickVoice, type TtsAdapter, type TtsVoice } from './tts-core';

const EN: TtsVoice = { identifier: 'en-us-voice', language: 'en-US', name: 'English' };
const FA: TtsVoice = { identifier: 'fa-ir-voice', language: 'fa-IR', name: 'Persian' };

function adapter(
  voices: TtsVoice[],
  behavior: 'done' | 'error' | 'throw' = 'done'
): TtsAdapter & { spoken: string[]; stops: number } {
  const spoken: string[] = [];
  let stops = 0;
  return {
    spoken,
    get stops() {
      return stops;
    },
    getVoices: async () => voices,
    stop: () => {
      stops += 1;
    },
    speak: (text, options) => {
      spoken.push(text);
      if (behavior === 'throw') throw new Error('blocked');
      if (behavior === 'error') {
        options.onError(new Error('device refused'));
        return;
      }
      options.onDone();
    },
  };
}

test('a language is matched exactly, then by base language, never by a different base', () => {
  assert.equal(pickVoice([EN, FA], 'fa-IR')?.identifier, 'fa-ir-voice');
  assert.equal(pickVoice([{ ...FA, language: 'fa' }], 'fa-IR')?.identifier, 'fa-ir-voice');
  assert.equal(pickVoice([EN], 'fa-IR'), null);
  assert.equal(pickVoice([{ ...EN, language: 'en-GB' }], 'en-US')?.identifier, 'en-us-voice');
});

test('the first tap unlocks the engine once, and the unlock says nothing', () => {
  const fake = adapter([EN]);
  let unlocks = 0;
  const controller = createTtsController({
    // Speech is off: the unlock must still open the engine, because the switch
    // that turns speech on is itself a tap the learner has to make.
    getSettings: () => ({ ttsEnabled: false }),
    adapter: {
      ...fake,
      unlock: () => {
        unlocks += 1;
      },
    },
  });

  assert.equal(controller.isUnlocked(), false);
  assert.equal(controller.unlock(), true, 'the first tap opens it');
  assert.equal(controller.unlock(), false, 'later taps change nothing');
  assert.equal(unlocks, 1, 'the adapter is asked once');
  assert.deepEqual(fake.spoken, [], 'the unlock is silent');
  assert.equal(controller.isUnlocked(), true);
});

test('a platform that needs no unlock is open after the first tap', () => {
  const fake = adapter([EN]);
  const controller = createTtsController({
    adapter: fake,
    getSettings: () => ({ ttsEnabled: true }),
  });
  assert.equal(controller.unlock(), true);
  assert.equal(controller.isUnlocked(), true);
  assert.equal(controller.unlock(), false);
});

test('TTS off emits no utterance', async () => {
  const fake = adapter([EN]);
  const controller = createTtsController({
    adapter: fake,
    getSettings: () => ({ ttsEnabled: false }),
  });

  const result = await controller.speak({ text: 'Hello', language: 'en-US' });
  assert.equal(result.ok, false);
  assert.equal(result.reason, 'disabled');
  assert.deepEqual(fake.spoken, []);
});

test('a preference that was never stored is silent, not on', async () => {
  // Default silence: a profile saved before the field existed has no
  // `ttsEnabled` at all, and speech must not start talking until the learner
  // turns it on.
  const fake = adapter([EN]);
  const controller = createTtsController({
    adapter: fake,
    getSettings: () => ({}),
  });

  const result = await controller.speak({ text: 'Hello', language: 'en-US' });
  assert.equal(result.ok, false);
  assert.equal(result.reason, 'disabled');
  assert.deepEqual(fake.spoken, []);
});

test('a Persian utterance without a Persian voice is visible and silent', async () => {
  const fake = adapter([EN]);
  const controller = createTtsController({
    adapter: fake,
    getSettings: () => ({ ttsEnabled: true }),
  });

  const result = await controller.speak({ text: 'سلام', language: 'fa-IR' });
  assert.equal(result.ok, false);
  assert.equal(result.reason, 'no-voice');
  assert.match(result.message ?? '', /Persian \(fa-IR\) voice/);
  assert.deepEqual(fake.spoken, []);
});

test('an async speech failure becomes a result instead of a rejection', async () => {
  const fake = adapter([EN], 'error');
  const controller = createTtsController({
    adapter: fake,
    getSettings: () => ({ ttsEnabled: true }),
  });

  const result = await controller.speak({ text: 'Hello', language: 'en-US' });
  assert.equal(result.ok, false);
  assert.equal(result.reason, 'error');
  assert.match(result.message ?? '', /could not play/);
});

test('a synchronous playback throw is contained', async () => {
  const fake = adapter([EN], 'throw');
  const controller = createTtsController({
    adapter: fake,
    getSettings: () => ({ ttsEnabled: true }),
  });

  const result = await controller.speak({ text: 'Hello', language: 'en-US' });
  assert.equal(result.ok, false);
  assert.equal(result.reason, 'error');
});

test('a whole card stops the old request and reads front then back', async () => {
  const fake = adapter([EN, FA]);
  const controller = createTtsController({
    adapter: fake,
    getSettings: () => ({ ttsEnabled: true }),
  });

  const result = await controller.speakCard(
    { text: 'word', language: 'en-US' },
    { text: 'واژه', language: 'fa-IR' },
    true
  );
  assert.equal(result.ok, true);
  assert.deepEqual(fake.spoken, ['word', 'واژه']);
  // One stop before the sequence, never between its two halves.
  assert.equal(fake.stops, 1);
});

test('the front-only preference speaks only the front', async () => {
  const fake = adapter([EN, FA]);
  const controller = createTtsController({
    adapter: fake,
    getSettings: () => ({ ttsEnabled: true }),
  });

  const result = await controller.speakCard(
    { text: 'word', language: 'en-US' },
    { text: 'واژه', language: 'fa-IR' },
    false
  );
  assert.equal(result.ok, true);
  assert.deepEqual(fake.spoken, ['word']);
});

test('a warmed catalogue starts the first request in the caller\'s turn', async () => {
  // iOS only starts an utterance that exists inside the tap that asked for it.
  // Once the voices are in hand, `speak()` must reach the engine without
  // yielding — this is the property the phone was missing.
  const spoken: string[] = [];
  let catalogue: TtsVoice[] = [];
  const fake: TtsAdapter = {
    getVoicesSync: () => catalogue,
    getVoices: async () => {
      catalogue = [EN];
      return catalogue;
    },
    speak: (text, options) => {
      spoken.push(text);
      options.onDone();
    },
    stop: () => {},
  };
  const controller = createTtsController({
    adapter: fake,
    getSettings: () => ({ ttsEnabled: true }),
  });

  controller.prime();
  // Let the primed read land, as it does while the screen mounts.
  await new Promise((resolve) => setTimeout(resolve, 0));

  const pending = controller.speak({ text: 'Hello', language: 'en-US' });
  assert.deepEqual(spoken, ['Hello'], 'the utterance exists before the call yields');
  const result = await pending;
  assert.equal(result.ok, true);
});

// ---- Stage C: the utterance queue -----------------------------------------
//
// The adapter above resolves every utterance inside `speak`, which cannot show
// what happens between two utterances. These use one that stays open until the
// test finishes it, the way a real engine does.

const tick = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

function openAdapter(voices: TtsVoice[]) {
  const spoken: string[] = [];
  let stops = 0;
  let pending: { text: string; done: () => void; stopped: () => void } | null = null;

  const adapter: TtsAdapter = {
    getVoices: async () => voices,
    stop: () => {
      stops += 1;
      const current = pending;
      pending = null;
      current?.stopped();
    },
    speak: (text, options) => {
      spoken.push(text);
      pending = { text, done: options.onDone, stopped: options.onStopped };
    },
  };

  return {
    adapter,
    spoken,
    get stops() {
      return stops;
    },
    finish() {
      const current = pending;
      pending = null;
      current?.done();
    },
    get current() {
      return pending?.text ?? null;
    },
  };
}

test('a second request cancels the first so two utterances never overlap', async () => {
  const fake = openAdapter([EN]);
  const controller = createTtsController({ adapter: fake.adapter, getSettings: () => ({ ttsEnabled: true }) });

  const first = controller.speak({ text: 'first', language: 'en-US' });
  await tick();
  const second = controller.speak({ text: 'second', language: 'en-US' });
  await tick();

  // Only the newest utterance is live, and the old one resolved as cancelled.
  assert.equal(fake.current, 'second');
  const firstResult = await first;
  assert.equal(firstResult.ok, false);
  assert.equal(firstResult.ok ? 'ok' : firstResult.reason, 'cancelled');

  fake.finish();
  const secondResult = await second;
  assert.equal(secondResult.ok, true);
  assert.deepEqual(fake.spoken, ['first', 'second']);
});

test('stopping for a route change cancels the utterance that is speaking', async () => {
  const fake = openAdapter([EN]);
  const controller = createTtsController({ adapter: fake.adapter, getSettings: () => ({ ttsEnabled: true }) });

  const speaking = controller.speak({ text: 'card', language: 'en-US' });
  await tick();
  await controller.stop();

  const result = await speaking;
  assert.equal(result.ok, false);
  assert.equal(result.ok ? 'ok' : result.reason, 'cancelled');
  assert.equal(fake.current, null, 'nothing is left to overlap the next screen');
});

test('speech recovers after the app was away and stopped the engine', async () => {
  const fake = openAdapter([EN]);
  const controller = createTtsController({ adapter: fake.adapter, getSettings: () => ({ ttsEnabled: true }) });

  // A backgrounded tab has its utterance stopped by the system, not by us; the
  // next tap must speak again rather than staying wedged on a dead generation.
  const backgrounded = controller.speak({ text: 'before', language: 'en-US' });
  await tick();
  fake.adapter.stop();
  await backgrounded;

  const after = controller.speak({ text: 'after', language: 'en-US' });
  await tick();
  fake.finish();
  const result = await after;
  assert.equal(result.ok, true, 'the controller is not stuck after the interruption');
  assert.deepEqual(fake.spoken, ['before', 'after']);
});

test('a card stops once for the queue and never between its two halves', async () => {
  const fake = openAdapter([EN, FA]);
  const controller = createTtsController({ adapter: fake.adapter, getSettings: () => ({ ttsEnabled: true }) });

  const card = controller.speakCard({ text: 'word', language: 'en-US' }, { text: 'واژه', language: 'fa-IR' }, true);
  await tick();
  assert.equal(fake.current, 'word');
  fake.finish();
  await tick();
  assert.equal(fake.current, 'واژه');
  assert.equal(fake.stops, 1, 'one stop for the card, not one per half');
  fake.finish();
  const result = await card;
  assert.equal(result.ok, true);
});
