/**
 * Text-to-Speech service - the app's only expo-speech entry point.
 *
 * All calls go through one controller so Settings is authoritative: disabled
 * means muted, a new request cancels the old one, and a language without an
 * installed voice reports that instead of falling back to English.
 */

import * as Speech from 'expo-speech';
import { useSettingsStore } from '../store/useSettingsStore';
import { createTtsController, type TtsResult, type TtsVoice } from './tts-core';

export type { TtsResult, TtsVoice } from './tts-core';

const adapter = {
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

const controller = createTtsController({
  adapter,
  // Speech is opt-in: only an explicit `true` may talk. A settings object that
  // predates the field, or one that never stored it, is silent.
  getSettings: () => ({ ttsEnabled: useSettingsStore.getState().settings.ttsEnabled === true }),
});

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
