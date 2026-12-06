/**
 * Storage concurrency regressions. These are the Phase 11 reproductions for
 * D-1.1, D-1.9, D-1.2 and D-1.3; each one fails against the source at
 * `e71ae3b` for the reason recorded in docs/audit/phase11/defect-register.md.
 *
 * They use the interleaving double, not the plain in-memory one, because the
 * defects only exist in the window between two operations. "Another tab" is a
 * direct map write (see testSupport/fixtures.ts), which is the same on-disk
 * shape a second JS context produces.
 */

import test from 'node:test';
import assert from 'node:assert/strict';

import { restoreV4Backup } from './backup';
import { V4_ROOT_KEY } from './migrate';
import {
  hydrateLearningState,
  readStoredV4Root,
  saveLearningStateToStorage,
  trimStaleProgress,
} from './persistence';
import { createInterleavingStorage, quotaError } from './testSupport/interleaving';
import {
  NOW,
  chunkedRootFor,
  foreignMonolithSave,
  readRootFromMap,
  rootFor,
  seedChunkedRoot,
  stateWith,
} from './testSupport/fixtures';

test('D-1.1 a save that recovers from quota does not overwrite a newer tab', async () => {
  const base = stateWith(3, 2, { bookmarks: ['tab-a'] });
  const storage = createInterleavingStorage({
    [V4_ROOT_KEY]: JSON.stringify(rootFor(base, 5)),
  });

  // Tab B saves while tab A is failing its root write. The foreign write lands
  // between A's failure and A's recovery re-read, which is the whole window the
  // register describes.
  storage.failNextSet(
    (key) => key === V4_ROOT_KEY,
    () => {
      foreignMonolithSave(storage, stateWith(3, 2, { bookmarks: ['tab-b'] }), 6);
      return quotaError();
    },
    1
  );

  const stale = stateWith(3, 2, { bookmarks: ['tab-a-stale'] });
  const result = await saveLearningStateToStorage(stale, storage, 5);

  const root = await readStoredV4Root(storage);
  assert.ok(root, 'the root survived the recovery');
  assert.deepEqual(
    root.learning.bookmarks,
    ['tab-b'],
    'the newer tab must survive the stale recovery save'
  );
  assert.equal(result.ok, false, 'the stale save must report a failure');
  assert.equal(result.ok === false && result.conflict, true, 'and it must be a revision conflict');
});

test('D-1.9 a save expecting a later revision must not write over a reset root', async () => {
  const restored = stateWith(2, 1, { bookmarks: ['restored'] });
  const storage = createInterleavingStorage({
    [V4_ROOT_KEY]: JSON.stringify(rootFor(restored, 3)),
  });

  // A tab that was at revision 12 before the root was replaced by a restore.
  const stale = stateWith(2, 1, { bookmarks: ['stale'] });
  const result = await saveLearningStateToStorage(stale, storage, 12);

  const root = await readStoredV4Root(storage);
  assert.ok(root);
  assert.deepEqual(
    root.learning.bookmarks,
    ['restored'],
    'a root at revision 3 is not the root this save was based on'
  );
  assert.equal(result.ok, false, 'a lower stored revision must be a conflict, not a write');
});

test('D-1.2 a trim from another tab must not delete chunks a save is still writing', async () => {
  const base = stateWith(150, 120, { bookmarks: ['base'] });
  const storage = createInterleavingStorage();
  seedChunkedRoot(storage, base, { revision: 9, generation: 'g1' });

  // The save is chunked because the install already is. It writes its new
  // generation, then pauses before the root swap.
  const gate = storage.pauseAtSet((key) => key === V4_ROOT_KEY);
  const saving = saveLearningStateToStorage(stateWith(160, 130, { bookmarks: ['tab-a'] }), storage, 9);
  await gate.reached;

  // Tab B, in another context, is at quota and trims every generation its root
  // does not reference. Tab A's generation is unreferenced until its swap.
  const current = await readStoredV4Root(storage);
  assert.ok(current, 'the root is readable while the save is paused');
  const removed = await trimStaleProgress(storage, current);
  assert.ok(removed > 0, 'the trim found the in-flight generation');

  gate.release();
  const result = await saving;
  assert.equal(result.ok, true, 'the paused save completed');

  const root = await readStoredV4Root(storage);
  assert.ok(root, 'the swapped root is readable');
  const hydrated = await hydrateLearningState(root, storage);
  assert.deepEqual(hydrated.bookmarks, ['tab-a'], 'the saved state must still hydrate');
});

test('D-1.3 a restore must not be undone by a save that was already in flight', async () => {
  const base = stateWith(3, 2, { bookmarks: ['live'] });
  const storage = createInterleavingStorage({
    [V4_ROOT_KEY]: JSON.stringify(rootFor(base, 7)),
  });

  const gate = storage.pauseAtSet((key) => key === V4_ROOT_KEY);
  const inFlight = saveLearningStateToStorage(
    stateWith(3, 2, { bookmarks: ['in-flight'] }),
    storage,
    7
  );
  await gate.reached;

  const backup = JSON.stringify({
    format: 'memora-backup',
    version: 2,
    exportedAt: NOW.toISOString(),
    root: rootFor(stateWith(3, 2, { bookmarks: ['restored'] }), 7),
  });
  const restored = await restoreV4Backup(backup, { storage, now: NOW });
  assert.equal(restored.status, 'restored', 'the restore itself succeeded');

  gate.release();
  await inFlight;

  const root = readRootFromMap(storage.map);
  assert.ok(root);
  assert.deepEqual(
    root.learning.bookmarks,
    ['restored'],
    'the restore must survive the save that was queued before it'
  );
});
