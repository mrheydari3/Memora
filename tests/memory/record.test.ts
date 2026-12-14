/**
 * The record rules that outlived the FSRS-6 scheduler, on the one stored record.
 *
 * `services/engines/memory.test.ts` was deleted with FSRS-6 in WP-04. Six of its
 * ten tests were not about FSRS-6 arithmetic: they held the rules that decide
 * whether a stored record may be believed and rescheduled. Those rules still
 * exist, now against `EngineRecord`, so the tests that protect them live here.
 *
 * Since WP-05 the record is the only stored shape: `schedule` and `model` are
 * required, the four counters moved to `legacy` (or to the ledger), and there is
 * no flat `Memory` to translate from. Every claim below is about the record the
 * app saves.
 *
 * The arithmetic those tests also covered — previews, intervals, the preset —
 * lives in `tests/memory-engin/golden.test.ts`, `policy.test.ts` and
 * `tests/memory/schedule.test.ts`.
 */

import test from 'node:test';
import { stampModelName } from '../../services/memory/model/identity';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { bootEngine } from '../../services/memory/model/bootstrap';
import { installSchedulingEngine } from '../../services/memory/model/live';
import { scheduleAnswer } from '../../services/memory/policy/schedule';
import {
  classifyRecord,
  createRecord,
  isCorruptRecord,
  recordIsDue,
  recordIsOverdue,
  recordStateName,
  sanitizeRecord,
  validateRecord,
} from '../../services/memory/model/record';
import { countsOf, fromV4Record } from '../../services/memory/model/legacyStore';
import type { EngineRecord, ModelIdentity } from '../../services/memory/model/types';

const NOW = new Date('2026-12-13T12:00:00.000Z');
const WORD = 'en-a1-0001';

const IDENTITY: ModelIdentity = {
  engine: '7.0.0',
  model: 'FSRS-7',
  library: 'ts-fsrs@6.0.1',
  weights: 's:1234abcd',
  policy: 'p1a2b3c4',
};

test.before(async () => {
  const boot = await bootEngine();
  assert.ok(boot.ok, 'the shipped scheduler boots');
  installSchedulingEngine(boot.ok ? boot.engine : null);
});

/** A record that a scheduler has rated: every field is already believable. */
function validRecord(): EngineRecord {
  return {
    introducedAt: '2026-11-01T08:00:00.000Z',
    lastReviewAt: '2026-12-13T08:00:00.000Z',
    dueAt: '2026-12-20T08:00:00.000Z',
    reps: 4,
    lapses: 1,
      stability: 12.5,
      stabilityFast: 18.25,
      difficulty: 5.25,
      state: 'review',
      scheduledDays: 7,
      learningStep: 0,
    model: IDENTITY,
    legacy: { exposures: 9, correct: 6, wrong: 2, lastRating: 3 },
  };
}

function scheduledRecord(): EngineRecord {
  return {
    introducedAt: '2026-12-01T08:00:00.000Z',
    lastReviewAt: '2026-12-02T08:00:00.000Z',
    dueAt: '2026-12-09T08:00:00.000Z',
    reps: 3,
    lapses: 1,
      stability: 3.09973203,
      stabilityFast: 25.39237331,
      difficulty: 8.84409994,
      state: 'review',
      scheduledDays: 6.5,
      learningStep: 0,
    model: IDENTITY,
  };
}

/** A saved record that needs no repair: the shape `validateRecord` accepts. */
function storedRecord(): EngineRecord {
  return {
    introducedAt: '2026-12-01T08:00:00.000Z',
    lastReviewAt: '2026-12-13T08:00:00.000Z',
    dueAt: '2026-12-20T08:00:00.000Z',
    reps: 4,
    lapses: 1,
      stability: 12.5,
      stabilityFast: 7.4,
      difficulty: 5.25,
      state: 'review',
      scheduledDays: 7,
      learningStep: 0,
    model: { engine: '7.0.0', model: 'FSRS-7', library: 'ts-fsrs@6.0.1', weights: 's:test', policy: 'ptest' },
  };
}

test('valid historical parameters pass through sanitisation unchanged', () => {
  const input = validRecord();
  const output = sanitizeRecord(input);
  assert.deepEqual(output, input);
  assert.equal(isCorruptRecord(input), false);
});

test('a Review record with negative parameters resets to a safe introduced card', () => {
  const broken: EngineRecord = {
    ...validRecord(),
      stability: -3,
      stabilityFast: 4,
      difficulty: Number.NaN,
      state: 'review',
      scheduledDays: 7,
      learningStep: 4,
  };
  assert.equal(isCorruptRecord(broken), true);
  const safe = sanitizeRecord(broken);
  // The schedule is dropped, not repaired with invented numbers, and the card is
  // an introduced one: it has no due date and no last review to misfile.
  assert.equal(safe.state, null);
  assert.equal(safe.dueAt, null);
  assert.equal(safe.lastReviewAt, null);
  assert.equal(recordStateName(safe), 'New');
  assert.equal(classifyRecord(safe), 'introduced');
  // The learner's history is not part of the schedule: it stays exactly as it was.
  assert.equal(safe.reps, broken.reps);
  assert.equal(safe.introducedAt, broken.introducedAt);
  assert.deepEqual(countsOf(safe, null), countsOf(broken, null));
});

test('unknown states degrade through a whole record, never throw', () => {
  const unknown = {
    ...validRecord(),
    state: 'graduated',
  } as unknown as EngineRecord;
  assert.equal(isCorruptRecord(unknown), true);

  const safe = sanitizeRecord(unknown);
  assert.equal(safe.state, null);
  assert.equal(safe.dueAt, null);
  assert.equal(recordStateName(safe), 'New');
  assert.equal(countersKept(safe), true);
});

/** The four saved counters came through the repair untouched. */
function countersKept(record: EngineRecord): boolean {
  const counts = countsOf(record, null);
  return counts.exposures === 9 && counts.correct === 6 && counts.wrong === 2 && counts.lastRating === 3;
}

test('a nonsense counter is refused by validation, not quietly believed', () => {
  const nonsense = {
    ...validRecord(),
    legacy: { ...validRecord().legacy, lastRating: 9 },
  } as unknown as EngineRecord;
  const checked = validateRecord(nonsense);
  assert.equal(checked.ok, false);
  if (checked.ok) return;
  assert.ok(
    checked.issues.some((issue) => issue.field === 'legacy.lastRating'),
    JSON.stringify(checked.issues),
  );
});

test('an unreadable due date stays reachable instead of stranding the card', () => {
  const unreadable: EngineRecord = { ...validRecord(), dueAt: 'not a date' };
  // Treating it as "not due" made the card unreachable for ever; the next
  // answer is what repairs a record, so the card has to stay answerable.
  assert.equal(recordIsDue(unreadable, NOW), true);
  assert.equal(recordIsOverdue(unreadable, NOW), false);

  const future: EngineRecord = { ...validRecord(), dueAt: '2027-01-01T00:00:00.000Z' };
  assert.equal(recordIsDue(future, NOW), false);
  const fresh = createRecord({ now: NOW, identity: IDENTITY });
  assert.equal(recordIsDue(fresh, NOW), false, 'a new card is not due');
});

test('a corrupt schedule is repaired and reported, with its counters kept', () => {
  const corrupt: EngineRecord = {
    ...storedRecord(),
    legacy: { exposures: 9, correct: 6, wrong: 2, lastRating: 2 },
      stability: 0,
      stabilityFast: 4,
      difficulty: 0,
      state: 'review',
      scheduledDays: 7,
      learningStep: 0,
  };
  assert.equal(isCorruptRecord(corrupt), true);

  const outcome = scheduleAnswer({ wordId: WORD, record: corrupt, rating: 3, now: NOW });
  assert.equal(outcome.ok, true);
  if (!outcome.ok) return;
  assert.equal(outcome.repaired, true, 'the repair is reported, not hidden');
  assert.ok(outcome.record.reps >= corrupt.reps + 1, 'history is kept, not reset');
  assert.equal(outcome.record.introducedAt, corrupt.introducedAt);
  // The counters are the learner's: the repair keeps every saved crossing and
  // the one answer behind it adds exactly one. A repair is not a reset.
  const before = countsOf(corrupt, null);
  const after = countsOf(outcome.record, null);
  assert.equal(after.exposures, before.exposures + 1, 'the answer is counted');
  assert.equal(after.correct, before.correct + 1, 'Good is a correct answer');
  assert.equal(after.wrong, before.wrong, 'the repair invents no wrong answer');
  assert.equal(after.lastRating, 3, 'the grade survives the repair');
});

test('a valid record is never reported as repaired', () => {
  const first = scheduleAnswer({ wordId: WORD, record: undefined, rating: 3, now: NOW });
  assert.equal(first.ok, true);
  if (!first.ok) return;
  assert.equal(first.repaired, false);

  const second = scheduleAnswer({ wordId: WORD, record: first.record, rating: 4, now: NOW });
  assert.equal(second.ok, true);
  if (!second.ok) return;
  assert.equal(second.repaired, false, 'a healthy card is not a repair');
  assert.equal(second.record.reps, first.record.reps + 1);
});

/* ------------------------------------------------------------------------- *
 * WP-05 — one stored record
 * ------------------------------------------------------------------------- */

test('an FSRS-7 record without a fast trace is invalid, and never filled in', () => {
  const fast = scheduledRecord().stabilityFast;
  assert.ok(typeof fast === 'number' && fast > 0, 'the fixture carries a fast trace');
  const { stabilityFast: _dropped, ...withoutFast } = scheduledRecord();
  const record: EngineRecord = { ...withoutFast, stabilityFast: null };

  const checked = validateRecord(record);
  assert.equal(checked.ok, false);
  if (checked.ok) return;
  assert.equal(checked.kind, 'invalid');
  assert.ok(
    checked.issues.some((issue) => issue.field === 'stabilityFast'),
    JSON.stringify(checked.issues),
  );

  // The boundary refuses it: a missing fast trace is never converted.
  const refused = scheduleAnswer({ wordId: WORD, record, rating: 3, now: NOW });
  assert.equal(refused.ok, false);
  if (refused.ok) return;
  assert.equal(refused.reason, 'invalid-record');

  // A pre-5.1.0 record is accepted by validation: it has a schedule, no fast
  // trace, and a stamp that does not claim FSRS-7.
  const legacy: EngineRecord = { ...record, model: { ...IDENTITY, model: 'FSRS-6' } };
  assert.equal(classifyRecord(legacy), 'review', 'an old record is still a record');

  // A fresh card is not a legacy record: there is nothing to convert.
  const first = scheduleAnswer({ wordId: WORD, record: undefined, rating: 3, now: NOW });
  assert.equal(first.ok, true);
});

test('a record round-trips through JSON with every timestamp exact', () => {
  const record = scheduledRecord();
  const round = JSON.parse(JSON.stringify(record));
  assert.deepEqual(round, record);
  assert.equal(round.introducedAt, '2026-12-01T08:00:00.000Z');
  assert.equal(round.lastReviewAt, '2026-12-02T08:00:00.000Z');
  assert.equal(round.dueAt, '2026-12-09T08:00:00.000Z');
  assert.equal(new Date(round.dueAt).getTime(), Date.parse(record.dueAt as string));
});

test('the six record kinds stay apart', () => {
  const base = scheduledRecord();
  const kinds: [unknown, string][] = [
    [undefined, 'never-studied'],
    [
      {
        ...base,
        introducedAt: null,
        state: null,
        stability: null,
        stabilityFast: null,
        difficulty: null,
        scheduledDays: null,
        learningStep: null,
        dueAt: null,
        lastReviewAt: null,
        reps: 0,
        lapses: 0,
      },
      'never-studied',
    ],
    [
      {
        ...base,
        state: null,
        stability: null,
        stabilityFast: null,
        difficulty: null,
        scheduledDays: null,
        learningStep: null,
        dueAt: null,
        lastReviewAt: null,
        reps: 0,
        lapses: 0,
      },
      'introduced',
    ],
    [{ ...base, state: 'learning' }, 'learning'],
    [base, 'review'],
    [{ ...base, state: 'relearning' }, 'relearning'],
    // A record never repeats its word: the map key is the one place it lives.
    [{ ...base, wordId: 'en-a1-0001' } as never, 'invalid'],
  ];
  for (const [record, kind] of kinds) {
    assert.equal(classifyRecord(record as never), kind, JSON.stringify(record));
  }
});

test('a 5.0.10 store opens with every count exactly as it was saved', () => {
  const root = JSON.parse(
    readFileSync(join(process.cwd(), 'tests/fixtures/store-5.0.10.json'), 'utf8')
  ) as {
    version: number;
    learning: {
      memory: Record<string, Parameters<typeof fromV4Record>[1]>;
      reviews: unknown[];
      engine?: unknown;
    };
  };

  const stored = root.learning.memory;
  assert.ok(Object.keys(stored).length > 0, 'the fixture holds words');
  assert.equal(root.learning.engine, undefined, 'the fixture is a pre-5.1.0 store');

  for (const [wordId, flat] of Object.entries(stored)) {
    const record = fromV4Record(wordId, flat);
    assert.equal(classifyRecord(record) !== 'invalid', true);

    // Scheduling state is copied, not recomputed.
    assert.equal(record.introducedAt, flat.introducedAt);
    assert.equal(record.lastReviewAt, flat.lastReview);
    assert.equal(record.dueAt, flat.due);
    assert.equal(record.reps, flat.reps);
    assert.equal(record.lapses, flat.lapses);
    assert.ok(record.state !== null);
    if (record.state !== null) {
      assert.equal(record.stability, flat.stability);
      assert.equal(record.difficulty, flat.difficulty);
      assert.equal(record.scheduledDays, flat.scheduledDays);
      assert.equal(record.learningStep, flat.learningSteps);
    }

    // No model is invented: FSRS-6 wrote it, and there is no fast trace to copy.
    assert.equal(stampModelName(record.model), 'FSRS-6');
    assert.equal(record.stabilityFast, null);

    // The four counters survive, though the store has no ledger to re-derive
    // them from, and they are what a surface shows.
    assert.deepEqual(
      countsOf(record, null),
      {
        exposures: flat.exposures ?? 0,
        correct: flat.correct ?? 0,
        wrong: flat.wrong ?? 0,
        lastRating: flat.lastRating ?? null,
      },
      wordId
    );

    // The old record is valid, and the scheduler refuses it: never converted.
    assert.notEqual(classifyRecord(record), 'invalid', wordId);
    const refused = scheduleAnswer({ wordId, record, rating: 3, now: NOW });
    assert.equal(refused.ok, false, `${wordId} must not be converted`);
    if (refused.ok) return;
    assert.equal(refused.reason, 'invalid-record');
  }

  // The answers themselves are still all there: nothing was reset or dropped.
  assert.equal((root.learning.reviews ?? []).length, 10);
});
