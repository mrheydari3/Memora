/**
 * The stored record: construction, classification and structural validation.
 *
 * This module imports no scheduler. It is the part of the seam that storage,
 * migration and UI can use to answer "what is this card, exactly?" without
 * booting FSRS. The adapter adds the library's own schema check on top.
 *
 * Two rules matter more than the rest:
 *   - timestamps are exact ISO strings and are rejected if they do not
 *     round-trip, so a saved date can never lose its milliseconds or drift a
 *     day through a timezone;
 *   - a card is never collapsed from one kind into another. A record with no
 *     schedule is `introduced`; an unreadable record is `invalid` and is never
 *     quietly treated as new, because that would reschedule a real card.
 */

import { identityFromStamp, stampModelName, stampOf } from './identity';
import type { ScheduleState, EngineRecord, ModelIdentity, RecordKind, ScheduledCardState } from './types';
import type { MemoryState } from '../../engines/types';

export const SCHEDULED_STATES: readonly ScheduledCardState[] = Object.freeze([
  'learning',
  'review',
  'relearning',
]);

export type RecordIssue = {
  readonly field: string;
  readonly code: string;
  readonly message: string;
};

export type RecordValidation =
  | { readonly ok: true; readonly kind: Exclude<RecordKind, 'invalid'> }
  | { readonly ok: false; readonly kind: 'invalid'; readonly issues: readonly RecordIssue[] };

const ISO_TIMESTAMP = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;

/** Exact ISO round-trip: no timezone drift, no lost milliseconds. */
export function isExactTimestamp(value: unknown): value is string {
  if (typeof value !== 'string' || !ISO_TIMESTAMP.test(value)) return false;
  const parsed = new Date(value);
  return Number.isFinite(parsed.getTime()) && parsed.toISOString() === value;
}

export function toTimestamp(value: unknown): string {
  if (value instanceof Date) {
    if (!Number.isFinite(value.getTime())) throw new Error('Expected a valid Date.');
    return value.toISOString();
  }
  if (isExactTimestamp(value)) return value;
  if (typeof value === 'string') {
    const parsed = new Date(value);
    if (Number.isFinite(parsed.getTime())) return parsed.toISOString();
  }
  throw new Error('Expected a timestamp.');
}

function issue(field: string, code: string, message: string): RecordIssue {
  return { field, code, message };
}

function isNonNegativeInteger(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0;
}

function checkIdentity(value: unknown, issues: RecordIssue[]): void {
  if (typeof value === 'string') {
    // The compact stored form. A token that cannot be read back is not a stamp.
    if (identityFromStamp(value) === null) {
      issues.push(issue('model', 'bad-token', 'The model token cannot be read back as a stamp.'));
    }
    return;
  }
  if (!value || typeof value !== 'object') {
    issues.push(issue('model', 'missing-model', 'A record must carry the model that produced it.'));
    return;
  }
  const identity = value as Partial<ModelIdentity>;
  for (const field of ['engine', 'model', 'library', 'weights', 'policy'] as const) {
    if (typeof identity[field] !== 'string' || (identity[field] as string).trim() === '') {
      issues.push(issue(`model.${field}`, 'missing-identity', `model.${field} must be a non-empty string.`));
    }
  }
}

/**
 * The full record check. `classifyRecord` is only the happy-path summary; this
 * is the one that decides whether a record may be rescheduled.
 */
export function validateRecord(record: unknown): RecordValidation {
  const issues: RecordIssue[] = [];
  if (!record || typeof record !== 'object') {
    return Object.freeze({
      ok: false as const,
      kind: 'invalid' as const,
      issues: Object.freeze([issue('record', 'not-an-object', 'The record is missing or not an object.')]),
    });
  }

  const value = record as Partial<EngineRecord>;

  // The word is the map key. A record that repeats it would drift from the key
  // the moment a word is renamed, so the repeat is refused, not ignored.
  if ('wordId' in (value as Record<string, unknown>)) {
    issues.push(issue('wordId', 'repeated-word', 'A record is stored under its word and does not repeat it.'));
  }


  for (const field of ['introducedAt', 'lastReviewAt', 'dueAt'] as const) {
    const timestamp = value[field];
    if (timestamp !== null && timestamp !== undefined && !isExactTimestamp(timestamp)) {
      issues.push(issue(field, 'bad-timestamp', `${field} must be an exact ISO timestamp or null.`));
    }
  }

  if (!isNonNegativeInteger(value.reps)) {
    issues.push(issue('reps', 'bad-counter', 'reps must be a non-negative integer.'));
  }
  if (!isNonNegativeInteger(value.lapses)) {
    issues.push(issue('lapses', 'bad-counter', 'lapses must be a non-negative integer.'));
  }

  checkIdentity(value.model, issues);
  checkLegacyCounters(value.legacy, issues);

  const state = value.state;
  if (state === null || state === undefined) {
    for (const field of ['stability', 'stabilityFast', 'difficulty', 'scheduledDays', 'learningStep'] as const) {
      if (value[field] !== null && value[field] !== undefined) {
        issues.push(issue(field, 'introduced-with-schedule', `A card without a schedule cannot carry ${field}.`));
      }
    }
    if (value.dueAt != null) {
      issues.push(issue('dueAt', 'introduced-with-due', 'A card without a schedule cannot have a model due date.'));
    }
    if (value.lastReviewAt != null) {
      issues.push(
        issue('lastReviewAt', 'introduced-with-review', 'A card without a schedule has never been rated.'),
      );
    }
  } else if (!SCHEDULED_STATES.includes(state as ScheduledCardState)) {
    issues.push(issue('state', 'bad-state', 'state must be learning, review or relearning.'));
  } else {
    const stability = value.stability;
    if (typeof stability !== 'number' || !Number.isFinite(stability) || stability < 0) {
      issues.push(issue('stability', 'bad-number', 'stability must be a finite, non-negative number.'));
    }
    // A pre-5.1.0 record has a schedule and no fast trace. It is accepted, and
    // the scheduler refuses it instead of converting it. An FSRS-7 stamp that
    // promises a fast trace and does not carry one is corrupt, not legacy.
    const fast = value.stabilityFast;
    if (fast !== undefined && fast !== null) {
      if (typeof fast !== 'number' || !Number.isFinite(fast) || fast < 0) {
        issues.push(issue('stabilityFast', 'bad-number', 'stabilityFast must be a finite, non-negative number.'));
      }
    } else if (identitySays7(value.model)) {
      issues.push(
        issue(
          'stabilityFast',
          'missing-fast-state',
          'A record stamped FSRS-7 must carry stabilityFast; it is never filled in.',
        ),
      );
    }
    const difficulty = value.difficulty;
    if (typeof difficulty !== 'number' || !Number.isFinite(difficulty) || difficulty < 1 || difficulty > 10) {
      issues.push(issue('difficulty', 'bad-difficulty', 'difficulty must be between 1 and 10.'));
    }
    const scheduledDays = value.scheduledDays;
    if (typeof scheduledDays !== 'number' || !Number.isFinite(scheduledDays) || scheduledDays < 0) {
      issues.push(issue('scheduledDays', 'bad-number', 'scheduledDays must be a finite, non-negative number.'));
    }
    if (!isNonNegativeInteger(value.learningStep)) {
      issues.push(issue('learningStep', 'bad-number', 'learningStep must be a non-negative integer.'));
    }
    if (value.dueAt == null) {
      issues.push(issue('dueAt', 'scheduled-without-due', 'A scheduled card must have a model due date.'));
    }
    if (value.lastReviewAt == null) {
      issues.push(issue('lastReviewAt', 'scheduled-without-review', 'A scheduled card must have a last review.'));
    }
    if (typeof value.reps === 'number' && value.reps < 1) {
      issues.push(issue('reps', 'scheduled-without-reps', 'A scheduled card has at least one rating.'));
    }
  }

  if (issues.length > 0) {
    return Object.freeze({ ok: false as const, kind: 'invalid' as const, issues: Object.freeze(issues) });
  }
  return Object.freeze({ ok: true as const, kind: kindOfValidRecord(value as EngineRecord) });
}

function checkLegacyCounters(value: unknown, issues: RecordIssue[]): void {
  if (value === undefined) return;
  if (!value || typeof value !== 'object') {
    issues.push(issue('legacy', 'bad-legacy', 'legacy counters must be an object when present.'));
    return;
  }
  const counters = value as Record<string, unknown>;
  for (const field of ['exposures', 'correct', 'wrong'] as const) {
    const number = counters[field];
    if (number !== undefined && !isNonNegativeInteger(number)) {
      issues.push(issue(`legacy.${field}`, 'bad-counter', `legacy.${field} must be a non-negative integer.`));
    }
  }
  const rating = counters.lastRating;
  if (rating !== undefined && rating !== null && !(rating === 1 || rating === 2 || rating === 3 || rating === 4)) {
    issues.push(issue('legacy.lastRating', 'bad-rating', 'legacy.lastRating must be 1-4 or null.'));
  }
}

function identitySays7(identity: unknown): boolean {
  if (typeof identity === 'string') return stampModelName(identity) === 'FSRS-7';
  if (!identity || typeof identity !== 'object') return false;
  return (identity as Partial<ModelIdentity>).model === 'FSRS-7';
}

function kindOfValidRecord(record: EngineRecord): Exclude<RecordKind, 'invalid'> {
  if (record.state === null) return record.introducedAt ? 'introduced' : 'never-studied';
  return record.state;
}

/** Summary only; `invalid` means "do not touch this card until it is repaired". */
export function classifyRecord(record: EngineRecord | null | undefined): RecordKind {
  if (record == null) return 'never-studied';
  const validation = validateRecord(record);
  return validation.ok ? validation.kind : 'invalid';
}

/** The schedule as one object, for a reader that wants the whole thing. */
export function scheduleOf(record: EngineRecord): ScheduleState | null {
  if (record.state === null) return null;
  return {
    stability: record.stability ?? 0,
    ...(typeof record.stabilityFast === 'number' ? { stabilityFast: record.stabilityFast } : {}),
    difficulty: record.difficulty ?? 1,
    state: record.state,
    scheduledDays: record.scheduledDays ?? 0,
    learningStep: record.learningStep ?? 0,
  };
}

/** Fractional days since the last rating, never negative. */
export function elapsedDays(record: EngineRecord, now: Date): number {
  if (record.lastReviewAt === null) return 0;
  const last = new Date(record.lastReviewAt).getTime();
  const elapsed = (now.getTime() - last) / 86_400_000;
  return Number.isFinite(elapsed) && elapsed > 0 ? elapsed : 0;
}

/** Exact comparison: the adapter knows nothing about local calendar days. */
export function recordIsDue(record: EngineRecord | null | undefined, now: Date = new Date()): boolean {
  if (!record || record.dueAt === null) return false;
  const due = new Date(record.dueAt).getTime();
  // An unreadable due date belongs to a card that was scheduled once and can
  // still be answered. Treating it as "not due" made it unreachable for ever.
  if (!Number.isFinite(due)) return true;
  return due <= now.getTime();
}

/** Bytes of the record as stored, for the per-record cost note in the phase doc. */
export function recordBytes(record: EngineRecord): number {
  return JSON.stringify(record).length;
}

export function createRecord(input: {
  now: Date;
  introducedAt?: Date | null;
  identity: ModelIdentity;
}): EngineRecord {
  return Object.freeze({
    introducedAt: input.introducedAt ? toTimestamp(input.introducedAt) : null,
    lastReviewAt: null,
    dueAt: null,
    reps: 0,
    lapses: 0,
    stability: null,
    stabilityFast: null,
    difficulty: null,
    state: null,
    scheduledDays: null,
    learningStep: null,
    model: stampOf(input.identity),
  });
}


/* ------------------------------------------------------------------------- *
 * The stored record, after the scheduler
 *
 * These calls used to live with the FSRS-6 scheduler, and then with the flat
 * `Memory` record it wrote. WP-05 keeps the rules and changes the shape: a card
 * is empty, a card is corrupt, a card is due, a card is mastered — all of them
 * read from the one stored record. Nothing here schedules.
 * ------------------------------------------------------------------------- */

/** The state name a surface or a report shows for a record. */
export function recordStateName(record: EngineRecord | null | undefined): MemoryState {
  if (!record || record.state === null) return 'New';
  switch (record.state) {
    case 'learning':
      return 'Learning';
    case 'review':
      return 'Review';
    case 'relearning':
      return 'Relearning';
    default:
      return 'New';
  }
}

/**
 * A stored schedule that cannot be believed: a non-finite number, a stability or
 * difficulty a scheduler cannot accept, a due date the record cannot carry.
 * `sanitizeRecord` repairs it; `scheduleAnswer` reports the repair.
 */
export function isCorruptRecord(record: EngineRecord): boolean {
  if (record.state === null) {
    return record.dueAt !== null || record.lastReviewAt !== null;
  }
  if (!SCHEDULED_STATES.includes(record.state)) return true;
  if (!Number.isFinite(record.stability) || (record.stability as number) <= 0) return true;
  if (!Number.isFinite(record.difficulty) || (record.difficulty as number) <= 0) return true;
  if (!Number.isFinite(record.scheduledDays) || (record.scheduledDays as number) < 0) return true;
  if (!Number.isInteger(record.learningStep) || (record.learningStep as number) < 0) return true;
  if (record.dueAt === null) return true;
  return false;
}

function finiteOr(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

/**
 * Coerce a stored record into one a scheduler can accept.
 *
 * Valid fields pass through unchanged; a schedule that cannot be believed is
 * dropped, and the counters and the introduction stay with the learner. Nothing
 * is invented: a repaired card is an introduced card, not a rated one.
 */
export function sanitizeRecord(record: EngineRecord): EngineRecord {
  const reps = Number.isInteger(record.reps) && record.reps >= 0 ? record.reps : 0;
  const lapses = Number.isInteger(record.lapses) && record.lapses >= 0 ? record.lapses : 0;
  const introducedAt = isExactTimestamp(record.introducedAt) ? record.introducedAt : null;

  if (record.state === null) {
    return {
      introducedAt,
      lastReviewAt: null,
      dueAt: null,
      reps,
      lapses,
      stability: null,
    stabilityFast: null,
    difficulty: null,
    state: null,
    scheduledDays: null,
    learningStep: null,
      model: record.model,
      ...(record.legacy ? { legacy: record.legacy } : {}),
    };
  }

  if (isCorruptRecord(record)) {
    return {
      introducedAt,
      lastReviewAt: null,
      dueAt: null,
      reps,
      lapses,
      stability: null,
    stabilityFast: null,
    difficulty: null,
    state: null,
    scheduledDays: null,
    learningStep: null,
      model: record.model,
      ...(record.legacy ? { legacy: record.legacy } : {}),
    };
  }

  return {
    ...record,
    introducedAt,
    reps,
    lapses,
    stability: finiteOr(record.stability, 0),
    difficulty: Math.min(10, Math.max(1, finiteOr(record.difficulty, 1))),
    scheduledDays: Math.max(0, finiteOr(record.scheduledDays, 0)),
    learningStep: Math.max(0, Math.round(finiteOr(record.learningStep, 0))),
    stabilityFast:
      typeof record.stabilityFast === 'number' && Number.isFinite(record.stabilityFast)
        ? record.stabilityFast
        : null,
  };
}

/**
 * Mastery — transparent, conservative, and deliberately not "proficiency".
 *
 * A word counts as mastered when a scheduler put it in the review state with at
 * least 21 days of stability after at least three successful reviews. This
 * measures recall of one word pair; it is not a CEFR certificate.
 */
export const MASTERY_STABILITY_DAYS = 21;
export const MASTERY_MIN_REPS = 3;

export function recordMastery(record: EngineRecord | undefined): boolean {
  if (!record || record.state === null) return false;
  return (
    record.state === 'review' &&
    (record.stability ?? 0) >= MASTERY_STABILITY_DAYS &&
    record.reps >= MASTERY_MIN_REPS
  );
}

/**
 * A record carries FSRS-7 state when it has both a fast trace and a model stamp
 * that says FSRS-7 — never by guessing from a missing field.
 */
export function hasEngine7State(record: EngineRecord | null | undefined): boolean {
  if (!record || record.state === null) return false;
  const fast = record.stabilityFast;
  return typeof fast === 'number' && Number.isFinite(fast) && stampModelName(record.model) === 'FSRS-7';
}

/** Overdue means due before the start of the local day, not merely due. */
export function recordIsOverdue(record: EngineRecord | undefined, now: Date = new Date()): boolean {
  if (!record || record.dueAt === null) return false;
  const due = new Date(record.dueAt).getTime();
  return Number.isFinite(due) && due < startOfLocalDay(now);
}

export function startOfLocalDay(value: Date | number): number {
  const date = new Date(value);
  date.setHours(0, 0, 0, 0);
  return date.getTime();
}

export function addDays(value: Date | number, days: number): Date {
  const date = new Date(value);
  date.setDate(date.getDate() + days);
  return date;
}
