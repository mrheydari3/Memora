import test from 'node:test';
import assert from 'node:assert/strict';

import { createTtsController } from './tts-core';
import { createWebSpeechAdapter, type WebSynth, type WebUtterance, type WebVoice } from './tts-web';

const EN: WebVoice = { voiceURI: 'voice-en', name: 'English', lang: 'en-US' };
const FA: WebVoice = { voiceURI: 'voice-fa', name: 'Persian', lang: 'fa-IR' };

const createUtterance = (text: string): WebUtterance => ({
  text,
  lang: '',
  rate: 1,
  voice: null,
  onend: null,
  onerror: null,
});

/**
 * A stand-in for `window.speechSynthesis`.
 *
 * It is deliberately plain: it records what it was told to say, and it models
 * the three engine states this driver has to handle — a catalogue that fills in
 * later, a queue that is paused, and a queue that is still speaking.
 */
function engine({ voices = [EN, FA], paused = false }: { voices?: WebVoice[]; paused?: boolean } = {}) {
  const spoken: WebUtterance[] = [];
  const calls = { cancel: 0, resume: 0 };
  const listeners = new Set<() => void>();
  let catalogue = voices;
  let speaking = false;
  let isPaused = paused;

  const synth: WebSynth = {
    getVoices: () => catalogue,
    speak: (utterance) => {
      spoken.push(utterance);
      speaking = true;
      // A real utterance ends on its own; the needle drops one tick later so a
      // test can still look at the queue before it drains.
      setTimeout(() => {
        speaking = false;
        utterance.onend?.();
      }, 1);
    },
    cancel: () => {
      calls.cancel += 1;
      speaking = false;
    },
    resume: () => {
      calls.resume += 1;
      isPaused = false;
    },
    get paused() {
      return isPaused;
    },
    get speaking() {
      return speaking;
    },
    pending: false,
    addEventListener: (_type, listener) => {
      listeners.add(listener);
    },
    removeEventListener: (_type, listener) => {
      listeners.delete(listener);
    },
    onvoiceschanged: null,
  };

  return {
    synth,
    spoken,
    calls,
    setPaused: (value: boolean) => {
      isPaused = value;
    },
    /** The catalogue arriving, as `voiceschanged` announces it. */
    announce: (arrived: WebVoice[]) => {
      catalogue = arrived;
      for (const listener of [...listeners]) listener();
    },
  };
}

function controller(fake: ReturnType<typeof engine>, enabled = true) {
  const adapter = createWebSpeechAdapter({ synth: fake.synth, createUtterance });
  return createTtsController({ adapter, getSettings: () => ({ ttsEnabled: enabled }) });
}

test('a press speaks in the same turn, before the caller yields', async () => {
  // iOS starts the first utterance only inside the gesture that asked for it;
  // one `await` between the tap and `speak()` is enough to lose it silently.
  const fake = engine();
  let done = 0;
  const result = controller(fake).speak({
    text: 'hi',
    language: 'en-US',
    onDone: () => {
      done += 1;
    },
  });

  assert.equal(fake.spoken.length, 1, 'the utterance exists before the call returns');
  assert.equal(fake.spoken[0].text, 'hi');
  assert.equal(fake.spoken[0].lang, 'en-US');
  assert.equal(fake.spoken[0].voice?.voiceURI, 'voice-en');

  const value = await result;
  assert.equal(value.ok, true);
  assert.equal(done, 1);
});

test('a catalogue that is still loading is waited for, not reported unavailable', async () => {
  // A cold iOS page answers with an empty list and fills it on `voiceschanged`.
  // Answering "unavailable" from that empty read is the silence this guards.
  const fake = engine({ voices: [] });
  const pending = controller(fake).speak({ text: 'hi', language: 'en-US' });

  setTimeout(() => fake.announce([EN, FA]), 10);

  const result = await pending;
  assert.equal(result.ok, true);
  assert.equal(fake.spoken.length, 1);
  assert.equal(fake.spoken[0].voice?.voiceURI, 'voice-en');
});

test('an engine left paused is resumed before it is asked to speak', async () => {
  const fake = engine({ paused: true });
  const result = await controller(fake).speak({ text: 'hi', language: 'en-US' });

  assert.equal(result.ok, true);
  assert.ok(fake.calls.resume >= 1, 'the paused queue is resumed');
  assert.equal(fake.spoken.length, 1);
});

test('an idle engine is never cancelled, a busy one is', async () => {
  const fake = engine();
  const adapter = createWebSpeechAdapter({ synth: fake.synth, createUtterance });

  adapter.stop();
  assert.equal(fake.calls.cancel, 0, 'nothing queued, so no cancel to race');

  adapter.speak('word', {
    language: 'en-US',
    voice: 'voice-en',
    onDone: () => {},
    onError: () => {},
    onStopped: () => {},
  });
  adapter.stop();
  assert.equal(fake.calls.cancel, 1);
});

test('an interruption is a stop, not a failure to report', async () => {
  const fake = engine();
  const pending = controller(fake).speak({ text: 'hi', language: 'en-US' });

  fake.spoken[0].onerror?.({ error: 'interrupted' });

  const value = await pending;
  assert.equal(value.ok, false);
  assert.equal(value.reason, 'cancelled');
});

test('a real engine error still surfaces as an error', async () => {
  const fake = engine();
  const pending = controller(fake).speak({ text: 'hi', language: 'en-US' });

  fake.spoken[0].onerror?.({ error: 'synthesis-failed' });

  const value = await pending;
  assert.equal(value.ok, false);
  assert.equal(value.reason, 'error');
});

test('blank text never becomes an utterance', async () => {
  const fake = engine();
  const value = await controller(fake).speak({ text: '   ', language: 'en-US' });

  assert.equal(value.ok, false);
  assert.equal(value.reason, 'empty');
  assert.equal(fake.spoken.length, 0);
});

test('the unlock speaks one silent utterance, and its own turn cannot cancel it', () => {
  const fake = engine();
  const adapter = createWebSpeechAdapter({ synth: fake.synth, createUtterance });

  adapter.unlock?.();
  assert.equal(fake.spoken.length, 1, 'the tap produces one utterance');
  assert.equal(fake.spoken[0].volume, 0, 'and it is silent');

  // The stop that follows a tap in the same turn is the cancel that drops the
  // utterance opening iOS, so it is skipped while the unlock is in flight.
  adapter.stop();
  assert.equal(fake.calls.cancel, 0);
});

test('a word takes over from the unlock, so a later stop is a real stop', () => {
  const fake = engine();
  const adapter = createWebSpeechAdapter({ synth: fake.synth, createUtterance });

  adapter.unlock?.();
  adapter.speak('word', {
    language: 'en-US',
    voice: 'voice-en',
    onDone: () => {},
    onError: () => {},
    onStopped: () => {},
  });
  adapter.stop();

  assert.equal(fake.calls.cancel, 1, 'a card that is speaking can be silenced');
});

test('a muted profile reaches neither the catalogue nor the engine', async () => {
  const fake = engine();
  const value = await controller(fake, false).speak({ text: 'hi', language: 'en-US' });

  assert.equal(value.ok, false);
  assert.equal(value.reason, 'disabled');
  assert.equal(fake.spoken.length, 0);
});
