/**
 * The chunk descriptor is not the record (WP-07).
 *
 * `progress.reviews` is a ref object with keys, hashes and a count; `state.reviews`
 * is an array of rows. A codemod that gave both the same empty-array floor made
 * the descriptor read `undefined` as its prefix, which produces read keys like
 * `undefined0` — a store that looks empty and never throws. These two tests pin
 * the difference: a v2 descriptor reads real keys, and an array in its place is
 * refused rather than used.
 */
import test from 'node:test';
import assert from 'node:assert/strict';

import { ALL_WORDS } from '../engines/curriculum';
import type { AppState } from '../engines/types';
import { hydrateLearningState, readStoredV4Root, type LearningStorage } from './persistence';
import { isProgressDescriptor, SCHEMA_LIMITS } from './schema';
import { STORE_KEY_PREFIX } from './storeKeys';
import { stateWith } from './testSupport/fixtures';

const NOW = new Date('2026-12-06T12:00:00.000Z');

function memStorage(map = new Map<string, string>()): LearningStorage & { map: Map<string, string> } {
  return {
    map,
    getItem: async (key) => map.get(key) ?? null,
    setItem: async (key, value) => {
      map.set(key, value);
    },
    removeItem: async (key) => {
      map.delete(key);
    },
    getAllKeys: async () => [...map.keys()],
    multiRemove: async (keys) => {
      for (const key of keys) map.delete(key);
    },
  };
}

/** A v2 descriptor store: memory and reviews in chunks named by real keys. */
function v2Store(state: AppState): { map: Map<string, string>; root: Record<string, unknown> } {
  const map = new Map<string, string>();
  const prefix = `${STORE_KEY_PREFIX}:progress:g1:`;
  const memoryKeys = [`${prefix}m:0`];
  const reviewKeys = [`${prefix}r:0`];
  map.set(memoryKeys[0], JSON.stringify({ items: Object.entries(state.memory) }));
  const reviews = [
    {
      id: 'review-1',
      wordId: ALL_WORDS[0].id,
      at: NOW.toISOString(),
      rating: 3,
      correct: true,
      source: 'review',
      stateBefore: 'Review',
    },
  ];
  map.set(reviewKeys[0], JSON.stringify({ items: reviews }));

  const shell: AppState = { ...state, memory: {} };
  const root = {
    version: 5,
    migratedAt: NOW.toISOString(),
    source: 'fresh',
    library: { decks: [], folders: [], gameRecords: {}, cards: { key: 'k', count: 0, deckIds: [] } },
    learning: shell,
    legacy: { reviewLog: [] },
    progress: {
      version: 2,
      id: 'g1',
      memory: { keys: memoryKeys, hashes: ['h'], count: Object.keys(state.memory).length },
      reviews: { keys: reviewKeys, hashes: ['h'], count: reviews.length },
    },
  };
  map.set(`${STORE_KEY_PREFIX}:root`, JSON.stringify(root));
  return { map, root };
}

test('a v2 descriptor reads its chunks under a real prefix, never `undefined0`', async () => {
  const { map } = v2Store(stateWith(12, 0, { ledger: undefined, ledgerHead: 0 }));
  const storage = memStorage(map);

  const written = JSON.parse(map.get(`${STORE_KEY_PREFIX}:root`) as string) as {
    progress: { reviews?: { keys: string[]; count: number }; ledger?: { count: number } };
  };
  for (const key of [...(written.progress.reviews?.keys ?? [])]) {
    assert.match(key, new RegExp(`^${STORE_KEY_PREFIX.replace(/[:]/g, '\\:')}:progress:.+:`), 'the descriptor names a real prefix');
    assert.equal(key.includes('undefined'), false, 'a descriptor key never carries `undefined`');
  }

  const root = await readStoredV4Root(storage);
  assert.ok(root, 'the v2 store is a valid root');
  const loaded = await hydrateLearningState(root, storage);
  assert.equal(Object.keys(loaded.memory).length, 12, 'the memory chunks are read by their keys');
  // The history this store holds is the review part the descriptor names, and
  // it loads as the ledger, row for row (WP-08).
  assert.equal(
    (loaded.ledger ?? []).length,
    written.progress.reviews?.count ?? 0,
    'the review part becomes the ledger, row for row'
  );
});

test('an array where the descriptor belongs is refused, not used as one', () => {
  const refs = { keys: ['k0'], hashes: ['h0'], count: 1 };
  const valid = { version: 2 as const, id: 'g1', memory: refs, reviews: refs };
  assert.equal(isProgressDescriptor(valid), true, 'a ref object is a descriptor');

  // The codemod's exact mistake: the record's array in the descriptor's place.
  // `refs([])` used to be called with an empty-array floor, so this was accepted.
  assert.equal(
    isProgressDescriptor({ ...valid, reviews: [] as never }),
    false,
    'an array is not a descriptor, and a store that holds one is not read'
  );
});

test('a v1 descriptor and a legacy chunk record refuse an array too', () => {
  // The v1 layout names a prefix and a count. The codemod gave this validator the
  // same array floor, and the array's `prefix` is undefined, which matches no
  // descriptor: every v1 store would then look invalid.
  const v1 = {
    version: 1,
    generation: 'g1',
    prefix: `${STORE_KEY_PREFIX}:progress:g1:`,
    memory: { prefix: `${STORE_KEY_PREFIX}:progress:g1:m:`, chunks: 1, count: 2 },
    reviews: { prefix: `${STORE_KEY_PREFIX}:progress:g1:r:`, chunks: 1, count: 1 },
  };
  assert.equal(isProgressDescriptor(v1), true, 'a v1 descriptor is read');
  assert.equal(
    isProgressDescriptor({ ...v1, reviews: [] as never }),
    false,
    'an array where the v1 reviews part belongs is refused'
  );
  // A schema limit is a number. A floor on it turns the cap into a collection,
  // which is the same fault one line further in.
  assert.equal(typeof SCHEMA_LIMITS.reviews, 'number', 'the review cap is a number, not a collection');
});
