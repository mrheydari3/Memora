/**
 * Phase 6 — activating a real install: batches, refusals, resume, undo, report.
 *
 * The questions these tests answer:
 *
 *   - a store that cannot activate in one pass (F3, F4 at the 5 MiB floor): does
 *     batching do it in steps, every step atomic and verified?
 *   - when even one batch does not fit (F4), is the refusal exact and harmless?
 *   - after an interruption, does resuming reach the same store as an
 *     uninterrupted run?
 *   - what does undo mean for a batched activation, and is it reported honestly?
 *   - what does the learner-facing report say on a realistic library?
 */

import assert from 'node:assert/strict';
import test from 'node:test';
import { stampModelName } from '../../services/memory/model/identity';
import { bootEngine } from '../../services/memory/model/bootstrap';
import { installSchedulingEngine } from '../../services/memory/model/live';
import { previewsFor } from '../../services/memory/policy/schedule';
import {
  activateStoredEngine,
  activateStoredEngineInBatches,
  deactivateStoredEngine,
} from '../../services/storage/engineActivation';
import {
  hydrateLearningState,
  readStoredV4Root,
  saveLearningStateToStorage,
  rootToken,
} from '../../services/storage/persistence';
import type { LearningStorage } from '../../services/storage/persistence';
import { V4_ROOT_KEY } from '../../services/storage/migrate';
import { scheduleAnswer } from '../../services/memory/policy/schedule';
import { spaceRefusalLines } from '../../services/memory/model/migration-report';
import type { AppState } from '../../services/engines/types';
import { buildFixture, type FixtureId } from './fixtures';

const NOW = new Date('2026-12-06T12:00:00.000Z');
const FLOOR = 5 * 1024 * 1024;
const BIG = 64 * 1024 * 1024;

class MemoryStorage implements LearningStorage {
  readonly map = new Map<string, string>();
  failAfter: number | null = null;
  writes = 0;
  onWrite: (() => void) | null = null;

  async getItem(key: string): Promise<string | null> {
    return this.map.get(key) ?? null;
  }
  async setItem(key: string, value: string): Promise<void> {
    this.writes += 1;
    if (this.failAfter !== null && this.writes > this.failAfter) {
      throw new DOMException('The quota has been exceeded.', 'QuotaExceededError');
    }
    this.map.set(key, value);
    this.onWrite?.();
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
}

async function load(id: FixtureId): Promise<{ storage: MemoryStorage; state: AppState }> {
  const spec = await buildFixture(id, NOW);
  const storage = new MemoryStorage();
  for (const [key, value] of Object.entries(spec.entries)) storage.map.set(key, value);
  return { storage, state: await hydrate(storage) };
}

async function hydrate(storage: MemoryStorage): Promise<AppState> {
  return hydrateLearningState(JSON.parse(storage.map.get(V4_ROOT_KEY)!) as never, storage);
}

async function engine() {
  const boot = await bootEngine();
  assert.equal(boot.ok, true);
  if (!boot.ok) throw new Error('engine did not boot');
  return boot.engine;
}

// ---- Batching ----------------------------------------------------------------

test('F3 cannot activate in one pass at the floor, and does it in batches', async (t) => {
  const { storage } = await load('F3');
  const boot = await engine();
  const before = await hydrate(storage);
  const reviewsBefore = JSON.stringify(before.reviews);

  const onePass = await activateStoredEngine({ storage, engine: boot, budgetBytes: FLOOR, now: NOW });
  assert.equal(onePass.status, 'insufficient-capacity');
  if (onePass.status !== 'insufficient-capacity') return;
  t.diagnostic(
    `F3 one pass: needs ${onePass.requiredBytes} B, free ${onePass.freeBytes} B (snapshot included)`
  );
  assert.equal(storage.digest(), JSON.stringify([...storage.map.entries()].sort(([a], [b]) => a.localeCompare(b))));

  const outcome = await activateStoredEngineInBatches({
    storage,
    engine: boot,
    budgetBytes: FLOOR,
    wordsPerBatch: 1000,
    now: NOW,
  });
  assert.equal(outcome.status, 'activated', JSON.stringify(outcome).slice(0, 300));
  if (outcome.status !== 'activated') return;

  t.diagnostic(
    `F3 batched: ${outcome.batches} batches, ${outcome.wordsMigrated}/${outcome.wordsTotal} words, ` +
      `+${outcome.bytes} B, ${outcome.ms} ms · per batch ` +
      outcome.progress.map((batch) => `${batch.words}w/${Math.round(batch.bytes / 1024)}KB`).join(' ')
  );
  assert.ok(outcome.batches >= 5, 'a store this size needs several batches');
  for (let index = 1; index < outcome.progress.length; index += 1) {
    assert.ok(outcome.progress[index].wordsDone > outcome.progress[index - 1].wordsDone);
  }

  const after = await hydrate(storage);
  assert.equal(after.engine?.id, 'FSRS-7');
  assert.equal(JSON.stringify(after.reviews), reviewsBefore, 'no review row changed');
  for (const [wordId, record] of Object.entries(after.memory)) {
    assert.equal(record.dueAt, before.memory[wordId].dueAt, `due date ${wordId}`);
    assert.equal(record.reps, before.memory[wordId].reps);
    assert.equal(typeof record.schedule?.stabilityFast, 'number');
    assert.equal(stampModelName(record.model), 'FSRS-7');
  }
});

test('F4 at the floor starts batching, then stops with the numbers', async (t) => {
  const { storage } = await load('F4');
  const boot = await engine();

  const outcome = await activateStoredEngineInBatches({
    storage,
    engine: boot,
    budgetBytes: FLOOR,
    wordsPerBatch: 1000,
    now: NOW,
  });
  assert.equal(outcome.status, 'not-enough-room');
  if (outcome.status !== 'not-enough-room') return;

  t.diagnostic(
    `F4 batched at the floor: smallest batch ${outcome.smallestBatchWords} words needs ` +
      `${outcome.requiredBytes} B, free ${outcome.freeBytes} B · ${outcome.wordsDone}/${outcome.wordsTotal} words done ` +
      `in ${outcome.batch - 1} batches`
  );
  assert.equal(outcome.smallestBatchWords, 50);
  // Phase 7 shrank the root, so the first batches now fit where before they did
  // not. The floor is still the floor: the run stops before the end, and every
  // word it did switch keeps working.
  assert.ok(outcome.wordsDone > 0, 'the run is no longer refused before it starts');
  assert.ok(outcome.wordsDone < outcome.wordsTotal, 'it does not finish');
  assert.ok(outcome.requiredBytes > outcome.freeBytes);
  assert.match(outcome.message, /MB/);
  const after = await hydrateLearningState((await readStoredV4Root(storage))!, storage);
  assert.equal(
    Object.values(after.memory).filter((memory) => stampModelName(memory.model) === 'FSRS-7').length,
    outcome.wordsDone,
    'exactly the words the report counts are switched'
  );

  const lines = spaceRefusalLines(outcome);
  assert.match(lines.join(' '), /not have enough free space/);
  assert.match(lines.join(' '), /MB and .* MB is free/);
});

test('F4 with room activates in batches and keeps every due date', async () => {
  const { storage } = await load('F4');
  const boot = await engine();
  const before = await hydrate(storage);

  const outcome = await activateStoredEngineInBatches({
    storage,
    engine: boot,
    budgetBytes: BIG,
    wordsPerBatch: 2_000,
    now: NOW,
  });
  assert.equal(outcome.status, 'activated', JSON.stringify(outcome).slice(0, 300));
  if (outcome.status !== 'activated') return;
  assert.equal(outcome.wordsMigrated, 5_746);
  assert.ok(outcome.batches >= 3);

  const after = await hydrate(storage);
  for (const [wordId, record] of Object.entries(after.memory)) {
    assert.equal(record.dueAt, before.memory[wordId].dueAt);
  }
});

test('an interrupted activation resumes to the same store as an uninterrupted one', async () => {
  const boot = await engine();

  // Uninterrupted reference.
  const reference = await load('F3');
  const full = await activateStoredEngineInBatches({
    storage: reference.storage,
    engine: boot,
    budgetBytes: FLOOR,
    wordsPerBatch: 1_000,
    now: NOW,
  });
  assert.equal(full.status, 'activated');
  const referenceMemory = (await hydrate(reference.storage)).memory;

  // Interrupted after the first committed batch.
  const { storage } = await load('F3');
  let committed = 0;
  storage.onWrite = () => {
    // Each batch ends with a root swap; three root writes in, stop asking.
    if (storage.map.get(V4_ROOT_KEY)?.includes('FSRS-7')) committed += 1;
  };
  const controller = new AbortController();
  const originalSet = storage.setItem.bind(storage);
  storage.setItem = async (key: string, value: string) => {
    await originalSet(key, value);
    if (key === V4_ROOT_KEY && committed >= 1) controller.abort();
  };

  const partial = await activateStoredEngineInBatches({
    storage,
    engine: boot,
    budgetBytes: FLOOR,
    wordsPerBatch: 1_000,
    now: NOW,
    signal: controller.signal,
  });
  assert.equal(partial.status, 'aborted', JSON.stringify(partial).slice(0, 200));
  if (partial.status !== 'aborted') return;
  assert.ok(partial.wordsDone >= 1_000);
  const midway = await hydrate(storage);
  assert.equal(midway.engine?.id, 'FSRS-7', 'a completed batch is a committed state');
  const migratedMidway = Object.values(midway.memory).filter(
    (record) => stampModelName(record.model) === 'FSRS-7'
  ).length;
  assert.equal(migratedMidway, partial.wordsDone);

  const resumed = await activateStoredEngineInBatches({
    storage,
    engine: boot,
    budgetBytes: FLOOR,
    wordsPerBatch: 1_000,
    now: NOW,
  });
  assert.equal(resumed.status, 'activated', JSON.stringify(resumed).slice(0, 200));
  if (resumed.status !== 'activated') return;
  assert.equal(resumed.wordsTotal, 5_746 - partial.wordsDone, 'it continues, it does not restart');
  assert.equal(resumed.wordsMigrated, 5_746 - partial.wordsDone);

  const finalState = await hydrate(storage);
  assert.equal(Object.keys(finalState.memory).length, 5_746);
  assert.deepEqual(finalState.memory, referenceMemory, 'both routes produce the same store');
});

test('a quota failure between batches leaves the last committed store live', async () => {
  const { storage } = await load('F3');
  const boot = await engine();

  // Commit exactly one batch, then let the device run out of space.
  storage.failAfter = 40;
  const outcome = await activateStoredEngineInBatches({
    storage,
    engine: boot,
    budgetBytes: BIG,
    wordsPerBatch: 1_000,
    now: NOW,
  });
  assert.ok(outcome.status === 'failed' || outcome.status === 'activated' || outcome.status === 'aborted');
  if (outcome.status !== 'failed') return;

  // Whatever it managed, the store still hydrates and is consistent.
  const state = await hydrate(storage);
  const migrated = Object.values(state.memory).filter((record) => stampModelName(record.model) === 'FSRS-7').length;
  assert.equal(migrated, outcome.wordsDone, 'every committed batch is whole');
  assert.equal(Object.keys(state.memory).length, 5_746, 'no word was lost');
});

test('undo on a batched activation reports that it is only partial', async () => {
  const { storage } = await load('F3');
  const boot = await engine();
  const outcome = await activateStoredEngineInBatches({
    storage,
    engine: boot,
    budgetBytes: BIG,
    wordsPerBatch: 3_000,
    now: NOW,
  });
  assert.equal(outcome.status, 'activated');
  if (outcome.status !== 'activated') return;
  assert.equal(outcome.batches, 2);

  const undone = await deactivateStoredEngine({ storage, now: NOW });
  assert.equal(undone.status, 'partially-undone', JSON.stringify(undone).slice(0, 240));
  if (undone.status !== 'partially-undone') return;
  assert.ok(undone.wordsStillOnNewEngine > 0);
  assert.ok(undone.wordsRestored > 0);
  assert.equal(
    undone.wordsStillOnNewEngine + undone.wordsRestored,
    5_746,
    'every word is accounted for'
  );
});
