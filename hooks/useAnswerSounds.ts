import { useCallback, useEffect } from 'react';
import { useAudioPlayer } from 'expo-audio';
import { playSfx } from '../services/sfx';

/**
 * Correct/wrong cues for a scored answer. Two players are reused so a fast
 * sequence restarts the cue instead of stacking sounds. Disabled means no
 * player call at all; the hook also releases both players when the session ends.
 */
export function useAnswerSounds(enabled: boolean) {
  const correct = useAudioPlayer(require('../assets/sfx/correct.wav'));
  const wrong = useAudioPlayer(require('../assets/sfx/wrong.wav'));

  useEffect(
    () => () => {
      try {
        correct.pause();
        wrong.pause();
      } catch {
        // Players are released by useAudioPlayer; a failed pause is harmless.
      }
    },
    [correct, wrong]
  );

  return useCallback(
    (isCorrect: boolean) => {
      if (!enabled) return;
      playSfx(isCorrect ? correct : wrong);
    },
    [enabled, correct, wrong]
  );
}
