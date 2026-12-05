/**
 * Answer-cue playback for the Session screen.
 *
 * expo-audio players can reject when a browser blocks autoplay or a device has
 * no output. This helper consumes both synchronous throws and rejected promises
 * so a cue can never break the answer that triggered it.
 */

export type SfxPlayer = {
  pause: () => void;
  seekTo: (seconds: number) => unknown;
  play: () => void;
};

function playNow(player: SfxPlayer): void {
  try {
    player.play();
  } catch {
    // Playback is an enhancement; the reviewed answer is already recorded.
  }
}

export function playSfx(player: SfxPlayer | null | undefined): void {
  if (!player) return;
  try {
    player.pause();
  } catch {
    // A released player may refuse pause; seek still gets a chance below.
  }
  try {
    const seek = player.seekTo(0);
    if (seek && typeof (seek as Promise<unknown>).then === 'function') {
      void (seek as Promise<unknown>)
        .then(() => playNow(player))
        .catch(() => {
          // A not-yet-loaded local file can reject seek; play from its start
          // anyway, and let play's own guard absorb an autoplay rejection.
          playNow(player);
        });
      return;
    }
    playNow(player);
  } catch {
    // A not-yet-loaded local file can reject seek; play's guard keeps this safe.
    playNow(player);
  }
}
