import test from 'node:test';
import assert from 'node:assert/strict';

import { playSfx, type SfxPlayer } from './sfx';

function player(overrides: Partial<SfxPlayer> = {}): SfxPlayer {
  return {
    pause: () => {},
    seekTo: () => Promise.resolve(),
    play: () => {},
    ...overrides,
  };
}

test('a cue restarts from zero and plays once', async () => {
  const calls: string[] = [];
  playSfx(
    player({
      pause: () => calls.push('pause'),
      seekTo: (seconds) => {
        calls.push(`seek:${seconds}`);
        return Promise.resolve();
      },
      play: () => calls.push('play'),
    })
  );
  await Promise.resolve();
  await Promise.resolve();
  assert.deepEqual(calls, ['pause', 'seek:0', 'play']);
});

test('a rejected play is swallowed', async () => {
  const reject = () => Promise.reject(new Error('NotAllowedError'));
  assert.doesNotThrow(() =>
    playSfx(player({ seekTo: reject }))
  );
  await Promise.resolve();
  await Promise.resolve();
  assert.doesNotThrow(() =>
    playSfx(
      player({
        seekTo: () => Promise.resolve(),
        play: () => {
          throw new Error('blocked');
        },
      })
    )
  );
});

test('a paused or seeking player that throws is still safe', () => {
  assert.doesNotThrow(() =>
    playSfx(
      player({
        pause: () => {
          throw new Error('released');
        },
        seekTo: () => {
          throw new Error('released');
        },
      })
    )
  );
  assert.doesNotThrow(() => playSfx(null));
});
