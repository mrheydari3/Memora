import assert from 'node:assert/strict';
import { stampModelName } from '../../services/memory/model/identity';
import test from 'node:test';
import { bootEngine } from '../../services/memory/model/bootstrap';
import { planEngineMigration } from '../../services/memory/model/engine-migration';
import {
  migrateStoredEngine,
  undoEngineMigration,
  STORAGE_BUDGET_BYTES,
} from '../../services/storage/engineMigration';
import { hydrateLearningState, readStoredV4Root } from '../../services/storage/persistence';
import type { LearningStorage } from '../../services/storage/persistence';
import { readRecoveryInfo, V4_SNAPSHOT_KEY } from '../../services/storage/recovery';
import { buildFixture, emptyState, recordOf, type FixtureId } from './fixtures';
import { ledgerFromReviewRows } from '../../services/memory/model/convert';
import { STORE_KEY_PREFIX } from '../../services/storage/storeKeys';
import { countsOf } from '../../services/memory/model/legacyStore';

const NOW = new Date('2026-03-01T09:00:00.000Z');

class MemoryStorage implements LearningStorage {
  readonly map = new Map<string, string>();
  failOn: ((key: string) => boolean) | null = null;

  async getItem(key: string): Promise<string | null> {
    return this.map.get(key) ?? null;
  }
  async setItem(key: string, value: string): Promise<void> {
    if (this.failOn?.(key)) throw new Error('quota exceeded');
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
}

/** Chunks the cold partition names: a migration reuses them, never writes them. */
function recordsChunks(storage: MemoryStorage): number {
  const root = JSON.parse(storage.map.get(`${STORE_KEY_PREFIX}:root`)!) as {
    progress?: { records?: Record<string, { keys: string[] }> };
  };
  const records = root.progress?.records;
  return records ? Object.values(records).reduce((sum, refs) => sum + refs.keys.length, 0) : 0;
}

async function load(id: FixtureId) {
  const spec = await buildFixture(id, NOW);
  const storage = new MemoryStorage();
  for (const [key, value] of Object.entries(spec.entries)) storage.map.set(key, value);
  const boot = await bootEngine();
  assert.equal(boot.ok, true);
  if (!boot.ok) throw new Error('engine did not boot');
  return { spec, storage, engine: boot.engine };
}

test('the planner replays history, keeps due dates and preserves counters', async () => {
  const boot = await bootEngine();
  assert.ok(boot.ok);
  const state = emptyState(NOW);
  Object.assign(
    state,
    ledgerFromReviewRows([
    { id: 'r1', wordId: 'alpha', at: '2026-01-01T08:00:00.000Z', rating: 3, correct: true, source: 'review' },
    { id: 'r2', wordId: 'alpha', at: '2026-01-02T20:00:00.000Z', rating: 3, correct: true, source: 'review' },
    { id: 'r3', wordId: 'beta', at: '2026-01-03T00:00:00.000Z', rating: 4, correct: true, source: 'review' },
    ])
  );
  state.memory = {
    alpha: recordOf({
      wordId: 'alpha',
      due: '2026-04-01T00:00:00.000Z',
      stability: 9,
      difficulty: 5,
      state: 'Review',
      reps: 2,
      correct: 2,
      exposures: 2,
      introducedAt: '2026-01-01T08:00:00.000Z',
      lastReview: '2026-01-02T20:00:00.000Z',
      elapsedDays: 1,
      scheduledDays: 9,
    }),
    beta: recordOf({
      wordId: 'beta',
      due: '2026-05-01T00:00:00.000Z',
      stability: 3,
      difficulty: 6,
      state: 'Learning',
      reps: 1,
      correct: 1,
      exposures: 1,
      introducedAt: '2026-01-03T00:00:00.000Z',
      lastReview: '2026-01-03T00:00:00.000Z',
      learningSteps: 1,
    }),
    orphan: recordOf({
      wordId: 'orphan',
      due: '2026-06-01T00:00:00.000Z',
      state: 'Review',
      stability: 4,
      difficulty: 5,
      reps: 3,
      introducedAt: '2026-02-01T00:00:00.000Z',
      lastReview: '2026-02-02T00:00:00.000Z',
    }),
  };

  const plan = planEngineMigration(state, {
    reschedule: (history) => boot.engine.reschedule({ history }),
    identity: boot.engine.identity,
    now: NOW,
  });

  // Due dates are the migration's contract: model-only means they do not move.
  assert.equal(plan.state.memory.alpha!.dueAt, '2026-04-01T00:00:00.000Z');
  assert.equal(plan.state.memory.beta!.dueAt, '2026-05-01T00:00:00.000Z');
  assert.equal(plan.state.memory.alpha!.reps, 2);
  assert.equal(countsOf(plan.state.memory.alpha!).correct, 2);
  assert.equal(plan.state.memory.alpha!.introducedAt, '2026-01-01T08:00:00.000Z');

  // FSRS-7 state comes from the replay, never from the stored FSRS-6 numbers.
  assert.equal(typeof plan.state.memory.alpha!.stabilityFast, 'number');
  assert.notEqual(plan.state.memory.alpha!.stability, 9);
  assert.equal(stampModelName(plan.state.memory.alpha!.model), 'FSRS-7');
  assert.equal((plan.state.ledger ?? []), (state.ledger ?? []));

  // No history is a labelled legacy record, not a migrated one.
  assert.equal(plan.state.memory.orphan!.legacy?.reason, 'no-history');
  assert.equal(plan.state.memory.orphan!.stabilityFast, null);
  assert.equal(plan.diagnostics.migrated, 2);
  assert.equal(plan.diagnostics.legacy, 1);
  assert.deepEqual(plan.diagnostics.legacyReasons, { 'no-history': 1 });
  assert.equal(plan.state.engine?.id, 'FSRS-7');

  // Running the planner again leaves an already-migrated record untouched.
  const again = planEngineMigration(plan.state, {
    reschedule: () => {
      throw new Error('must not replay a migrated record');
    },
    identity: boot.engine.identity,
    now: NOW,
  });
  assert.equal(again.diagnostics.migrated, 0);
  assert.deepEqual(again.state.memory.alpha, plan.state.memory.alpha);
});

test('a real store migrates, verifies, and is left alone on a second run', async () => {
  const { spec, storage, engine } = await load('F1');
  const before = await hydrateLearningState((await readStoredV4Root(storage))!, storage);
  const result = await migrateStoredEngine({ storage, engine, now: NOW });
  assert.equal(result.status, 'migrated', JSON.stringify(result));

  const root = (await readStoredV4Root(storage))!;
  const after = await hydrateLearningState(root, storage);
  assert.equal(after.engine?.id, 'FSRS-7');
  assert.deepEqual((after.ledger ?? []), (before.ledger ?? []));
  for (const [wordId, memory] of Object.entries(before.memory)) {
    const next = after.memory[wordId]!;
    assert.equal(next.dueAt, memory.dueAt, `due changed for ${wordId}`);
    assert.equal(next.reps, memory.reps);
    assert.equal(countsOf(next).correct, countsOf(memory).correct);
    assert.equal(countsOf(next).wrong, countsOf(memory).wrong);
    assert.equal(next.introducedAt, memory.introducedAt);
    assert.equal(next.lastReviewAt, memory.lastReviewAt);
    if (spec.sentinel.notes.includes('no reviews')) continue;
    assert.equal(typeof next.stabilityFast, 'number', `${wordId} has no fast trace`);
  }

  const second = await migrateStoredEngine({ storage, engine, now: NOW });
  assert.equal(second.status, 'already-migrated');
  assert.deepEqual(await readStoredV4Root(storage), root);
});

test('undo restores the pre-migration library from the migration snapshot', async () => {
  const { storage, engine } = await load('F1');
  const before = await hydrateLearningState((await readStoredV4Root(storage))!, storage);
  assert.equal((await migrateStoredEngine({ storage, engine, now: NOW })).status, 'migrated');
  const info = await readRecoveryInfo(storage);
  assert.equal(info?.reason, 'engine-migration');

  assert.deepEqual(await undoEngineMigration({ storage, now: NOW }), { status: 'undone' });
  const restored = await hydrateLearningState((await readStoredV4Root(storage))!, storage);
  assert.equal(restored.engine, undefined);
  for (const [wordId, memory] of Object.entries(before.memory)) {
    assert.equal(restored.memory[wordId]!.dueAt, memory.dueAt);
    assert.equal(restored.memory[wordId]!.stabilityFast, null);
  }
  assert.deepEqual(await undoEngineMigration({ storage, now: NOW }), { status: 'no-migration' });
});

test('an empty store has nothing to migrate', async () => {
  const { storage, engine } = await load('F0');
  const result = await migrateStoredEngine({ storage, engine, now: NOW });
  assert.equal(result.status, 'nothing-to-do');
  assert.equal(storage.map.size, 0);
});

test('a store without capacity is refused before anything is written', async () => {
  const { storage, engine } = await load('F1');
  const digest = storage.digest();
  storage.map.set('memory:unrelated:blocker', 'x'.repeat(STORAGE_BUDGET_BYTES - 1024));
  const blocked = storage.digest();
  const result = await migrateStoredEngine({ storage, engine, now: NOW });
  assert.equal(result.status, 'insufficient-capacity');
  assert.equal(storage.digest(), blocked);
  assert.equal(storage.map.has(V4_SNAPSHOT_KEY), false);
  assert.notEqual(digest, blocked);
});

test('a quota refusal leaves the store exactly as it was', async () => {
  const { storage, engine } = await load('F1');
  const digest = storage.digest();
  storage.failOn = (key) => key.includes(':root:tmp');
  const result = await migrateStoredEngine({ storage, engine, now: NOW });
  assert.equal(result.status, 'failed');
  storage.failOn = null;
  assert.equal(storage.digest(), digest);
});

test('a cancelled migration writes nothing', async () => {
  const { storage, engine } = await load('F1');
  const digest = storage.digest();
  const controller = new AbortController();
  controller.abort();
  const result = await migrateStoredEngine({ storage, engine, now: NOW, signal: controller.signal });
  assert.equal(result.status, 'aborted');
  assert.equal(storage.digest(), digest);
});

test('a migration interrupted before its snapshot is committed leaves no trace', async () => {
  const { storage, engine } = await load('F1');
  const digest = storage.digest();
  storage.failOn = (key) => key === V4_SNAPSHOT_KEY;
  const result = await migrateStoredEngine({ storage, engine, now: NOW });
  assert.equal(result.status, 'failed');
  storage.failOn = null;
  assert.equal(storage.digest(), digest);
});

test('an active session keeps its identity and answers across the migration', async () => {
  const { storage, engine } = await load('F5');
  const before = await hydrateLearningState((await readStoredV4Root(storage))!, storage);
  assert.ok(before.session);
  const result = await migrateStoredEngine({ storage, engine, now: NOW });
  assert.equal(result.status, 'migrated', JSON.stringify(result));
  const after = await hydrateLearningState((await readStoredV4Root(storage))!, storage);
  assert.equal(after.session?.id, before.session?.id);
  assert.equal(after.session?.index, before.session?.index);
  assert.deepEqual(after.session?.answers, before.session?.answers);
  assert.equal(result.status === 'migrated' && result.diagnostics.sessionUndoDropped >= 0, true);
});

test('a v3-origin store migrates its rated words and labels the reviewless ones', async () => {
  const { storage, engine } = await load('F9');
  const before = await hydrateLearningState((await readStoredV4Root(storage))!, storage);
  const result = await migrateStoredEngine({ storage, engine, now: NOW });
  assert.equal(result.status, 'migrated', JSON.stringify(result));
  if (result.status !== 'migrated') return;
  assert.ok(result.diagnostics.migrated > 0);
  assert.ok(result.diagnostics.legacy > 0);
  assert.deepEqual(Object.keys(result.diagnostics.legacyReasons), ['no-history']);
  const after = await hydrateLearningState((await readStoredV4Root(storage))!, storage);
  for (const [wordId, memory] of Object.entries(before.memory)) {
    assert.equal(after.memory[wordId]!.dueAt, memory.dueAt, `due changed for ${wordId}`);
  }
});

test('a chunked store migrates for real, reusing unchanged review chunks', async () => {
  const { storage, engine } = await load('F3');
  const before = await hydrateLearningState((await readStoredV4Root(storage))!, storage);
  const result = await migrateStoredEngine({ storage, engine, now: NOW, budgetBytes: 64 * 1024 * 1024 });
  assert.equal(result.status, 'migrated', JSON.stringify(result));
  if (result.status !== 'migrated') return;
  assert.ok(result.chunks.memoryChunks > 0);
  // No review part is written (WP-08): the history is the ledger part.
  assert.equal(result.chunks.reviewChunks, 0, 'the store holds no review part');
  assert.equal(result.chunks.chunksWritten, result.chunks.memoryChunks);
  // The ledger and the cold partition (Phase 7) are untouched by a migration:
  // both are reused, never rewritten.
  assert.equal(result.chunks.chunksReused, result.chunks.memoryChunks + recordsChunks(storage));

  const after = await hydrateLearningState((await readStoredV4Root(storage))!, storage);
  assert.equal(after.engine?.id, 'FSRS-7');
  assert.deepEqual((after.ledger ?? []), (before.ledger ?? []));
  for (const [wordId, memory] of Object.entries(before.memory)) {
    assert.equal(after.memory[wordId]!.dueAt, memory.dueAt, `due changed for ${wordId}`);
    assert.equal(after.memory[wordId]!.reps, memory.reps);
    assert.equal(typeof after.memory[wordId]!.stabilityFast, 'number');
  }

  const second = await migrateStoredEngine({ storage, engine, now: NOW, budgetBytes: 64 * 1024 * 1024 });
  assert.equal(second.status, 'already-migrated');

  assert.equal((await undoEngineMigration({ storage, now: NOW })).status, 'undone');
  const restored = await hydrateLearningState((await readStoredV4Root(storage))!, storage);
  assert.equal(restored.engine, undefined);
  for (const [wordId, memory] of Object.entries(before.memory)) {
    assert.equal(restored.memory[wordId]!.dueAt, memory.dueAt);
    assert.equal(restored.memory[wordId]!.stabilityFast, null);
  }
});

test('the full store is refused when free space is below its requirement, before writing', async () => {
  const { storage, engine } = await load('F4');
  const digest = storage.digest();
  // The requirement fell with the record (no word, no stamp, no counters), so
  // the budget that is really too small fell with it: 1.5 MB. The point of the
  // test is unchanged — a store that does not fit is refused before a write.
  const result = await migrateStoredEngine({ storage, engine, now: NOW, budgetBytes: 1_500_000 });
  assert.equal(result.status, 'insufficient-capacity', JSON.stringify(result));
  if (result.status !== 'insufficient-capacity') return;
  // Phase 7 moved the collections out of the root, so the one-pass requirement
  // drops by the ~0.5 MB root it no longer has to rewrite around. It is still
  // several times the floor's free space, which is the point of the refusal.
  assert.ok(result.requiredBytes > 1_500_000, `required ${result.requiredBytes}`);
  assert.equal(storage.digest(), digest);
  assert.equal(storage.map.has(V4_SNAPSHOT_KEY), false);
});

test('the 5,746-word store migrates when the device has the room', async () => {
  const { storage, engine } = await load('F4');
  const before = await hydrateLearningState((await readStoredV4Root(storage))!, storage);
  const result = await migrateStoredEngine({ storage, engine, now: NOW, budgetBytes: 64 * 1024 * 1024 });
  assert.equal(result.status, 'migrated', JSON.stringify(result));
  if (result.status !== 'migrated') return;
  assert.equal(result.diagnostics.migrated, 5746);
  assert.equal(result.diagnostics.legacy, 0);
  // No review part is written (WP-08): the ledger part carries the history.
  assert.equal(result.chunks.reviewChunks, 0, `0 !== 183`);
  assert.equal(result.chunks.chunksReused, 183 + recordsChunks(storage));
  const after = await hydrateLearningState((await readStoredV4Root(storage))!, storage);
  assert.deepEqual((after.ledger ?? []), (before.ledger ?? []));
  for (const [wordId, memory] of Object.entries(before.memory)) {
    assert.equal(after.memory[wordId]!.dueAt, memory.dueAt, `due changed for ${wordId}`);
  }
});

test('a chunk write failure leaves the chunked store byte-identical', async () => {
  const { storage, engine } = await load('F3');
  const digest = storage.digest();
  storage.failOn = (key) => key.includes(':c:');
  const result = await migrateStoredEngine({ storage, engine, now: NOW, budgetBytes: 64 * 1024 * 1024 });
  assert.equal(result.status, 'failed', JSON.stringify(result));
  storage.failOn = null;
  assert.equal(storage.digest(), digest);
});
