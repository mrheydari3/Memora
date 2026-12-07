/**
 * The move to IndexedDB, and what happens after it.
 *
 * The move is one-way and verified. The case these tests pin is the one the
 * answer path creates afterwards: a chunk written synchronously through
 * localStorage while the library already lives in IndexedDB. Without a drain
 * those chunks accumulate in the 5 MiB local quota the move exists to escape.
 */

import test from 'node:test';
import assert from 'node:assert/strict';

import { BACKEND_MARKER_KEY, isBulkKey, moveLibrary } from './backend';
import { V4_CHUNK_PREFIX } from './migrate';

function mapStorage(initial: Record<string, string> = {}) {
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

const MARKER = JSON.stringify({
  backend: 'indexeddb',
  layer: 'chunks',
  movedAt: '2026-12-05T12:00:00.000Z',
  keys: 42,
  bytes: 1024,
  digest: 'original',
});

test('a moved library still drains chunks written locally afterwards', async () => {
  const chunkKey = `${V4_CHUNK_PREFIX}answer-1`;
  assert.ok(isBulkKey(chunkKey), 'the fixture uses a real bulk key');

  const from = mapStorage({ [chunkKey]: 'chunk-body' });
  const to = mapStorage({ [BACKEND_MARKER_KEY]: MARKER });

  const result = await moveLibrary({
    from,
    to,
    keys: [chunkKey],
    verify: async () => undefined,
  });

  assert.equal(result.status, 'moved');
  assert.equal(to.map.get(chunkKey), 'chunk-body', 'the chunk reaches IndexedDB');
  assert.equal(from.map.get(chunkKey), 'chunk-body', 'the caller removes the local copy');
  assert.equal(
    to.map.get(BACKEND_MARKER_KEY),
    MARKER,
    'a drain does not rewrite the marker that records the original move'
  );
});

test('a moved library with nothing local is skipped', async () => {
  const from = mapStorage();
  const to = mapStorage({ [BACKEND_MARKER_KEY]: MARKER });

  const result = await moveLibrary({ from, to, keys: [], verify: async () => undefined });

  assert.equal(result.status, 'skipped');
  if (result.status === 'skipped') assert.equal(result.reason, 'already-moved');
});

test('a drain that cannot verify the copy reports failure and writes no marker', async () => {
  const chunkKey = `${V4_CHUNK_PREFIX}answer-2`;
  const from = mapStorage({ [chunkKey]: 'body' });
  const target = mapStorage({ [BACKEND_MARKER_KEY]: MARKER });
  // A bulk store that accepts the write and loses it is exactly what the
  // verification step exists for; the local copy must stay authoritative.
  const lossy = { ...target, setItem: async () => undefined };

  const result = await moveLibrary({
    from,
    to: lossy,
    keys: [chunkKey],
    verify: async () => undefined,
  });

  assert.equal(result.status, 'failed');
  assert.equal(target.map.get(BACKEND_MARKER_KEY), MARKER, 'the marker is untouched');
  assert.equal(from.map.get(chunkKey), 'body', 'the local copy is not removed on failure');
});
