/**
 * D-1.7 — settings writes merge instead of overwriting.
 *
 * Settings live under their own key, so the learning root's token cannot protect
 * them. Two tabs that each write the whole object lose one edit. The merge is
 * field level: a tab owns only the fields it changed relative to its own
 * baseline, and the stored value keeps everything else. The read and the write
 * happen inside the same cross-tab lock the root swap uses, which is the
 * strongest guarantee browser storage offers; where `navigator.locks` is absent
 * the window is one `await`, exactly as it is for the root.
 */

import { withStorageLock } from './persistence';

export const SETTINGS_LOCK_NAME = 'memora-v4-settings';

/** A flat settings object, as stored. Values are primitives in every build. */
export type SettingsMap = Record<string, string | number | boolean | null>;

export type SettingsIo<T> = {
  read: () => Promise<T | null>;
  write: (settings: T) => Promise<void>;
};

/**
 * Field-level merge. Without a stored value the local object is written whole;
 * without a baseline every field that differs from storage is treated as a
 * local edit, which is the safe reading for a tab that has not loaded yet.
 */
export function mergeSettings<T extends Record<string, unknown>>(
  stored: T | null,
  local: T,
  baseline: T | null
): T {
  if (stored === null) return { ...local };
  const base = baseline ?? stored;
  const merged: Record<string, unknown> = { ...stored };
  for (const key of Object.keys(local)) {
    if (local[key] !== base[key]) merged[key] = local[key];
  }
  return merged as T;
}

/**
 * Read, merge, write. Returns the value that was written so the caller can adopt
 * what the other tab changed instead of keeping a stale copy.
 */
export function writeSettingsMerged<T extends Record<string, unknown>>(
  local: T,
  baseline: T | null,
  io: SettingsIo<T>
): Promise<T> {
  return withStorageLock(SETTINGS_LOCK_NAME, async () => {
    const stored = await io.read();
    const merged = mergeSettings(stored, local, baseline);
    await io.write(merged);
    return merged;
  });
}
