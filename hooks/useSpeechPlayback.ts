/**
 * One speech control's playback state.
 *
 * The session card has three independent audio controls (headword, example 01,
 * example 02). They must never overlap, only one may look like it is playing,
 * and leaving the card must silence whatever was talking. The TTS controller
 * already guarantees the first rule — every request stops the previous one — so
 * this hook owns the other two: a generation counter that ignores a stale
 * promise, and a cleanup that stops speech when the card changes or the screen
 * unmounts.
 *
 * Reading a card or playing its audio never counts as recall: this hook only
 * talks, it never records an answer.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { primeSpeech, speak, stopSpeaking } from '../services/tts';
import { useSettingsStore } from '../store/useSettingsStore';

export type SpeechRequest = { key: string; text: string; language?: string };

export type SpeechPlayback = {
  play: (request: SpeechRequest) => void;
  stop: () => void;
  /** The key of the control currently speaking, or null. */
  active: string | null;
  /** A user-facing failure, or null. Cleared by the next successful request. */
  error: string | null;
  enabled: boolean;
};

export function useSpeechPlayback(options: { rate?: number } = {}): SpeechPlayback {
  const enabled = useSettingsStore((store) => store.settings.ttsEnabled === true);
  const language = useSettingsStore((store) => store.settings.ttsFrontVoiceLang);
  const [active, setActive] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const generation = useRef(0);
  const rate = options.rate;

  // The first tap must not pay for voice discovery: on iOS the utterance has to
  // start inside the gesture.
  useEffect(() => {
    if (enabled) primeSpeech();
  }, [enabled]);

  // A card change, a route change or an unmount all run this: the old card can
  // never keep talking over the next one.
  useEffect(
    () => () => {
      generation.current += 1;
      void stopSpeaking();
    },
    []
  );

  const stop = useCallback(() => {
    generation.current += 1;
    setActive(null);
    void stopSpeaking();
  }, []);

  const play = useCallback(
    (request: SpeechRequest) => {
      if (!enabled) return;
      const mine = generation.current + 1;
      generation.current = mine;
      setError(null);
      setActive(request.key);
      void speak({ text: request.text, language: request.language ?? language, rate }).then((result) => {
        if (generation.current !== mine) return;
        setActive(null);
        if (result.ok) return;
        if (result.reason === 'cancelled' || result.reason === 'disabled') return;
        setError(result.message ?? 'Speech unavailable on this device.');
      });
    },
    [enabled, language, rate]
  );

  return { play, stop, active, error, enabled };
}
