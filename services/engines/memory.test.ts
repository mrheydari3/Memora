import test from 'node:test';
import assert from 'node:assert/strict';

import {
  FSRS_PRESET,
  emptyMemory,
  intervalPreviews,
  isDue,
  isOverdue,
  rateMemory,
  retrievability,
  sanitizeMemory,
  seededMemory,
} from './memory';
import type { Memory, MemoryState, Rating } from './types';

const NOW = new Date('2026-12-05T12:00:00.000Z');

function actualDue(memory: Memory, rating: Rating): string {
  return rateMemory(memory, rating, NOW).memory.due;
}

test('FSRS keeps the product preset: 0.90 retention and 1m/10m steps', () => {
  assert.equal(FSRS_PRESET.requestRetention, 0.9);
  assert.deepEqual(FSRS_PRESET.learningSteps, ['1m', '10m']);
  assert.deepEqual(FSRS_PRESET.relearningSteps, ['10m']);
});

test('a new card previews exactly the first interval each grade produces', () => {
  const memory = emptyMemory(NOW);
  const previews = intervalPreviews(memory, NOW);

  assert.deepEqual(
    previews.map((preview) => preview.due),
    [1, 2, 3, 4].map((rating) => actualDue(memory, rating as Rating))
  );
  assert.equal(previews[0].due, '2026-12-05T12:01:00.000Z');
  assert.equal(previews[1].due, '2026-12-05T12:06:00.000Z');
  assert.equal(previews[2].due, '2026-12-05T12:10:00.000Z');
  assert.equal(previews[3].due, '2026-12-12T12:00:00.000Z');
  assert.equal(rateMemory(memory, 3, NOW).memory.state, 'Learning');
  assert.equal(rateMemory(memory, 4, NOW).memory.state, 'Review');
});

test('an overdue review keeps its history and previews the real next due dates', () => {
  const memory = seededMemory({
    state: 'Review',
    stability: 20,
    difficulty: 5,
    dueInDays: -2,
    reps: 4,
    now: NOW,
  });
  assert.equal(isOverdue(memory, NOW), true);

  const previews = intervalPreviews(memory, NOW);
  assert.deepEqual(
    previews.map((preview) => preview.due),
    [1, 2, 3, 4].map((rating) => actualDue(memory, rating as Rating))
  );

  const good = rateMemory(memory, 3, NOW).memory;
  assert.notEqual(good.state, 'New');
  assert.equal(good.reps, memory.reps + 1);
  assert.equal(good.lapses, memory.lapses);
  assert.equal(good.introducedAt, memory.introducedAt);
  assert.ok(Date.parse(good.due) > NOW.getTime());
});

test('valid historical parameters pass through sanitisation unchanged', () => {
  const memory = seededMemory({
    state: 'Review',
    stability: 20,
    difficulty: 5,
    dueInDays: -2,
    reps: 4,
    now: NOW,
  });
  assert.deepEqual(sanitizeMemory(memory, NOW), memory);
});

test('corrupt memory cannot throw or write nonsense', () => {
  const corrupt = {
    ...emptyMemory(NOW),
    due: 'not-a-date',
    stability: Number.NaN,
    difficulty: Number.NaN,
    reps: Number.NaN,
    exposures: Number.NaN,
    state: 'Bogus',
    lastReview: 'not-a-date',
    introducedAt: 'not-a-date',
  } as unknown as Memory;

  const previews = intervalPreviews(corrupt, NOW);
  assert.equal(previews.length, 4);
  for (const preview of previews) {
    assert.equal(Number.isFinite(Date.parse(preview.due)), true);
    assert.equal(actualDue(corrupt, preview.rating), preview.due);
  }
  assert.equal(retrievability(corrupt, NOW), null);

  const repaired = rateMemory(corrupt, 3, NOW).memory;
  assert.equal(repaired.state, 'Learning');
  assert.equal(Number.isFinite(repaired.stability), true);
  assert.equal(repaired.stability > 0, true);
  assert.equal(Number.isFinite(repaired.difficulty), true);
  assert.equal(repaired.difficulty >= 1 && repaired.difficulty <= 10, true);
  assert.equal(Number.isFinite(Date.parse(repaired.due)), true);
  assert.equal(repaired.reps, 1);
  assert.equal(Number.isFinite(repaired.exposures), true);
});

test('negative Review parameters reset to a safe New card', () => {
  const corrupt = {
    ...seededMemory({
      state: 'Review',
      stability: 10,
      difficulty: 5,
      dueInDays: -1,
      reps: 3,
      now: NOW,
    }),
    stability: -3,
    difficulty: -4,
  } satisfies Memory;

  const sanitized = sanitizeMemory(corrupt, NOW);
  assert.equal(sanitized.state, 'New');
  assert.equal(sanitized.stability, 0);
  assert.equal(sanitized.difficulty, 0);
  assert.equal(sanitized.due, NOW.toISOString());

  const after = rateMemory(corrupt, 3, NOW).memory;
  assert.equal(after.state, 'Learning');
  assert.equal(Number.isFinite(after.stability), true);
  assert.equal(after.stability > 0, true);
});

test('unknown states and dates degrade through a complete preview', () => {
  for (const state of ['Bogus', '', null] as (MemoryState | null)[]) {
    const corrupt = {
      ...emptyMemory(NOW),
      state,
      due: 'bad',
      lastReview: 'bad',
      introducedAt: 'bad',
    } as unknown as Memory;
    assert.doesNotThrow(() => intervalPreviews(corrupt, NOW));
    assert.doesNotThrow(() => rateMemory(corrupt, 1, NOW));
  }
});

test('an unreadable due date stays reachable, and the next answer repairs it', () => {
  const memory: Memory = {
    ...seededMemory({ state: 'Review', stability: 6, difficulty: 5, dueInDays: -1, reps: 5, now: NOW }),
    due: 'not-a-date',
  };
  // A card that was scheduled once is still answerable. Treating its unreadable
  // due date as "not due" made it disappear from every queue forever.
  assert.equal(isDue(memory, NOW), true);

  const after = rateMemory(memory, 3, NOW).memory;
  assert.equal(Number.isFinite(Date.parse(after.due)), true);
  assert.equal(after.reps, memory.reps + 1);
});

test('a corrupt schedule is repaired with its counters and history kept', () => {
  const corrupt: Memory = {
    ...seededMemory({ state: 'Learning', stability: 5, difficulty: 5, dueInDays: -1, reps: 12, now: NOW }),
    stability: 0,
    difficulty: 0,
    lapses: 1,
    introducedAt: new Date(NOW.getTime() - 30 * 86_400_000).toISOString(),
  };

  const result = rateMemory(corrupt, 3, NOW);
  assert.equal(result.repaired, true);
  // Repair starts a new schedule; it does not erase that the learner reviewed
  // this word twelve times, and the first-introduction date is still theirs.
  assert.equal(result.memory.reps, 13);
  assert.equal(result.memory.lapses, 1);
  assert.equal(result.memory.introducedAt, corrupt.introducedAt);
  assert.equal(result.memory.stability > 0, true);
});

test('a valid record is never reported as repaired', () => {
  const healthy = seededMemory({ state: 'Review', stability: 10, difficulty: 5, dueInDays: -1, reps: 4, now: NOW });
  assert.equal(rateMemory(healthy, 3, NOW).repaired, false);
});
