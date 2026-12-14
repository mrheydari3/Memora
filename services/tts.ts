/**
 * Text-to-Speech service - the app's only speech entry point.
 *
 * All calls go through one controller so Settings is authoritative: disabled
 * means muted, a new request cancels the old one, and a language without an
 * installed voice reports that instead of falling back to English.
 *
 * The adapter under it is platform-specific. Native keeps `expo-speech`. The
 * web uses `services/tts-web.ts`, because the browser engine needs a call made
 * inside the tap (iOS drops an utterance that starts after an `await`), a
 * resumed queue after the page is backgrounded, and a voice catalogue that is
 * waited for instead of read empty — none of which `expo-speech`'s web module
 * provides a seam for.
 */

import { Platform } from 'react-native';
import * as Speech from 'expo-speech';
import { useSettingsStore } from '../store/useSettingsStore';
import { createTtsController, type TtsResult, type TtsVoice } from './tts-core';
import { createWebSpeechAdapter, type WebSpeech, type WebUtterance } from './tts-web';

export type { TtsResult, TtsVoice } from './tts-core';
export { languageIsInstalled } from './tts-core';

const nativeAdapter = {
  getVoices: async (): Promise<TtsVoice[]> => {
    const voices = await Speech.getAvailableVoicesAsync();
    return voices.map((voice) => ({
      identifier: voice.identifier,
      language: voice.language,
      name: voice.name,
    }));
  },
  speak: (
    text: string,
    options: {
      language: string;
      voice: string;
      rate?: number;
      onDone: () => void;
      onError: (error: unknown) => void;
      onStopped: () => void;
    }
  ) => {
    Speech.speak(text, {
      language: options.language,
      voice: options.voice,
      rate: options.rate,
      onDone: options.onDone,
      onError: options.onError,
      onStopped: options.onStopped,
    });
  },
  stop: () => Speech.stop(),
};

/** The browser's own engine, bound to the real `window.speechSynthesis`. */
function browserAdapter() {
  if (Platform.OS !== 'web' || typeof window === 'undefined') return null;
  // The DOM declares its own `speak`/`onend` signatures and its own voice type,
  // so the bridge is asserted rather than structurally proved.
  const api = window as unknown as {
    speechSynthesis?: WebSpeech['synth'];
    SpeechSynthesisUtterance?: new (text: string) => unknown;
  };
  const synth = api.speechSynthesis;
  const Utterance = api.SpeechSynthesisUtterance;
  if (!synth || typeof synth.speak !== 'function' || typeof Utterance !== 'function') return null;
  return createWebSpeechAdapter({
    synth,
    // The platform object is the interface `tts-web.ts` describes; the cast only
    // bridges the DOM's `onend`/`onerror` signatures and its voice type.
    createUtterance: (text) => new Utterance(text) as unknown as WebUtterance,
  });
}

const controller = createTtsController({
  adapter: browserAdapter() ?? nativeAdapter,
  // Speech is opt-in: only an explicit `true` may talk. A settings object that
  // predates the field, or one that never stored it, is silent.
  getSettings: () => ({ ttsEnabled: useSettingsStore.getState().settings.ttsEnabled === true }),
});

/**
 * Load the voice catalogue before the first press.
 *
 * On iOS the first utterance has to exist inside the tap, and a catalogue that
 * is still loading would force a wait the engine does not survive. Every screen
 * with a speaker calls this on mount, so by the time a thumb lands the voices
 * are in hand and the tap stays synchronous.
 */
export const primeSpeech = (): void => controller.prime();

export const speak = (options: {
  text: string;
  language: string;
  rate?: number;
  onDone?: () => void;
}): Promise<TtsResult> => controller.speak(options);

export const speakCard = (options: {
  frontText: string;
  backText: string;
  frontLanguage: string;
  backLanguage: string;
  wholeCard: boolean;
}): Promise<TtsResult> =>
  controller.speakCard(
    { text: options.frontText, language: options.frontLanguage },
    { text: options.backText, language: options.backLanguage },
    options.wholeCard
  );

export const stopSpeaking = (): Promise<void> => controller.stop();

/**
 * Open the speech engine from inside the learner's first real tap.
 *
 * iOS plays nothing until the page has spoken once inside a gesture, and from
 * then on plays what it is asked for. A card now reads itself as it opens, and
 * an open is not a gesture — so the first tap anywhere in the app unlocks the
 * engine with one silent utterance. The call is silent by design, so it says
 * nothing even when speech is off: the learner's switch still decides that.
 * Returns true for the tap that opened the engine.
 */
export const unlockSpeech = (): boolean => controller.unlock();

export const speechIsUnlocked = (): boolean => controller.isUnlocked();

/**
 * The languages this device can speak, or null when it has no voice catalogue.
 *
 * Settings uses it to name a missing voice before a sample is tapped; it never
 * changes which voice a card is read in.
 */
export const installedLanguages = (): Promise<string[] | null> =>
  controller.installedLanguages();
