/**
 * Adapter surface tests.
 *
 * These run the real FSRS-7 scheduler (the same bootstrap the app uses) and
 * check the seam itself: every listed operation, fractional days, exact
 * timestamps, replay parity with sequential rating, and an exact rollback.
 */

import test from 'node:test';
import { identityFromStamp } from '../../services/memory/model/identity';
import assert from 'node:assert/strict';
import { bootEngine, resetEngineBoot } from '../../services/memory/model/bootstrap';
import type { SchedulerAdapter } from '../../services/memory/model/adapter';
import type { EngineRecord } from '../../services/memory/model/types';
const WORD_UNDER_TEST = 'en-a1-0001';

const T0 = new Date('2026-01-01T00:00:00.000Z');

let adapter: SchedulerAdapter;

test.beforeEach(async () => {
  resetEngineBoot();
  const boot = await bootEngine();
  assert.equal(boot.ok, true, boot.ok ? '' : JSON.stringify(boot.error));
  if (!boot.ok) throw new Error('boot failed');
  adapter = boot.engine.adapter;
});

function introduced(): EngineRecord {
  const created = adapter.create({ wordId: 'en-a1-0001', now: T0, introducedAt: T0 });
  assert.equal(created.ok, true);
  if (!created.ok) throw new Error('create failed');
  return created.record;
}

function rated(record: EngineRecord, rating: 1 | 2 | 3 | 4, at: Date) {
  const result = adapter.rate(WORD_UNDER_TEST, record, rating, at);
  assert.equal(result.ok, true, result.ok ? '' : JSON.stringify(result.error));
  if (!result.ok) throw new Error('rate failed');
  return result;
}

test('create keeps never-studied and introduced apart', () => {
  const untouched = adapter.create({ wordId: 'en-a1-0002', now: T0 });
  assert.equal(untouched.ok, true);
  if (!untouched.ok) return;
  assert.equal(adapter.validate(WORD_UNDER_TEST, untouched.record).ok && adapter.validate(WORD_UNDER_TEST, untouched.record).kind, 'never-studied');

  const shown = introduced();
  const check = adapter.validate(WORD_UNDER_TEST, shown);
  assert.equal(check.ok && check.kind, 'introduced');
});

test('create rejects a missing word id and an invalid clock', () => {
  assert.equal(adapter.create({ wordId: '', now: T0 }).ok, false);
  assert.equal(adapter.create({ wordId: 'w', now: new Date('nope') }).ok, false);
  const badIntroduced = adapter.create({ wordId: 'w', now: T0, introducedAt: new Date('nope') });
  assert.equal(badIntroduced.ok, false);
  if (!badIntroduced.ok) assert.equal(badIntroduced.error.code, 'invalid-input');
});

test('preview offers the four ratings in order with fractional day steps', () => {
  const preview = adapter.preview(WORD_UNDER_TEST, introduced(), T0);
  assert.equal(preview.ok, true);
  if (!preview.ok) return;
  assert.deepEqual(
    preview.items.map((item) => item.rating),
    [1, 2, 3, 4],
  );
  for (const item of preview.items) {
    assert.ok(new Date(item.dueAt).getTime() > T0.getTime());
    assert.ok(item.scheduledDays >= 0);
  }
  const good = preview.items.find((item) => item.rating === 3);
  assert.ok(good);
  if (!good) return;
  // 10-minute learning step: fractional, not one whole day.
  assert.ok(good.scheduledDays > 0.005 && good.scheduledDays < 0.015, `scheduledDays ${good.scheduledDays}`);
  assert.ok(Math.abs(good.intervalDays - 10 / 1440) < 0.002, `intervalDays ${good.intervalDays}`);
  assert.equal(good.state, 'learning');
});

test('rate stores FSRS-7 state with exact timestamps and a model stamp', () => {
  const result = rated(introduced(), 3, T0);
  const record = result.record;
  assert.equal(record.state, 'learning');
  assert.ok((record.stability ?? 0) > 0);
  assert.ok((record.stabilityFast ?? 0) > 0);
  assert.ok((record.difficulty ?? 0) >= 1 && (record.difficulty ?? 0) <= 10);
  assert.equal(record.reps, 1);
  assert.equal(record.lapses, 0);
  assert.equal(record.introducedAt, T0.toISOString());
  assert.equal(record.lastReviewAt, T0.toISOString());
  assert.match(record.dueAt ?? '', /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/);
  const stamp = identityFromStamp(record.model);
  assert.ok(stamp);
  assert.equal(stamp.engine, '7.0.0');
  assert.equal(stamp.model, 'FSRS-7');
  assert.equal(stamp.library, 'ts-fsrs@6.0.1');
  assert.match(stamp.weights, /^s:[0-9a-f]{8}$/);
  assert.match(stamp.policy, /^p[0-9a-f]{8}$/);

  assert.equal(result.event.kind, 'review');
  assert.equal(result.event.wordId, 'en-a1-0001');
  assert.equal(result.event.rating, 3);
  assert.equal(result.event.at, T0.toISOString());
  assert.deepEqual(identityFromStamp(record.model), { ...result.event.model });
  assert.equal(result.log.reviewedAt, T0.toISOString());
  assert.equal(result.log.rating, 3);
  assert.equal(result.log.state, 0);
});

test('the rate result validates as the state it reports', () => {
  const first = rated(introduced(), 3, T0);
  const check = adapter.validate(WORD_UNDER_TEST, first.record);
  assert.equal(check.ok, true);
  if (!check.ok) return;
  assert.equal(check.kind, first.record.state);

  const second = rated(first.record, 3, new Date(first.record.dueAt as string));
  const secondCheck = adapter.validate(WORD_UNDER_TEST, second.record);
  assert.equal(secondCheck.ok && secondCheck.kind, 'review');
});

test('retrievability is undefined before the first rating and matches the model after it', () => {
  const before = adapter.retrievability(WORD_UNDER_TEST, introduced(), T0);
  assert.equal(before.ok, true);
  if (!before.ok) return;
  assert.equal(before.value, null);

  const first = rated(introduced(), 3, T0);
  const at = new Date(first.record.dueAt as string);
  const second = rated(first.record, 3, at);
  const dueAt = new Date(second.record.dueAt as string);
  const after = adapter.retrievability(WORD_UNDER_TEST, second.record, dueAt);
  assert.equal(after.ok, true);
  if (!after.ok) return;
  assert.ok(after.value !== null);
  assert.ok(
    (after.value as number) > 0.85 && (after.value as number) < 0.95,
    `retrievability ${String(after.value)}`,
  );
  assert.ok(Math.abs(after.elapsedDays - (dueAt.getTime() - at.getTime()) / 86_400_000) < 1e-9);
});

test('due distinguishes never studied, introduced, early and due', () => {
  const untouched = adapter.create({ wordId: 'en-a1-0003', now: T0 });
  assert.equal(untouched.ok, true);
  if (untouched.ok) {
    const state = adapter.due(WORD_UNDER_TEST, untouched.record, T0);
    assert.equal(state.ok && state.kind, 'never-studied');
    assert.equal(state.ok && state.due, false);
  }

  const shown = adapter.due(WORD_UNDER_TEST, introduced(), T0);
  assert.equal(shown.ok && shown.kind, 'introduced');
  assert.equal(shown.ok && shown.due, true);
  assert.equal(shown.ok && shown.dueAt, null);

  const first = rated(introduced(), 3, T0);
  const dueAt = new Date(first.record.dueAt as string);
  const early = adapter.due(WORD_UNDER_TEST, first.record, new Date(dueAt.getTime() - 1));
  assert.equal(early.ok && early.due, false);
  const onTime = adapter.due(WORD_UNDER_TEST, first.record, dueAt);
  assert.equal(onTime.ok && onTime.due, true);
  assert.equal(onTime.ok && onTime.dueAt, first.record.dueAt);
});

test('replay reproduces sequential rating exactly', () => {
  const history = [
    { rating: 3 as const, at: T0 },
    { rating: 3 as const, at: new Date('2026-01-01T00:10:00.000Z') },
    { rating: 4 as const, at: new Date('2026-01-29T00:10:00.000Z') },
    { rating: 1 as const, at: new Date('2026-02-26T00:10:00.000Z') },
  ];

  let sequential = introduced();
  for (const row of history) sequential = rated(sequential, row.rating, row.at).record;

  const replay = adapter.replay({
    wordId: 'en-a1-0001',
    now: history[history.length - 1].at,
    history,
    introducedAt: T0,
  });
  assert.equal(replay.ok, true, replay.ok ? '' : JSON.stringify(replay.error));
  if (!replay.ok) return;
  assert.equal(replay.steps, history.length);
  assert.deepEqual(replay.record, sequential);
  assert.equal(replay.events.length, history.length);
  assert.equal(replay.logs.length, history.length);
  assert.equal(replay.events[1].at, history[1].at.toISOString());
});

test('replay accepts an empty history and rejects out-of-order rows', () => {
  const empty = adapter.replay({ wordId: 'w', now: T0, history: [] });
  assert.equal(empty.ok, true);
  if (empty.ok) assert.equal(empty.steps, 0);

  const backwards = adapter.replay({
    wordId: 'w',
    now: new Date('2026-01-03T00:00:00.000Z'),
    history: [
      { rating: 3, at: new Date('2026-01-02T00:00:00.000Z') },
      { rating: 3, at: new Date('2026-01-01T00:00:00.000Z') },
    ],
  });
  assert.equal(backwards.ok, false);
  if (!backwards.ok) assert.equal(backwards.error.details?.field, 'history[1].at');

  const future = adapter.replay({
    wordId: 'w',
    now: T0,
    history: [{ rating: 3, at: new Date('2026-01-02T00:00:00.000Z') }],
  });
  assert.equal(future.ok, false);
});

test('rollback restores the exact previous record, including to introduced', () => {
  const before = introduced();
  const first = rated(before, 3, T0);
  const back = adapter.rollback(WORD_UNDER_TEST, first.record, first.log);
  assert.equal(back.ok, true, back.ok ? '' : JSON.stringify(back.error));
  if (!back.ok) return;
  assert.deepEqual(back.record, before);

  const second = rated(first.record, 3, new Date(first.record.dueAt as string));
  const backAgain = adapter.rollback(WORD_UNDER_TEST, second.record, second.log);
  assert.equal(backAgain.ok, true);
  if (!backAgain.ok) return;
  assert.deepEqual(backAgain.record, first.record);
  assert.equal(backAgain.record.state, 'learning');
});

test('a card with no rating has nothing to roll back', () => {
  const result = adapter.rollback(WORD_UNDER_TEST, introduced(), {
    cardId: 'en-a1-0001',
    rating: 3,
    reviewedAt: T0.toISOString(),
    state: 0,
    scheduleStatus: 'new',
    dueAt: T0.toISOString(),
    lastReviewAt: null,
    stability: 0,
    stabilityFast: 0,
    difficulty: 0,
    scheduledDays: 0,
    learningStep: 0,
  });
  assert.equal(result.ok, false);
  if (!result.ok) assert.equal(result.error.code, 'not-scheduled');
});

test('an invalid rating is rejected without touching the card', () => {
  const record = introduced();
  const snapshot = JSON.stringify(record);
  for (const rating of [0, 5, 2.5, '3', null]) {
    const result = adapter.rate(WORD_UNDER_TEST, record, rating as never, T0);
    assert.equal(result.ok, false, String(rating));
    if (!result.ok) assert.equal(result.error.code, 'invalid-input');
  }
  assert.equal(JSON.stringify(record), snapshot);
});

test('elapsed days are fractional and never negative', () => {
  const first = rated(introduced(), 3, T0);
  const later = new Date(T0.getTime() + 36 * 60 * 60 * 1000);
  assert.equal(adapter.elapsedDays(first.record, later), 1.5);
  assert.equal(adapter.elapsedDays(first.record, T0), 0);
});

test('parameter sets and diagnostics report the running model and weights', () => {
  const sets = adapter.parameterSets();
  assert.equal(sets.active.id, adapter.policy.id);
  assert.equal(sets.active.desiredRetention, 0.9);
  assert.equal(sets.active.maximumIntervalDays, 36500);
  assert.deepEqual([...sets.active.learningSteps], ['1m', '10m']);
  assert.equal(sets.weights.source, 'shipped');
  assert.equal(sets.weights.count, 34);
  assert.equal(sets.available[0].id, 'fsrs7-shipped');
  assert.equal(sets.library, 'ts-fsrs@6.0.1');
  assert.equal(sets.model, 'FSRS-7');

  const diagnostics = adapter.diagnostics();
  assert.equal(diagnostics.model, 'FSRS-7');
  assert.equal(diagnostics.fractionalDays, true);
  assert.equal(diagnostics.cardIdScheme, 'wordId');
  assert.equal(Object.values(diagnostics.capabilities).every(Boolean), true);
  assert.equal(Object.isFrozen(diagnostics), true);
});

test('the record stamp follows the identity the adapter reports', () => {
  const record = rated(introduced(), 3, T0).record;
  assert.deepEqual(identityFromStamp(record.model), { ...adapter.identity });
  assert.equal(identityFromStamp(record.model)?.policy, adapter.policy.id);
});
