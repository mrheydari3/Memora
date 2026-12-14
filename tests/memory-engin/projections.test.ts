/**
 * Phase 8 — projections and reconciliation.
 *
 * The questions:
 *
 *   - does a store that is *not* activated still report exactly the numbers it
 *     did, with no derivation and no engine assumption?
 *   - does an activated store derive each word on that word's own engine, and
 *     does a partly switched store derive both kinds side by side without
 *     repairing the ones that are not switched?
 *   - is a divergence reported rather than written away?
 *   - does deleting the projection and rebuilding it produce identical numbers?
 *   - is a projection stamped with another version or another engine refused
 *     and rebuilt instead of reused?
 *   - does any of this touch storage, or change what a step answer does?
 */

import assert from 'node:assert/strict';
import test from 'node:test';
import { stampModelName } from '../../services/memory/model/identity';
import { bootEngine } from '../../services/memory/model/bootstrap';
import {
  PROJECTION_VERSION,
  clearProjections,
  libraryTotals,
  projectWord,
  projectionStamp,
  reconcile,
  reconcileLines,
  totalsWithCache,
  wordEvidence,
} from '../../services/memory/model/projections';
import {
  installSchedulingEngine,
  schedulingModeFor,
} from '../../services/memory/model/live';
import { scheduleAnswer } from '../../services/memory/policy/schedule';
import { backfillLedger } from '../../services/storage/ledgerBackfill';
import {
  activateStoredEngine,
  activateStoredEngineInBatches,
} from '../../services/storage/engineActivation';
import {
  hydrateLearningState,
  readStoredV4Root,
  saveLearningStateToStorage,
  rootToken,
} from '../../services/storage/persistence';
import type { LearningStorage } from '../../services/storage/persistence';
import { V4_ROOT_KEY } from '../../services/storage/migrate';
import { auditEventLedger } from '../../services/engines/ledger';
import { buildFixture, type FixtureId } from './fixtures';
import type { AppState } from '../../services/engines/types';

const NOW = new Date('2026-12-06T12:00:00.000Z');
const FLOOR = 5 * 1024 * 1024;
const BIG = 64 * 1024 * 1024;

class MemoryStorage implements LearningStorage {
  readonly map = new Map<string, string>();
  async getItem(key: string): Promise<string | null> {
    return this.map.get(key) ?? null;
  }
  async setItem(key: string, value: string): Promise<void> {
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

async function load(id: FixtureId): Promise<{ storage: MemoryStorage; state: AppState }> {
  const spec = await buildFixture(id, NOW);
  const storage = new MemoryStorage();
  for (const [key, value] of Object.entries(spec.entries)) storage.map.set(key, value);
  const root = JSON.parse(spec.entries[V4_ROOT_KEY]) as never;
  return { storage, state: await hydrateLearningState(root, storage) };
}

async function stored(storage: MemoryStorage): Promise<AppState> {
  return hydrateLearningState((await readStoredV4Root(storage))!, storage);
}

test('an unactivated store reports the numbers it always did, and derives nothing', async (t) => {
  const { storage, state } = await load('F4');
  const before = storage.digest();
  const totals = libraryTotals(state);
  // A review is a graded answer that is not practice: lesson answers count too.
  const reviews = (state.ledger ?? []).filter(
    (row) => row.kind === 'answer' && row.rating !== null && row.source !== 'practice'
  );

  t.diagnostic(
    `F4 unactivated: ${(totals.reviews ?? [])} reviews, ${(totals.accuracy * 100).toFixed(1)}% accuracy, ` +
      `source ${totals.source}, engine ${totals.stamp.engine ? totals.stamp.engine.id : 'none'}`
  );

  assert.equal((totals.reviews ?? []), reviews.length, 'the total is the review rows');
  assert.equal(
    totals.accuracy,
    reviews.filter((review) => review.correct).length / reviews.length,
    'accuracy is the same fraction'
  );
  assert.equal(totals.source, 'ledger');
  assert.equal(totals.note, null, 'the ledger is the one source, so there is nothing to explain');

  const projected = projectWord({ state, wordId: Object.keys(state.memory)[0], now: NOW });
  assert.equal(projected.status, 'not-activated');

  const report = reconcile({ state, now: NOW });
  assert.equal(report.activated, false);
  assert.equal(report.checked, 0, 'nothing is derived on an unactivated store');
  assert.equal(report.skipped.notActivated, Object.keys(state.memory).length);
  assert.deepEqual(reconcileLines(report), [], 'and nothing is claimed to the learner');

  assert.equal(storage.digest(), before, 'reading a projection writes nothing');
});

test('an activated store reads its totals from the ledger, and derives each word on its own engine', async (t) => {
  const { storage, state } = await load('F3');
  const boot = await bootEngine();
  assert.equal(boot.ok, true);
  if (!boot.ok) return;
  installSchedulingEngine(boot.engine);

  const backfill = await backfillLedger({ storage, engine: boot.engine, budgetBytes: BIG });
  assert.equal(backfill.status, 'already-complete', JSON.stringify(backfill).slice(0, 200));
  const activated = await activateStoredEngine({
    storage,
    engine: boot.engine,
    budgetBytes: BIG,
    now: NOW,
  });
  assert.equal(activated.status, 'activated');

  const live = await stored(storage);
  const audit = auditEventLedger(live);
  assert.equal(audit.aligned, true, 'the ledger covers every review');
  const totals = libraryTotals(live);
  t.diagnostic(
    `F3 activated: ${(totals.reviews ?? [])} reviews from ${totals.source}, ${totals.stamp.rows} ledger rows, ` +
      `head ${totals.stamp.head}, checksum ${totals.stamp.checksum}`
  );
  assert.equal(totals.source, 'ledger');
  assert.equal((totals.reviews ?? []), (live.ledger ?? []).filter((review) => review.source === 'review').length);

  const [wordId] = Object.keys(live.memory).sort();
  const projected = projectWord({ state: live, wordId, now: NOW });
  assert.equal(projected.status, 'derived');
  if (projected.status !== 'derived') return;
  assert.equal(projected.matchesStored, true, 'the stored record is what the evidence derives');

  const evidence = wordEvidence(live, wordId);
  assert.equal(evidence.answers > 0, true);
  assert.equal(
    evidence.byRating[1] + evidence.byRating[2] + evidence.byRating[3] + evidence.byRating[4],
    evidence.answers
  );

  const report = reconcile({ state: live, now: NOW, limit: 400 });
  t.diagnostic(
    `F3 reconcile: checked ${report.checked}/${report.eligible} (${report.replayed} replayed), ` +
      `${report.diverged} diverged, ${report.skipped.legacy} legacy, ${report.ms} ms`
  );
  assert.equal(report.diverged, 0);
  assert.equal(report.skipped.legacy, 0);
  assert.deepEqual(reconcileLines(report).length > 0, true);
});

test('a partly switched store derives both engines side by side, and repairs nothing', async (t) => {
  const { storage } = await load('F3');
  const boot = await bootEngine();
  assert.equal(boot.ok, true);
  if (!boot.ok) return;
  installSchedulingEngine(boot.engine);

  await backfillLedger({ storage, engine: boot.engine, budgetBytes: BIG });
  // Room for part of the library and not the rest: the partial state the phase
  // has to support, produced the way it really happens. The words that do not
  // switch keep counters the ledger cannot rebuild for them, so the store really
  // does hold words the migration cannot convert. The number is a test premise
  // and not a product bound: 700_000 covered the whole library once the stamp
  // token made each record smaller, which left no partial state to test.
  const batched = await activateStoredEngineInBatches({
    storage,
    engine: boot.engine,
    budgetBytes: storage.bytes() + 150_000,
    now: NOW,
    wordsPerBatch: 1000,
  });
  assert.equal(batched.status, 'not-enough-room');
  if (batched.status !== 'not-enough-room') return;
  assert.ok(batched.wordsDone > 0 && batched.wordsDone < batched.wordsTotal);
  const digestAfterActivation = storage.digest();

  const mixed = await stored(storage);
  const switched = Object.values(mixed.memory).filter(
    (memory) => stampModelName(memory.model) === 'FSRS-7'
  ).length;
  assert.equal(switched, batched.wordsDone, 'the store really is part switched');

  const modes = { fsrs7: 0, fsrs6: 0 };
  for (const memory of Object.values(mixed.memory)) {
    const mode = schedulingModeFor(mixed, memory);
    modes[mode === 'fsrs-7' ? 'fsrs7' : 'fsrs6'] += 1;
  }
  assert.equal(modes.fsrs7, batched.wordsDone);
  assert.equal(modes.fsrs7 + modes.fsrs6, Object.keys(mixed.memory).length);

  const totals = libraryTotals(mixed);
  const report = reconcile({ state: mixed, now: NOW, limit: 300 });
  t.diagnostic(
    `F3 partially switched: ${keys(mixed)} words = ${modes.fsrs7} on FSRS-7 + ${modes.fsrs6} on FSRS-6; ` +
      `totals ${(totals.reviews ?? [])} from ${totals.source}; reconcile checked ${report.checked} ` +
      `(${report.replayed} replayed), ${report.diverged} diverged, ${report.skipped.legacy} legacy skipped, ${report.ms} ms`
  );

  assert.equal(report.activated, true);
  assert.equal(report.skipped.legacy, modes.fsrs6);
  assert.ok(report.checked > 0, 'switched words are derived');
  assert.equal(storage.digest(), digestAfterActivation, 'reconciling a mixed store writes nothing');
});

test('a legacy word stays legacy after an answer, and the projection never upgrades it', async (t) => {
  const { storage } = await load('F3');
  const boot = await bootEngine();
  assert.equal(boot.ok, true);
  if (!boot.ok) return;
  installSchedulingEngine(boot.engine);

  await backfillLedger({ storage, engine: boot.engine, budgetBytes: BIG });
  // The same partial budget: the words left behind are the ones the migration
  // cannot rebuild, and they stay legacy for ever.
  await activateStoredEngineInBatches({
    storage,
    engine: boot.engine,
    budgetBytes: storage.bytes() + 150_000,
    now: NOW,
    wordsPerBatch: 1000,
  });
  const mixed = await stored(storage);

  const legacyId = Object.keys(mixed.memory).find(
    (wordId) => stampModelName(mixed.memory[wordId].model) !== 'FSRS-7'
  );
  assert.ok(legacyId, 'a legacy word exists');

  // Reading a projection over it must not touch it.
  const projection = projectWord({ state: mixed, wordId: legacyId!, now: NOW });
  assert.equal(projection.status, 'legacy-word');
  const afterProjection = await stored(storage);
  assert.equal(stampModelName(afterProjection.memory[legacyId!].model), 'FSRS-6');
  assert.equal(afterProjection.engine?.id, 'FSRS-7', 'the marker is not removed by reading');

  // An answer on it must be refused: a record that carries no FSRS-7 state is
  // never converted, and the conversion is exactly what ADR 0002 forbids.
  const answered = scheduleAnswer({
    wordId: legacyId!,
    record: mixed.memory[legacyId!],
    rating: 3,
    now: NOW,
  });
  assert.equal(answered.ok, false);
  if (answered.ok) return;
  assert.equal(answered.reason, 'invalid-record');

  // And an FSRS-7 word still schedules in the same store, through one boundary.
  const switchedId = Object.keys(mixed.memory).find(
    (wordId) => stampModelName(mixed.memory[wordId].model) === 'FSRS-7'
  )!;
  const switchedAnswer = scheduleAnswer({
    wordId: switchedId,
    record: mixed.memory[switchedId],
    rating: 3,
    now: NOW,
  });
  assert.equal(switchedAnswer.ok, true);
});

test('deleting the projection reproduces identical numbers', async () => {
  const { storage, state } = await load('F3');
  const boot = await bootEngine();
  assert.equal(boot.ok, true);
  if (!boot.ok) return;
  installSchedulingEngine(boot.engine);
  await backfillLedger({ storage, engine: boot.engine, budgetBytes: BIG });
  await activateStoredEngine({ storage, engine: boot.engine, budgetBytes: BIG, now: NOW });
  const live = await stored(storage);

  const firstTotals = libraryTotals(live);
  const firstReport = reconcile({ state: live, now: NOW, limit: 120 });
  clearProjections();
  const secondTotals = libraryTotals(live);
  const secondReport = reconcile({ state: live, now: NOW, limit: 120 });

  assert.deepEqual(secondTotals, firstTotals);
  assert.deepEqual(
    { ...secondReport, ms: 0 },
    { ...firstReport, ms: 0 },
    'the same evidence gives the same reconciliation'
  );
});

test('a projection from another version, engine or head is refused and rebuilt', async (t) => {
  const { storage, state } = await load('F3');
  const boot = await bootEngine();
  assert.equal(boot.ok, true);
  if (!boot.ok) return;
  installSchedulingEngine(boot.engine);
  await backfillLedger({ storage, engine: boot.engine, budgetBytes: BIG });
  const live = await stored(storage);

  const totals = libraryTotals(live);
  const cached = { stamp: totals.stamp, totals };

  const reused = totalsWithCache(live, cached);
  assert.equal(reused.rebuilt, false);
  assert.equal(reused.refusal, null);

  const older = totalsWithCache(live, {
    stamp: { ...totals.stamp, projection: PROJECTION_VERSION - 1 },
    totals,
  });
  assert.equal(older.rebuilt, true);
  assert.equal(older.refusal, 'other-version');

  const moved = await activateStoredEngine({
    storage,
    engine: boot.engine,
    budgetBytes: BIG,
    now: NOW,
  });
  assert.equal(moved.status, 'activated');
  const activatedState = await stored(storage);
  const stale = totalsWithCache(activatedState, cached);
  assert.equal(stale.refusal, 'other-engine', 'the engine marker changed under the cache');
  assert.equal(stale.rebuilt, true);

  const activatedTotals = libraryTotals(activatedState);
  assert.ok(activatedTotals.stamp.engine, 'an activated store stamps its engine');
  const foreign = totalsWithCache(activatedState, {
    stamp: {
      ...activatedTotals.stamp,
      engine: { ...activatedTotals.stamp.engine!, weights: 'someone-else' },
    },
    totals: activatedTotals,
  });
  assert.equal(foreign.refusal, 'other-engine');
  t.diagnostic(
    `F3 stamp: ${totals.stamp.rows} rows at head ${totals.stamp.head}; after activation the same cache is refused`
  );
});

test('a divergence is reported with detail, and the stored record is not touched', async (t) => {
  const { storage, state } = await load('F3');
  const boot = await bootEngine();
  assert.equal(boot.ok, true);
  if (!boot.ok) return;
  installSchedulingEngine(boot.engine);
  await backfillLedger({ storage, engine: boot.engine, budgetBytes: BIG });
  await activateStoredEngine({ storage, engine: boot.engine, budgetBytes: BIG, now: NOW });
  const live = await stored(storage);

  const [wordId] = Object.keys(live.memory).sort();

  // A due date is the learner's, preserved by design: changing one must not be
  // reported as a divergence, or the report would cry wolf on every word.
  const dueOnly: AppState = {
    ...live,
    memory: {
      ...live.memory,
      [wordId]: { ...live.memory[wordId], dueAt: '2099-01-01T00:00:00.000Z' },
    },
  };
  assert.equal(reconcile({ state: dueOnly, now: NOW, limit: 60 }).diverged, 0);

  // A model field is different: the replay claims it, so a disagreement is real.
  const tampered: AppState = {
    ...live,
    memory: {
      ...live.memory,
      [wordId]: {
        ...live.memory[wordId],
        stability: 0.5,
      },
    },
  };
  const before = storage.digest();
  const report = reconcile({ state: tampered, now: NOW, limit: 100 });

  t.diagnostic(
    `tampered stability: ${report.diverged} diverged of ${report.replayed} replayed; ` +
      `first example ${report.examples[0]?.wordId ?? 'none'} ${report.examples[0]?.field} ` +
      `stored ${report.examples[0]?.stored} derived ${report.examples[0]?.derived}`
  );
  assert.equal(report.diverged > 0, true);
  assert.equal(report.examples[0].wordId, wordId);
  assert.equal(report.examples[0].field, 'stability');
  assert.equal(report.examples[0].stored, 0.5);
  assert.equal(storage.digest(), before, 'a report is not a repair');
  assert.match(reconcileLines(report).join(' '), /Nothing was changed/);

  // The real store still reads the untampered record.
  const after = await stored(storage);
  assert.notEqual(after.memory[wordId].stability, 0.5);
});

test('a stamp follows the ledger head, not the clock', async () => {
  const { storage, state } = await load('F3');
  const boot = await bootEngine();
  assert.equal(boot.ok, true);
  if (!boot.ok) return;
  installSchedulingEngine(boot.engine);
  await backfillLedger({ storage, engine: boot.engine, budgetBytes: BIG });
  const live = await stored(storage);

  const before = projectionStamp(live);
  const sameAgain = projectionStamp({ ...live });
  assert.deepEqual(sameAgain, before, 'no write, no new stamp');

  const appended: AppState = {
    ...live,
    ledger: [
      ...(live.ledger ?? []),
      {
        seq: (live.ledger?.at(-1)?.seq ?? 0) + 1,
        id: 'projection-test-row',
        key: 'projection-test',
        wordId: Object.keys(live.memory)[0],
        at: NOW.toISOString(),
        kind: 'answer',
        source: 'review',
        rating: 3,
        correct: true,
        exercise: 'rate',
      },
    ],
  };
  const after = projectionStamp(appended);
  assert.equal(after.head, before.head + 1);
  assert.notEqual(after.checksum, before.checksum);
  assert.equal(totalsWithCache(appended, { stamp: before, totals: libraryTotals(live) }).refusal, 'stale-head');

  await saveLearningStateToStorage(live, storage, rootToken((await readStoredV4Root(storage))!));
  assert.equal(((await stored(storage)).ledger ?? []).length, (state.ledger ?? []).length);
});

function keys(state: AppState): number {
  return Object.keys(state.memory).length;
}
