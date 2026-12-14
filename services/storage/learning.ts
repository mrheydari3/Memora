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
  sameToken,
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

import { dropDroppedStore } from './persistence';

export async function loadLearningSnapshot(): Promise<LearningSnapshot> {
  // Choose a store first: IndexedDB on the web when the browser allows it, with
  // the library copied and verified; localStorage everywhere else. The choice is
  // made once per process and never throws.
  await prepareLearningStorage();
  const storage = currentLearningStorage();
  // The clean break, once: a 5.0 store is deleted before anything reads it.
  // 5.1.0 does not migrate a v4 store, and this is where that decision is made
  // on a device — see `DROPPED_STORE_PREFIX` for why it is allowed.
  await dropDroppedStore(storage);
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

/**
 * Read the current root without the process-level migration cache.
 *
 * `skipToken` is the adoption path's cheap pre-check: the root descriptor is
 * read and compared before any chunk is hydrating, so a signal that names a
 * root this tab already holds costs one small read instead of a full one.
 */
export async function readLatestLearningState(
  storage: LearningStorage = currentLearningStorage(),
  options: { skipToken?: RootToken } = {}
): Promise<LearningSnapshot | null> {
  const root = await readStoredV4Root(storage);
  if (!root) return null;
  const token = rootToken(root);
  if (options.skipToken && sameToken(options.skipToken, token)) return null;
  return {
    state: await hydrateLearningState(root, storage),
    revision: token.revision,
    writerId: token.writerId,
  };
}

/**
 * How long a burst of external signals is gathered before the one read it
 * earns. A commit announces itself twice — a `storage` event from the root
 * write and a channel message from the IndexedDB path — and a burst of saves
 * arrives as a burst of both, so the window only has to outlast the gap between
 * two announcements of the same commit. It is far below a frame of typing.
 */
export const EXTERNAL_ADOPTION_QUIET_MS = 50;

export type RootAdoptionOptions = {
  /** The read used to observe the stored root; the app passes the real one. */
  read?: () => Promise<LearningSnapshot | null>;
  /** Override the quiet window (tests). */
  quietMs?: number;
};

/**
 * Subscribe to a root written by another tab.
 *
 * One commit leads to at most one adoption, however many events announce it.
 * Every signal — a `storage` event, a channel message, or both — only opens the
 * quiet window; the window's single timer runs the read. A burst of twenty
 * saves therefore costs one read for the burst, not forty. A read already in
 * flight gathers whatever arrived meanwhile into exactly one more read, so no
 * revision can be missed and no burst can pile up.
 *
 * The read is also told which root this tab has already delivered. The stored
 * descriptor is compared to it before the chunked state is hydrated, so a
 * duplicate announcement costs a small read rather than a full one, and a root
 * this tab has already adopted is never adopted again.
 */
export function subscribeToLearningRoot(
  onChange: (snapshot: LearningSnapshot) => void,
  options: RootAdoptionOptions = {}
): () => void {
  if (typeof window === 'undefined') return () => undefined;
  const quietMs = options.quietMs ?? EXTERNAL_ADOPTION_QUIET_MS;

  let timer: ReturnType<typeof setTimeout> | null = null;
  let reading = false;
  let again = false;
  let delivered: RootToken | null = null;
  let stopped = false;

  const read = () =>
    options.read
      ? options.read()
      : readLatestLearningState(
          undefined,
          delivered ? { skipToken: delivered } : undefined
        );

  const run = async () => {
    if (reading) {
      // A read already in flight owns the next observation: it runs once more
      // when it finishes, with whatever arrived in between.
      again = true;
      return;
    }
    reading = true;
    try {
      do {
        again = false;
        let snapshot: LearningSnapshot | null = null;
        try {
          snapshot = await read();
        } catch {
          // A corrupt/incomplete external write is not adopted. The next save
          // will surface the storage failure instead of emptying this tab.
          snapshot = null;
        }
        if (!snapshot) continue;
        const token: RootToken = { revision: snapshot.revision, writerId: snapshot.writerId };
        if (delivered && sameToken(delivered, token)) continue;
        delivered = token;
        if (!stopped) onChange(snapshot);
      } while (again);
    } finally {
      reading = false;
    }
  };

  const schedule = () => {
    if (stopped || timer !== null) return;
    timer = setTimeout(() => {
      timer = null;
      void run();
    }, quietMs);
  };

  const listener = (event: StorageEvent) => {
    if (event.key !== null && event.key !== V4_ROOT_KEY) return;
    schedule();
  };
  window.addEventListener('storage', listener);
  // IndexedDB has no storage event; a committed save announces itself on a
  // channel instead. The token check still decides what this tab accepts.
  const unsubscribe = subscribeRootCommitted(() => schedule());
  return () => {
    stopped = true;
    if (timer !== null) clearTimeout(timer);
    timer = null;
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
