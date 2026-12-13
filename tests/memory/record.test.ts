/**
 * The record rules that outlived the FSRS-6 scheduler.
 *
 * `services/engines/memory.test.ts` was deleted with FSRS-6 in WP-04. Six of its
 * ten tests were not about FSRS-6 arithmetic: they held the rules that decide
 * whether a stored record may be believed and rescheduled. Those rules still
 * exist in `services/memory/model/record.ts` and in the answer boundary, so the
 * tests that protect them are restored here, on the one scheduler.
 *
 * The arithmetic those tests also covered — previews, intervals, the preset —
 * lives in `tests/memory-engin/golden.test.ts`, `policy.test.ts` and
 * `tests/memory/schedule.test.ts`.
 */

import test from 'node:test';
import assert from 'node:assert/strict';

import { bootEngine } from '../../services/memory/model/bootstrap';
import { installSchedulingEngine } from '../../services/memory/model/live';
import { scheduleAnswer } from '../../services/memory/policy/schedule';
import {
  emptyMemory,
  isCorruptSchedule,
  isDue,
  isOverdue,
  sanitizeMemory,
} from '../../services/memory/model/record';
import type { Memory } from '../../services/engines/types';

const NOW = new Date('2026-12-13T12:00:00.000Z');
const WORD = 'en-a1-0001';

test.before(async () => {
  const boot = await bootEngine();
  assert.ok(boot.ok, 'the shipped scheduler boots');
  installSchedulingEngine(boot.ok ? boot.engine : null);
});

/** A record that a scheduler has rated: every field is already believable. */
function validRecord(): Memory {
  return {
    ...emptyMemory(NOW),
    due: '2026-12-20T08:00:00.000Z',
    stability: 12.5,
    difficulty: 5.25,
    elapsedDays: 3,
    scheduledDays: 7,
    reps: 4,
    lapses: 1,
    state: 'Review',
    lastReview: '2026-12-13T08:00:00.000Z',
    learningSteps: 0,
    exposures: 9,
    correct: 6,
    wrong: 2,
    introducedAt: '2026-11-01T08:00:00.000Z',
    lastRating: 3,
  };
}

test('valid historical parameters pass through sanitisation unchanged', () => {
  const input = validRecord();
  const output = sanitizeMemory(input, NOW);
  assert.deepEqual(output, input);
  assert.equal(isCorruptSchedule(input), false);
});

test('a Review record with negative parameters resets to a safe New card', () => {
  const broken: Memory = {
    ...validRecord(),
    stability: -3,
    difficulty: Number.NaN,
    due: '2026-12-20T08:00:00.000Z',
    lastReview: '2026-12-13T08:00:00.000Z',
    learningSteps: 4,
  };
  assert.equal(isCorruptSchedule(broken), true);
  const safe = sanitizeMemory(broken, NOW);
  assert.equal(safe.state, 'New');
  assert.equal(safe.stability, 0);
  assert.equal(safe.difficulty, 0);
  assert.equal(safe.due, NOW.toISOString());
  assert.equal(safe.lastReview, null);
  assert.equal(safe.learningSteps, 0);
  // The counters are the learner's history, not part of the schedule.
  assert.equal(safe.reps, broken.reps);
  assert.equal(safe.exposures, broken.exposures);
  assert.equal(safe.correct, broken.correct);
  assert.equal(safe.wrong, broken.wrong);
});

test('unknown states and unreadable dates degrade through a whole record, never throw', () => {
  const unknown = { ...validRecord(), state: 'Graduated', due: 'not a date' } as unknown as Memory;
  assert.equal(isCorruptSchedule(unknown), true);
  const safe = sanitizeMemory(unknown, NOW);
  assert.equal(safe.state, 'New');
  assert.equal(safe.due, NOW.toISOString());
  assert.ok(Number.isFinite(safe.stability));
  assert.ok(Number.isFinite(safe.difficulty));
  assert.equal(safe.lastRating, 3);

  const nonsense = { ...validRecord(), lastRating: 9 } as unknown as Memory;
  assert.equal(sanitizeMemory(nonsense, NOW).lastRating, null);
});

test('an unreadable due date stays reachable instead of stranding the card', () => {
  const unreadable: Memory = { ...validRecord(), due: 'not a date' };
  // Treating it as "not due" made the card unreachable for ever; the next
  // answer is what repairs a record, so the card has to stay answerable.
  assert.equal(isDue(unreadable, NOW), true);
  assert.equal(isOverdue(unreadable, NOW), false);

  const future: Memory = { ...validRecord(), due: '2027-01-01T00:00:00.000Z' };
  assert.equal(isDue(future, NOW), false);
  assert.equal(isDue(emptyMemory(NOW), NOW), false, 'a new card is not due');
});

test('a corrupt schedule is repaired and reported, with its counters kept', () => {
  const corrupt: Memory = {
    ...validRecord(),
    stability: 0,
    difficulty: 0,
    state: 'Review',
  };
  assert.equal(isCorruptSchedule(corrupt), true);

  const outcome = scheduleAnswer({ wordId: WORD, memory: corrupt, rating: 3, now: NOW });
  assert.equal(outcome.ok, true);
  if (!outcome.ok) return;
  assert.equal(outcome.repaired, true, 'the repair is reported, not hidden');
  assert.ok(outcome.memory.reps >= corrupt.reps + 1, 'history is kept, not reset');
  assert.equal(outcome.memory.introducedAt, corrupt.introducedAt);
  assert.ok(outcome.memory.exposures > corrupt.exposures);
});

test('a valid record is never reported as repaired', () => {
  const first = scheduleAnswer({ wordId: WORD, memory: undefined, rating: 3, now: NOW });
  assert.equal(first.ok, true);
  if (!first.ok) return;
  assert.equal(first.repaired, false);

  const second = scheduleAnswer({ wordId: WORD, memory: first.memory, rating: 4, now: NOW });
  assert.equal(second.ok, true);
  if (!second.ok) return;
  assert.equal(second.repaired, false, 'a healthy card is not a repair');
  assert.equal(second.memory.reps, first.memory.reps + 1);
});
