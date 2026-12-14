/**
 * One-time, verified move of a batch 7 chunked root to the batch 9 layout.
 *
 * A batch 7 root names a generation: `<prefix>:progress:<gen>:m:<i>` for every
 * chunk, rewritten whole on every save. A batch 9 root names each chunk key and
 * its digest, so an answer rewrites only the chunks it touched.
 *
 * The migration writes no chunk data in the normal case. The legacy chunks hold
 * exactly the records the hydrated state holds, so each one is adopted under its
 * own key and only the root changes. That matters at the size this batch exists
 * for: copying a 4.4 MB history into a second set of chunks would need 8.8 MB
 * and fail on the quota this change is meant to survive.
 *
 * Order is the safety story:
 *   1. read the state (a root that cannot hydrate is not migrated);
 *   2. take the recovery snapshot, which pins every chunk of the current root
 *      and proves itself by hydrating;
 *   3. plan and write any chunks the adoption could not reuse;
 *   4. hydrate the planned descriptor and compare it with the state that was
 *      read before the swap, so a wrong descriptor never becomes live;
 *   5. swap the root under the writer token, then collect what the new root no
 *      longer names.
 *
 * A failure at any step leaves the v1 root live and this tab keeps working on
 * it, exactly as it did before the upgrade.
 */

import type { AppState, ReviewEvent } from '../engines/types';
import type { EngineRecord } from '../memory/model/types';
import type { StorageV4 } from './migrate';
import {
  V4_PROGRESS_LEASE_PREFIX,
  collectUnreferencedChunks,
  hydrateLearningState,
  legacyChunkRefs,
  planChunkSaveFromRefs,
  readChunkItems,
  replaceRootAtomically,
  rootRevision,
  rootToken,
  shellStateOf,
  type LearningStorage,
} from './persistence';
import { takeRecoverySnapshot } from './recovery';

/** Its own writer id: a migration is a commit, not a save by this tab. */
export const CHUNK_MIGRATION_WRITER_ID = 'memora-chunk-migration';

export type ChunkMigrationResult = {
  /** The root to hydrate: the migrated one, or the one that was passed in. */
  root: StorageV4;
  migrated: boolean;
  /** Present when a legacy root was left in place, worded for a log. */
  reason?: string;
};

function sameProgress(a: AppState, b: AppState): boolean {
  // Compare only what the descriptor carries: the records, the cold counts and
  // the ledger rows in order. The head is not in the descriptor, so it is not
  // compared — a head is read from the rows.
  // A row's values are compared, not the order its keys happen to be built in:
  // the conversion and the decoder write the same row with the fields in a
  // different order, and that is not a difference in the row.
  const rows = (state: AppState): string[] =>
    (state.ledger ?? []).map((row) =>
      JSON.stringify(Object.entries(row).sort(([a], [b]) => a.localeCompare(b)))
    );
  const counts = (state: AppState): number[] => [
    Object.keys(state.memory).length,
    (state.ledger ?? []).length,
    Object.keys(state.lessons ?? {}).length,
    (state.practice ?? []).length,
    (state.studyLog ?? []).length,
    (state.bookmarks ?? []).length,
  ];
  return (
    JSON.stringify(counts(a)) === JSON.stringify(counts(b)) &&
    JSON.stringify(a.memory) === JSON.stringify(b.memory) &&
    JSON.stringify(rows(a)) === JSON.stringify(rows(b))
  );
}

async function abandon(
  storage: LearningStorage,
  root: StorageV4,
  leaseKey: string
): Promise<void> {
  try {
    await storage.removeItem(leaseKey);
  } catch {
    // It expires on its own; the chunks it names are unreferenced either way.
  }
  try {
    await collectUnreferencedChunks(storage, root);
  } catch {
    // The next trim collects them.
  }
}

export async function migrateProgressLayout(
  storage: LearningStorage,
  root: StorageV4,
  options: { now?: Date; state?: AppState } = {}
): Promise<ChunkMigrationResult> {
  const progress = root.progress;
  if (!progress || progress.version === 2) return { root, migrated: false };
  const now = options.now ?? new Date();

  let state = options.state;
  if (!state) {
    try {
      state = await hydrateLearningState(root, storage);
    } catch {
      return {
        root,
        migrated: false,
        reason: 'The saved progress could not be read, so it was left in its current layout.',
      };
    }
  }

  try {
    await takeRecoverySnapshot(storage, root, { now });
  } catch (error) {
    return {
      root,
      migrated: false,
      reason:
        error instanceof Error
          ? error.message
          : 'The current library could not be preserved, so it was not migrated.',
    };
  }

  // Read the stored chunks so adoption is decided by what is on disk, not by
  // what the state happens to hold. A legacy chunk whose records match the
  // state is reused under its own key; one that differs gets a content key.
  const memoryItems: [string, EngineRecord][][] = [];
  const reviewItems: ReviewEvent[][] = [];
  // A batch 7 root has no ledger part, so there is nothing to adopt for it.
  try {
    for (let index = 0; index < progress.memory.chunks; index += 1) {
      memoryItems.push(
        await readChunkItems<[string, EngineRecord]>(storage, `${progress.memory.prefix}${index}`, 'memory')
      );
    }
    for (let index = 0; index < progress.reviews.chunks; index += 1) {
      reviewItems.push(
        await readChunkItems<ReviewEvent>(storage, `${progress.reviews.prefix}${index}`, 'reviews')
      );
    }
  } catch (error) {
    return {
      root,
      migrated: false,
      reason:
        error instanceof Error
          ? error.message
          : 'The saved chunks could not be read, so the layout was left as it was.',
    };
  }

  const plan = planChunkSaveFromRefs(state, legacyChunkRefs(progress, memoryItems, reviewItems));
  const leaseKey = `${V4_PROGRESS_LEASE_PREFIX}${plan.descriptor.id}`;
  try {
    await storage.setItem(
      leaseKey,
      JSON.stringify({
        writerId: CHUNK_MIGRATION_WRITER_ID,
        at: now.getTime(),
        keys: plan.writes.map((write) => write.key),
      })
    );
    for (const write of plan.writes) {
      await storage.setItem(write.key, write.value);
    }
  } catch (error) {
    await abandon(storage, root, leaseKey);
    return {
      root,
      migrated: false,
      reason:
        error instanceof Error
          ? error.message
          : 'The new chunk layout could not be written, so the library was left as it was.',
    };
  }

  // Prove the descriptor before it becomes live: hydrate exactly what the swap
  // would make current and compare it with the state read from the old root.
  try {
    const check = await hydrateLearningState({ ...root, progress: plan.descriptor }, storage);
    if (!sameProgress(check, state)) {
      throw new Error('The migrated chunks do not match the saved progress.');
    }
  } catch (error) {
    await abandon(storage, root, leaseKey);
    return {
      root,
      migrated: false,
      reason:
        error instanceof Error
          ? error.message
          : 'The migrated chunks did not verify, so the library was left as it was.',
    };
  }

  const next: StorageV4 = {
    ...root,
    learning: shellStateOf(state),
    progress: plan.descriptor,
    revision: rootRevision(root) + 1,
    writerId: CHUNK_MIGRATION_WRITER_ID,
    updatedAt: now.toISOString(),
  };

  const applied = await replaceRootAtomically(storage, next, rootToken(root), {
    writerId: CHUNK_MIGRATION_WRITER_ID,
  });
  if (applied.status !== 'ok') {
    await abandon(storage, root, leaseKey);
    return {
      root,
      migrated: false,
      reason:
        applied.status === 'conflict'
          ? 'Another tab saved while the library was being migrated; it will be retried.'
          : 'The migrated root could not be written, so the library was left as it was.',
    };
  }

  try {
    await storage.removeItem(leaseKey);
  } catch {
    // It expires; the chunks it named are now named by the live root.
  }
  // The review part is deleted (WP-08): no descriptor names its chunks any
  // more, so the ones the old generation wrote are removed once the new root is
  // live. The history they held is in the ledger part by now.
  if (progress.reviews) {
    const stale = Array.from(
      { length: progress.reviews.chunks },
      (_, index) => `${progress.reviews!.prefix}${index}`
    );
    try {
      if (storage.multiRemove) await storage.multiRemove(stale);
      else for (const key of stale) await storage.removeItem(key);
    } catch {
      // A chunk that cannot be removed is garbage the collector will find.
    }
  }
  try {
    await collectUnreferencedChunks(storage, applied.root);
  } catch {
    // Left for the next trim; the root is committed and complete.
  }
  return { root: applied.root, migrated: true };
}
