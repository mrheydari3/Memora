/**
 * Live scheduling: the one place that decides which engine schedules an answer.
 *
 * Until this phase the app had two schedulers and no switch: `rateMemory` in
 * `services/engines/memory.ts` (FSRS-6, the shipped path) and the FSRS-7 adapter
 * behind a boot that nothing called. This module is the switch. Every answer,
 * every interval preview and every retrievability read goes through it, so
 * there is exactly one rule set to read:
 *
 *   1. a store that has not been activated schedules on FSRS-6, unchanged;
 *   2. an activated store schedules on FSRS-7, through the adapter;
 *   3. a record that still carries no FSRS-7 state (one the replay could not
 *      rebuild — `legacy`) stays on FSRS-6. It has no FSRS-7 fields, so nothing
 *      is "FSRS-7 state advanced by FSRS-6"; the audit keeps calling it unmigrated
 *      until it can be replayed;
 *   4. an activated store whose engine is not installed refuses to schedule. It
 *      does not fall back to FSRS-6: advancing an FSRS-7 record with FSRS-6 math
 *      is exactly the ambiguous evidence ADR 0002 forbids.
 *
 * "Activated" is one field on the store — `state.engine`, which the migration
 * writes once it has replayed every word. There is no second flag, no per-screen
 * version check and no build-time constant, so turning it on for a store and
 * turning it off again are both a single state change (see
 * `services/storage/engineActivation.ts`).
 *
 * The engine instance is installed once at startup (`installSchedulingEngine`);
 * the boot is offline and synchronous after the first call, and a failure is
 * reported to the learner instead of being hidden behind a fallback.
 */

import type { BootedEngine } from './bootstrap';
import type { EngineErrorCode } from './errors';
import type { EngineRecord, ModelIdentity, ScheduledCardState } from './types';
import {
  emptyMemory,
  formatDueIn,
  intervalPreviews as legacyPreviews,
  isCorruptSchedule,
  rateMemory,
  retrievability as legacyRetrievability,
  sanitizeMemory,
  type Preview,
} from '../../engines/memory';
import type { AppState, Memory, MemoryState, Rating } from '../../engines/types';

export type SchedulingMode = 'fsrs-6' | 'fsrs-7';

/** A store is activated by the presence of the migration marker alone. */
export function isActivated(state: AppState): boolean {
  return state.engine?.id === 'FSRS-7';
}

/**
 * A library with nothing stored yet.
 *
 * It has no marker because it has no word to carry one, but FSRS-7 is still its
 * scheduler: the first answer is scheduled by the new engine and the marker is
 * written with that same save. An explicit opt-out is not a new library — it is
 * a decision launch must keep.
 */
export function isNewLibrary(state: AppState): boolean {
  return !state.engine?.id && !state.engineOptOut?.at && Object.keys(state.memory).length === 0;
}

let installedEngine: BootedEngine | null = null;

/** Startup installs the booted engine here, once. `null` uninstalls it. */
export function installSchedulingEngine(engine: BootedEngine | null): void {
  installedEngine = engine;
}

export function installedSchedulingEngine(): BootedEngine | null {
  return installedEngine;
}

/**
 * A record carries FSRS-7 state when it has both `stabilityFast` and a model
 * stamp — never by guessing from a missing field.
 */
export function hasEngine7State(memory: Memory | undefined): boolean {
  return (
    !!memory &&
    typeof memory.stabilityFast === 'number' &&
    Number.isFinite(memory.stabilityFast) &&
    memory.model?.model === 'FSRS-7'
  );
}

/**
 * What the store would schedule this record with, before any refusal.
 *
 * A word with no record — or a record still in `New` — has no model state at
 * all, so an activated store starts it on FSRS-7. Only a record that carries
 * FSRS-6 state and no FSRS-7 state (one the replay could not rebuild, kept as
 * `legacy`) stays on FSRS-6; feeding its stability to FSRS-7 would be the
 * conversion ADR 0002 forbids.
 */
export function schedulingModeFor(state: AppState, memory: Memory | undefined): SchedulingMode {
  if (!isActivated(state)) return isNewLibrary(state) ? 'fsrs-7' : 'fsrs-6';
  if (!memory || memory.state === 'New') return 'fsrs-7';
  return hasEngine7State(memory) ? 'fsrs-7' : 'fsrs-6';
}

export type SchedulingStatus = {
  readonly activated: boolean;
  readonly newLibrary: boolean;
  readonly engineReady: boolean;
  readonly model: string | null;
  readonly policy: string | null;
};

export function schedulingStatus(state: AppState): SchedulingStatus {
  return Object.freeze({
    activated: isActivated(state),
    newLibrary: isNewLibrary(state),
    engineReady: installedEngine !== null,
    model: state.engine?.model ?? null,
    policy: state.engine?.policy ?? null,
  });
}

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

function identityOf(engine: BootedEngine): ModelIdentity {
  return engine.identity;
}

/**
 * A stored memory record as the adapter's record. Only fields the adapter reads
 * are translated; the learner-facing counters stay where they are.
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
            stabilityFast: safe.stabilityFast ?? safe.stability,
            difficulty: safe.difficulty,
            state: STATE_TO_ENGINE[safe.state as Exclude<MemoryState, 'New'>],
            scheduledDays: safe.scheduledDays,
            learningStep: safe.learningSteps,
          },
    model: identity,
  };
}

/** The adapter's record back as a memory record, keeping the counters. */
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
 * A refusal keeps the engine's own code (STAB-014).
 *
 * Every adapter failure used to be flattened into `engine-unavailable`, so a
 * corrupt record and a scheduler rejection both told the learner to reopen
 * Memora — advice that cannot help either one. The code travels with the
 * refusal and the notice is worded per cause.
 */
export type SchedulingRefusal = 'engine-unavailable' | EngineErrorCode;

export type ScheduleOutcome =
  | {
      readonly ok: true;
      readonly memory: Memory;
      readonly mode: SchedulingMode;
      /** The stored schedule was unreadable and was repaired; history was kept. */
      readonly repaired: boolean;
    }
  | { readonly ok: false; readonly reason: SchedulingRefusal };

/**
 * Apply one rating. The only entry point an answer path should use.
 *
 * `wordId` is needed because the adapter identifies a card by word id, and a
 * record that has never been rated has no schedule to carry one.
 */
export function scheduleAnswer(input: {
  state: AppState;
  wordId: string;
  memory: Memory | undefined;
  rating: Rating;
  now: Date;
}): ScheduleOutcome {
  // Corruption is noticed before sanitising, because sanitising is what hides
  // it: the repaired record has a valid shape, and the learner's counters would
  // be the only trace left of the card that was there before.
  const corrupt = input.memory ? isCorruptSchedule(input.memory) : false;
  const current = sanitizeMemory(input.memory ?? emptyMemory(input.now), input.now);
  // A repaired schedule starts fresh; the history does not start over with it.
  const keepHistory = (memory: Memory): Memory =>
    corrupt
      ? {
          ...memory,
          reps: Math.max(memory.reps, current.reps + 1),
          lapses: Math.max(memory.lapses, current.lapses),
          introducedAt: current.introducedAt ?? input.now.toISOString(),
        }
      : memory;
  const mode = schedulingModeFor(input.state, current);
  if (mode === 'fsrs-6') {
    return { ok: true, memory: keepHistory(rateMemory(current, input.rating, input.now).memory), mode, repaired: corrupt };
  }

  const engine = installedEngine;
  if (!engine) return { ok: false, reason: 'engine-unavailable' };

  const record = toEngineRecord(current, input.wordId, identityOf(engine), input.now);
  const rated = engine.adapter.rate(record, input.rating, input.now);
  if (!rated.ok) return { ok: false, reason: rated.error.code };
  return {
    ok: true,
    memory: keepHistory(fromEngineRecord(rated.record, current, input.rating, input.now)),
    mode,
    repaired: corrupt,
  };
}

/**
 * The four interval previews a review card shows, in the same label format the
 * old engine used. An activated store previews with FSRS-7, so the buttons never
 * promise an interval the scheduler will not give.
 */
export function previewsFor(input: {
  state: AppState;
  wordId: string;
  memory: Memory | undefined;
  now?: Date;
}): Preview[] {
  const now = input.now ?? new Date();
  const current = sanitizeMemory(input.memory ?? emptyMemory(now), now);
  if (schedulingModeFor(input.state, current) === 'fsrs-6' || !installedEngine) {
    // An activated store with no engine must not borrow FSRS-6 intervals; it
    // shows no promise at all.
    if (schedulingModeFor(input.state, current) === 'fsrs-7') {
      return ([1, 2, 3, 4] as Rating[]).map((rating) => ({
        rating,
        label: '—',
        due: now.toISOString(),
      }));
    }
    return legacyPreviews(current, now);
  }

  const record = toEngineRecord(current, input.wordId, identityOf(installedEngine), now);
  const previewed = installedEngine.adapter.preview(record, now);
  if (!previewed.ok) {
    return ([1, 2, 3, 4] as Rating[]).map((rating) => ({
      rating,
      label: '—',
      due: now.toISOString(),
    }));
  }
  return previewed.items
    .map((item) => ({ rating: item.rating, label: formatDueIn(item.dueAt, now), due: item.dueAt }))
    .sort((a, b) => a.rating - b.rating);
}

/** Current recall probability, or null when the model has nothing to measure. */
export function retrievabilityFor(input: {
  state: AppState;
  wordId: string;
  memory: Memory | undefined;
  now?: Date;
}): number | null {
  const now = input.now ?? new Date();
  const current = sanitizeMemory(input.memory ?? emptyMemory(now), now);
  if (schedulingModeFor(input.state, current) === 'fsrs-6' || !installedEngine) {
    if (schedulingModeFor(input.state, current) === 'fsrs-7') return null;
    return legacyRetrievability(current, now);
  }
  const record = toEngineRecord(current, input.wordId, identityOf(installedEngine), now);
  const measured = installedEngine.adapter.retrievability(record, now);
  return measured.ok ? measured.value : null;
}
