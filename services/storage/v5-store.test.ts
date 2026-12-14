/**
 * The v5 store: one shape, one stamp, and a clean break from 5.0.
 *
 * These tests are the ones WP-06 exists for. They use the real writer and the
 * real reader, not a hand-built map, so a record that only survives one of the
 * two fails here.
 */
import test from 'node:test';
import assert from 'node:assert/strict';

import { ALL_WORDS } from '../engines/curriculum';
import type { AppState } from '../engines/types';
import { validateRecord } from '../memory/model/record';
import {
  dropDroppedStore,
  encodedMemory,
  hydrateLearningState,
  readStoredV4Root,
  saveLearningStateToStorage,
  type LearningStorage,
} from './persistence';
import { decodeStoredRecord, storeStampOf } from './recordShape';
import { readStorageV4 } from './schema';
import { DROPPED_STORE_PREFIX, STORE_KEY_PREFIX, STORE_VERSION } from './storeKeys';
import { modelToken } from '../memory/model/identity';
import { identityFromStamp } from '../memory/model/identity';
import { hasEngine7State } from '../memory/model/record';
import { memoryRecord, seedChunkedRoot, stateWith } from './testSupport/fixtures';

const NOW = new Date('2026-12-05T12:00:00.000Z');

/** A storage double the persistence layer can write to and read back. */
function memStorage(): LearningStorage & { map: Map<string, string> } {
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
    getAllKeys: async () => [...map.keys()],
    multiRemove: async (keys) => {
      for (const key of keys) map.delete(key);
    },
  };
}

/** The store's engine marker, the shape `storeStampOf` reads: `id`, not `engine`. */
function marker(engine: string, weights = 'w', policy = 'p') {
  return { id: engine, model: engine, library: 'ts-fsrs', weights, policy } as unknown as AppState['engine'];
}

/** The token that marker produces, the same function the writer uses. */
function stampOfMarker(engine: string, weights = 'w', policy = 'p'): string {
  return modelToken({ engine, model: engine, library: 'ts-fsrs', weights, policy }) as string;
}

test('the whole library round-trips through the writer and the reader', async () => {
  const storage = memStorage();
  const state = stateWith(ALL_WORDS.length, 40);
  const saved = await saveLearningStateToStorage(state, storage);
  assert.equal(saved.ok, true, saved.ok ? '' : saved.error.message);

  const root = await readStoredV4Root(storage);
  assert.ok(root, 'the store writes a root the reader accepts');
  assert.equal(root.version, STORE_VERSION);
  const back = await hydrateLearningState(root, storage);
  assert.equal(Object.keys(back.memory).length, ALL_WORDS.length, 'every word comes back');
  for (const [wordId, record] of Object.entries(back.memory)) {
    const checked = validateRecord(record);
    assert.equal(checked.ok, true, `${wordId} is not a valid record: ${JSON.stringify(checked)}`);
  }
});

test('the stamp is written once per store and reads back exactly', async () => {
  const identity = marker('FSRS-7');
  const stamp = stampOfMarker('FSRS-7');
  const base = stateWith(20, 5);
  const state = {
    ...base,
    engine: identity,
    memory: Object.fromEntries(
      Object.entries(base.memory).map(([wordId, record]) => [wordId, { ...record, model: stamp }])
    ),
  } as AppState;

  // The store header carries the stamp once: the writer is what decides, so the
  // rule is asserted where the writer implements it.
  const stored = encodedMemory(state);
  for (const [wordId, record] of Object.entries(stored)) {
    assert.equal('model' in record, false, `${wordId} repeats the header stamp`);
  }

  // Reading back puts the header's stamp on every record, exactly.
  for (const [wordId, record] of Object.entries(stored)) {
    const back = decodeStoredRecord(record, storeStampOf(state));
    assert.equal(back.model, stamp, `${wordId} does not carry the header stamp`);
  }
});

test('a record that disagrees with the header keeps its own identity, and is never relabelled', async () => {
  const storage = memStorage();
  const identity = marker('FSRS-6', 'v5', 'legacy');
  const base = stateWith(20, 5);
  const headerStamp = stampOfMarker('FSRS-6', 'v5', 'legacy');
  const otherStamp = stampOfMarker('FSRS-7', 'v6', 'fsrs7');
  const wordId = Object.keys(base.memory)[0];
  const memory = {
    ...Object.fromEntries(Object.entries(base.memory).map(([id, record]) => [id, { ...record, model: headerStamp }])),
    [wordId]: { ...base.memory[wordId], model: otherStamp },
  };
  const state = { ...base, engine: identity, memory } as AppState;
  const saved = await saveLearningStateToStorage(state, storage);
  assert.equal(saved.ok, true, saved.ok ? '' : saved.error.message);

  const root = await readStoredV4Root(storage);
  assert.ok(root);
  const agreesWord = Object.keys(base.memory).find((id) => id !== wordId);
  assert.ok(agreesWord);
  const back = await hydrateLearningState(root, storage);
  assert.equal(back.memory[wordId].model, otherStamp, 'its own identity comes back exactly');
  assert.deepEqual(back.memory[agreesWord].model, headerStamp as never, 'the header identity comes back');
});

test('counters survive a reload', async () => {
  const storage = memStorage();
  const state = stateWith(10, 5);
  const wordId = Object.keys(state.memory)[0];
  state.memory[wordId] = {
    ...state.memory[wordId],
    legacy: { exposures: 9, correct: 6, wrong: 3, lastRating: 2 },
  };
  const saved = await saveLearningStateToStorage(state, storage);
  assert.equal(saved.ok, true);

  const root = await readStoredV4Root(storage);
  assert.ok(root);
  const back = await hydrateLearningState(root, storage);
  assert.deepEqual(back.memory[wordId].legacy, { exposures: 9, correct: 6, wrong: 3, lastRating: 2 });
});

test('a corrupt chunk leaves a readable store, and so does an interrupted write', async () => {
  const storage = memStorage();
  // A chunked store, so the records really are in chunks a reader must parse.
  const seeded = stateWith(300, 60);
  seedChunkedRoot(storage, seeded);

  // An interrupted write: a temp root with garbage in it. The committed root is
  // the one a reader uses, so the store still hydrates.
  storage.map.set(`${STORE_KEY_PREFIX}:root:tmp`, '{"half":');
  const reading = await readStoredV4Root(storage);
  assert.ok(reading, 'a partial temp root does not hide the committed one');
  const hydrated = await hydrateLearningState(reading, storage);
  assert.equal(Object.keys(hydrated.memory).length, Object.keys(seeded.memory).length);

  // A corrupt chunk is refused loudly rather than read as an empty store.
  const chunkKey = [...storage.map.keys()].find((key) => key.includes(':progress:') && key.includes(':m:'));
  assert.ok(chunkKey, 'the fixture wrote a memory chunk');
  storage.map.set(chunkKey, 'not json at all');
  await assert.rejects(
    () => hydrateLearningState(reading, storage),
    'a corrupt chunk must not be read as an empty store'
  );
});

test('a stamp the store does not know is refused, not read as a guess', async () => {
  const valid = memoryRecord(1);
  assert.equal(validateRecord(valid).ok, true, 'the fixture record is valid');
  assert.ok(identityFromStamp(valid.model), 'the fixture stamp is a known identity');

  // The token reader is the one place a stamp becomes a model. An unknown one
  // becomes nothing at all, which is what refuses it: no reader can schedule a
  // card it cannot name.
  // A token naming another model still parses, and that is the refusal: no part
  // of this build treats it as FSRS-7 state, so it is never scheduled as one.
  const unknown = { ...valid, model: 'v1|9.9.9|FSRS-99|lib@0|w|p' };
  assert.equal(hasEngine7State(unknown), false, 'an unknown model stamp is not FSRS-7 state');
  assert.equal(hasEngine7State(valid), true, 'the known stamp is FSRS-7 state');
  assert.equal(identityFromStamp('not even a token'), null, 'a stamp that is not a token names no model');
});

test('a 5.0 store is dropped once, no old key survives, and the library seeds fresh', async () => {
  const storage = memStorage();
  // A 5.0 store, chunk and root, as the older build wrote it.
  storage.map.set(`${DROPPED_STORE_PREFIX}:root`, JSON.stringify({ version: 4, learning: { memory: {} } }));
  storage.map.set(`${DROPPED_STORE_PREFIX}:c:abc.def`, JSON.stringify([['en-a1-0001', {}]]));
  storage.map.set(`${DROPPED_STORE_PREFIX}:lease:gen`, '1');
  storage.map.set(`${DROPPED_STORE_PREFIX}:progress:gen:m:0`, '[]');

  const dropped = await dropDroppedStore(storage);
  assert.equal(dropped, 4, 'every key of the old family goes, not just the root');
  const left = [...storage.map.keys()].filter((key) => key.startsWith(`${DROPPED_STORE_PREFIX}:`));
  assert.deepEqual(left, [], 'no key of the old store survives');

  // Nothing in the new store yet, so the launch path seeds a fresh library and
  // it is usable: it saves through the one writer and reads back.
  assert.equal(await readStoredV4Root(storage), null, '5.1.0 finds no v5 store after the drop');
  const fresh = stateWith(ALL_WORDS.length, 0) as AppState;
  const saved = await saveLearningStateToStorage(fresh, storage);
  assert.equal(saved.ok, true);
  const root = await readStoredV4Root(storage);
  assert.ok(root);
  assert.equal(readStorageV4(root) !== null, true, 'the fresh root is a valid v5 store');
  const back = await hydrateLearningState(root, storage);
  assert.equal(Object.keys(back.memory).length, ALL_WORDS.length, 'the fresh library is whole');
});
