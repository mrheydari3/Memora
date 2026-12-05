/**
 * Read/write access to the learning half of the v4 root.
 *
 * Learning state is updated in memory first. A save is queued and never throws:
 * the persistence layer returns a detailed success/failure, and the store keeps
 * the session usable even when browser storage is full or unavailable.
 */

import AsyncStorage from '@react-native-async-storage/async-storage';
import { ensureV4Storage } from './appMigration';
import {
  hydrateLearningState,
  readStoredV4Root,
  rootRevision,
  saveLearningStateToStorage,
  type LearningSaveResult,
  type LearningStorage,
} from './persistence';
import { V4_ROOT_KEY } from './migrate';
import type { AppState } from '../engines/types';

export type { LearningSaveResult, SaveErrorDetail } from './persistence';
export { flushLearningWrites } from './persistence';

export type LearningSnapshot = { state: AppState; revision: number };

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

export async function loadLearningSnapshot(): Promise<LearningSnapshot> {
  const migration = await ensureV4Storage();
  if ('root' in migration) {
    return {
      state: await hydrateLearningState(migration.root, AsyncStorage),
      revision: rootRevision(migration.root),
    };
  }
  if (migration.status === 'fresh') return { state: initialAppState(), revision: 0 };
  throw new Error(
    migration.status === 'failed' ? migration.reason : 'The learning root is unavailable.'
  );
}

export async function loadLearningState(): Promise<AppState> {
  return (await loadLearningSnapshot()).state;
}

/** Read the current root without the process-level migration cache. */
export async function readLatestLearningState(
  storage: LearningStorage = AsyncStorage
): Promise<LearningSnapshot | null> {
  const root = await readStoredV4Root(storage);
  if (!root) return null;
  return { state: await hydrateLearningState(root, storage), revision: rootRevision(root) };
}

/**
 * Subscribe to a root written by another tab. The handler reads the complete
 * chunked state before replacing memory; a stale revision is rejected by the
 * store itself.
 */
export function subscribeToLearningRoot(
  onChange: (snapshot: LearningSnapshot) => void
): () => void {
  if (typeof window === 'undefined') return () => undefined;
  const listener = (event: StorageEvent) => {
    if (event.key !== null && event.key !== V4_ROOT_KEY) return;
    void readLatestLearningState()
      .then((snapshot) => {
        if (snapshot) onChange(snapshot);
      })
      .catch(() => {
        // A corrupt/incomplete external write is not adopted. The next save
        // will surface the storage failure instead of emptying this tab.
      });
  };
  window.addEventListener('storage', listener);
  return () => window.removeEventListener('storage', listener);
}

export function saveLearningState(
  state: AppState,
  storage: LearningStorage = AsyncStorage,
  expectedRevision?: number
): Promise<LearningSaveResult> {
  return saveLearningStateToStorage(state, storage, expectedRevision);
}
