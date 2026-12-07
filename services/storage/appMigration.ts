/**
 * App wiring for the v3 → v4 root. One attempt per process: the learning store
 * calls it when it hydrates, and a retry must not race a second migration.
 */

import AsyncStorage from '@react-native-async-storage/async-storage';
import * as repo from '../../data/repository';
import {
  ensureV4Root,
  hasExistingInstall,
  type MigrationResult,
  type StorageKV,
  type StorageV3Snapshot,
} from './migrate';

/**
 * The v3 library is always read from the legacy store: a move to IndexedDB
 * copies the v4 root, quiet and chunked, while the v3 keys stay where the
 * repository has always read them.
 */
const legacyStorage: StorageKV = AsyncStorage;

export async function readV3Snapshot(): Promise<StorageV3Snapshot> {
  const [decks, folders, cardsByDeck, reviewLog, streakSkips, settings, gameRecords, starterPacks, initialized] =
    await Promise.all([
      repo.loadDecks(),
      repo.loadFolders(),
      repo.loadAllCards(),
      repo.loadReviewLog(),
      repo.loadStreakSkips(),
      repo.readSettings(),
      repo.loadGameRecords(),
      repo.loadStarterPacks(),
      repo.isInitialized(),
    ]);
  return {
    decks,
    folders,
    cardsByDeck,
    reviewLog,
    streakSkips,
    settings: settings.status === 'valid' ? settings.settings : null,
    settingsRaw: settings.status === 'corrupt' ? settings.raw : null,
    gameRecords,
    starterPacks,
    initialized,
  };
}

let inFlight: Promise<MigrationResult> | null = null;

export type MigrationStorageInput = {
  storage: StorageKV;
  readSnapshot: () => Promise<StorageV3Snapshot>;
};

/**
 * The injectable form keeps the retry contract testable without mocking the
 * native AsyncStorage module. Production uses the wrapper below.
 */
export function ensureV4StorageWith(input: MigrationStorageInput): Promise<MigrationResult> {
  if (!inFlight) {
    inFlight = ensureV4Root(input)
      .then((result) => {
        // A failed attempt is not a permanent state. The startup recovery button
        // must be able to call this again after the cause is corrected.
        if (result.status === 'failed') inFlight = null;
        return result;
      })
      .catch(() => {
        inFlight = null;
        return { status: 'failed', reason: 'Unexpected migration error.' };
      });
  }
  return inFlight;
}

/**
 * Never throws: a failed upgrade leaves the legacy library untouched.
 * The v4 root is written to `storage` — the selected backend — while the v3
 * snapshot is read from the legacy store above.
 */
export function ensureV4Storage(storage: StorageKV = legacyStorage): Promise<MigrationResult> {
  return ensureV4StorageWith({ storage, readSnapshot: readV3Snapshot });
}

/** Test hook only; production uses one attempt per process. */
export function resetV4AttemptForTests(): void {
  inFlight = null;
}

export { hasExistingInstall };
