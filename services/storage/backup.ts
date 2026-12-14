/**
 * Portable v4 backup and restore.
 *
 * A backup carries the whole StorageV4 root, not the v3 collections that
 * Settings used to export. Chunked learning state is hydrated first, so memory
 * and review history are in the file even though the live root keeps them in
 * bounded keys. Restore accepts this v4 envelope and the older v3 export.
 */

import { currentLearningStorage } from './backend';
import {
  V4_ROOT_KEY,
  V4_STORAGE_VERSION,
  buildStorageV4,
  inspectStoredV4Root,
  type StorageKV,
  type StorageV3Snapshot,
  type StorageV4,
} from './migrate';
import {
  flushLearningWrites,
  hydrateLearningState,
  replaceRootAtomically,
  rootToken,
  sameToken,
  trimStaleProgress,
} from './persistence';
import { takeRecoverySnapshot } from './recovery';
import { MAX_BACKUP_BYTES, hasPrototypeKey, readStorageV4 } from './schema';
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
  const storage = options.storage ?? currentLearningStorage();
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
  // Cap before parsing: JSON.parse on a hostile file is the denial of service
  // (D-5.2), and it cannot be interrupted once started.
  if (raw.length > MAX_BACKUP_BYTES) {
    throw new Error('That file is too large to be a Memora backup.');
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw) as unknown;
  } catch {
    throw new Error('That file is not valid JSON.');
  }
  if (!isRecord(parsed)) throw new Error('That file is not a Memora backup.');
  if (hasPrototypeKey(parsed)) {
    throw new Error('That file contains a key Memora refuses to load.');
  }
  return parsed;
}

/** Validate a backup without applying it, for the confirmation step. */
function resolveBackup(
  raw: string,
  now: Date
): { source: BackupSource; root: StorageV4 } {
  const payload = parsePayload(raw);

  let root: StorageV4 | null = null;
  let source: BackupSource = 'v4';
  if (payload.format === BACKUP_FORMAT && payload.version === BACKUP_VERSION) {
    const inspected = inspectStoredV4Root(JSON.stringify(payload.root));
    if (inspected.status !== 'current') {
      throw new Error('The backup root is corrupt, unsupported or missing.');
    }
    if (inspected.root.progress) {
      throw new Error('The backup contains chunk references without the chunk data.');
    }
    root = inspected.root;
  } else if (
    payload.format === BACKUP_FORMAT &&
    payload.version === 1 &&
    Array.isArray(payload.decks)
  ) {
    source = 'v3';
    root = rootFromV3(payload, now);
  } else {
    throw new Error('This is not a supported Memora backup. v4 and older v3 exports are accepted.');
  }

  if (!root || !okString(root.migratedAt) || !isRecord(root.learning)) {
    throw new Error('The backup does not contain a usable learning root.');
  }
  // The v4 branch was checked by the schema through inspectStoredV4Root; the v3
  // branch is assembled here, so it gets the same gate before anyone applies it.
  const validated = readStorageV4(root);
  if (!validated) {
    throw new Error('The backup does not contain a usable learning root.');
  }
  return { source, root: validated };
}

export type BackupSummary = {
  source: BackupSource;
  words: number;
  reviews: number;
};

/**
 * What the confirmation step shows before anything is replaced. Throws with a
 * user-facing reason when the file is not a backup this build can apply.
 */
export function inspectV4Backup(raw: string, options: { now?: Date } = {}): BackupSummary {
  const { source, root } = resolveBackup(raw, options.now ?? new Date());
  return {
    source,
    words: Object.keys(root.learning.memory ?? {}).length,
    // The history a backup holds is its ledger answers (WP-08).
    reviews: (root.learning.ledger ?? []).filter((row) => row.kind === 'answer').length,
  };
}

/**
 * Restore a v4 backup, or a v3 export created by the old Settings screen.
 *
 * Order matters and is the whole safety story:
 *   1. validate the file;
 *   2. preserve the current root as the single recovery snapshot, and refuse
 *      the restore if that snapshot cannot be written and hydrated;
 *   3. replace the root in one atomic swap behind the writer token, so a save
 *      that landed since the read wins instead of being overwritten.
 */
export async function restoreV4Backup(
  raw: string,
  options: { storage?: StorageKV; now?: Date } = {}
): Promise<BackupResult> {
  const storage = options.storage ?? currentLearningStorage();
  const now = options.now ?? new Date();
  // A restore replaces the whole root, so this tab's queued saves must land (or
  // fail) before it starts. Other tabs are handled by the token: the restored
  // root is stamped with a restore writer id, so an in-flight save from another
  // tab fails its swap-time check instead of undoing the restore.
  await flushLearningWrites();

  let resolved: { source: BackupSource; root: StorageV4 };
  try {
    resolved = resolveBackup(raw, now);
  } catch (error) {
    return { status: 'failed', reason: error instanceof Error ? error.message : 'Invalid backup.' };
  }

  // A storage read that throws must become a reason the UI can show, never a
  // rejected restore (D-1.11).
  let previous: ReturnType<typeof inspectStoredV4Root>;
  try {
    previous = inspectStoredV4Root(await storage.getItem(V4_ROOT_KEY));
  } catch {
    return {
      status: 'failed',
      reason: 'The current library could not be read, so the restore was not started.',
    };
  }
  const baseToken =
    previous.status === 'current'
      ? rootToken(previous.root)
      : { revision: 0, writerId: null };
  const restoredRoot: StorageV4 = {
    ...resolved.root,
    version: V4_STORAGE_VERSION,
    revision: (previous.status === 'current' ? revisionOf(previous.root) : 0) + 1,
    writerId: RESTORE_WRITER_ID,
    updatedAt: now.toISOString(),
  };

  if (previous.status === 'current') {
    try {
      await takeRecoverySnapshot(storage, previous.root, { now });
    } catch (error) {
      return {
        status: 'failed',
        reason:
          error instanceof Error
            ? error.message
            : 'The current library could not be preserved, so the restore was not started.',
      };
    }
  }

  const applied = await replaceRootAtomically(storage, restoredRoot, baseToken, {
    writerId: RESTORE_WRITER_ID,
  });
  if (applied.status === 'conflict') {
    return {
      status: 'failed',
      reason: 'Another tab saved this library while the restore was starting. Nothing was changed.',
    };
  }
  if (applied.status === 'failed') {
    return {
      status: 'failed',
      reason: applied.error.message || 'The backup could not be restored.',
    };
  }

  // D-1.6: the restored root is monolithic and references no generation, so
  // every unreferenced generation is garbage. The trim keeps whatever the
  // recovery snapshot pins, which is the only generation that must survive.
  try {
    await trimStaleProgress(storage, applied.root);
  } catch {
    // Cleanup is best effort; the restore itself is committed and verified.
  }
  return { status: 'restored', source: resolved.source, root: applied.root };
}
