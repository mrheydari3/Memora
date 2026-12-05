/**
 * App wiring for the v3 → v4 root. One attempt per process: boot calls it from
 * the deck store after the legacy collections have loaded, and a retry of the
 * store must not race a second migration.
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

const storage: StorageKV = AsyncStorage;

export async function readV3Snapshot(): Promise<StorageV3Snapshot> {
  const [decks, folders, cardsByDeck, reviewLog, streakSkips, settings, gameRecords, starterPacks, initialized] =
    await Promise.all([
      repo.loadDecks(),
      repo.loadFolders(),
      repo.loadAllCards(),
      repo.loadReviewLog(),
      repo.loadStreakSkips(),
      repo.loadSettings(),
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
    settings,
    gameRecords,
    starterPacks,
    initialized,
  };
}

let inFlight: Promise<MigrationResult> | null = null;

/** Never throws: a failed upgrade leaves the legacy library untouched. */
export function ensureV4Storage(): Promise<MigrationResult> {
  if (!inFlight) {
    inFlight = ensureV4Root({ storage, readSnapshot: readV3Snapshot }).catch(() => ({
      status: 'failed',
      reason: 'Unexpected migration error.',
    }));
  }
  return inFlight;
}

/** Test hook only; production uses one attempt per process. */
export function resetV4AttemptForTests(): void {
  inFlight = null;
}

export { hasExistingInstall };
