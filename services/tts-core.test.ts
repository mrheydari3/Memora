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
