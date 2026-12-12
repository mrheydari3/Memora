/**
 * The lost-answer count Settings prints before a return to the previous
 * scheduler.
 *
 * The confirmation and the restore read one function, so the number a learner
 * is shown is the number the restore reports. This test pins the boundary: an
 * answer at the activation instant is already outside the snapshot.
 */

import assert from 'node:assert/strict';
import test from 'node:test';
import { answersAfterSwitch } from './schedulerAnswers';
import type { AppState } from '../engines/types';

const ACTIVATED = '2026-12-01T10:00:00.000Z';

function state(rows: { kind: string; at: string }[], migratedAt: string | null): AppState {
  return {
    engine: migratedAt ? { id: 'FSRS-7', migratedAt } : undefined,
    ledger: rows,
  } as unknown as AppState;
}

test('an answer at or after the switch is counted, an earlier one is not', () => {
  const counted = answersAfterSwitch(
    state(
      [
        { kind: 'answer', at: '2026-12-01T09:59:59.999Z' },
        { kind: 'answer', at: ACTIVATED },
        { kind: 'answer', at: '2026-12-02T08:00:00.000Z' },
        { kind: 'undo', at: '2026-12-02T08:01:00.000Z' },
      ],
      ACTIVATED
    )
  );
  assert.equal(counted, 2);
});

test('nothing given since the switch reads as zero, never as unknown', () => {
  assert.equal(
    answersAfterSwitch(state([{ kind: 'answer', at: '2026-11-30T08:00:00.000Z' }], ACTIVATED)),
    0
  );
});

test('a library that is not on the new scheduler has no answer to count', () => {
  assert.equal(answersAfterSwitch(state([{ kind: 'answer', at: ACTIVATED }], null)), null);
});
