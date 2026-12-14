/**
 * Stage B — storage stress on the real layers.
 *
 * Every test drives the production entry points (`saveLearningStateToStorage`,
 * `hydrateLearningState`, `readStoredV4Root`, `ensureV4Root`, `moveLibrary`,
 * `splitStorage`) through an in-memory double. Nothing here reimplements the
 * storage contract: the doubles only add failure injection and enumeration.
 *
 * What is deliberately not covered: a real browser quota, a real IndexedDB
 * transaction, and a second JS context. Those stay in the device matrix.
 */

import test from 'node:test';
import assert from 'node:assert/strict';

import { ALL_WORDS } from '../engines/curriculum';
import type { AppState } from '../engines/types';
import { defaultV3CardState } from '../../data/v3Card';
import { sampleCards, sampleDecks } from '../../data/seed';
import type { FSRSCardState, ReviewLogEntry, Settings } from '../../data/types';
import {
  BACKEND_MARKER_KEY,
  moveLibrary,
  splitStorage,
} from './backend';
import {
  V4_CHUNK_PREFIX,
  V4_ROOT_KEY,
  ensureV4Root,
  writeV3Snapshot,
  type StorageV3Snapshot,
  type StorageV4,
} from './migrate';
import {
  PROGRESS_CHUNK_SIZE,
  ROOT_MONOLITH_LIMIT_BYTES,
  V4_PROGRESS_PREFIX,
  V4_ROOT_TEMP_KEY,
  hydrateLearningState,
  readStoredV4Root,
  resetLearningSaveBackoff,
  saveLearningStateToStorage,
  type LearningStorage,
} from './persistence';
import { createInterleavingStorage, quotaError } from './testSupport/interleaving';
import { NOW, rootFor, seedChunkedRoot, stateWith } from './testSupport/fixtures';

const DAY = 86_400_000;

type Double = LearningStorage & {
  map: Map<string, string>;
  /** Throw `error` on the first `times` writes whose key matches. */
  failSet: (match: (key: string) => boolean, error: () => Error, times?: number) => void;
  /** Stop injecting failures, as a browser that frees space would. */
  clearFailures: () => void;
  sets: { key: string; bytes: number }[];
};

function storageDouble(initial: Record<string, string> = {}): Double {
  const map = new Map<string, string>(Object.entries(initial));
  const failures: { match: (key: string) => boolean; error: () => Error; left: number }[] = [];
  const sets: { key: string; bytes: number }[] = [];
  const double: Double = {
    map,
    sets,
    failSet(match, error, times = 1) {
      failures.push({ match, error, left: times });
    },
    clearFailures() {
      failures.length = 0;
    },
    async getItem(key) {
      return map.get(key) ?? null;
    },
    async setItem(key, value) {
      const failure = failures.find((entry) => entry.left > 0 && entry.match(key));
      if (failure) {
        failure.left -= 1;
        throw failure.error();
      }
      map.set(key, value);
      sets.push({ key, bytes: value.length });
    },
    async removeItem(key) {
      map.delete(key);
    },
    async getAllKeys() {
      return [...map.keys()];
    },
    async multiRemove(keys) {
      for (const key of keys) map.delete(key);
    },
  };
  return double;
}

async function hydrate(storage: LearningStorage): Promise<AppState> {
  const root = await readStoredV4Root(storage);
  assert.ok(root, 'the root is readable');
  return hydrateLearningState(root, storage);
}

function copyMap(map: Map<string, string>): Map<string, string> {
  return new Map(map);
}

/* ------------------------------------------------------------------ */
/* 1. Empty library                                                    */
/* ------------------------------------------------------------------ */

test('an empty library round-trips byte for byte', async () => {
  resetLearningSaveBackoff();
  const storage = storageDouble();
  const empty = stateWith(0, 0);

  const saved = await saveLearningStateToStorage(empty, storage);
  assert.equal(saved.ok, true, 'an empty library saves');

  const root = await readStoredV4Root(storage);
  assert.ok(root, 'an empty library still has a root');
  assert.deepEqual(await hydrateLearningState(root, storage), empty);
  assert.equal(JSON.stringify(root.learning), JSON.stringify(empty), 'no field was added or reordered');
});

/* ------------------------------------------------------------------ */
/* 2. The full 6,080-word curriculum                                   */
/* ------------------------------------------------------------------ */

test('the full 6,080-word curriculum survives a save and reload inside the root budget', async () => {
  resetLearningSaveBackoff();
  const storage = storageDouble();
  // The budget premise measures the history chunks: the answers live in the
  // ledger, so one memory chunk and one ledger chunk per 100 records is the
  // whole history, not two copies of it.
  const state = stateWith(ALL_WORDS.length, ALL_WORDS.length);

  const saved = await saveLearningStateToStorage(state, storage);
  assert.equal(saved.ok, true, 'the full curriculum saves');
  assert.equal(saved.mode, 'chunked', 'a library this size must not be one root payload');

  const rawRoot = storage.map.get(V4_ROOT_KEY);
  assert.ok(rawRoot);
  assert.ok(
    rawRoot.length < ROOT_MONOLITH_LIMIT_BYTES,
    `the root stays under ${ROOT_MONOLITH_LIMIT_BYTES} bytes (was ${rawRoot.length})`
  );
  const root = JSON.parse(rawRoot) as StorageV4;
  assert.ok(root.progress, 'the root points at chunks');
  const chunkKeys = [...storage.map.keys()].filter((key) => key.startsWith(V4_CHUNK_PREFIX));
  assert.equal(
    chunkKeys.length,
    Math.ceil(ALL_WORDS.length / PROGRESS_CHUNK_SIZE) * 2,
    'one memory chunk and one ledger chunk per 100 records'
  );

  const reloaded = await hydrate(storage);
  assert.equal(Object.keys(reloaded.memory).length, ALL_WORDS.length);
  assert.equal((reloaded.ledger ?? []).length, ALL_WORDS.length);
  assert.deepEqual(reloaded.memory, state.memory, 'every record came back unchanged');
  assert.deepEqual(reloaded.ledger, state.ledger, 'and every answer row too');
  assert.equal(reloaded.bookmarks.length, state.bookmarks.length);
});

/* ------------------------------------------------------------------ */
/* 3. Large history                                                    */
/* ------------------------------------------------------------------ */

test('a 2,000-row history keeps every row, in order', async () => {
  resetLearningSaveBackoff();
  const storage = storageDouble();
  const state = stateWith(ALL_WORDS.length, 2_000);

  const saved = await saveLearningStateToStorage(state, storage);
  assert.equal(saved.ok, true);

  const reloaded = await hydrate(storage);
  assert.equal((reloaded.ledger ?? []).length, 2_000, 'no answer row was dropped');
  assert.deepEqual(
    (reloaded.ledger ?? []).map((row) => row.id),
    (state.ledger ?? []).map((row) => row.id),
    'history order is preserved'
  );
  assert.deepEqual(reloaded.memory, state.memory);
});

/* ------------------------------------------------------------------ */
/* 4. Legacy migration                                                 */
/* ------------------------------------------------------------------ */

const SETTINGS: Settings = {
  ttsEnabled: true,
  ttsReadWholeCard: false,
  ttsAutoPlay: true,
  ttsFrontVoiceLang: 'en-US',
  ttsBackVoiceLang: 'fa-IR',
  offlineCacheEnabled: true,
  pwaInstalled: false,
  soundEnabled: false,
  hapticsEnabled: true,
  librarySort: 'recent',
};

const reviewedCard: FSRSCardState = {
  ...defaultV3CardState(),
  due: new Date(NOW.getTime() + 3 * DAY).toISOString(),
  stability: 31.5,
  difficulty: 5.2,
  elapsed_days: 6,
  scheduled_days: 10,
  reps: 5,
  lapses: 1,
  state: 'Review',
  last_review: new Date(NOW.getTime() - 4 * DAY).toISOString(),
};

function legacySnapshot(): StorageV3Snapshot {
  const deck = sampleDecks[0];
  const source = sampleCards[deck.id].slice(0, 2);
  const reviewLog: ReviewLogEntry[] = [
    {
      cardId: source[0].id,
      deckId: deck.id,
      rating: 3,
      reviewedAt: NOW.getTime() - 10 * DAY,
      elapsedMs: 3000,
      cardWasNew: true,
    },
  ];
  return {
    decks: [deck],
    folders: [],
    cardsByDeck: {
      [deck.id]: [
        { ...source[0], fsrs: reviewedCard, marked: true },
        {
          ...source[1],
          fsrs: {
            ...defaultV3CardState(),
            due: new Date(NOW.getTime() + DAY).toISOString(),
            stability: 0.4,
            difficulty: 6.1,
            scheduled_days: 1,
            reps: 1,
            state: 'Learning',
            last_review: new Date(NOW.getTime() - 60_000).toISOString(),
          },
        },
      ],
    },
    reviewLog,
    streakSkips: [],
    settings: SETTINGS,
    gameRecords: {},
    starterPacks: null,
    initialized: true,
  };
}

test('a legacy install migrates once and a second run is a byte-identical no-op', async () => {
  const snapshot = legacySnapshot();
  const storage = storageDouble();
  await writeV3Snapshot(storage, snapshot);

  const first = await ensureV4Root({ storage, readSnapshot: async () => snapshot, now: NOW });
  assert.equal(first.status, 'migrated');
  const afterFirst = copyMap(storage.map);

  const second = await ensureV4Root({ storage, readSnapshot: async () => snapshot, now: NOW });
  assert.equal(second.status, 'current', 'a migrated store is not migrated again');
  assert.deepEqual(copyMap(storage.map), afterFirst, 'the second run changed no bytes');

  const root = await readStoredV4Root(storage);
  assert.ok(root);
  const state = await hydrateLearningState(root, storage);
  assert.equal((state.reviews ?? []).length, 1, 'the legacy review log survived');
  assert.equal(Object.keys(state.memory).length, 2, 'both cards survived');
});

/* ------------------------------------------------------------------ */
/* 5. Partial corruption                                               */
/* ------------------------------------------------------------------ */

test('a missing chunk is a typed failure, never a silent truncation', async () => {
  const storage = storageDouble();
  // A full curriculum chunks the store; a small one is a single root payload.
  assert.equal((await saveLearningStateToStorage(stateWith(ALL_WORDS.length, 250), storage)).ok, true);
  const root = await readStoredV4Root(storage);
  assert.ok(root?.progress && root.progress.version === 2);
  assert.ok(root.progress.ledger, 'the history is chunked as the ledger');

  // Remove the second history chunk only: a store must not report fewer answers
  // than its root names.
  const historyKeys = root.progress.ledger.keys;
  assert.ok(historyKeys.length > 1, 'the fixture has more than one history chunk');
  storage.map.delete(historyKeys[1]);

  await assert.rejects(
    () => hydrateLearningState(root, storage),
    /incomplete|invalid|missing|corrupt/i,
    'the loader refuses an incomplete store instead of returning fewer answers'
  );
  assert.ok(storage.map.has(historyKeys[0]), 'no other chunk was removed');
});

test('a corrupt memory field is handed to the engine untouched, not silently reset', async () => {
  const storage = storageDouble();
  const state = stateWith(150, 100);
  seedChunkedRoot(storage, state, { revision: 2 });
  const root = await readStoredV4Root(storage);
  assert.ok(root?.progress && root.progress.version === 1);

  const chunkKey = `${root.progress.memory.prefix}0`;
  const chunk = JSON.parse(storage.map.get(chunkKey)!) as { items: [string, Record<string, unknown>][] };
  const [corruptId, corrupt] = chunk.items[0];
  // Stability is a field of the record; zeroing it is the corruption the loader
  // must pass through untouched.
  chunk.items[0] = [corruptId, { ...corrupt, stability: 0 }];
  storage.map.set(chunkKey, JSON.stringify(chunk));

  const reloaded = await hydrate(storage);
  assert.equal(Object.keys(reloaded.memory).length, 150, 'no other word was lost');
  assert.equal(reloaded.memory[corruptId].stability, 0, 'the loader does not quietly rewrite history');
  assert.equal(reloaded.memory[corruptId].reps, corrupt.reps as number, 'counters are preserved as stored');
});

/* ------------------------------------------------------------------ */
/* 6. Interrupted migration                                            */
/* ------------------------------------------------------------------ */

test('a migration that fails at the root write leaves the legacy store intact, and rerunning completes', async () => {
  const snapshot = legacySnapshot();
  const storage = storageDouble();
  await writeV3Snapshot(storage, snapshot);
  const before = copyMap(storage.map);

  storage.failSet((key) => key === V4_ROOT_KEY, () => quotaError(), 1);
  const failed = await ensureV4Root({ storage, readSnapshot: async () => snapshot, now: NOW });
  assert.equal(failed.status, 'failed');
  assert.equal(storage.map.get(V4_ROOT_KEY), undefined, 'no half-written root was committed');

  // The v3 keys are untouched: every key the migration read is still there.
  for (const [key, value] of before) {
    if (key === V4_ROOT_KEY) continue;
    assert.equal(storage.map.get(key), value, `${key} was preserved`);
  }

  const retried = await ensureV4Root({ storage, readSnapshot: async () => snapshot, now: NOW });
  assert.equal(retried.status, 'migrated', 'the retry completes');
  const root = await readStoredV4Root(storage);
  assert.ok(root);
  assert.equal(((await hydrateLearningState(root, storage)).reviews ?? []).length, 1);
});

/* ------------------------------------------------------------------ */
/* 7. Quota exhaustion                                                 */
/* ------------------------------------------------------------------ */

test('a save that hits quota reports failure and leaves the previous library loadable and unchanged', async () => {
  resetLearningSaveBackoff();
  const storage = storageDouble();
  const original = stateWith(600, 400, { bookmarks: ['before-quota'] });
  assert.equal((await saveLearningStateToStorage(original, storage)).ok, true);
  const storedBefore = copyMap(storage.map);

  // Fail every write the new save needs: chunks and the root.
  storage.failSet(
    (key) => key.startsWith(V4_PROGRESS_PREFIX) || key === V4_ROOT_KEY,
    () => quotaError(),
    10_000
  );
  const next = { ...original, bookmarks: ['after-quota'] };
  const failed = await saveLearningStateToStorage(next, storage);
  assert.equal(failed.ok, false, 'the save reports the failure');
  assert.equal(failed.ok === false && failed.error.quotaExceeded, true, 'and names quota as the cause');

  const reloaded = await hydrate(storage);
  assert.deepEqual(reloaded.bookmarks, ['before-quota'], 'the committed library is the old one');
  assert.deepEqual((reloaded.ledger ?? []), (original.ledger ?? []));
  assert.deepEqual(
    [...storedBefore.keys()].sort(),
    [...storage.map.keys()].sort(),
    'no unreferenced chunk was left where the old library used to be'
  );
});

/* ------------------------------------------------------------------ */
/* 8. Failed write, then retry                                         */
/* ------------------------------------------------------------------ */

test('after storage recovers, the retry commits the answer that failed', async () => {
  resetLearningSaveBackoff();
  const storage = storageDouble();
  const base = stateWith(600, 400);
  assert.equal((await saveLearningStateToStorage(base, storage)).ok, true);

  storage.failSet(
    (key) => key === V4_ROOT_KEY || key === V4_ROOT_TEMP_KEY,
    () => quotaError(),
    10_000
  );
  const retrySeq = (base.ledgerHead ?? 0) + 1;
  const answer = {
    ...base,
    bookmarks: ['pending-answer'],
    ledger: [
      ...(base.ledger ?? []),
      {
        seq: retrySeq,
        id: 'retry-answer',
        key: `k:retry-answer`,
        wordId: ALL_WORDS[0].id,
        at: NOW.toISOString(),
        kind: 'answer' as const,
        rating: 3 as const,
        correct: true,
        source: 'review' as const,
        exercise: 'rate',
        stateBefore: 'Review' as const,
      },
    ],
    ledgerHead: retrySeq,
  };
  const failed = await saveLearningStateToStorage(answer, storage);
  assert.equal(failed.ok, false, 'the save fails while the root cannot be written');
  assert.equal(failed.ok === false && failed.error.quotaExceeded, true, 'and blames quota');

  storage.clearFailures();
  const retried = await saveLearningStateToStorage(answer, storage);
  assert.equal(retried.ok, true, 'the retry succeeds once storage accepts writes');
  const reloaded = await hydrate(storage);
  assert.equal((reloaded.ledger ?? []).at(-1)?.id, 'retry-answer', 'the pending answer is committed');
  assert.deepEqual(reloaded.bookmarks, ['pending-answer']);
});

/* ------------------------------------------------------------------ */
/* 9. Unexpected termination                                           */
/* ------------------------------------------------------------------ */

test('a process that dies before the root swap leaves the old or the new library, never a lossy mix', async () => {
  resetLearningSaveBackoff();
  const base = stateWith(600, 400, { bookmarks: ['base'] });
  const storage = createInterleavingStorage();
  assert.equal((await saveLearningStateToStorage(base, storage)).ok, true);
  // The live root at revision 4, which is the token a save then passes.
  const stored = JSON.parse(storage.map.get(V4_ROOT_KEY)!) as StorageV4;
  storage.map.set(V4_ROOT_KEY, JSON.stringify({ ...stored, revision: 4 }));

  const next = stateWith(600, 401, { bookmarks: ['next'] });
  const gate = storage.pauseAtSet((key) => key === V4_ROOT_KEY);
  const saving = saveLearningStateToStorage(next, storage, 4);
  try {
    await gate.reached;

    // The writer is paused between "chunks written" and "root swapped". A load
    // in that window must see the old library, complete.
    const during = await hydrate(storage);
    assert.deepEqual(during.bookmarks, ['base']);
    assert.equal((during.ledger ?? []).length, 400, 'the old root still hydrates completely');
  } finally {
    // A failing assertion above must not leave the writer paused: an unreleased
    // gate is a test run that never ends, which hides the red test.
    gate.release();
  }

  const saved = await saving;
  assert.equal(saved.ok, true);

  const after = await hydrate(storage);
  assert.deepEqual(after.bookmarks, ['next']);
  assert.equal((after.ledger ?? []).length, 401, 'the new root hydrates completely');
  assert.equal(Object.keys(after.memory).length, 600, 'no word was lost in either phase');
});

/* ------------------------------------------------------------------ */
/* 10. Two tabs                                                        */
/* ------------------------------------------------------------------ */

test('two tabs each save one answer and a third load contains both, once', async () => {
  resetLearningSaveBackoff();
  const storage = storageDouble();
  const base = stateWith(600, 10);
  assert.equal((await saveLearningStateToStorage(base, storage)).ok, true);

  const appendRow = (state: AppState, id: string, wordId: string, rating: 3 | 4): AppState => {
    const seq = (state.ledgerHead ?? 0) + 1;
    return {
      ...state,
      ledger: [
        ...(state.ledger ?? []),
        {
          seq,
          id,
          key: `k:${id}`,
          wordId,
          at: NOW.toISOString(),
          kind: 'answer' as const,
          rating,
          correct: true,
          source: 'review' as const,
          exercise: 'rate',
          stateBefore: 'Review' as const,
        },
      ],
      ledgerHead: seq,
    };
  };

  const tabA = appendRow(base, 'tab-a', ALL_WORDS[0].id, 3);
  const a = await saveLearningStateToStorage(tabA, storage);
  assert.equal(a.ok, true, 'tab A saved');

  // Tab B read after A committed, which is what the store subscription does.
  const seenByB = await hydrate(storage);
  const tabB = appendRow(seenByB, 'tab-b', ALL_WORDS[1].id, 4);
  const b = await saveLearningStateToStorage(tabB, storage);
  assert.equal(b.ok, true, 'tab B saved');

  const loaded = await hydrate(storage);
  const ids = (loaded.ledger ?? []).map((row) => row.id);
  assert.ok(ids.includes('tab-a') && ids.includes('tab-b'), 'both answers survived');
  assert.equal(new Set(ids).size, ids.length, 'no answer was duplicated');
  assert.equal(ids.length, 12);
});

/* ------------------------------------------------------------------ */
/* 11. The IndexedDB move and the local drain                          */
/* ------------------------------------------------------------------ */

test('a split store never puts a chunk key into the local store', async () => {
  resetLearningSaveBackoff();
  const local = storageDouble();
  const bulk = storageDouble();
  const split = splitStorage({ local, bulk, bulkName: 'indexeddb' });
  const state = stateWith(ALL_WORDS.length, 300);

  const saved = await saveLearningStateToStorage(state, split);
  assert.equal(saved.ok, true);

  const localChunks = [...local.map.keys()].filter((key) => key.startsWith(V4_PROGRESS_PREFIX));
  assert.deepEqual(localChunks, [], 'no chunk bytes were written through the local quota');
  assert.ok(
    [...bulk.map.keys()].some((key) => key.startsWith(V4_CHUNK_PREFIX) || key.startsWith(V4_PROGRESS_PREFIX)),
    'the chunk bytes went to the bulk store'
  );
  assert.deepEqual(await hydrate(split), state, 'the split store hydrates the same library');
});

test('a moved library drains thousands of stale local chunks once, and a failed check removes nothing', async () => {
  const local = storageDouble();
  const bulk = storageDouble();
  const chunks = new Map<string, string>();
  for (let index = 0; index < 3_000; index += 1) {
    chunks.set(`${V4_PROGRESS_PREFIX}g0:m:${index}`, JSON.stringify({ items: [[`w-${index}`, { due: NOW.toISOString() }]] }));
  }
  for (const [key, value] of chunks) local.map.set(key, value);
  bulk.map.set(BACKEND_MARKER_KEY, JSON.stringify({ backend: 'indexeddb', layer: 'chunks' }));

  // A failed verification must not be reported as a move: the caller removes
  // nothing on `failed`, so the local copy is still the library.
  const failed = await moveLibrary({
    from: local,
    to: bulk,
    keys: [...chunks.keys()],
    verify: async () => {
      throw new Error('verification refused');
    },
  });
  assert.equal(failed.status, 'failed');
  for (const key of chunks.keys()) assert.ok(local.map.has(key), `${key} still exists locally`);

  const moved = await moveLibrary({
    from: local,
    to: bulk,
    keys: [...chunks.keys()],
    verify: async () => undefined,
  });
  assert.equal(moved.status, 'moved');
  assert.equal(moved.status === 'moved' && moved.keys, 3_000, 'every local chunk was copied');
  for (const [key, value] of chunks) {
    assert.equal(bulk.map.get(key), value, `${key} landed in the bulk store`);
  }

  // The caller removes the local copies only after `moved`; a second pass over
  // an empty local list is a no-op, not a re-copy.
  const drained = await moveLibrary({ from: local, to: bulk, keys: [], verify: async () => undefined });
  assert.equal(drained.status, 'skipped');
  assert.equal((await bulk.getAllKeys!()).filter((key) => key.startsWith(V4_PROGRESS_PREFIX)).length, 3_000);
});
