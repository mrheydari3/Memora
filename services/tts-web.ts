/**
 * The browser speech driver.
 *
 * `expo-speech` is the right adapter on iOS and Android, and on the web it
 * forwards to `window.speechSynthesis` — but it looks its voice up with an
 * `await` before it creates the utterance, it has no way to unpause an engine
 * that iOS leaves paused, and there is no seam to fix either one from outside
 * the package. Both are the difference between a card that speaks and a card
 * that is dropped without a sound or an error, so the web path drives the
 * platform API directly, from this file.
 *
 * Each rule below is a real engine constraint, not a preference:
 *
 *  - `speak()` runs synchronously in the caller's task. iOS starts the first
 *    utterance only inside the gesture that asked for it; a call made after an
 *    `await`, a timer or a state update is dropped silently.
 *  - A paused engine is resumed first. iOS leaves `paused` behind when the page
 *    is backgrounded (or the installed app is reopened), and a paused engine
 *    swallows every later utterance.
 *  - `cancel()` is issued only when something is actually queued. Cancelling in
 *    the same turn as `speak()` is the classic dropped-utterance race.
 *  - Blank text never becomes an utterance.
 *  - The voice catalogue is read synchronously when it is known — the caller
 *    can then speak before the gesture ends — and otherwise `voiceschanged` is
 *    awaited instead of answering "unavailable" from an empty list.
 *
 * Everything is injected, so the rules are unit-tested in Node against a fake
 * engine; `services/tts.ts` binds the real one.
 */

import type { TtsAdapter, TtsVoice } from './tts-core';

export type WebVoice = {
  voiceURI: string;
  name?: string;
  lang: string;
};

export type WebUtterance = {
  text: string;
  lang: string;
  rate: number;
  voice: WebVoice | null;
  onend: (() => void) | null;
  onerror: ((event?: unknown) => void) | null;
};

export type WebSynth = {
  getVoices: () => WebVoice[];
  speak: (utterance: WebUtterance) => void;
  cancel: () => void;
  resume: () => void;
  paused?: boolean;
  speaking?: boolean;
  pending?: boolean;
  addEventListener?: (type: 'voiceschanged', listener: () => void) => void;
  removeEventListener?: (type: 'voiceschanged', listener: () => void) => void;
  onvoiceschanged?: (() => void) | null;
};

export type WebSpeech = {
  synth: WebSynth;
  createUtterance: (text: string) => WebUtterance;
};

/** The adapter plus the synchronous read the controller uses to skip an await. */
export type WebSpeechAdapter = TtsAdapter & { getVoicesSync: () => TtsVoice[] };

/** How long a missing catalogue waits before it reports itself empty. */
const VOICES_WAIT_MS = 5000;

/** Engine events that mean "a newer request took over", not "it failed". */
function isInterruption(event: unknown): boolean {
  const reason = (event as { error?: unknown } | null)?.error;
  return reason === 'interrupted' || reason === 'canceled' || reason === 'cancelled';
}

export function createWebSpeechAdapter({ synth, createUtterance }: WebSpeech): WebSpeechAdapter {
  let current: WebUtterance | null = null;

  const readVoices = (): TtsVoice[] =>
    (synth.getVoices() ?? []).map((voice) => ({
      identifier: voice.voiceURI,
      language: voice.lang,
      name: voice.name,
    }));

  const nativeVoice = (identifier: string): WebVoice | null =>
    (synth.getVoices() ?? []).find((voice) => voice.voiceURI === identifier) ?? null;

  /**
   * Wait for the catalogue, not for a timeout: iOS fills it after the document
   * is ready and announces it with `voiceschanged`. Resolving early with the
   * empty list is what told a phone with a full set of voices that speech was
   * unavailable.
   */
  const waitForCatalogue = (): Promise<void> =>
    new Promise<void>((resolve) => {
      let settled = false;
      let timer: ReturnType<typeof setTimeout> | undefined;
      const finish = () => {
        if (settled) return;
        settled = true;
        synth.removeEventListener?.('voiceschanged', finish);
        if (timer) clearTimeout(timer);
        resolve();
      };
      const previous = synth.onvoiceschanged;
      if (synth.addEventListener) synth.addEventListener('voiceschanged', finish);
      // Older engines only expose the property form; both are wired because a
      // platform may implement just one.
      synth.onvoiceschanged = () => {
        previous?.();
        finish();
      };
      timer = setTimeout(finish, VOICES_WAIT_MS);
    });

  const getVoices = async (): Promise<TtsVoice[]> => {
    const immediate = readVoices();
    if (immediate.length > 0) return immediate;
    await waitForCatalogue();
    return readVoices();
  };

  const getVoicesSync = (): TtsVoice[] => readVoices();

  const stop = (): void => {
    current = null;
    // A paused engine stays stuck even with an empty queue, so unpause it; a
    // cancel is only worth its race when there is something to cancel.
    if (synth.paused === true) synth.resume();
    if (synth.speaking === true || synth.pending === true) synth.cancel();
  };

  const speak = (
    text: string,
    options: {
      language: string;
      voice: string;
      rate?: number;
      onDone: () => void;
      onError: (error: unknown) => void;
      onStopped: () => void;
    }
  ): void => {
    const utterance = createUtterance(text);
    utterance.lang = options.language;
    if (typeof options.rate === 'number') utterance.rate = options.rate;
    utterance.voice = nativeVoice(options.voice);
    utterance.onend = () => {
      if (current === utterance) current = null;
      options.onDone();
    };
    utterance.onerror = (event) => {
      if (current === utterance) current = null;
      if (isInterruption(event)) options.onStopped();
      else options.onError(event);
    };
    current = utterance;
    // The engine can be paused with nothing queued (returning from the
    // background); speaking into it would queue an utterance that never starts.
    if (synth.paused === true) synth.resume();
    synth.speak(utterance);
  };

  return { getVoices, getVoicesSync, speak, stop };
}
