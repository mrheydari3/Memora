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
  saveLearningStateToStorage,
  type LearningSaveResult,
  type LearningStorage,
} from './persistence';
import type { AppState } from '../engines/types';

export type { LearningSaveResult, SaveErrorDetail } from './persistence';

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
  if ('root' in migration) return hydrateLearningState(migration.root, AsyncStorage);
  if (migration.status === 'fresh') return initialAppState();
  throw new Error(
    migration.status === 'failed' ? migration.reason : 'The learning root is unavailable.'
  );
}

export function saveLearningState(
  state: AppState,
  storage: LearningStorage = AsyncStorage
): Promise<LearningSaveResult> {
  return saveLearningStateToStorage(state, storage);
}
