/**
 * The one scheduling boundary.
 *
 * Every answer, every interval preview and every retrievability read in the app
 * comes through this file. There is no branch on a store flag, no second
 * algorithm, and no fallback: the engine is installed once (`model/live.ts`) and
 * this module either schedules with it or refuses and says why.
 *
 * The refusal matters. A stored record that carries FSRS-6 state and no FSRS-7
 * state cannot be handed to FSRS-7: copying one model's stability into another
 * is a conversion, and a converted card is a card nobody can reason about. Such
 * a record is refused with `invalid-record` until it is rebuilt; the answer is
 * still kept as evidence by the session machine. A fresh record (no schedule
 * yet) is not refused — it is simply a card that has never been rated.
 *
 * This module is temporary in one respect: `toEngineRecord` and
 * `fromEngineRecord` translate between the pre-5.1.0 `Memory` shape and
 * `EngineRecord`. WP-05 makes `EngineRecord` the stored shape and deletes both.
 */

import { emptyMemory, isCorruptSchedule, sanitizeMemory } from '../model/record';
import { formatDueIn } from '../../view/labels';
import type { Preview } from '../../view/labels';
import type { Memory, MemoryState, Rating } from '../../engines/types';
import type { EngineRecord, ModelIdentity, ScheduledCardState } from '../model/types';
import {
  hasEngine7State,
  installedSchedulingEngine,
  type EngineInstallation,
} from '../model/live';

const STATE_TO_ENGINE: Record<Exclude<MemoryState, 'New'>, ScheduledCardState> = {
  Learning: 'learning',
  Review: 'review',
  Relearning: 'relearning',
};

const STATE_FROM_ENGINE: Record<ScheduledCardState, MemoryState> = {
  learning: 'Learning',
  review: 'Review',
  relearning: 'Relearning',
};

const MS_PER_DAY = 86_400_000;

function identityOf(engine: NonNullable<ReturnType<typeof installedSchedulingEngine>>): ModelIdentity {
  return engine.identity;
}

/**
 * A stored memory record as the adapter's record.
 *
 * A record with no FSRS-7 state is translated with `stabilityFast` absent, which
 * the guard in `scheduleAnswer` refuses for anything but a fresh card.
 */
export function toEngineRecord(
  memory: Memory,
  wordId: string,
  identity: ModelIdentity,
  now: Date
): EngineRecord {
  const safe = sanitizeMemory(memory, now);
  return {
    wordId,
    introducedAt: safe.introducedAt,
    lastReviewAt: safe.lastReview,
    dueAt: safe.state === 'New' ? null : safe.due,
    reps: safe.reps,
    lapses: safe.lapses,
    schedule:
      safe.state === 'New'
        ? null
        : {
            stability: safe.stability,
            stabilityFast: safe.stabilityFast ?? 0,
            difficulty: safe.difficulty,
            state: STATE_TO_ENGINE[safe.state as Exclude<MemoryState, 'New'>],
            scheduledDays: safe.scheduledDays,
            learningStep: safe.learningSteps,
          },
    model: identity,
  };
}

/** The adapter's record back as a memory record, keeping the learner's counters. */
export function fromEngineRecord(
  record: EngineRecord,
  base: Memory,
  rating: Rating,
  now: Date
): Memory {
  const schedule = record.schedule;
  const lastReview = base.lastReview ? Date.parse(base.lastReview) : NaN;
  const elapsedDays = Number.isFinite(lastReview)
    ? Math.max(0, Math.round((now.getTime() - lastReview) / MS_PER_DAY))
    : 0;

  return {
    ...base,
    due: record.dueAt ?? base.due,
    stability: schedule?.stability ?? base.stability,
    stabilityFast: schedule?.stabilityFast ?? base.stabilityFast,
    difficulty: schedule?.difficulty ?? base.difficulty,
    elapsedDays,
    scheduledDays: schedule?.scheduledDays ?? base.scheduledDays,
    reps: record.reps,
    lapses: record.lapses,
    state: schedule ? STATE_FROM_ENGINE[schedule.state] : base.state,
    lastReview: record.lastReviewAt ?? base.lastReview,
    learningSteps: schedule?.learningStep ?? 0,
    exposures: base.exposures + 1,
    correct: base.correct + (rating === 1 ? 0 : 1),
    wrong: base.wrong + (rating === 1 ? 1 : 0),
    introducedAt: base.introducedAt ?? now.toISOString(),
    lastRating: rating,
    model: record.model,
  };
}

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
      readonly memory: Memory;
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
  memory: Memory | undefined;
  rating: Rating;
  now: Date;
}): ScheduleOutcome {
  const engine = installedSchedulingEngine();
  if (!engine) return { ok: false, reason: 'engine-unavailable' };

  // Corruption is noticed before sanitising, because sanitising is what hides
  // it: the repaired record has a valid shape, and the learner's counters would
  // be the only trace left of the card that was there before.
  const corrupt = input.memory ? isCorruptSchedule(input.memory) : false;
  const current = sanitizeMemory(input.memory ?? emptyMemory(input.now), input.now);

  // Never convert one model's state into another. A record with a schedule but
  // no FSRS-7 state is refused; the caller keeps the answer as evidence.
  if (current.state !== 'New' && !hasEngine7State(current)) {
    return { ok: false, reason: 'invalid-record' };
  }

  const record = toEngineRecord(current, input.wordId, identityOf(engine), input.now);
  const rated = engine.adapter.rate(record, input.rating, input.now);
  if (!rated.ok) return { ok: false, reason: rated.error.code as SchedulingRefusal };

  const next = fromEngineRecord(rated.record, current, input.rating, input.now);
  // A repaired schedule starts fresh; the history does not start over with it.
  const memory = corrupt
    ? {
        ...next,
        reps: Math.max(next.reps, current.reps + 1),
        lapses: Math.max(next.lapses, current.lapses),
        introducedAt: current.introducedAt ?? input.now.toISOString(),
      }
    : next;
  return { ok: true, memory, repaired: corrupt };
}

/**
 * The four interval previews a review card shows.
 *
 * No engine means no promise: the labels read `—` rather than borrowing another
 * algorithm's intervals.
 */
export function previewsFor(input: {
  wordId: string;
  memory: Memory | undefined;
  now?: Date;
}): Preview[] {
  const now = input.now ?? new Date();
  const engine = installedSchedulingEngine();
  const current = sanitizeMemory(input.memory ?? emptyMemory(now), now);
  const noPromise = ([1, 2, 3, 4] as Rating[]).map((rating) => ({
    rating,
    label: '—',
    due: now.toISOString(),
  }));

  if (!engine) return noPromise;
  if (current.state !== 'New' && !hasEngine7State(current)) return noPromise;

  const record = toEngineRecord(current, input.wordId, identityOf(engine), now);
  const previewed = engine.adapter.preview(record, now);
  if (!previewed.ok) return noPromise;
  return previewed.items
    .map((item) => ({ rating: item.rating, label: formatDueIn(item.dueAt, now), due: item.dueAt }))
    .sort((a, b) => a.rating - b.rating);
}

/** Current recall probability, or null when the model has nothing to measure. */
export function retrievabilityFor(input: {
  wordId: string;
  memory: Memory | undefined;
  now?: Date;
}): number | null {
  const now = input.now ?? new Date();
  const engine = installedSchedulingEngine();
  if (!engine) return null;
  const current = sanitizeMemory(input.memory ?? emptyMemory(now), now);
  if (current.state === 'New' || !hasEngine7State(current)) return null;
  const record = toEngineRecord(current, input.wordId, identityOf(engine), now);
  const measured = engine.adapter.retrievability(record, now);
  return measured.ok ? measured.value : null;
}
