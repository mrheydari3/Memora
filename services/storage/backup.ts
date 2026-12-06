/**
 * Portable v4 backup and restore.
 *
 * A backup carries the whole StorageV4 root, not the v3 collections that
 * Settings used to export. Chunked learning state is hydrated first, so memory
 * and review history are in the file even though the live root keeps them in
 * bounded keys. Restore accepts this v4 envelope and the older v3 export.
 */

import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  V4_RESTORE_BACKUP_KEY,
  V4_ROOT_KEY,
  V4_STORAGE_VERSION,
  buildStorageV4,
  inspectStoredV4Root,
  type StorageKV,
  type StorageV3Snapshot,
  type StorageV4,
} from './migrate';
import {
  V4_ROOT_TEMP_KEY,
  flushLearningWrites,
  hydrateLearningState,
  rootToken,
  sameToken,
} from './persistence';
import { RESTORE_WRITER_ID } from './writer';
import type { Settings } from '../../data/types';

export const BACKUP_FORMAT = 'memora-backup';
export const BACKUP_VERSION = 2;

export type V4Backup = {
  format: typeof BACKUP_FORMAT;
  version: typeof BACKUP_VERSION;
  appVersion?: string;
  exportedAt: string;
  root: StorageV4;
};

export type BackupSource = 'v4' | 'v3';

export type BackupResult =
  | { status: 'restored'; source: BackupSource; root: StorageV4 }
  | { status: 'failed'; reason: string };

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function asArray<T>(value: unknown): T[] {
  return Array.isArray(value) ? (value as T[]) : [];
}

function asRecord<T>(value: unknown): Record<string, T> {
  return isRecord(value) ? (value as Record<string, T>) : {};
}

function okString(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0;
}

function revisionOf(root: StorageV4): number {
  return typeof root.revision === 'number' && Number.isFinite(root.revision)
    ? root.revision
    : 0;
}

async function writeRestoredRoot(storage: StorageKV, root: StorageV4): Promise<void> {
  const payload = JSON.stringify(root);
  await storage.setItem(V4_ROOT_TEMP_KEY, payload);
  await storage.setItem(V4_ROOT_KEY, payload);
  await storage.removeItem(V4_ROOT_TEMP_KEY);
}

/**
 * Build the portable payload from the live root. Throws for a root this build
 * cannot read; Settings catches the message so the user is not handed a partial
 * file that looks like a backup.
 */
export async function createV4Backup(options: {
  storage?: StorageKV & { getAllKeys?: () => Promise<readonly string[]> };
  appVersion?: string;
  now?: Date;
} = {}): Promise<V4Backup> {
  const storage = options.storage ?? AsyncStorage;
  const now = options.now ?? new Date();

  // Do not race this tab's own queue: a half-written generation is not a
  // snapshot of anything.
  await flushLearningWrites();

  // A chunked root is read once and then hydrated over several reads, so the
  // generation can be replaced underneath it. Export only a root whose token is
  // still the same after hydration; otherwise start again from the new root.
  // Returning a mixture of two generations would be worse than failing, because
  // the file looks like a valid backup.
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const inspected = inspectStoredV4Root(await storage.getItem(V4_ROOT_KEY));
    if (inspected.status === 'missing') {
      throw new Error('There is no learning state to export yet.');
    }
    if (inspected.status === 'unsupported') {
      throw new Error('The saved library is from an unsupported version and was not exported.');
    }
    if (inspected.status === 'corrupt') {
      throw new Error('The saved library is corrupt and was not exported.');
    }

    const token = rootToken(inspected.root);
    let learning;
    try {
      learning = inspected.root.progress
        ? await hydrateLearningState(inspected.root, storage)
        : inspected.root.learning;
    } catch (error) {
      // A missing chunk usually means a save replaced the generation mid-read.
      // If the root really did move, retry; if it did not, this is corruption.
      const after = inspectStoredV4Root(await storage.getItem(V4_ROOT_KEY));
      if (after.status === 'current' && !sameToken(rootToken(after.root), token)) continue;
      throw error;
    }

    const after = inspectStoredV4Root(await storage.getItem(V4_ROOT_KEY));
    if (after.status !== 'current' || !sameToken(rootToken(after.root), token)) continue;

    const root: StorageV4 = { ...inspected.root, learning };
    delete root.progress;
    return {
      format: BACKUP_FORMAT,
      version: BACKUP_VERSION,
      appVersion: options.appVersion,
      exportedAt: now.toISOString(),
      root,
    };
  }

  throw new Error(
    'The library changed while it was being exported. Close the other tab and try again.'
  );
}

function rootFromV3(payload: Record<string, unknown>, now: Date): StorageV4 | null {
  if (!Array.isArray(payload.decks)) return null;
  if (!isRecord(payload.cardsByDeck)) return null;
  const snapshot: StorageV3Snapshot = {
    decks: asArray(payload.decks),
    folders: asArray(payload.folders),
    cardsByDeck: asRecord(payload.cardsByDeck),
    reviewLog: asArray(payload.reviewLog),
    streakSkips: asArray(payload.streakSkips),
    settings: isRecord(payload.settings) ? (payload.settings as Settings) : null,
    gameRecords: asRecord(payload.gameRecords),
    starterPacks: payload.starterPacks ?? null,
    initialized: true,
  };
  return buildStorageV4(snapshot, now);
}

function parsePayload(raw: string): Record<string, unknown> {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw) as unknown;
  } catch {
    throw new Error('That file is not valid JSON.');
  }
  if (!isRecord(parsed)) throw new Error('That file is not a Memora backup.');
  return parsed;
}

/**
 * Restore a v4 backup, or a v3 export created by the old Settings screen. The
 * current root is copied to a recovery key before the explicit replacement.
 */
export async function restoreV4Backup(
  raw: string,
  options: { storage?: StorageKV; now?: Date } = {}
): Promise<BackupResult> {
  const storage = options.storage ?? AsyncStorage;
  // A restore replaces the whole root, so this tab's queued saves must land (or
  // fail) before it starts. Other tabs are handled by the token: the restored
  // root is stamped with a restore writer id, so any in-flight save from another
  // tab fails its swap-time check instead of undoing the restore.
  await flushLearningWrites();
  let payload: Record<string, unknown>;
  try {
    payload = parsePayload(raw);
  } catch (error) {
    return { status: 'failed', reason: error instanceof Error ? error.message : 'Invalid backup.' };
  }

  let root: StorageV4 | null = null;
  let source: BackupSource = 'v4';
  if (payload.format === BACKUP_FORMAT && payload.version === BACKUP_VERSION) {
    const inspected = inspectStoredV4Root(JSON.stringify(payload.root));
    if (inspected.status !== 'current') {
      return {
        status: 'failed',
        reason: 'The backup root is corrupt, unsupported or missing.',
      };
    }
    if (inspected.root.progress) {
      return {
        status: 'failed',
        reason: 'The backup contains chunk references without the chunk data.',
      };
    }
    root = inspected.root;
  } else if (
    payload.format === BACKUP_FORMAT &&
    payload.version === 1 &&
    Array.isArray(payload.decks)
  ) {
    source = 'v3';
    root = rootFromV3(payload, options.now ?? new Date());
  } else {
    return {
      status: 'failed',
      reason: 'This is not a supported Memora backup. v4 and older v3 exports are accepted.',
    };
  }

  if (!root || !okString(root.migratedAt) || !isRecord(root.learning)) {
    return { status: 'failed', reason: 'The backup does not contain a usable learning root.' };
  }

  const previousRoot = await storage.getItem(V4_ROOT_KEY);
  const previous = inspectStoredV4Root(previousRoot);
  const revision =
    (previous.status === 'current' ? revisionOf(previous.root) : 0) + 1;
  const restoredRoot: StorageV4 = {
    ...root,
    version: V4_STORAGE_VERSION,
    revision,
    writerId: RESTORE_WRITER_ID,
    updatedAt: new Date().toISOString(),
  };
  if (previousRoot !== null) {
    try {
      await storage.setItem(V4_RESTORE_BACKUP_KEY, previousRoot);
    } catch {
      return {
        status: 'failed',
        reason: 'The current library could not be preserved, so the restore was not started.',
      };
    }
  }

  try {
    await writeRestoredRoot(storage, restoredRoot);
    const written = inspectStoredV4Root(await storage.getItem(V4_ROOT_KEY));
    if (written.status !== 'current') {
      throw new Error('The restored root did not verify after writing.');
    }
    return { status: 'restored', source, root: written.root };
  } catch (error) {
    if (previousRoot === null) {
      await storage.removeItem(V4_ROOT_KEY);
    } else {
      await storage.setItem(V4_ROOT_KEY, previousRoot);
    }
    return {
      status: 'failed',
      reason: error instanceof Error ? error.message : 'The backup could not be restored.',
    };
  }
}
