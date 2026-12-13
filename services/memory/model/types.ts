/**
 * Public types for the Memory Engin 7.0 scheduler foundation.
 *
 * The record is deliberately narrower than a `ts-fsrs` card: it stores only
 * what survives a save/load boundary, keeps every timestamp as an exact ISO
 * string, and carries the model stamp that produced the schedule. Nothing here
 * imports the library, so the record can be read by storage, UI and tests
 * without pulling the scheduler into their module graph.
 */

export type EngineRating = 1 | 2 | 3 | 4;

export const ENGINE_RATINGS: readonly EngineRating[] = Object.freeze([1, 2, 3, 4]);

/** Again / Hard / Good / Easy, in that order. */
export function isEngineRating(value: unknown): value is EngineRating {
  return value === 1 || value === 2 || value === 3 || value === 4;
}

/** The model's own states. "Never studied" and "introduced" are record kinds. */
export type ScheduledCardState = 'learning' | 'review' | 'relearning';

/**
 * Every card is in exactly one of these kinds — they are never collapsed:
 *
 *   never-studied  no record at all; the word has not been shown
 *   introduced     a record exists but the model has never seen a rating
 *   learning       first-time learning steps
 *   review         graduated, scheduled by the model
 *   relearning     a review card that lapsed and is back in steps
 *   invalid        the stored record cannot be trusted and is not rescheduled
 */
export type RecordKind =
  | 'never-studied'
  | 'introduced'
  | 'learning'
  | 'review'
  | 'relearning'
  | 'invalid';

/**
 * The model identity stored on every record: which engine, which model, which
 * library build, which weights, which policy. `weights` and `policy` are short
 * tokens (`s:<checksum>`, `p<checksum>`); the full provenance is available from
 * `parameterSets()`.
 */
export type ModelIdentity = {
  readonly engine: string;
  readonly model: string;
  readonly library: string;
  readonly weights: string;
  readonly policy: string;
};

/**
 * The stamp a record carries, in one of two stored forms.
 *
 * A store writes the compact token (`v1|engine|model|library|weights|policy`,
 * 57 bytes for the shipped model) because a full object costs 111 bytes on every
 * one of thousands of records. A stamp the token cannot express losslessly — a
 * field with the separator in it, or an empty one — is stored as the full object
 * instead, never guessed. `identityFromStamp` reads both.
 */
export type ModelStamp = ModelIdentity | string;

export type ScheduleState = {
  readonly stability: number;
  /**
   * FSRS-7 durability of the fast trace.
   *
   * Required on a record whose model stamp says FSRS-7, and absent on a record a
   * pre-5.1.0 store wrote, which the scheduler must refuse rather than fill in.
   * `validateRecord` enforces both halves; the type says "may be absent" because
   * a stored record from an older release is still a record.
   */
  readonly stabilityFast?: number;
  readonly difficulty: number;
  readonly state: ScheduledCardState;
  /** Fractional days: a 10-minute step is 0.00694, not 1. */
  readonly scheduledDays: number;
  readonly learningStep: number;
};

/**
 * The four counters a pre-5.1.0 record carried in the record itself.
 *
 * Since WP-05 they are readings, not stored fields: the ledger is the evidence.
 * A store written before that has no ledger covering every answer — a library
 * migrated from v3, or a word answered before the ledger existed — so its stored
 * counters are kept here, verbatim, and a reader uses them when the ledger has
 * nothing to say. They are never recalculated, and never dropped.
 */
export type LegacyCounters = {
  /**
   * Why the record could not be rebuilt on FSRS-7, and when that was noticed.
   * Written by the engine migration for a word it had to leave on FSRS-6.
   */
  readonly reason?: string;
  readonly at?: string;
  readonly exposures?: number;
  readonly correct?: number;
  readonly wrong?: number;
  readonly lastRating?: 1 | 2 | 3 | 4 | null;
};

/**
 * One word's scheduling state, as stored.
 *
 * The word is the map key, so the record does not repeat it. A record that
 * leaves the store — an export, a backup — gets the word written back into it.
 *
 * `introducedAt` is the first exposure (lesson or practice reveal).
 * `lastReviewAt` is the last *rated* answer, never a practice exposure.
 * `dueAt` is the model's due timestamp; null until the first rating.
 * `legacy` is the pre-5.1.0 counters, present only while a store still needs
 * them (see `LegacyCounters`).
 */
export type EngineRecord = {
  readonly introducedAt: string | null;
  readonly lastReviewAt: string | null;
  readonly dueAt: string | null;
  readonly reps: number;
  readonly lapses: number;
  /**
   * The schedule, flat. A nested object costs a wrapper on every record, and the
   * fields are what the scheduler reads. `state === null` means no schedule, and
   * every other schedule field is null with it.
   */
  readonly stability: number | null;
  readonly stabilityFast: number | null;
  readonly difficulty: number | null;
  readonly state: ScheduledCardState | null;
  readonly scheduledDays: number | null;
  readonly learningStep: number | null;
  readonly model: ModelStamp;
  readonly legacy?: LegacyCounters;
};

/**
 * The only shape in which a review may enter the ledger. `rate()` returns one on
 * success and nothing at all on failure, which is what makes "a failed
 * scheduler adds no review event" structural rather than a convention.
 */
export type ReviewEvent = {
  readonly kind: 'review';
  readonly wordId: string;
  readonly at: string;
  readonly rating: EngineRating;
  readonly dueAt: string;
  readonly intervalDays: number;
  readonly model: ModelIdentity;
};

/**
 * The pre-review snapshot the library needs to undo a rating. It is not an
 * event: Phase 3 owns the ledger, and this is the payload it will store next to
 * the event so a rollback stays exact.
 */
export type ReviewLog = {
  readonly cardId: string;
  readonly rating: number;
  readonly reviewedAt: string;
  readonly state: number;
  readonly scheduleStatus: string;
  readonly dueAt: string;
  readonly lastReviewAt: string | null;
  readonly stability: number;
  readonly stabilityFast: number;
  readonly difficulty: number;
  readonly scheduledDays: number;
  readonly learningStep: number;
};
