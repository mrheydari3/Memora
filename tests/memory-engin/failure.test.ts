/**
 * What a scheduler failure does to stored state.
 *
 * The answer must be: nothing. The card keeps its exact bytes, no review event
 * exists to append, and the failure is a typed value the caller can show. These
 * tests break the scheduler on purpose and compare the state before and after.
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import { DefaultScheduler } from 'ts-fsrs';
import { bootEngine, resetEngineBoot, type RawScheduler } from '../../services/memory/model/bootstrap';
import { classifyRecord } from '../../services/memory/model/record';
import type { EngineRecord, ReviewEvent } from '../../services/memory/model/types';
const WORD_UNDER_TEST = 'en-a1-0001';

const T0 = new Date('2026-01-01T00:00:00.000Z');

async function bootWith(mutate: (real: RawScheduler) => RawScheduler) {
  const real = await DefaultScheduler({ version: 'FSRS-7' });
  const broken = mutate(real);
  return bootEngine({
    policy: { desiredRetention: 0.89 },
    attempts: 1,
    schedulerFactory: async () => broken,
  });
}

test.beforeEach(() => resetEngineBoot());

test('a failing review leaves the record byte-identical and emits no event', async () => {
  const boot = await bootWith((real) => ({
    ...real,
    review: () => {
      throw new Error('scheduler exploded');
    },
  }) as unknown as RawScheduler);
  assert.equal(boot.ok, true);
  if (!boot.ok) return;

  const created = boot.engine.adapter.create({ wordId: 'en-a1-0001', now: T0, introducedAt: T0 });
  assert.equal(created.ok, true);
  if (!created.ok) return;

  // The store the caller owns: a record and a ledger. Only a success may touch it.
  const store: { record: EngineRecord; events: ReviewEvent[] } = { record: created.record, events: [] };
  const before = JSON.stringify(store);

  const result = boot.engine.adapter.rate(WORD_UNDER_TEST, store.record, 3, T0);
  assert.equal(result.ok, false);
  if (result.ok) return;
  assert.equal(result.error.code, 'scheduler-failed');
  assert.match(result.error.cause ?? '', /scheduler exploded/);
  assert.equal('record' in result, false);
  assert.equal('event' in result, false);
  assert.equal('log' in result, false);

  assert.equal(JSON.stringify(store), before);
  assert.equal(store.events.length, 0);
  assert.equal(classifyRecord(store.record), 'introduced');
  assert.equal(store.record.reps, 0);
  assert.equal(store.record.state, null);
});

test('a failing review on a scheduled card keeps its stability and due date', async () => {
  // Boot a healthy engine first to produce a real scheduled card.
  const healthy = await bootEngine({ policy: { desiredRetention: 0.88 } });
  assert.equal(healthy.ok, true);
  if (!healthy.ok) return;
  const created = healthy.engine.adapter.create({ wordId: 'en-a1-0002', now: T0, introducedAt: T0 });
  assert.equal(created.ok, true);
  if (!created.ok) return;
  const first = healthy.engine.adapter.rate(WORD_UNDER_TEST, created.record, 3, T0);
  assert.equal(first.ok, true);
  if (!first.ok) return;

  resetEngineBoot();
  const boot = await bootWith((real) => ({
    ...real,
    review: () => {
      throw new Error('still down');
    },
  }) as unknown as RawScheduler);
  assert.equal(boot.ok, true);
  if (!boot.ok) return;

  const before = JSON.stringify(first.record);
  const result = boot.engine.adapter.rate(WORD_UNDER_TEST, first.record, 1, new Date('2026-01-02T00:00:00.000Z'));
  assert.equal(result.ok, false);
  assert.equal(JSON.stringify(first.record), before);
  assert.equal(first.record.stability, first.record.stability);
  assert.equal(classifyRecord(first.record), 'learning');
});

test('a failing preview and a failing retrievability are typed too', async () => {
  const boot = await bootWith((real) => ({
    ...real,
    preview: () => {
      throw new Error('preview down');
    },
    model: {
      ...real.model,
      forgettingCurve: () => {
        throw new Error('curve down');
      },
    },
  }) as unknown as RawScheduler);
  assert.equal(boot.ok, true);
  if (!boot.ok) return;

  const created = boot.engine.adapter.create({ wordId: 'en-a1-0003', now: T0, introducedAt: T0 });
  assert.equal(created.ok, true);
  if (!created.ok) return;
  const rated = boot.engine.adapter.rate(WORD_UNDER_TEST, created.record, 3, T0);
  assert.equal(rated.ok, true);
  if (!rated.ok) return;

  const preview = boot.engine.adapter.preview(WORD_UNDER_TEST, rated.record, T0);
  assert.equal(preview.ok, false);
  if (!preview.ok) assert.equal(preview.error.code, 'scheduler-failed');

  const retrievability = boot.engine.adapter.retrievability(WORD_UNDER_TEST, rated.record, new Date(rated.record.dueAt as string));
  assert.equal(retrievability.ok, false);
  if (!retrievability.ok) assert.equal(retrievability.error.code, 'scheduler-failed');
});

test('a corrupt record is refused instead of being treated as new', async () => {
  const boot = await bootEngine({ policy: { desiredRetention: 0.87 } });
  assert.equal(boot.ok, true);
  if (!boot.ok) return;
  const created = boot.engine.adapter.create({ wordId: 'en-a1-0004', now: T0, introducedAt: T0 });
  assert.equal(created.ok, true);
  if (!created.ok) return;
  const corrupted = {
    ...created.record,
      stability: Number.NaN,
      stabilityFast: 1,
      difficulty: 5,
      state: 'review',
      scheduledDays: 1,
      learningStep: 0,
    dueAt: created.record.introducedAt,
    lastReviewAt: created.record.introducedAt,
    reps: 1,
  } as EngineRecord;

  const before = JSON.stringify(corrupted);
  const result = boot.engine.adapter.rate(WORD_UNDER_TEST, corrupted, 3, T0);
  assert.equal(result.ok, false);
  if (!result.ok) assert.equal(result.error.code, 'invalid-record');
  assert.equal(JSON.stringify(corrupted), before);
  assert.equal(classifyRecord(corrupted), 'invalid');

  const due = boot.engine.adapter.due(WORD_UNDER_TEST, corrupted, T0);
  assert.equal(due.ok, false);
  const preview = boot.engine.adapter.preview(WORD_UNDER_TEST, corrupted, T0);
  assert.equal(preview.ok, false);
});
