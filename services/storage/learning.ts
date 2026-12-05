/**
 * Read/write access to the learning half of the v4 root.
 *
 * The root is the source of truth from Phase 4 on. Screens read the app state
 * through `useLearningStore`; every transition writes the whole immutable
 * `AppState` back under `learning`. The legacy v3 collections stay intact —
 * decks, folders and card bodies are still read by the library screens, and
 * rollback keeps working.
 */

import AsyncStorage from '@react-native-async-storage/async-storage';
import { ensureV4Storage } from './appMigration';
import { V4_ROOT_KEY, V4_STORAGE_VERSION, type StorageV4 } from './migrate';
import type { AppState } from '../engines/types';

export function initialAppState(now: Date = new Date()): AppState {
  return {
    version: 1,
    scenario: 'live',
    prefs: {
      level: 'A1',
      dailyNewGoal: 20,
      dailyReviewLimit: 80,
      voice: 'en-US',
      speechRate: 0.9,
      autoPronounce: false,
      sound: true,
      haptics: true,
      reducedMotion: false,
      offlineCache: true,
      onboardingComplete: true,
    },
    memory: {},
    reviews: [],
    mistakes: [],
    bookmarks: [],
    lessons: {},
    practice: [],
    session: null,
    newByDay: {},
    simulatedOffline: false,
    studyLog: [],
    lastResult: null,
    createdAt: now.toISOString(),
  };
}

export async function loadLearningState(): Promise<AppState> {
  const migration = await ensureV4Storage();
  if ('root' in migration) return migration.root.learning;
  if (migration.status === 'fresh') return initialAppState();
  throw new Error(
    migration.status === 'failed' ? migration.reason : 'The learning root is unavailable.'
  );
}

/** Serialises writes so a fast answer sequence cannot land out of order. */
let writeChain: Promise<void> = Promise.resolve();

export function saveLearningState(state: AppState): Promise<void> {
  writeChain = writeChain
    .then(async () => {
      const raw = await AsyncStorage.getItem(V4_ROOT_KEY);
      if (!raw) throw new Error('The v4 root is missing.');
      const root = JSON.parse(raw) as StorageV4;
      if (root.version !== V4_STORAGE_VERSION) throw new Error('The v4 root has a newer version.');
      const next: StorageV4 = { ...root, learning: state };
      await AsyncStorage.setItem(V4_ROOT_KEY, JSON.stringify(next));
    })
    .catch((error) => {
      console.error('Failed to save learning state:', error);
    });
  return writeChain;
}
