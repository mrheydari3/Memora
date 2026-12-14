/**
 * Open the speech engine on the learner's first real tap.
 *
 * iOS Safari plays nothing from a script until the page has spoken once inside
 * a touch, and plays everything afterwards. That is the whole problem with a
 * card that reads itself as it opens: the open is not a touch. This hook turns
 * the first tap anywhere in the app — Start, Continue, a rating, a switch —
 * into the one silent utterance that opens the engine, and then removes itself.
 *
 * Mounted once, at the root, so the tap that starts a lesson counts before the
 * session screen exists. The unlock is silent, so it cannot surprise a learner
 * who has speech off; the switch still decides whether anything is said.
 */
import { useEffect } from 'react';
import { Platform } from 'react-native';
import { speechIsUnlocked, unlockSpeech } from '../services/tts';

export function useSpeechUnlock(): void {
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof document === 'undefined') return;
    if (speechIsUnlocked()) return;

    const types = ['pointerdown', 'touchstart', 'click'] as const;
    const release = () => {
      for (const type of types) {
        document.removeEventListener(type, unlock, { capture: true });
      }
    };
    const unlock = () => {
      if (speechIsUnlocked()) {
        release();
        return;
      }
      unlockSpeech();
      if (speechIsUnlocked()) release();
    };

    for (const type of types) {
      document.addEventListener(type, unlock, { capture: true, passive: true });
    }
    return release;
  }, []);
}
