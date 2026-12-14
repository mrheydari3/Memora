import test from 'node:test';
import assert from 'node:assert/strict';

import { ensureV4StorageWith, resetV4AttemptForTests } from './appMigration';
import { V4_ROOT_KEY, type StorageKV, type StorageV3Snapshot, V4_STORAGE_VERSION } from './migrate';

const NOW = new Date('2026-12-05T12:00:00.000Z');

function memoryStorage(): StorageKV & { map: Map<string, string> } {
  const map = new Map<string, string>();
  return {
    map,
    getItem: async (key) => map.get(key) ?? null,
    setItem: async (key, value) => {
      map.set(key, value);
    },
    removeItem: async (key) => {
      map.delete(key);
    },
  };
}

function snapshot(): StorageV3Snapshot {
  return {
    decks: [],
    folders: [],
    cardsByDeck: {},
    reviewLog: [],
    streakSkips: [],
    settings: null,
    gameRecords: {},
    starterPacks: null,
    initialized: true,
  };
}

test('a failed migration attempt can be retried into a usable v4 root', async () => {
  resetV4AttemptForTests();
  const storage = memoryStorage();
  let reads = 0;
  const result = () =>
    ensureV4StorageWith({
      storage,
      readSnapshot: async () => {
        reads += 1;
        if (reads === 1) throw new Error('disk unavailable');
        return snapshot();
      },
    });

  const first = await result();
  assert.equal(first.status, 'failed');
  assert.equal(storage.map.has(V4_ROOT_KEY), false);

  const retry = await result();
  assert.equal(retry.status, 'migrated');
  assert.equal(storage.map.has(V4_ROOT_KEY), true);

  const root = JSON.parse(storage.map.get(V4_ROOT_KEY) ?? '{}') as { version?: number };
  assert.equal(root.version, V4_STORAGE_VERSION);

  const cached = await result();
  assert.equal(cached.status, 'migrated');
  assert.equal(reads, 2);
});

test('the test reset hook clears a successful cached attempt as before', async () => {
  resetV4AttemptForTests();
  const storage = memoryStorage();
  let reads = 0;
  const input = {
    storage,
    readSnapshot: async () => {
      reads += 1;
      return snapshot();
    },
  };

  const first = await ensureV4StorageWith(input);
  assert.equal(first.status, 'migrated');
  const cached = await ensureV4StorageWith(input);
  assert.equal(cached.status, 'migrated');
  assert.equal(reads, 1);

  resetV4AttemptForTests();
  storage.map.delete(V4_ROOT_KEY);
  const afterReset = await ensureV4StorageWith(input);
  assert.equal(afterReset.status, 'migrated');
  assert.equal(reads, 2);
});
