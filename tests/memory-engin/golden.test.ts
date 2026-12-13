/**
 * The FSRS-7 golden test.
 *
 * Every case in `tests/fixtures/fsrs7-golden.ts` is replayed through the real
 * adapter, and every step must match the pinned state exactly: state, stability,
 * fast stability, difficulty, scheduled days, due timestamp, review time and the
 * counters. A refactor that changes the maths — or a policy value changed by
 * accident — fails here.
 *
 * The shapes this file builds on (the adapter's outcome objects) are the same
 * objects 5.1.0 later exposes through `services/memory/policy/schedule.ts`; only
 * the import path changes in WP-03.
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import { bootEngine, resetEngineBoot } from '../../services/memory/model/bootstrap';
import type { SchedulerAdapter } from '../../services/memory/model/adapter';
import type { EngineRecord, ModelIdentity } from '../../services/memory/model/types';
import { FSRS7_GOLDEN, FSRS7_GOLDEN_META } from '../fixtures/fsrs7-golden';
const WORD_UNDER_TEST = 'en-a1-0001';

let adapter: SchedulerAdapter;
let identity: ModelIdentity;

test.before(async () => {
  resetEngineBoot();
  const boot = await bootEngine();
  assert.equal(boot.ok, true, boot.ok ? '' : JSON.stringify(boot.error));
  if (!boot.ok) throw new Error('boot failed');
  adapter = boot.engine.adapter;
  identity = boot.engine.identity;
});

test('the golden file was generated for this engine, weights and policy', () => {
  assert.equal(FSRS7_GOLDEN_META.engine, identity.engine);
  assert.equal(FSRS7_GOLDEN_META.model, identity.model);
  assert.equal(FSRS7_GOLDEN_META.library, identity.library);
  assert.equal(FSRS7_GOLDEN_META.weights, identity.weights);
  assert.equal(FSRS7_GOLDEN_META.policy, identity.policy);
  assert.ok(FSRS7_GOLDEN_META.cases >= 10, `only ${FSRS7_GOLDEN_META.cases} cases`);
  assert.ok(FSRS7_GOLDEN_META.steps >= 50, `only ${FSRS7_GOLDEN_META.steps} steps`);
});

function stateOf(record: EngineRecord) {
  return {
    state: record.state ?? null,
    stability: record.stability ?? 0,
    stabilityFast: record.stabilityFast ?? 0,
    difficulty: record.difficulty ?? 0,
    scheduledDays: record.scheduledDays ?? 0,
    dueAt: record.dueAt,
    lastReviewAt: record.lastReviewAt,
    reps: record.reps,
    lapses: record.lapses,
  };
}

for (const goldenCase of FSRS7_GOLDEN) {
  test(`golden: ${goldenCase.name}`, () => {
    const created = adapter.create({
      wordId: goldenCase.wordId,
      now: new Date(goldenCase.introducedAt ?? goldenCase.steps[0]?.at ?? Date.now()),
      introducedAt: goldenCase.introducedAt ? new Date(goldenCase.introducedAt) : null,
    });
    assert.equal(created.ok, true, created.ok ? '' : JSON.stringify(created.error));
    if (!created.ok) return;

    let record = created.record;
    let lastLog = null;
    let beforeLast = null;

    for (const step of goldenCase.steps) {
      const result = adapter.rate(WORD_UNDER_TEST, record, step.rating, new Date(step.at));
      assert.equal(result.ok, true, result.ok ? '' : `${step.at}: ${JSON.stringify(result.error)}`);
      if (!result.ok) return;

      assert.deepEqual(stateOf(result.record), step.expect, `${step.at} rating ${step.rating}`);
      assert.equal(result.event.at, step.eventAt, `${step.at} event time`);
      assert.ok(
        Math.abs(result.intervalDays - step.intervalDays) < 1e-9,
        `${step.at} intervalDays ${result.intervalDays} != ${step.intervalDays}`,
      );

      const validation = adapter.validate(WORD_UNDER_TEST, result.record);
      assert.equal(validation.ok, true, `${step.at}: ${JSON.stringify(validation.ok ? null : validation.issues)}`);

      beforeLast = record;
      lastLog = result.log;
      record = result.record;
    }

    if (goldenCase.rollback && lastLog) {
      const back = adapter.rollback(WORD_UNDER_TEST, record, lastLog);
      assert.equal(back.ok, true, back.ok ? '' : JSON.stringify(back.error));
      if (!back.ok) return;
      assert.deepEqual(stateOf(back.record), goldenCase.rollback.restored, 'rolled back record');
      assert.deepEqual(
        stateOf(back.record),
        goldenCase.rollback.expectsReturnTo,
        'rollback returns the pre-rating state exactly',
      );
    }
  });
}

test('the golden cases cover every rating and every state', () => {
  const ratings = new Set<number>();
  const states = new Set<string | null>();
  for (const goldenCase of FSRS7_GOLDEN) {
    for (const step of goldenCase.steps) {
      ratings.add(step.rating);
      states.add(step.expect.state);
    }
  }
  assert.deepEqual([...ratings].sort(), [1, 2, 3, 4]);
  assert.ok(states.has('learning'));
  assert.ok(states.has('review'));
  assert.ok(states.has('relearning'));
});
