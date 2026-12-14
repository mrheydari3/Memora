/**
 * Batch 9 — an answer saves at any history size.
 *
 * The state here is the size the batch exists for: the full 6,080-word
 * curriculum with five years of reviews (18,250 events), which batch 7 measured
 * at 4,435,031 bytes across 244 chunk keys. Every test drives the real save
 * path; the storage double records the bytes each `setItem` actually wrote, so
 * "one answer writes a few kilobytes" is a measurement, not a claim.
 */

import test from 'node:test';
import assert from 'node:assert/strict';

import { ALL_WORDS } from '../engines/curriculum';
import type { AppState, ReviewEvent } from '../engines/types';
import {
  V4_PROGRESS_PREFIX,
  hydrateLearningState,
  resetLearningSaveBackoff,
  saveLearningStateToStorage,
} from './persistence';
import { V4_CHUNK_PREFIX, V4_ROOT_KEY, type StorageV4 } from './migrate';
import { takeRecoverySnapshot } from './recovery';
import { migrateProgressLayout } from './chunkLayout';
import {
  createInterleavingStorage,
  quotaError,
  type InterleavingStorage,
} from './testSupport/interleaving';
import { STORE_KEY_PREFIX } from '../../services/storage/storeKeys';
import { rootFor, seedChunkedRoot, stateWith } from './testSupport/fixtures';

const WORDS = ALL_WORDS.length;
const REVIEWS = 18_250;

/** Bytes of value actually written through `setItem`, ignoring removals. */
function bytesWritten(storage: InterleavingStorage, from = 0): number {
  return storage.ops
    .slice(from)
    .filter((op) => op.op === 'set')
    .reduce((sum, op) => sum + (op.value?.length ?? 0), 0);
}

function chunkKeysWitten(storage: InterleavingStorage, from = 0): string[] {
  return storage.ops
    .slice(from)
    .filter((op) => op.op === 'set' && op.key.startsWith(V4_CHUNK_PREFIX))
    .map((op) => op.key);
}

/** One answer, as the ledger row the save now carries. */
function reviewed(state: AppState, wordIndex: number, reviewIndex: number): AppState {
  const word = ALL_WORDS[wordIndex];
  const due = new Date('2026-12-06T09:00:00.000Z').toISOString();
  const seq = (state.ledgerHead ?? 0) + 1;
  return {
    ...state,
    memory: {
      ...state.memory,
      [word.id]: {
        ...state.memory[word.id],
        dueAt: due,
        lastReviewAt: due,
        reps: state.memory[word.id].reps + 1,
        legacy: { ...state.memory[word.id].legacy, lastRating: 3 },
      },
    },
    ledger: [
      ...(state.ledger ?? []),
      {
        seq,
        id: `answer-${reviewIndex}`,
        key: `k-answer-${reviewIndex}`,
        wordId: word.id,
        at: due,
        kind: 'answer',
        rating: 3,
        correct: true,
        source: 'review',
        exercise: 'rate',
        stateBefore: 'Review',
      },
    ],
    ledgerHead: seq,
  };
}

/** The review rows a batch 7 root has on disk, for the adoption premises. */
function legacyRows(count: number): ReviewEvent[] {
  return Array.from({ length: count }, (_, index) => ({
    id: `legacy-${index}`,
    wordId: ALL_WORDS[index % ALL_WORDS.length].id,
    at: new Date(Date.parse('2026-12-05T12:00:00.000Z') - index * 60_000).toISOString(),
    rating: 3 as const,
    correct: true,
    source: 'review' as const,
  }));
}

/** The full-curriculum install this batch is measured on, saved once. */
async function seedFullHistory(): Promise<{ storage: InterleavingStorage; state: AppState }> {
  resetLearningSaveBackoff();
  const storage = createInterleavingStorage();
  // One history: the answers are the ledger, the one part a save writes.
  const state = stateWith(WORDS, REVIEWS);
  const first = await saveLearningStateToStorage(state, storage);
  assert.equal(first.ok, true);
  if (!first.ok) throw new Error('the seed save failed');
  return { storage, state };
}

test('an answer at 6,080 words and 18,250 reviews persists and survives a reload', async () => {
  const { storage, state } = await seedFullHistory();
  const root = JSON.parse(storage.map.get(V4_ROOT_KEY) ?? '{}') as StorageV4;
  assert.equal(root.progress?.version, 2);
  assert.equal(root.progress?.version === 2 ? root.progress.ledger?.count : undefined, REVIEWS);

  const before = storage.ops.length;
  const answer = reviewed(state, 3, REVIEWS);
  const result = await saveLearningStateToStorage(answer, storage, root.revision);
  assert.equal(result.ok, true);
  if (!result.ok) return;

  const written = bytesWritten(storage, before);
  const chunks = chunkKeysWitten(storage, before);
  assert.equal(result.mode, 'chunked');
  assert.equal(chunks.length, 2, `one answer must write two chunks, wrote ${chunks.length}`);
  // 8,821,048 bytes before this batch (the whole generation twice); the two
  // chunks plus the descriptor-bearing root twice is ~61 KB, and the test pins
  // it well under 100 KB so a regression to "rewrite the history" fails here.
  assert.ok(
    written < 100_000,
    `one answer wrote ${written} bytes; a 4.4 MB history must not be rewritten`
  );

  // Reload: the stored root must hydrate to the answered history.
  const reloaded = JSON.parse(storage.map.get(V4_ROOT_KEY) ?? '{}') as StorageV4;
  const hydrated = await hydrateLearningState(reloaded, storage);
  assert.equal((hydrated.ledger ?? []).length, REVIEWS + 1);
  assert.equal((hydrated.ledger ?? [])[REVIEWS].id, `answer-${REVIEWS}`);
  assert.equal(hydrated.memory[ALL_WORDS[3].id].reps, state.memory[ALL_WORDS[3].id].reps + 1);
  assert.equal(Object.keys(hydrated.memory).length, WORDS);

  // The superseded chunks are collected: the store holds no orphan generation.
  const chunkKeys = [...storage.map.keys()].filter(
    (key) => key.startsWith(V4_CHUNK_PREFIX) || key.startsWith(V4_PROGRESS_PREFIX)
  );
  const named = new Set([
    ...(reloaded.progress?.version === 2 ? reloaded.progress.memory.keys : []),
    ...(reloaded.progress?.version === 2 ? (reloaded.progress.reviews?.keys ?? []) : []),
    ...(reloaded.progress?.version === 2 ? (reloaded.progress.ledger?.keys ?? []) : []),
  ]);
  assert.deepEqual(
    chunkKeys.filter((key) => !named.has(key)),
    [],
    'a committed save must not leave unreferenced chunks behind'
  );
});

/** A storage double that refuses writes past a whole-area cap, like a browser. */
function cappedStorage(limit: number): InterleavingStorage {
  const storage = createInterleavingStorage();
  const totalAfter = (key: string, value: string) => {
    let total = key.length + value.length;
    for (const [entryKey, entryValue] of storage.map) {
      if (entryKey === key) continue;
      total += entryKey.length + entryValue.length;
    }
    return total;
  };
  const setItem = storage.setItem;
  storage.setItem = async (key, value) => {
    if (totalAfter(key, value) > limit) throw quotaError(limit);
    await setItem(key, value);
  };
  return storage;
}

test('an answer is savable inside a 5 MiB browser area at 4.4 MB of history', async () => {
  resetLearningSaveBackoff();
  // 5 MiB is iOS Safari's localStorage area; the history this batch is measured
  // on is 4,033,739 bytes of records. Batch 7 could not commit an answer here at
  // all: it needed a second 4 MB generation and the quota refused it.
  const storage = cappedStorage(5 * 1024 * 1024);
  const state = stateWith(WORDS, REVIEWS);
  const seeded = await saveLearningStateToStorage(state, storage);
  assert.equal(seeded.ok, true);
  if (!seeded.ok) return;

  const root = JSON.parse(storage.map.get(V4_ROOT_KEY) ?? '{}') as StorageV4;
  const answer = await saveLearningStateToStorage(reviewed(state, 9, REVIEWS), storage, root.revision);
  assert.equal(answer.ok, true, answer.ok ? '' : `${answer.error.stage}: ${answer.error.message}`);
  if (!answer.ok) return;

  const reloaded = JSON.parse(storage.map.get(V4_ROOT_KEY) ?? '{}') as StorageV4;
  const hydrated = await hydrateLearningState(reloaded, storage);
  assert.equal((hydrated.ledger ?? []).length, REVIEWS + 1, 'the answer survived the quota that used to refuse it');
});

test('a second tab answering at the same revision loses cleanly and is merged, not dropped', async () => {
  const { storage, state } = await seedFullHistory();
  const root = JSON.parse(storage.map.get(V4_ROOT_KEY) ?? '{}') as StorageV4;

  const tabA = reviewed(state, 10, REVIEWS);
  const tabB = reviewed(state, 11, REVIEWS);

  const [a, b] = await Promise.all([
    saveLearningStateToStorage(tabA, storage, root.revision),
    saveLearningStateToStorage(tabB, storage, root.revision),
  ]);
  assert.equal(a.ok, true, 'the first tab commits');
  assert.equal(b.ok, false, 'the second tab must not overwrite the first');
  if (b.ok) return;
  assert.equal(b.conflict, true);

  // What the store does with a conflict: read the winner, merge, save again.
  const winner = JSON.parse(storage.map.get(V4_ROOT_KEY) ?? '{}') as StorageV4;
  const merged = await saveLearningStateToStorage(tabA, storage, winner.revision);
  assert.equal(merged.ok, true);
  const reloaded = JSON.parse(storage.map.get(V4_ROOT_KEY) ?? '{}') as StorageV4;
  const hydrated = await hydrateLearningState(reloaded, storage);
  const ids = new Set((hydrated.ledger ?? []).map((row) => row.id));
  assert.equal(ids.has(`answer-${REVIEWS}`), true, 'the first tab kept its answer');
});

test('an interrupted write mid-chunk leaves the committed root readable and loses no review', async () => {
  const { storage, state } = await seedFullHistory();
  const root = JSON.parse(storage.map.get(V4_ROOT_KEY) ?? '{}') as StorageV4;
  const rootRaw = storage.map.get(V4_ROOT_KEY);

  let chunksSeen = 0;
  storage.addIntercept({
    label: 'die-on-second-chunk',
    op: 'set',
    match: (key) => key.startsWith(V4_CHUNK_PREFIX),
    times: 99,
    run: () => {
      chunksSeen += 1;
      // The first chunk lands; the second is where the tab dies.
      if (chunksSeen % 2 === 0) throw quotaError();
    },
  });

  const result = await saveLearningStateToStorage(reviewed(state, 5, REVIEWS), storage, root.revision);
  assert.equal(result.ok, false);
  if (result.ok) return;
  assert.equal(result.error.quotaExceeded, true);

  assert.equal(storage.map.get(V4_ROOT_KEY), rootRaw, 'the committed root is untouched');
  const hydrated = await hydrateLearningState(root, storage);
  assert.equal((hydrated.ledger ?? []).length, REVIEWS);
  assert.equal([...storage.map.keys()].some((key) => key.startsWith(`${STORE_KEY_PREFIX}:lease:`)), false);
});

test('quota failing on the last chunk fails loudly and keeps the old history', async () => {
  const { storage, state } = await seedFullHistory();
  const root = JSON.parse(storage.map.get(V4_ROOT_KEY) ?? '{}') as StorageV4;

  // Two chunks are planned per attempt: let the first land, fail the second, on
  // every attempt, so the retry cannot quietly succeed.
  let chunkWrites = 0;
  storage.addIntercept({
    label: 'quota-on-last-chunk',
    op: 'set',
    match: (key) => key.startsWith(V4_CHUNK_PREFIX),
    times: 99,
    run: () => {
      chunkWrites += 1;
      if (chunkWrites % 2 === 0) throw quotaError();
    },
  });

  const result = await saveLearningStateToStorage(reviewed(state, 7, REVIEWS), storage, root.revision);
  assert.equal(result.ok, false);
  if (result.ok) return;
  assert.match(result.error.stage, /write-(memory|review|ledger)-chunk/);

  const hydrated = await hydrateLearningState(root, storage);
  assert.equal((hydrated.ledger ?? []).length, REVIEWS, 'no answer is silently dropped');
  const reloaded = JSON.parse(storage.map.get(V4_ROOT_KEY) ?? '{}') as StorageV4;
  assert.equal(reloaded.revision, root.revision);
});

test('a recovery snapshot pinned while chunks are rewritten still hydrates', async () => {
  const state = stateWith(300, 260);
  const storage = createInterleavingStorage();
  const legacy = legacyRows(260);
  // A batch 7 root: its history is the review part and it predates the ledger,
  // so the stored state carries none of it.
  const seeded = seedChunkedRoot(storage, { ...state, ledger: undefined, ledgerHead: 0 }, {
    revision: 4,
    generation: 'pinned',
    legacyReviews: legacy,
  });
  assert.equal(seeded.progress?.version, 1);

  const info = await takeRecoverySnapshot(storage, seeded);
  assert.equal((info.reviews ?? []), 260);

  const answer = reviewed(state, 12, 260);
  const result = await saveLearningStateToStorage(answer, storage, 4);
  assert.equal(result.ok, true, 'the save runs with a snapshot pinned');

  // The save rewrote two chunks and collected the legacy generation, but the
  // snapshot's chunks must survive: it still has to hydrate to 260 reviews.
  const snapshotRaw = storage.map.get(`${STORE_KEY_PREFIX}:snapshot:root`);
  assert.ok(snapshotRaw, 'the snapshot is still stored');
  const snapshotRoot = (JSON.parse(snapshotRaw) as { root: StorageV4 }).root;
  const recovered = await hydrateLearningState(snapshotRoot, storage);
  assert.equal((recovered.ledger ?? []).length, 260);
  assert.deepEqual(
    (recovered.ledger ?? []).map((review) => review.id).sort(),
    legacy.map((review) => review.id).sort()
  );
});

test('a migrated generation root keeps every review and writes no chunk data', async () => {
  const state = stateWith(1_200, 900);
  const storage = createInterleavingStorage();
  const legacy = legacyRows(900);
  // A batch 7 root predates the ledger: its history is the review part alone.
  const seeded = seedChunkedRoot(storage, { ...state, ledger: undefined, ledgerHead: 0 }, {
    revision: 7,
    generation: 'legacy',
    legacyReviews: legacy,
  });
  const chunkKeysBefore = [...storage.map.keys()].filter((key) =>
    key.startsWith(V4_PROGRESS_PREFIX)
  );
  const before = storage.ops.length;

  // No state is passed: the migration reads the root, which is what it does in
  // the app, so the batch 7 review part is part of what it adopts.
  const migrated = await migrateProgressLayout(storage, seeded);
  assert.equal(migrated.migrated, true, migrated.reason ?? 'the migration was declined');
  assert.equal(migrated.root.progress?.version, 2);
  assert.equal(migrated.root.revision, 8, 'the migration is a commit');

  // The memory chunks are adopted, and the history is written once: a batch 7
  // root has no ledger part, so its review rows become ledger chunks here.
  // Nothing else is written: no memory chunk, no shell copy.
  const written = chunkKeysWitten(storage, before);
  const ledgerKeys = new Set(migrated.root.progress?.ledger?.keys ?? []);
  assert.ok(ledgerKeys.size > 0, 'the migration writes the ledger part');
  assert.deepEqual(
    written.filter((key) => !ledgerKeys.has(key)),
    [],
    'the migration writes no chunk outside the ledger part'
  );
  assert.deepEqual(
    written.length,
    ledgerKeys.size,
    'every chunk it writes is a ledger chunk'
  );

  const hydrated = await hydrateLearningState(migrated.root, storage);
  assert.equal((hydrated.ledger ?? []).length, 900);
  assert.equal(Object.keys(hydrated.memory).length, 1_200);
  assert.deepEqual(
    (hydrated.ledger ?? []).map((review) => review.id).sort(),
    legacy.map((review) => review.id).sort()
  );

  // The migrated root names its chunks; the generation it replaced is gone.
  const live = new Set(
    migrated.root.progress?.version === 2
      ? [
          ...migrated.root.progress.memory.keys,
          ...(migrated.root.progress.reviews?.keys ?? []),
          ...(migrated.root.progress.ledger?.keys ?? []),
        ]
      : []
  );
  const leftovers = [...storage.map.keys()].filter(
    (key) => key.startsWith(V4_PROGRESS_PREFIX) && !live.has(key)
  );
  assert.deepEqual(leftovers, []);
  assert.ok(chunkKeysBefore.length > 0);
});

test('a migrated monolith root keeps every review and becomes chunked', async () => {
  const state = stateWith(1_500, 4_000);
  const monolith = rootFor(state, 3);
  const raw = JSON.stringify(monolith);
  assert.ok(raw.length > 300_000, 'the fixture is a real monolith');
  const storage = createInterleavingStorage({ [V4_ROOT_KEY]: raw });

  const before = storage.ops.length;
  const migrated = await migrateProgressLayout(storage, monolith, { state });
  assert.equal(migrated.migrated, false, 'a monolith is migrated by its first save, not here');
  assert.equal(storage.map.get(V4_ROOT_KEY), raw);

  // The first save after the upgrade is the one that moves it into chunks.
  const result = await saveLearningStateToStorage(state, storage, 3);
  assert.equal(result.ok, true);
  if (!result.ok) return;
  assert.equal(result.mode, 'chunked');
  assert.ok(bytesWritten(storage, before) > 300_000, 'the first chunked write carries the history');

  const reloaded = JSON.parse(storage.map.get(V4_ROOT_KEY) ?? '{}') as StorageV4;
  const hydrated = await hydrateLearningState(reloaded, storage);
  assert.equal((hydrated.ledger ?? []).length, 4_000);
  assert.deepEqual(
    (hydrated.ledger ?? []).map((row) => row.id).sort(),
    (state.ledger ?? []).map((row) => row.id).sort()
  );

  // And the answer after that is incremental again.
  const after = storage.ops.length;
  const answered = await saveLearningStateToStorage(
    reviewed(hydrated, 20, 4_000),
    storage,
    reloaded.revision
  );
  assert.equal(answered.ok, true);
  // One answer rewrites two chunks — the word's chunk and the review's — and
  // nothing else. Measured after WP-05's record shrink: 45,686 bytes for these
  // two chunks, against 300,000+ for a full write. The bound stays at 60 KB
  // because 40 KB was measured and does not hold: an answer really does rewrite
  // more than 40 KB of chunk, and that is the size of a chunk, not a regression.
  assert.ok(
    bytesWritten(storage, after) < 60_000,
    `one answer rewrites two chunks, not the history (wrote ${bytesWritten(storage, after)} bytes)`
  );
});

test('D-4.1 still holds: one answer serialises the root once, not twice', async () => {
  const { storage, state } = await seedFullHistory();
  const root = JSON.parse(storage.map.get(V4_ROOT_KEY) ?? '{}') as StorageV4;

  const realStringify = JSON.stringify;
  let rootSerialisations = 0;
  JSON.stringify = ((value: unknown, ...rest: unknown[]) => {
    // The root is the value that carries `progress`; D-4.1 is that a save
    // builds and serialises it once and reuses that string for temp and root.
    if (value !== null && typeof value === 'object' && 'progress' in (value as object)) {
      rootSerialisations += 1;
    }
    return (realStringify as (input: unknown, ...args: unknown[]) => string)(value, ...rest);
  }) as typeof JSON.stringify;
  let result;
  try {
    result = await saveLearningStateToStorage(reviewed(state, 2, REVIEWS), storage, root.revision);
  } finally {
    JSON.stringify = realStringify;
  }
  assert.equal(result.ok, true);
  assert.equal(rootSerialisations, 1, `the save serialised the root ${rootSerialisations} times`);
});
