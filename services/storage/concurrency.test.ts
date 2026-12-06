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
  ROOT_LOCK_NAME,
  V4_ROOT_TEMP_KEY,
  hydrateLearningState,
  readStoredV4Root,
  rootToken,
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
  // does not reference. Tab A's generation is unreferenced until its swap, but
  // it holds a lease, so nothing live may go.
  const current = await readStoredV4Root(storage);
  assert.ok(current, 'the root is readable while the save is paused');
  const before = new Set(storage.keysWritten());
  try {
    await trimStaleProgress(storage, current);
    for (const key of before) {
      assert.ok(
        storage.map.has(key),
        `a trim in another tab must not delete ${key} while its writer holds a lease`
      );
    }
  } finally {
    // Never leave a paused save behind on a failed assertion: it would hang the
    // whole file instead of failing one test.
    gate.release();
  }
  const result = await saving;
  assert.equal(result.ok, true, 'the paused save completed');

  const root = await readStoredV4Root(storage);
  assert.ok(root, 'the swapped root is readable');
  const hydrated = await hydrateLearningState(root, storage);
  assert.deepEqual(hydrated.bookmarks, ['tab-a'], 'the saved state must still hydrate');
});

test('D-1.3 a save cannot swap its root in after a foreign commit landed', async () => {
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
  // The restore reads the queue before it replaces anything, so it waits for the
  // paused save instead of racing it. Releasing the save is what lets both end.
  const restoring = restoreV4Backup(backup, { storage, now: NOW });
  await storage.settle();
  gate.release();
  const saved = await inFlight;
  const restored = await restoring;

  assert.equal(saved.ok, true, 'the queued save finished before the restore began');
  assert.equal(restored.status, 'restored', 'the restore itself succeeded');

  const root = readRootFromMap(storage.map);
  assert.ok(root);
  assert.deepEqual(
    root.learning.bookmarks,
    ['restored'],
    'the restore must survive the save that was queued before it'
  );
});

// ---- Adversarial cases implied by the Batch 0 findings ----------------------

test('D-1.1 a newer tab committing during the prune is not overwritten', async () => {
  const base = stateWith(3, 2, { bookmarks: ['tab-a'] });
  const storage = createInterleavingStorage({
    [V4_ROOT_KEY]: JSON.stringify(rootFor(base, 5)),
  });

  // The quota failure starts recovery. The foreign commit lands while the
  // recovery is scanning keys, which is after its first re-read and before its
  // write -- the wider window the harness found.
  storage.failNextSet((key) => key === V4_ROOT_KEY, () => quotaError(), 1);
  storage.addIntercept({
    label: 'foreign-during-prune',
    op: 'get',
    match: (key) => key === '*',
    times: 1,
    run: () => {
      foreignMonolithSave(storage, stateWith(3, 2, { bookmarks: ['tab-b-during-prune'] }), 6);
    },
  });

  const result = await saveLearningStateToStorage(
    stateWith(3, 2, { bookmarks: ['tab-a-stale'] }),
    storage,
    5
  );

  const root = await readStoredV4Root(storage);
  assert.ok(root);
  assert.deepEqual(
    root.learning.bookmarks,
    ['tab-b-during-prune'],
    'a commit during the prune must survive the retry that follows it'
  );
  assert.equal(result.ok, false, 'the recovery must stop rather than write');
});

test('D-1.2 a foreign trim must not remove the temp root a swap is using', async () => {
  const base = stateWith(3, 2, { bookmarks: ['base'] });
  const storage = createInterleavingStorage({
    [V4_ROOT_KEY]: JSON.stringify(rootFor(base, 4)),
  });

  const gate = storage.pauseAtSet((key) => key === V4_ROOT_KEY);
  const saving = saveLearningStateToStorage(stateWith(4, 2, { bookmarks: ['tab-a'] }), storage, 4);
  await gate.reached;

  const temp = storage.map.get(V4_ROOT_TEMP_KEY);
  assert.ok(temp, 'the swap wrote its temp copy before pausing');

  try {
    const current = await readStoredV4Root(storage);
    assert.ok(current);
    await trimStaleProgress(storage, current);
    assert.equal(
      storage.map.get(V4_ROOT_TEMP_KEY),
      temp,
      'a trim in another tab must not remove the recovery copy of a live swap'
    );
  } finally {
    gate.release();
  }
  const result = await saving;
  assert.equal(result.ok, true, 'the paused swap still committed');
});

test('D-1.1 two writers that compute the same next revision cannot both commit', async () => {
  const base = stateWith(2, 1, { bookmarks: ['base'] });
  const storage = createInterleavingStorage({
    [V4_ROOT_KEY]: JSON.stringify(rootFor(base, 7)),
  });
  const token = rootToken(rootFor(base, 7));
  assert.equal(token.revision, 7);

  const first = await saveLearningStateToStorage(
    stateWith(2, 1, { bookmarks: ['tab-a'] }),
    storage,
    token,
    { writerId: 'tab-a' }
  );
  const second = await saveLearningStateToStorage(
    stateWith(2, 1, { bookmarks: ['tab-b'] }),
    storage,
    token,
    { writerId: 'tab-b' }
  );

  assert.equal(first.ok, true, 'the first writer commits revision 8');
  assert.equal(
    second.ok === false && second.conflict,
    true,
    'the second writer must lose even though it computed the same revision'
  );
  const root = await readStoredV4Root(storage);
  assert.ok(root);
  assert.deepEqual(root.learning.bookmarks, ['tab-a']);
  assert.equal(root.revision, 8, 'one commit, not two at the same number');
});

test('the root swap runs inside the web lock when the browser provides one', async () => {
  const base = stateWith(2, 1, { bookmarks: ['base'] });
  const storage = createInterleavingStorage({
    [V4_ROOT_KEY]: JSON.stringify(rootFor(base, 3)),
  });
  const requested: string[] = [];
  const descriptor = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  Object.defineProperty(globalThis, 'navigator', {
    configurable: true,
    value: {
      locks: {
        request: async (name: string, task: () => Promise<unknown>) => {
          requested.push(name);
          return task();
        },
      },
    },
  });

  try {
    const result = await saveLearningStateToStorage(
      stateWith(2, 1, { bookmarks: ['tab-a'] }),
      storage,
      3
    );
    assert.equal(result.ok, true);
  } finally {
    if (descriptor) Object.defineProperty(globalThis, 'navigator', descriptor);
    else delete (globalThis as { navigator?: unknown }).navigator;
  }

  assert.deepEqual(
    requested,
    [ROOT_LOCK_NAME],
    'the swap must hold the shared root lock so two tabs cannot interleave it'
  );
});

test('D-1.3 a foreign commit inside the swap window is not overwritten', async () => {
  const base = stateWith(3, 2, { bookmarks: ['base'] });
  const storage = createInterleavingStorage({
    [V4_ROOT_KEY]: JSON.stringify(rootFor(base, 5)),
  });

  // Pause where the save has prepared its payload (the temp write). Another tab
  // commits in that window; the swap-time re-check is what must notice it.
  const gate = storage.pauseAtSet((key) => key === V4_ROOT_TEMP_KEY);
  const saving = saveLearningStateToStorage(
    stateWith(3, 2, { bookmarks: ['tab-a'] }),
    storage,
    5
  );
  await gate.reached;

  foreignMonolithSave(storage, stateWith(3, 2, { bookmarks: ['foreign'] }), 6);
  gate.release();

  const result = await saving;
  assert.equal(result.ok, false, 'the save must abort at the swap');
  assert.equal(result.ok === false && result.conflict, true, 'and report a conflict');
  const root = await readStoredV4Root(storage);
  assert.ok(root);
  assert.deepEqual(root.learning.bookmarks, ['foreign']);
});
