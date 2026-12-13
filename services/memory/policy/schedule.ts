/**
 * The one scheduling boundary.
 *
 * Every answer, every interval preview and every retrievability read in the app
 * comes through this file. There is no branch on a store flag, no second
 * algorithm, and no fallback: the engine is installed once (`model/live.ts`) and
 * this module either schedules with it or refuses and says why.
 *
 * The refusal matters. A stored record that carries a schedule and no FSRS-7
 * state cannot be handed to FSRS-7: copying one model's stability into another is
 * a conversion, and a converted card is a card nobody can reason about. Such a
 * record is refused with `invalid-record` until the migration rebuilds it; the
 * answer is still kept as evidence by the session machine. A fresh record (no
 * schedule yet) is not refused — it is simply a card that has never been rated.
 *
 * Since WP-05 the input and the output are the stored record. There is no
 * translation layer left to drift: the shape the app saves is the shape the
 * scheduler reads.
 */

import { createRecord, hasEngine7State, isCorruptRecord, sanitizeRecord } from '../model/record';
import { formatDueIn } from '../../view/labels';
import type { Preview } from '../../view/labels';
import type { EngineRecord } from '../model/types';
import type { Rating } from '../../engines/types';
import { installedSchedulingEngine, type EngineInstallation } from '../model/live';

/**
 * A refusal keeps the engine's own code (STAB-014): a corrupt record and a
 * missing engine must not both read as "reopen Memora".
 */
export type SchedulingRefusal =
  | 'engine-unavailable'
  | 'invalid-record'
  | 'invalid-input'
  | 'not-scheduled'
  | 'scheduler-failed'
  | 'model-unavailable'
  | 'policy-invalid';

export type ScheduleOutcome =
  | {
      readonly ok: true;
      readonly record: EngineRecord;
      /** The stored schedule was unreadable and was repaired; history was kept. */
      readonly repaired: boolean;
    }
  | { readonly ok: false; readonly reason: SchedulingRefusal };

export type { EngineInstallation };

/**
 * Apply one rating. The only entry point an answer path may use.
 *
 * `wordId` is needed because the adapter identifies a card by word id, and a
 * record that has never been rated has no schedule to carry one.
 */
export function scheduleAnswer(input: {
  wordId: string;
  record: EngineRecord | undefined;
  rating: Rating;
  now: Date;
}): ScheduleOutcome {
  const engine = installedSchedulingEngine();
  if (!engine) return { ok: false, reason: 'engine-unavailable' };

  const current =
    input.record ?? createRecord({ wordId: input.wordId, now: input.now, identity: engine.identity });

  // Corruption is noticed before sanitising, because sanitising is what hides
  // it: the repaired record has a valid shape, and history would be the only
  // trace left of the card that was there before.
  const corrupt = isCorruptRecord(current);
  const clean = corrupt ? sanitizeRecord(current) : current;

  // Never convert one model's state into another. A record with a schedule but
  // no FSRS-7 state is refused; the caller keeps the answer as evidence.
  if (clean.schedule !== null && !hasEngine7State(clean)) {
    return { ok: false, reason: 'invalid-record' };
  }

  const rated = engine.adapter.rate(clean, input.rating, input.now);
  if (!rated.ok) return { ok: false, reason: rated.error.code as SchedulingRefusal };

  // The counters a pre-5.1.0 store kept belong to the learner, not to the model:
  // every answer carries them forward exactly as they were saved.
  const legacy = clean.legacy ?? current.legacy;

  // A repaired schedule starts fresh; the history does not start over with it.
  const record = corrupt
    ? {
        ...rated.record,
        reps: Math.max(rated.record.reps, clean.reps + 1),
        lapses: Math.max(rated.record.lapses, clean.lapses),
        introducedAt: clean.introducedAt ?? input.now.toISOString(),
        ...(legacy ? { legacy } : {}),
      }
    : {
        ...rated.record,
        introducedAt: rated.record.introducedAt ?? current.introducedAt ?? input.now.toISOString(),
        ...(legacy ? { legacy } : {}),
      };
  return { ok: true, record, repaired: corrupt };
}

/**
 * The four interval previews a review card shows.
 *
 * No engine means no promise: the labels read `—` rather than borrowing another
 * algorithm's intervals.
 */
export function previewsFor(input: {
  wordId: string;
  record: EngineRecord | undefined;
  now?: Date;
}): Preview[] {
  const now = input.now ?? new Date();
  const engine = installedSchedulingEngine();
  const noPromise = ([1, 2, 3, 4] as Rating[]).map((rating) => ({
    rating,
    label: '—',
    due: now.toISOString(),
  }));

  if (!engine) return noPromise;
  const current =
    input.record ?? createRecord({ wordId: input.wordId, now, identity: engine.identity });
  if (current.schedule !== null && !hasEngine7State(current)) return noPromise;

  const previewed = engine.adapter.preview(current, now);
  if (!previewed.ok) return noPromise;
  return previewed.items
    .map((item) => ({ rating: item.rating, label: formatDueIn(item.dueAt, now), due: item.dueAt }))
    .sort((a, b) => a.rating - b.rating);
}

/** Current recall probability, or null when the model has nothing to measure. */
export function retrievabilityFor(input: {
  wordId: string;
  record: EngineRecord | undefined;
  now?: Date;
}): number | null {
  const now = input.now ?? new Date();
  const engine = installedSchedulingEngine();
  if (!engine) return null;
  const current =
    input.record ?? createRecord({ wordId: input.wordId, now, identity: engine.identity });
  if (current.schedule === null || !hasEngine7State(current)) return null;
  const measured = engine.adapter.retrievability(current, now);
  return measured.ok ? measured.value : null;
}
