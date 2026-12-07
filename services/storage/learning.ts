/**
 * Read/write access to the learning half of the v4 root.
 *
 * Learning state is updated in memory first. A save is queued and never throws:
 * the persistence layer returns a detailed success/failure, and the store keeps
 * the session usable even when browser storage is full or unavailable.
 */

import {
  currentLearningStorage,
  notifyRootCommitted,
  prepareLearningStorage,
  subscribeRootCommitted,
} from './backend';
import { ensureV4Storage } from './appMigration';
import { migrateProgressLayout } from './chunkLayout';
import {
  hydrateLearningState,
  readStoredV4Root,
  rootRevision,
  rootToken,
  saveLearningStateToStorage,
  type LearningSaveResult,
  type LearningStorage,
  type RootExpectation,
  type RootToken,
  type SaveOptions,
} from './persistence';
import { V4_ROOT_KEY } from './migrate';
import type { AppState } from '../engines/types';

export type { LearningSaveResult, SaveErrorDetail, RootToken, RootExpectation } from './persistence';
export { flushLearningWrites, rootToken, sameToken } from './persistence';

/** A hydrated snapshot and the exact root it came from. */
export type LearningSnapshot = {
  state: AppState;
  revision: number;
  writerId: string | null;
};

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
  // Choose a store first: IndexedDB on the web when the browser allows it, with
  // the library copied and verified; localStorage everywhere else. The choice is
  // made once per process and never throws.
  await prepareLearningStorage();
  const storage = currentLearningStorage();
  const migration = await ensureV4Storage(storage);
  if ('root' in migration) {
    // Read the live root rather than the one the migration cache remembers:
    // a restore, an engine move or another tab may have committed since this
    // process first looked, and hydrating the cached root would hand back the
    // library as it was before that commit.
    const live = await readStoredV4Root(storage);
    const root = live ?? migration.root;
    // A batch 7 generation root is moved to the batch 9 layout once, before it
    // is hydrated for use. The migration takes its snapshot first and verifies
    // the new layout; if it cannot, the old root stays live and this tab runs
    // exactly as it did before the upgrade.
    const layout = await migrateProgressLayout(storage, root);
    const token = rootToken(layout.root);
    return {
      state: await hydrateLearningState(layout.root, storage),
      revision: token.revision,
      writerId: token.writerId,
    };
  }
  if (migration.status === 'fresh') {
    return { state: initialAppState(), revision: 0, writerId: null };
  }
  throw new Error(
    migration.status === 'failed' ? migration.reason : 'The learning root is unavailable.'
  );
}

/** Read the current root without the process-level migration cache. */
export async function readLatestLearningState(
  storage: LearningStorage = currentLearningStorage()
): Promise<LearningSnapshot | null> {
  const root = await readStoredV4Root(storage);
  if (!root) return null;
  const token = rootToken(root);
  return {
    state: await hydrateLearningState(root, storage),
    revision: token.revision,
    writerId: token.writerId,
  };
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
  // IndexedDB has no storage event; a committed save announces itself on a
  // channel instead. The token check still decides what this tab accepts.
  const unsubscribe = subscribeRootCommitted(() => {
    void readLatestLearningState()
      .then((snapshot) => {
        if (snapshot) onChange(snapshot);
      })
      .catch(() => undefined);
  });
  return () => {
    window.removeEventListener('storage', listener);
    unsubscribe();
  };
}

export async function saveLearningState(
  state: AppState,
  storage: LearningStorage = currentLearningStorage(),
  expected?: RootExpectation,
  options?: SaveOptions
): Promise<LearningSaveResult> {
  const result = await saveLearningStateToStorage(state, storage, expected, options);
  if (result.ok) notifyRootCommitted(result.revision, result.token.writerId);
  return result;
}
