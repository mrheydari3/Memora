import { create } from 'zustand';
import type { Settings } from '../data/types';
import * as repo from '../data/repository';
import { createSerialQueue } from '../services/storage/serialQueue';
import { writeSettingsMerged } from '../services/storage/settingsMerge';

/**
 * What a fresh install starts with, and what Developer restore returns to.
 *
 * Memora is silent until the learner asks for sound: answering a card plays no
 * cue, and nothing speaks a word aloud. Both are one switch away in Settings —
 * `soundEnabled` for the answer cues and `ttsEnabled` for speech — and these
 * defaults are also what a stored profile lacking the fields resolves to, so an
 * install that predates an opt-in never starts talking on its own.
 */
export const defaultSettings: Settings = {
  ttsEnabled: false,
  ttsReadWholeCard: false,
  ttsAutoPlay: false,
  // The shipped course is English → Persian, so a new install reads the front
  // in English and the back in the language it is actually written in.
  ttsFrontVoiceLang: 'en-US',
  ttsBackVoiceLang: 'fa-IR',
  offlineCacheEnabled: false,
  pwaInstalled: false,
  soundEnabled: false,
  hapticsEnabled: true,
  // Motion is its own preference, and its defaults are additive: a new install
  // gets moving icons that follow the system's reduced-motion setting. Neither
  // value can enable or disable the other.
  animatedIconsEnabled: true,
  motionPreference: 'system',
  librarySort: 'manual',
};

type SettingsStore = {
  settings: Settings;
  loaded: boolean;
  /** Set when the first read fails; the app offers a retry instead of defaults. */
  loadError: string | null;
  /** Corrupt settings were preserved; defaults are in memory until an edit. */
  loadWarning: string | null;
  /** A settings write failed; the UI must not imply it was saved. */
  saveError: string | null;

  load: () => Promise<void>;
  update: (partial: Partial<Settings>) => Promise<void>;
};

/** Serialize writes so two quick edits cannot overwrite each other. */
const settingsWrites = createSerialQueue();

/**
 * What this tab last knew storage to hold. A field is this tab's to write only
 * when it differs from this baseline; everything else belongs to whichever tab
 * wrote it last (D-1.7).
 */
let baseline: Settings | null = null;

export const useSettingsStore = create<SettingsStore>((set, get) => ({
  settings: defaultSettings,
  loaded: false,
  loadError: null,
  loadWarning: null,
  saveError: null,

  load: async () => {
    set({ loadError: null, loadWarning: null });
    try {
      const read = await repo.readSettings();
      if (read.status === 'corrupt') {
        // Do not write defaults over the raw value. The learner sees the
        // warning; the next explicit edit replaces the corrupt file.
        set({
          settings: defaultSettings,
          loaded: true,
          loadWarning:
            'Your saved settings were unreadable. Memora is using defaults and has not overwritten the file.',
        });
        return;
      }
      // Merge rather than replace: settings saved by an earlier build lack the
      // newer game toggles, which must keep their defaults instead of undefined.
      const settings =
        read.status === 'valid' ? { ...defaultSettings, ...read.settings } : defaultSettings;
      baseline = settings;
      set({ settings, loaded: true });
    } catch {
      set({ loadError: 'Your settings could not be read.' });
    }
  },

  update: async (partial) => {
    const settings = { ...get().settings, ...partial };
    set({ settings, saveError: null });
    // Read the merged snapshot when the queued task runs, not when it is
    // enqueued: a second edit made before this write starts is included.
    const save = settingsWrites(async () => {
      const local = get().settings;
      const merged = await writeSettingsMerged<Settings>(local, baseline, {
        read: async () => {
          const read = await repo.readSettings();
          return read.status === 'valid' ? read.settings : null;
        },
        write: (next) => repo.saveSettings(next),
      });
      baseline = merged;
      // Adopt fields another tab changed, unless this tab edited again while the
      // write was in flight.
      if (get().settings === local) set({ settings: merged });
    });
    try {
      await save;
      set({ saveError: null, loadWarning: null });
    } catch {
      set({ saveError: 'Your settings could not be saved. The change is active for this tab only.' });
    }
  },
}));