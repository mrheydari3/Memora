/**
 * Phase 7 — the cold partition, measured against the numbers Phase 6 left.
 *
 * The questions:
 *
 *   - how much smaller is the root, how much of the 5 MiB floor is free, and how
 *     many answers of headroom is that at 80 reviews a day — at F4, the years-long
 *     worst case (6,080 words, 18,250 reviews, five years of log and practice)?
 *   - does one-pass activation fit now? If not, say so with the numbers.
 *   - what does the partition cost, and what does it actually buy?
 *   - does a store written before the partition still open, and does its next
 *     save move its collections out without changing a byte of their content?
 *   - do the guarantees hold on the new part: a quota failure leaves the old
 *     state live, a second tab reads what the first wrote, an export
 *     round-trips?
 */

import assert from 'node:assert/strict';
import test from 'node:test';
import { bootEngine } from '../../services/memory/model/bootstrap';
import { scheduleAnswer } from '../../services/memory/policy/schedule';
import {
  activateStoredEngine,
  activateStoredEngineInBatches,
} from '../../services/storage/engineActivation';
import {
  RECORD_PART_FIELDS,
  hydrateLearningState,
  saveLearningStateToStorage,
  rootToken,
} from '../../services/storage/persistence';
import type { LearningStorage } from '../../services/storage/persistence';
import { V4_ROOT_KEY, type V4ProgressDescriptorV2 } from '../../services/storage/migrate';
import { createV4Backup, restoreV4Backup } from '../../services/storage/backup';
import { ALL_WORDS } from '../../services/engines/curriculum';
import type { AppState, LedgerEvent, ReviewEvent } from '../../services/engines/types';
import { asFsrs7Card, buildFixture, type FixtureId } from './fixtures';
import { STORE_KEY_PREFIX } from '../../services/storage/storeKeys';
import { installSchedulingEngine } from '../../services/memory/model/live';

const NOW = new Date('2026-12-06T12:00:00.000Z');

// Every answer goes through the one scheduling boundary, and that boundary needs
// the shipped engine: without it an answer is refused and no store grows.
test.before(async () => {
  const boot = await bootEngine();
  assert.ok(boot.ok, 'the shipped scheduler boots for the partition tests');
  installSchedulingEngine(boot.ok ? boot.engine : null);
});
const FLOOR = 5 * 1024 * 1024;
const BATCH = 1000;

class MemoryStorage implements LearningStorage {
  readonly map = new Map<string, string>();
  failOn?: (key: string) => boolean;
  async getItem(key: string): Promise<string | null> {
    return this.map.get(key) ?? null;
  }
  async setItem(key: string, value: string): Promise<void> {
    if (this.failOn?.(key)) throw new Error(`QuotaExceededError: ${key}`);
    this.map.set(key, value);
  }
  async removeItem(key: string): Promise<void> {
    this.map.delete(key);
  }
  async getAllKeys(): Promise<string[]> {
    return [...this.map.keys()];
  }
  digest(): string {
    return JSON.stringify([...this.map.entries()].sort(([a], [b]) => a.localeCompare(b)));
  }
  bytes(): number {
    let total = 0;
    for (const [key, value] of this.map) total += key.length + value.length;
    return total;
  }
}

type StoredRoot = { learning: AppState; progress?: V4ProgressDescriptorV2 };

function storedRoot(storage: MemoryStorage): StoredRoot {
  return JSON.parse(storage.map.get(V4_ROOT_KEY)!) as StoredRoot;
}

function rootBytes(storage: MemoryStorage): number {
  return storage.map.get(V4_ROOT_KEY)!.length;
}

/**
 * A store exactly as the pre-Phase-7 writer left it: the cold collections in the
 * root's own `learning`, and no records part or records chunks anywhere. Built
 * from the current fixture by inlining the collections and dropping the part, so
 * the two stores differ in layout and in nothing else.
 */
async function prePartitionStore(id: FixtureId): Promise<{ storage: MemoryStorage; state: AppState }> {
  const spec = await buildFixture(id, NOW);
  const storage = new MemoryStorage();
  for (const [key, value] of Object.entries(spec.entries)) storage.map.set(key, value);
  const root = storedRoot(storage);
  const state = await hydrateLearningState(root as never, storage);
  const records = root.progress?.records;
  if (records) {
    for (const field of RECORD_PART_FIELDS) {
      for (const key of records[field].keys) storage.map.delete(key);
    }
    delete root.progress!.records;
  }
  root.learning = {
    ...root.learning,
    lessons: state.lessons,
    practice: state.practice,
    studyLog: state.studyLog,
    bookmarks: state.bookmarks,
    ...(state.streakSkips ? { streakSkips: state.streakSkips } : {}),
  };
  storage.map.set(V4_ROOT_KEY, JSON.stringify(root));
  const check = await hydrateLearningState(storedRoot(storage) as never, storage);
  assert.deepEqual(check, state, 'the pre-partition store holds the same state');
  return { storage, state };
}

/** One answer through the real scheduler, written by the real save. */
async function answer(
  storage: MemoryStorage,
  state: AppState,
  index: number
): Promise<{ state: AppState; written: number; rootPayload: number }> {
  const word = ALL_WORDS[index % ALL_WORDS.length];
  const stored = state.memory[word.id];
  // The store has already been converted by the save above, so the card it hands
  // the scheduler carries FSRS-7 state.
  const memory = stored ? asFsrs7Card(stored) : undefined;
  const next = scheduleAnswer({ wordId: word.id, record: memory, rating: 3, now: NOW });
  assert.equal(next.ok, true, next.ok ? '' : `answer refused: ${next.reason}`);
  if (!next.ok) throw new Error('answer did not schedule');
  const review: ReviewEvent = {
    id: `phase7-${index}`,
    wordId: word.id,
    at: new Date(NOW.getTime() + index * 60_000).toISOString(),
    rating: 3,
    correct: true,
    source: 'review',
  };
  // The answer's ledger row is what actually grows a store per answer, so it is
  // part of the measurement; leaving it out would flatter the headroom figure.
  const ledgerRow: LedgerEvent = {
    seq: (state.ledger?.at(-1)?.seq ?? 0) + 1,
    id: review.id,
    key: `phase7:${word.id}:${index}`,
    wordId: word.id,
    at: review.at,
    kind: 'answer',
    source: 'review',
    rating: 3,
    correct: true,
    exercise: 'rate',
  };
  const answered: AppState = {
    ...state,
    memory: { ...state.memory, [word.id]: next.record },
    ledger: [...(state.ledger ?? []), { ...ledgerRow, seq: (state.ledgerHead ?? 0) + 1 }],
    ledgerHead: (state.ledgerHead ?? 0) + 1,
    ...(state.ledger ? { ledger: [...state.ledger, ledgerRow] } : {}),
  };
  const saved = await saveLearningStateToStorage(
    answered,
    storage,
    rootToken(storedRoot(storage) as never)
  );
  assert.equal(saved.ok, true, JSON.stringify(saved).slice(0, 300));
  if (!saved.ok) throw new Error('answer did not save');
  return {
    state: answered,
    written: saved.payloadBytes + (saved.chunkBytes ?? 0),
    rootPayload: saved.payloadBytes,
  };
}

test('F4: root, free bytes and headroom, before and after the partition', async (t) => {
  const legacy = await prePartitionStore('F4');
  const rootBefore = rootBytes(legacy.storage);
  const usedBefore = legacy.storage.bytes();
  const freeBefore = FLOOR - usedBefore;

  // The first save on an old store is the conversion; there is no separate
  // migration step and no second copy of the history.
  const converted = await saveLearningStateToStorage(
    legacy.state,
    legacy.storage,
    rootToken(storedRoot(legacy.storage) as never)
  );
  assert.equal(converted.ok, true);
  const rootAfter = rootBytes(legacy.storage);
  const usedAfter = legacy.storage.bytes();
  const freeAfter = FLOOR - usedAfter;

  const hydrated = await hydrateLearningState(storedRoot(legacy.storage) as never, legacy.storage);
  assert.deepEqual(hydrated, legacy.state, 'the conversion changes no value');

  // Answer writes: the root payload is what a save must serialise every time.
  let state = legacy.state;
  let writtenBefore = 0;
  let rootsBefore = 0;
  for (let index = 0; index < 5; index += 1) {
    const result = await answer(legacy.storage, state, index);
    state = result.state;
    writtenBefore += result.written;
    rootsBefore += result.rootPayload;
  }

  t.diagnostic(
    `F4 root ${rootBefore} B → ${rootAfter} B (${((rootAfter / rootBefore) * 100).toFixed(1)}%); ` +
      `store ${usedBefore} → ${usedAfter} B (${usedAfter - usedBefore >= 0 ? '+' : ''}${usedAfter - usedBefore}); ` +
      `free ${freeBefore} → ${freeAfter} B; ` +
      `first conversion wrote ${converted.payloadBytes} B of root and ${converted.chunkBytes} B of chunks`
  );
  t.diagnostic(
    `F4 answer writes: root payload ${(rootsBefore / 5).toFixed(0)} B → ${(rootBytes(legacy.storage) / 1).toFixed(0)} B root on disk; ` +
      `total written per answer ${(writtenBefore / 5).toFixed(0)} B before conversion`
  );

  assert.ok(rootAfter < 64 * 1024, `the root is bounded, got ${rootAfter} B`);
  assert.ok(rootAfter * 10 < rootBefore, 'the root loses an order of magnitude at least');
  // The honest cost: the collections still live in the store, plus chunk
  // framing. A partition does not make history disappear.
  assert.ok(usedAfter >= usedBefore, 'no bytes are lost or invented by the conversion');
  assert.ok(usedAfter - usedBefore < 16 * 1024, `framing costs a few KB, got ${usedAfter - usedBefore} B`);
});

test('F4: per-answer growth, headroom at 80 reviews a day, and the write cost', async (t) => {
  const legacy = await prePartitionStore('F4');
  const freeBefore = FLOOR - legacy.storage.bytes();
  // What every save had to serialise before the partition: the root, with the
  // collections inlined. Measured, not inferred.
  const legacyRootPayload = rootBytes(legacy.storage);

  const partitioned = await prePartitionStore('F4');
  const converted = await saveLearningStateToStorage(
    partitioned.state,
    partitioned.storage,
    rootToken(storedRoot(partitioned.storage) as never)
  );
  assert.equal(converted.ok, true);
  const freeAfter = FLOOR - partitioned.storage.bytes();
  const baseline = partitioned.storage.bytes();

  let next = partitioned.state;
  let written = 0;
  for (let index = 0; index < 10; index += 1) {
    const result = await answer(partitioned.storage, next, index);
    next = result.state;
    written += result.written;
  }
  const perAnswer = (partitioned.storage.bytes() - baseline) / 10;
  const writtenAfter = written / 10;

  const answersBefore = Math.floor(freeBefore / perAnswer);
  const answersAfter = Math.floor(freeAfter / perAnswer);
  t.diagnostic(
    `F4 growth: ${perAnswer.toFixed(0)} B/answer net; headroom ${answersBefore} answers ` +
      `(${(answersBefore / 80).toFixed(1)} days at 80/day) → ${answersAfter} answers ` +
      `(${(answersAfter / 80).toFixed(1)} days); free ${freeBefore} → ${freeAfter} B`
  );
  t.diagnostic(
    `F4 write cost per answer: root payload ${legacyRootPayload} B → ${rootBytes(partitioned.storage)} B ` +
      `(${(legacyRootPayload / rootBytes(partitioned.storage)).toFixed(1)}×), plus the ` +
      `${(writtenAfter - rootBytes(partitioned.storage)).toFixed(0)} B of chunks an answer touches; ` +
      `the partition moves writes, not bytes`
  );

  // The shape the plan measures: a store that already has a ledger (Phase 3's
  // ≈576 B per answer). The ledger row, not the root, is what grows per answer.
  const ledgered = await prePartitionStore('F4');
  const seeded: AppState = { ...ledgered.state, ledger: [] };
  await saveLearningStateToStorage(seeded, ledgered.storage, rootToken(storedRoot(ledgered.storage) as never));
  const ledgerBaseline = ledgered.storage.bytes();
  let ledgerState = seeded;
  for (let index = 0; index < 10; index += 1) {
    ledgerState = (await answer(ledgered.storage, ledgerState, index)).state;
  }
  const ledgerPerAnswer = (ledgered.storage.bytes() - ledgerBaseline) / 10;
  t.diagnostic(
    `F4 with a ledger: ${ledgerPerAnswer.toFixed(0)} B/answer → ${Math.floor(
      freeAfter / ledgerPerAnswer
    )} answers of headroom (${(Math.floor(freeAfter / ledgerPerAnswer) / 80).toFixed(1)} days at 80/day) ` +
      `— the ledger row is the growth, and the partition does not change it`
  );
  assert.ok(ledgerPerAnswer > 100, 'a ledger row costs real bytes');

  assert.ok(perAnswer > 0 && perAnswer < 20_000, `a per-answer write stays small, got ${perAnswer} B`);
  assert.ok(
    rootBytes(partitioned.storage) * 20 < legacyRootPayload,
    'an answer no longer serialises the cold collections'
  );
  // The floor still holds with room to answer: 206,704 B free after the ten
  // answers, 1,880 answers of headroom (23.5 days at 80 a day). The ledger row
  // replaced the review row and costs 114 B against 110 B, which is why this is
  // three weeks rather than a month.
  assert.ok(freeAfter > 0, `the store is ${-freeAfter} B over the floor`);
  assert.ok(
    answersAfter >= 1_800,
    `three weeks of headroom at 80 reviews a day, got ${answersAfter} answers (${(
      answersAfter / 80
    ).toFixed(1)} days)`
  );
});

test('F4: one-pass activation still does not fit, and batching is what the partition buys', async (t) => {
  const { storage, state } = await prePartitionStore('F4');
  const converted = await saveLearningStateToStorage(
    state,
    storage,
    rootToken(storedRoot(storage) as never)
  );
  assert.equal(converted.ok, true);

  const boot = await bootEngine();
  assert.equal(boot.ok, true);
  if (!boot.ok) return;

  const onePass = await activateStoredEngine({
    storage,
    engine: boot.engine,
    budgetBytes: FLOOR,
    now: NOW,
  });
  assert.equal(onePass.status, 'insufficient-capacity');
  if (onePass.status !== 'insufficient-capacity') return;

  const batched = await activateStoredEngineInBatches({
    storage,
    engine: boot.engine,
    budgetBytes: FLOOR,
    now: NOW,
    wordsPerBatch: BATCH,
    minWordsPerBatch: 50,
  });
  // The real cost of the largest batch, not its change in stored bytes: a batch
  // that makes the store smaller has a negative delta, and a negative "cost"
  // would hide a batch that asked for more room than there was.
  const batchPeak =
    batched.status === 'activated'
      ? Math.max(...batched.progress.map((entry) => entry.written))
      : 0;

  t.diagnostic(
    `F4 one pass: needs ${onePass.requiredBytes} B, has ${onePass.freeBytes} B ` +
      `(short by ${onePass.requiredBytes - onePass.freeBytes} B), root ${rootBytes(storage)} B`
  );
  t.diagnostic(
    batched.status === 'activated'
      ? `F4 batched: ${batched.batches} batches, ${batched.wordsMigrated} words, ` +
          `largest batch ${batchPeak} B, total +${batched.bytes} B, ${batched.ms} ms`
      : `F4 batched: ${batched.status}`
  );

  // The measurement, not a wish: one pass still does not fit, and the batches
  // are what gets the library across. Each batch is planned from the bytes the
  // one before it really wrote, so each one fits, the pass ends with every word
  // switched, and no batch reports a negative cost.
  assert.ok(onePass.requiredBytes > onePass.freeBytes);
  if (batched.status === 'activated') {
    assert.ok(batchPeak < onePass.freeBytes, `every batch fits the floor: ${batchPeak} B`);
    assert.ok(
      batched.progress.every((entry) => entry.written >= 0),
      'no batch reports a negative cost'
    );
    assert.equal(batched.wordsMigrated, batched.wordsTotal, 'the pass ends with every word switched');
    return;
  }
  assert.equal(batched.status, 'not-enough-room');
  if (batched.status !== 'not-enough-room') return;
  t.diagnostic(
    `F4 batched stopped after ${batched.batch} batches: ${batched.wordsDone}/${batched.wordsTotal} words ` +
      `switched, next ${batched.smallestBatchWords}-word batch needs ${batched.requiredBytes} B, ` +
      `${batched.freeBytes} B free`
  );
  assert.ok(batched.wordsDone > 0, 'batching now gets past the first batch');
  assert.ok(batched.requiredBytes > batched.freeBytes, 'the refusal is a real shortage');
  assert.ok(batched.message.includes('Nothing was changed'), 'the message says what was kept');
});

test('a store written before the partition opens, and converts on its first save', async (t) => {
  const { storage, state } = await prePartitionStore('F4');
  const root = storedRoot(storage);
  assert.equal(root.progress?.records, undefined, 'the fixture inlines the collections');
  assert.deepEqual(root.learning.studyLog, state.studyLog);

  const saved = await saveLearningStateToStorage(state, storage, rootToken(root as never));
  assert.equal(saved.ok, true);
  assert.ok(storedRoot(storage).progress?.records, 'the next save writes the records part');
  assert.deepEqual(await hydrateLearningState(storedRoot(storage) as never, storage), state);

  // The root's own copy is a shell now: it must not be able to win.
  const shell = storedRoot(storage).learning;
  t.diagnostic(
    `root shell after conversion: study log ${shell.studyLog.length} rows, practice ${shell.practice.length}, ` +
      `lessons ${Object.keys(shell.lessons).length}`
  );
  assert.deepEqual(shell.studyLog, []);
  assert.deepEqual(shell.practice, []);
  assert.deepEqual(shell.lessons, {});
});

test('a quota failure before the swap leaves the old state live', async () => {
  const { storage, state } = await prePartitionStore('F4');
  for (const key of RECORD_PART_FIELDS) void key;
  const converted = await saveLearningStateToStorage(
    state,
    storage,
    rootToken(storedRoot(storage) as never)
  );
  assert.equal(converted.ok, true);

  const before = storage.map.get(V4_ROOT_KEY)!;
  const studyLog = [
    ...state.studyLog,
    { at: NOW.toISOString(), kind: 'review' as const, ms: 60_000, items: 1 },
  ];
  // Fail the root swap: every chunk lands, nothing is committed.
  storage.failOn = (key) => key === `${STORE_KEY_PREFIX}:root:tmp`;
  const failed = await saveLearningStateToStorage(
    { ...state, studyLog },
    storage,
    rootToken(storedRoot(storage) as never)
  );
  assert.equal(failed.ok, false);
  storage.failOn = undefined;

  assert.equal(storage.map.get(V4_ROOT_KEY), before, 'the live root did not move');
  const live = await hydrateLearningState(storedRoot(storage) as never, storage);
  assert.deepEqual(live.studyLog, state.studyLog, 'the learner still sees the old log');

  // And the next save, with room again, commits the new log.
  const retried = await saveLearningStateToStorage(
    { ...state, studyLog },
    storage,
    rootToken(storedRoot(storage) as never)
  );
  assert.equal(retried.ok, true);
  assert.deepEqual(
    (await hydrateLearningState(storedRoot(storage) as never, storage)).studyLog,
    studyLog
  );
});

test('a second tab reads what the first wrote, and its own save keeps both', async () => {
  const { storage, state } = await prePartitionStore('F4');
  const converted = await saveLearningStateToStorage(
    state,
    storage,
    rootToken(storedRoot(storage) as never)
  );
  assert.equal(converted.ok, true);

  const tabA: AppState = { ...state, bookmarks: [...state.bookmarks, ALL_WORDS[0].id] };
  const savedA = await saveLearningStateToStorage(
    tabA,
    storage,
    rootToken(storedRoot(storage) as never)
  );
  assert.equal(savedA.ok, true);

  // Tab B opened before A saved; it hydrates the committed root.
  const tabB = await hydrateLearningState(storedRoot(storage) as never, storage);
  assert.deepEqual(tabB.bookmarks, tabA.bookmarks);

  const answerSeq = (tabB.ledgerHead ?? 0) + 1;
  const savedB = await saveLearningStateToStorage(
    {
      ...tabB,
      ledger: [
        ...(tabB.ledger ?? []),
        {
          seq: answerSeq,
          id: 'phase7-answer',
          key: 'phase7:answer',
          wordId: ALL_WORDS[1].id,
          at: NOW.toISOString(),
          kind: 'answer',
          source: 'review',
          rating: 3,
          correct: true,
          exercise: 'rate',
          stateBefore: 'Review',
        },
      ],
      ledgerHead: answerSeq,
    },
    storage,
    rootToken(storedRoot(storage) as never)
  );
  assert.equal(savedB.ok, true);
  const final = await hydrateLearningState(storedRoot(storage) as never, storage);
  assert.deepEqual(final.bookmarks, tabA.bookmarks, 'A’s bookmark survived B’s save');
  assert.equal((final.ledger ?? []).length, (tabB.ledger ?? []).length + 1, 'and B’s answer landed');
});

test('an export carries the cold collections, and a restore puts them back', async () => {
  const { storage, state } = await prePartitionStore('F4');
  const converted = await saveLearningStateToStorage(
    state,
    storage,
    rootToken(storedRoot(storage) as never)
  );
  assert.equal(converted.ok, true);

  const backup = await createV4Backup({ storage, now: NOW });
  const restoredStorage = new MemoryStorage();
  const restored = await restoreV4Backup(JSON.stringify(backup), {
    storage: restoredStorage,
    now: NOW,
  });
  assert.equal(restored.status, 'restored', JSON.stringify(restored).slice(0, 300));

  const back = await hydrateLearningState(storedRoot(restoredStorage) as never, restoredStorage);
  for (const field of RECORD_PART_FIELDS) {
    assert.deepEqual(back[field], state[field], `${field} round-tripped`);
  }
});
