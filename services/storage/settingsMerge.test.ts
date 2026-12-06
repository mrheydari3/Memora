/**
 * D-1.7 — settings writes must not lose another tab's edit.
 *
 * The merge is field level: a tab only owns the fields it changed relative to
 * its own baseline, so a stale copy cannot revert a switch it never touched.
 * `writeSettingsMerged` re-reads inside the same lock the root swap uses, which
 * closes the read-modify-write window as far as the browser allows.
 */

import test from 'node:test';
import assert from 'node:assert/strict';

import { mergeSettings, writeSettingsMerged, type SettingsMap } from './settingsMerge';

const BASE: SettingsMap = {
  ttsEnabled: true,
  ttsReadWholeCard: false,
  ttsAutoPlay: true,
  ttsFrontVoiceLang: 'en-US',
  ttsBackVoiceLang: 'fa-IR',
  offlineCacheEnabled: false,
  pwaInstalled: false,
  soundEnabled: true,
  hapticsEnabled: true,
  librarySort: 'manual',
};

function memoryIo(initial: SettingsMap | null) {
  let stored = initial;
  return {
    get stored() {
      return stored;
    },
    read: async () => (stored ? { ...stored } : null),
    write: async (settings: SettingsMap) => {
      stored = { ...settings };
    },
  };
}

test('D-1.7 two tabs changing different fields both survive', () => {
  // Both tabs loaded the same baseline.
  const tabA = { ...BASE, soundEnabled: false };
  const tabB = { ...BASE, hapticsEnabled: false };

  const afterA = mergeSettings(BASE, tabA, BASE);
  const afterB = mergeSettings(afterA, tabB, BASE);

  assert.equal(afterB.soundEnabled, false, 'the first tab keeps its edit');
  assert.equal(afterB.hapticsEnabled, false, 'the second tab keeps its edit');
  assert.equal(afterB.ttsAutoPlay, true, 'untouched fields keep the stored value');
});

test('D-1.7 a stale tab cannot revert a field it never changed', () => {
  const stored = { ...BASE, soundEnabled: false };
  // This tab is still holding the original object and only toggles haptics.
  const local = { ...BASE, hapticsEnabled: false };
  const merged = mergeSettings(stored, local, BASE);

  assert.equal(merged.soundEnabled, false, 'the other tab\'s switch is not reverted');
  assert.equal(merged.hapticsEnabled, false);
});

test('D-1.7 the same field resolves to the last writer', () => {
  // This tab loaded the stored value (sound off) and turns it back on.
  const stored = { ...BASE, soundEnabled: false };
  const local = { ...BASE, soundEnabled: true };
  assert.equal(mergeSettings(stored, local, stored).soundEnabled, true);
});

test('D-1.7 with no stored settings the local object is written whole', () => {
  const local = { ...BASE, librarySort: 'title' as const };
  assert.deepEqual(mergeSettings(null, local, BASE), local);
});

test('D-1.7 a write re-reads before writing and returns the merged value', async () => {
  const io = memoryIo({ ...BASE, soundEnabled: false });

  const merged = await writeSettingsMerged({ ...BASE, hapticsEnabled: false }, BASE, io);

  assert.equal(merged.soundEnabled, false);
  assert.equal(merged.hapticsEnabled, false);
  assert.equal(io.stored?.soundEnabled, false);
  assert.equal(io.stored?.hapticsEnabled, false);
});

test('D-1.7 two sequential stale writes keep both edits', async () => {
  const io = memoryIo(BASE);

  // Tab A writes first; tab B still holds the original baseline.
  await writeSettingsMerged({ ...BASE, soundEnabled: false }, BASE, io);
  const second = await writeSettingsMerged({ ...BASE, hapticsEnabled: false }, BASE, io);

  assert.equal(second.soundEnabled, false);
  assert.equal(second.hapticsEnabled, false);
});

test('D-1.7 a corrupted stored value is replaced by the local edit', async () => {
  const broken = { ...memoryIo(null), read: async () => null };
  const merged = await writeSettingsMerged({ ...BASE, soundEnabled: false }, BASE, broken);
  assert.equal(merged.soundEnabled, false);
});
