/**
 * A device clock can step backwards: a manual change, a time-zone fix, a laptop
 * waking with a wrong RTC. Both schedulers used to refuse — or worse, silently
 * reset — a card whose stored last review is in the future, which left a due
 * card unratable for the rest of the session.
 *
 * What this file proves:
 *   - the FSRS-7 adapter still previews and rates at an earlier wall-clock time;
 *   - the record's own last review never moves backwards, so history stays
 *     monotonic and no card is reset;
 *   - the legacy scheduler takes the same clamp instead of falling through to
 *     its "start over" fallback.
 */

import assert from 'node:assert/strict';
import test from 'node:test';

import { bootEngine, resetEngineBoot } from '../../services/memory/model/bootstrap';
import { installSchedulingEngine } from '../../services/memory/model/live';
import { previewsFor, scheduleAnswer } from '../../services/memory/policy/schedule';
import { recordStateName } from '../../services/memory/model/record';
const WORD_UNDER_TEST = 'en-a1-0001';

const NOW = new Date('2026-12-06T12:00:00.000Z');
const DAY = 86_400_000;
const EARLIER = new Date(NOW.getTime() - 3_600_000);

test('the FSRS-7 adapter previews and rates a card when the clock steps back', async () => {
  resetEngineBoot();
  const boot = await bootEngine();
  assert.equal(boot.ok, true);
  if (!boot.ok) return;
  const adapter = boot.engine.adapter;

  const created = adapter.create({ wordId: 'en-a1-0001', now: new Date(NOW.getTime() - DAY) });
  assert.equal(created.ok, true);
  if (!created.ok) return;
  const rated = adapter.rate(WORD_UNDER_TEST, created.record, 3, NOW);
  assert.equal(rated.ok, true);
  if (!rated.ok) return;

  const preview = adapter.preview(WORD_UNDER_TEST, rated.record, EARLIER);
  assert.equal(preview.ok, true, preview.ok ? '' : JSON.stringify(preview.error));
  if (preview.ok) {
    assert.equal(preview.items.length, 4);
    for (const item of preview.items) {
      assert.equal(Number.isFinite(Date.parse(item.dueAt)), true);
      assert.equal(Number.isFinite(item.intervalDays), true);
    }
  }

  const again = adapter.rate(WORD_UNDER_TEST, rated.record, 3, EARLIER);
  assert.equal(again.ok, true, again.ok ? '' : JSON.stringify(again.error));
  if (!again.ok) return;
  // The scheduler runs at the last review instant, never before it, so the
  // record cannot lose the review it already has.
  assert.equal(again.record.lastReviewAt, rated.record.lastReviewAt);
  assert.equal(again.record.reps, rated.record.reps + 1);
});

test('the answer path clamps instead of resetting the card', async () => {
  resetEngineBoot();
  const boot = await bootEngine();
  assert.equal(boot.ok, true);
  if (!boot.ok) return;
  installSchedulingEngine(boot.engine);

  const first = scheduleAnswer({
    wordId: 'en-a1-0001',
    record: undefined,
    rating: 4,
    now: NOW,
  });
  assert.equal(first.ok, true);
  if (!first.ok) return;
  assert.equal(recordStateName(first.record), 'Review');
  assert.equal(first.record.lastReviewAt, NOW.toISOString());

  // The learner rates an hour earlier than the review they just recorded: the
  // boundary schedules at the later instant, so the card is not reset and its
  // history stays monotonic.
  const next = scheduleAnswer({ wordId: 'en-a1-0001', record: first.record, rating: 3, now: EARLIER });
  assert.equal(next.ok, true);
  if (!next.ok) return;
  assert.equal(next.repaired, false);
  assert.notEqual(recordStateName(next.record), 'New');
  assert.equal(next.record.lastReviewAt, first.record.lastReviewAt);
  assert.equal(next.record.reps, first.record.reps + 1);

  for (const preview of previewsFor({ wordId: 'en-a1-0001', record: first.record, now: EARLIER })) {
    assert.equal(Number.isFinite(Date.parse(preview.due)), true);
    assert.notEqual(preview.label, '—');
  }

  installSchedulingEngine(null);
});
