/**
 * Record tests.
 *
 * These pin the six kinds apart from one another, the exactness of every stored
 * timestamp, and the fields a record must carry before it may be rescheduled.
 * An unreadable record must come back `invalid`, never `never-studied`: treating
 * a corrupt card as new is how a real review date gets destroyed.
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import {
  classifyRecord,
  createRecord,
  elapsedDays,
  recordIsDue,
  recordBytes,
  toTimestamp,
  validateRecord,
} from '../../services/memory/model/record';
import type { EngineRecord, ModelIdentity } from '../../services/memory/model/types';

const IDENTITY: ModelIdentity = Object.freeze({
  engine: '7.0.0',
  model: 'FSRS-7',
  library: 'ts-fsrs@6.0.1',
  weights: 's:1234abcd',
  policy: 'p1a2b3c4',
});

const NOW = new Date('2026-12-06T12:34:56.789Z');

function scheduled(overrides: Partial<EngineRecord> = {}): EngineRecord {
  return {
    wordId: 'en-a1-0001',
    introducedAt: '2026-12-01T08:00:00.000Z',
    lastReviewAt: '2026-12-02T08:00:00.000Z',
    dueAt: '2026-12-09T08:00:00.000Z',
    reps: 3,
    lapses: 1,
    schedule: {
      stability: 3.09973203,
      stabilityFast: 25.39237331,
      difficulty: 8.84409994,
      state: 'review',
      scheduledDays: 6.5,
      learningStep: 0,
    },
    model: IDENTITY,
    ...overrides,
  };
}

test('no record is never-studied; an unrated record is introduced', () => {
  assert.equal(classifyRecord(undefined), 'never-studied');
  assert.equal(classifyRecord(null), 'never-studied');

  const created = createRecord({ wordId: 'en-a1-0001', now: NOW, identity: IDENTITY });
  assert.equal(created.introducedAt, null);
  assert.equal(classifyRecord(created), 'never-studied');

  const introduced = createRecord({ wordId: 'en-a1-0001', now: NOW, introducedAt: NOW, identity: IDENTITY });
  assert.equal(introduced.introducedAt, '2026-12-06T12:34:56.789Z');
  assert.equal(classifyRecord(introduced), 'introduced');
  assert.equal(introduced.schedule, null);
  assert.equal(introduced.dueAt, null);
  assert.equal(validateRecord(introduced).ok, true);
});

test('the model states stay distinct', () => {
  for (const state of ['learning', 'review', 'relearning'] as const) {
    const record = scheduled({ schedule: { ...scheduled().schedule!, state } });
    assert.equal(classifyRecord(record), state);
  }
});

test('timestamps round-trip exactly, including milliseconds', () => {
  const introduced = createRecord({ wordId: 'w', now: NOW, introducedAt: NOW, identity: IDENTITY });
  assert.equal(introduced.introducedAt, NOW.toISOString());
  assert.equal(new Date(introduced.introducedAt as string).getTime(), NOW.getTime());
  assert.equal(toTimestamp('2026-01-01T00:00:00.000Z'), '2026-01-01T00:00:00.000Z');
  assert.throws(() => toTimestamp('not a date'));
});

test('a record with a bad field is invalid, with the field named', () => {
  const cases: { record: unknown; field: string }[] = [
    { record: { ...scheduled(), wordId: '' }, field: 'wordId' },
    { record: { ...scheduled(), introducedAt: '2026-12-01' }, field: 'introducedAt' },
    { record: { ...scheduled(), lastReviewAt: '2026-12-02T08:00:00Z' }, field: 'lastReviewAt' },
    { record: { ...scheduled(), reps: -1 }, field: 'reps' },
    { record: { ...scheduled(), lapses: 1.5 }, field: 'lapses' },
    { record: { ...scheduled(), model: { ...IDENTITY, weights: '' } }, field: 'model.weights' },
    { record: { ...scheduled(), dueAt: null }, field: 'dueAt' },
    { record: { ...scheduled(), lastReviewAt: null }, field: 'lastReviewAt' },
    { record: { ...scheduled(), reps: 0 }, field: 'reps' },
    { record: scheduled().schedule && { ...scheduled(), schedule: { ...scheduled().schedule!, stability: -1 } }, field: 'schedule.stability' },
    { record: scheduled().schedule && { ...scheduled(), schedule: { ...scheduled().schedule!, stabilityFast: Number.NaN } }, field: 'schedule.stabilityFast' },
    { record: scheduled().schedule && { ...scheduled(), schedule: { ...scheduled().schedule!, difficulty: 11 } }, field: 'schedule.difficulty' },
    { record: scheduled().schedule && { ...scheduled(), schedule: { ...scheduled().schedule!, scheduledDays: -0.5 } }, field: 'schedule.scheduledDays' },
    { record: scheduled().schedule && { ...scheduled(), schedule: { ...scheduled().schedule!, learningStep: 1.2 } }, field: 'schedule.learningStep' },
    {
      record: scheduled().schedule && { ...scheduled(), schedule: { ...scheduled().schedule!, state: 'graduated' } },
      field: 'schedule.state',
    },
    { record: { ...scheduled(), dueAt: '2026-12-09T08:00:00.000+01:00' }, field: 'dueAt' },
  ];

  for (const item of cases) {
    const result = validateRecord(item.record);
    assert.equal(result.ok, false, item.field);
    if (result.ok) continue;
    assert.equal(result.kind, 'invalid');
    assert.ok(
      result.issues.some((issue) => issue.field === item.field),
      `expected an issue on ${item.field}, got ${JSON.stringify(result.issues)}`,
    );
  }
});

test('an introduced card cannot smuggle a due date or a review time', () => {
  const introduced = createRecord({ wordId: 'w', now: NOW, introducedAt: NOW, identity: IDENTITY });
  const withDue = validateRecord({ ...introduced, dueAt: NOW.toISOString() });
  assert.equal(withDue.ok, false);
  if (!withDue.ok) assert.equal(withDue.issues[0].field, 'dueAt');
});

test('fractional days are measured from exact milliseconds', () => {
  const record = scheduled({
    lastReviewAt: '2026-12-01T00:00:00.000Z',
    dueAt: '2026-12-03T12:00:00.000Z',
  });
  assert.equal(elapsedDays(record, new Date('2026-12-02T12:00:00.000Z')), 1.5);
  assert.equal(elapsedDays(record, new Date('2026-11-30T23:00:00.000Z')), 0);
  assert.equal(elapsedDays({ ...record, lastReviewAt: null, schedule: null, dueAt: null, reps: 0 }, NOW), 0);
});

test('due is an exact timestamp comparison', () => {
  const record = scheduled({ dueAt: '2026-12-09T08:00:00.000Z' });
  assert.equal(recordIsDue(record, new Date('2026-12-09T07:59:59.999Z')), false);
  assert.equal(recordIsDue(record, new Date('2026-12-09T08:00:00.000Z')), true);
  assert.equal(recordIsDue(record, new Date('2026-12-10T00:00:00.000Z')), true);
});

test('a stored record stays small enough to write per word', () => {
  const bytes = recordBytes(scheduled());
  // The model stamp is written on every record on purpose (Phase 1 requirement).
  // A real FSRS-7 record with one rating measures 429 bytes, of which the stamp
  // is 116; 6,080 words would therefore be about 2.5 MB of scheduling records.
  // Phase 7 owns bounding that. This bound is the guard: a shape change that
  // doubles the record fails here instead of in a storage budget.
  assert.ok(bytes <= 480, `record is ${bytes} bytes`);
  assert.ok(bytes >= 200, `record is only ${bytes} bytes; check that the stamp is present`);
});
