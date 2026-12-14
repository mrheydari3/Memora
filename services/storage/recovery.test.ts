/**
 * Backup recovery (Phase 11, D-1.5).
 *
 * A restore must always leave a way back, and that way back must still be there
 * after the caches and generations around it move. Every test here drives the
 * storage layer directly; Settings only asks for these results.
 */

import test from 'node:test';
import assert from 'node:assert/strict';

import { V4_ROOT_KEY, type StorageV4 } from './migrate';
import {
  V4_PROGRESS_LEASE_PREFIX,
  V4_SNAPSHOT_LEASE_PREFIX,
  hydrateLearningState,
  saveLearningStateToStorage,
  trimStaleProgress,
} from './persistence';
import { createV4Backup, inspectV4Backup, restoreV4Backup } from './backup';
import {
  V4_SNAPSHOT_KEY,
  readRecoveryInfo,
  recoverSnapshot,
  takeRecoverySnapshot,
} from './recovery';
import { STORE_KEY_PREFIX } from '../../services/storage/storeKeys';
import { foreignMonolithSave, seedChunkedRoot, stateWith } from './testSupport/fixtures';

const NOW = new Date('2026-12-05T12:00:00.000Z');
const DAY = 86_400_000;

function memoryStorage(initial: Record<string, string> = {}) {
  const map = new Map<string, string>(Object.entries(initial));
  return {
    map,
    getItem: async (key: string) => map.get(key) ?? null,
    setItem: async (key: string, value: string) => {
      map.set(key, value);
    },
    removeItem: async (key: string) => {
      map.delete(key);
    },
    getAllKeys: async () => [...map.keys()],
  };
}

/** Fails every write of the root, the way a full quota would. */
function quotaStorage(base: ReturnType<typeof memoryStorage>) {
  return {
    ...base,
    setItem: async (key: string, value: string) => {
      if (key === V4_ROOT_KEY || key === `${STORE_KEY_PREFIX}:root:tmp`) {
        throw new Error('QuotaExceededError: storage is full');
      }
      base.map.set(key, value);
    },
  };
}

function rootOf(map: Map<string, string>): StorageV4 {
  const raw = map.get(V4_ROOT_KEY);
  assert.ok(raw, 'a root is stored');
  return JSON.parse(raw) as StorageV4;
}

test('D-1.5 a restore can be undone: snapshot then recover roundtrip', async () => {
  const storage = memoryStorage();
  const original = stateWith(12, 4, { bookmarks: ['en-a1-0001'] });
  const seeded = await saveLearningStateToStorage(original, storage);
  assert.equal(seeded.ok, true);

  const backup = await createV4Backup({ storage, now: NOW });
  const next = stateWith(3, 1, { bookmarks: [] });
  const saved = await saveLearningStateToStorage(next, storage);
  assert.equal(saved.ok, true);

  // The backup carries the 12-word state, so that is what the restore applies.
  const restored = await restoreV4Backup(JSON.stringify(backup), { storage, now: NOW });
  assert.equal(restored.status, 'restored');
  assert.equal(Object.keys(rootOf(storage.map).learning.memory).length, 12);

  // The 3-word state it replaced is the recoverable one.
  const info = await readRecoveryInfo(storage);
  assert.ok(info, 'the previous root is offered for recovery');
  assert.equal(info.words, 3);
  assert.equal(info.takenAt, NOW.toISOString());

  const recovered = await recoverSnapshot(storage, { now: NOW });
  assert.equal(recovered.status, 'restored');
  const after = rootOf(storage.map);
  assert.equal(Object.keys(after.learning.memory).length, 3);
  assert.deepEqual(after.learning.bookmarks, []);
  assert.equal(await readRecoveryInfo(storage), null, 'a consumed snapshot is no longer offered');
});

test('D-1.5 a chunked snapshot is pinned through saves, a trim and a reload', async () => {
  const storage = memoryStorage();
  const full = stateWith(2602, 2602);
  const root = seedChunkedRoot(storage, full, { revision: 1, generation: 'g0' });
  await takeRecoverySnapshot(storage, root, { now: NOW });

  // A later save replaces the generation and tries to collect the pinned one.
  const saved = await saveLearningStateToStorage(stateWith(4, 4), storage);
  assert.equal(saved.ok, true);
  const pinnedKeys = [...storage.map.keys()].filter((key) => key.includes(':g0:'));
  assert.ok(pinnedKeys.length > 0, 'the snapshot generation survives the save');

  // A trim far past every lease lifetime still keeps it.
  await trimStaleProgress(storage, rootOf(storage.map), { now: NOW.getTime() + 30 * DAY });
  assert.ok(
    [...storage.map.keys()].some((key) => key.includes(':g0:')),
    'the trimmed generation survives because it is pinned'
  );
  assert.ok(
    storage.map.has(`${V4_SNAPSHOT_LEASE_PREFIX}g0`),
    'the snapshot lease is the reason'
  );

  // A fresh process reads the same storage: the snapshot hydrates in full.
  const reloaded = memoryStorage(Object.fromEntries(storage.map));
  const recovered = await recoverSnapshot(reloaded, { now: NOW });
  assert.equal(recovered.status, 'restored');
  // The recovered root is chunked again, so the count has to come from hydration.
  const hydrated = await hydrateLearningState(rootOf(reloaded.map), reloaded);
  assert.equal(Object.keys(hydrated.memory).length, 2602);
  assert.equal(
    reloaded.map.has(`${V4_SNAPSHOT_LEASE_PREFIX}g0`),
    false,
    'the chunks are live data now, so the lease is released'
  );
  assert.ok(
    [...reloaded.map.keys()].some((key) => key.includes(':g0:')),
    'and the chunks are still there, referenced by the recovered root'
  );
});

test('D-1.5 a restore refuses when the snapshot itself cannot be written', async () => {
  const storage = memoryStorage();
  await saveLearningStateToStorage(stateWith(8, 8), storage);
  const backup = await createV4Backup({ storage, now: NOW });
  const before = storage.map.get(V4_ROOT_KEY);

  const full = {
    ...storage,
    setItem: async (key: string, value: string) => {
      if (key === V4_SNAPSHOT_KEY) throw new Error('QuotaExceededError: storage is full');
      storage.map.set(key, value);
    },
  };
  const restored = await restoreV4Backup(JSON.stringify(backup), { storage: full, now: NOW });

  assert.equal(restored.status, 'failed');
  assert.match(
    restored.status === 'failed' ? restored.reason : '',
    /could not be preserved/
  );
  assert.equal(storage.map.get(V4_ROOT_KEY), before, 'nothing was replaced');
});

test('D-1.5 a snapshot with a missing chunk is refused and left in place', async () => {
  const storage = memoryStorage();
  seedChunkedRoot(storage, stateWith(2602, 2602), { revision: 1, generation: 'g0' });
  await takeRecoverySnapshot(storage, rootOf(storage.map), { now: NOW });
  const before = storage.map.get(V4_ROOT_KEY);

  const chunkKey = [...storage.map.keys()].find((key) => key.includes(':g0:m:'));
  assert.ok(chunkKey);
  storage.map.delete(chunkKey);

  const recovered = await recoverSnapshot(storage, { now: NOW });
  assert.equal(recovered.status, 'failed');
  assert.equal(storage.map.get(V4_ROOT_KEY), before);
  assert.ok(storage.map.has(V4_SNAPSHOT_KEY), 'the snapshot is not deleted');
});

test('D-1.5 a corrupt snapshot is refused and left in place', async () => {
  const storage = memoryStorage();
  const saved = await saveLearningStateToStorage(stateWith(5, 5), storage);
  assert.equal(saved.ok, true);
  const before = storage.map.get(V4_ROOT_KEY);
  storage.map.set(V4_SNAPSHOT_KEY, '{not json');

  const recovered = await recoverSnapshot(storage, { now: NOW });
  assert.equal(recovered.status, 'failed');
  assert.match(
    recovered.status === 'failed' ? recovered.reason : '',
    /unreadable|incomplete/
  );
  assert.equal(storage.map.get(V4_SNAPSHOT_KEY), '{not json', 'it is not deleted');
  assert.equal(storage.map.get(V4_ROOT_KEY), before, 'current progress is untouched');
});

test('D-1.5 a quota failure during recovery leaves current progress intact', async () => {
  const storage = memoryStorage();
  const current = stateWith(6, 6);
  await saveLearningStateToStorage(current, storage);
  await takeRecoverySnapshot(storage, rootOf(storage.map), { now: NOW });
  const before = storage.map.get(V4_ROOT_KEY);

  const full = quotaStorage(storage);
  const recovered = await recoverSnapshot(full, { now: NOW });
  assert.equal(recovered.status, 'failed');
  assert.equal(storage.map.get(V4_ROOT_KEY), before);
  assert.ok(storage.map.has(V4_SNAPSHOT_KEY), 'the way back is still offered');
});

test('D-1.5 a recovery that loses to a concurrent save reports the conflict', async () => {
  const storage = memoryStorage();
  await saveLearningStateToStorage(stateWith(7, 7), storage);
  await takeRecoverySnapshot(storage, rootOf(storage.map), { now: NOW });

  // The foreign commit lands in the gap between recovery's token check and its
  // root swap: exactly the window a stale writer would exploit.
  let foreign: StorageV4 | null = null;
  const racing = {
    ...storage,
    setItem: async (key: string, value: string) => {
      if (key === `${STORE_KEY_PREFIX}:root:tmp` && foreign === null) {
        foreign = foreignMonolithSave(storage, stateWith(2, 2), 99);
      }
      storage.map.set(key, value);
    },
  };

  const recovered = await recoverSnapshot(racing, { now: NOW });
  assert.equal(recovered.status, 'conflict');
  const live = rootOf(storage.map);
  assert.equal(live.revision, 99, 'the foreign commit is the one that survives');
  assert.equal(Object.keys(live.learning.memory).length, 2);
  assert.ok(storage.map.has(V4_SNAPSHOT_KEY), 'the snapshot is kept for a later attempt');
});

test('D-1.5 a second restore replaces the snapshot instead of growing', async () => {
  const storage = memoryStorage();
  await saveLearningStateToStorage(stateWith(9, 9), storage);
  const firstBackup = await createV4Backup({ storage, now: NOW });

  await restoreV4Backup(JSON.stringify(firstBackup), { storage, now: NOW });
  const firstSnapshot = await readRecoveryInfo(storage);
  assert.ok(firstSnapshot);

  const secondNow = new Date(NOW.getTime() + DAY);
  const secondBackup = await createV4Backup({ storage, now: secondNow });
  // Make the two snapshots distinguishable by state rather than timestamp.
  const second = await restoreV4Backup(JSON.stringify(secondBackup), {
    storage,
    now: secondNow,
  });
  assert.equal(second.status, 'restored');
  const secondSnapshot = await readRecoveryInfo(storage);
  assert.ok(secondSnapshot);
  assert.equal(secondSnapshot.takenAt, secondNow.toISOString());
  assert.notEqual(secondSnapshot.takenAt, firstSnapshot.takenAt);

  const recovered = await recoverSnapshot(storage, { now: secondNow });
  assert.equal(recovered.status, 'restored');
  assert.equal(Object.keys(rootOf(storage.map).learning.memory).length, 9);
});

test('D-1.5 recovery never resurrects a session', async () => {
  const storage = memoryStorage();
  const withSession = stateWith(4, 0, {
    session: {
      id: 'session-before-restore',
      kind: 'lesson',
      label: 'Lesson',
      steps: [{ kind: 'intro', wordId: 'en-a1-0001' }],
      index: 0,
      answers: [],
      total: 1,
      startedAt: NOW.toISOString(),
      activeMs: 0,
      activeSince: null,
      activeIntervals: [],
      revealed: false,
      feedback: null,
      done: 0,
      finished: false,
      undo: [],
      newlyIntroduced: 0,
    },
  });
  await saveLearningStateToStorage(withSession, storage);
  const backup = await createV4Backup({ storage, now: NOW });
  await takeRecoverySnapshot(storage, rootOf(storage.map), { now: NOW });

  // The restore moves on; then the learner recovers.
  await restoreV4Backup(JSON.stringify(backup), { storage, now: NOW });
  const recovered = await recoverSnapshot(storage, { now: NOW });
  assert.equal(recovered.status, 'restored');
  assert.equal(rootOf(storage.map).learning.session, null);
});

test('D-1.5 an unsupported or corrupt backup is refused before anything is replaced', async () => {
  const storage = memoryStorage();
  await saveLearningStateToStorage(stateWith(3, 3), storage);
  const before = storage.map.get(V4_ROOT_KEY);

  assert.throws(() => inspectV4Backup('{"format":"memora-backup","version":2}'), /root/i);
  assert.throws(() => inspectV4Backup('not json'), /valid JSON/i);

  const result = await restoreV4Backup('not json', { storage, now: NOW });
  assert.equal(result.status, 'failed');
  assert.equal(storage.map.get(V4_ROOT_KEY), before);
  assert.equal(await readRecoveryInfo(storage), null, 'nothing was snapshotted for a refused file');
});

test('D-1.5 the snapshot lease is a lease, not a second mechanism', async () => {
  const storage = memoryStorage();
  const root = seedChunkedRoot(storage, stateWith(150, 150), {
    revision: 1,
    generation: 'lease-check',
  });
  await takeRecoverySnapshot(storage, root, { now: NOW });

  const lease = JSON.parse(
    storage.map.get(`${V4_SNAPSHOT_LEASE_PREFIX}lease-check`) ?? 'null'
  ) as { snapshot?: boolean } | null;
  assert.equal(lease?.snapshot, true);
  assert.ok(
    `${V4_SNAPSHOT_LEASE_PREFIX}lease-check`.startsWith(V4_PROGRESS_LEASE_PREFIX),
    'it lives in the same lease family a trim already understands'
  );
});
