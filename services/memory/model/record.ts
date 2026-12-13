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

import type { EngineRecord, ModelIdentity, RecordKind, ScheduledCardState } from './types';
import type { Memory, MemoryState, Rating } from '../../engines/types';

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

  if (typeof value.wordId !== 'string' || value.wordId.trim() === '') {
    issues.push(issue('wordId', 'missing-word', 'wordId must be a non-empty string.'));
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

  if (value.schedule == null) {
    if (value.dueAt != null) {
      issues.push(issue('dueAt', 'introduced-with-due', 'A card without a schedule cannot have a model due date.'));
    }
    if (value.lastReviewAt != null) {
      issues.push(
        issue('lastReviewAt', 'introduced-with-review', 'A card without a schedule has never been rated.'),
      );
    }
  } else if (typeof value.schedule !== 'object') {
    issues.push(issue('schedule', 'bad-schedule', 'schedule must be an object or null.'));
  } else {
    const schedule = value.schedule as Record<string, unknown>;
    if (!SCHEDULED_STATES.includes(schedule.state as ScheduledCardState)) {
      issues.push(issue('schedule.state', 'bad-state', 'schedule.state must be learning, review or relearning.'));
    }
    const stability = schedule.stability;
    if (typeof stability !== 'number' || !Number.isFinite(stability) || stability < 0) {
      issues.push(issue('schedule.stability', 'bad-number', 'schedule.stability must be a finite, non-negative number.'));
    }
    // A pre-5.1.0 record has a schedule and no fast trace. It is accepted, and
    // the scheduler refuses it instead of converting it. An FSRS-7 stamp that
    // promises a fast trace and does not carry one is corrupt, not legacy.
    const fast = schedule.stabilityFast;
    if (fast !== undefined) {
      if (typeof fast !== 'number' || !Number.isFinite(fast) || fast < 0) {
        issues.push(issue('schedule.stabilityFast', 'bad-number', 'schedule.stabilityFast must be a finite, non-negative number.'));
      }
    } else if (identitySays7(value.model)) {
      issues.push(
        issue(
          'schedule.stabilityFast',
          'missing-fast-state',
          'A record stamped FSRS-7 must carry schedule.stabilityFast; it is never filled in.',
        ),
      );
    }
    const difficulty = schedule.difficulty;
    if (typeof difficulty !== 'number' || !Number.isFinite(difficulty) || difficulty < 1 || difficulty > 10) {
      issues.push(issue('schedule.difficulty', 'bad-difficulty', 'schedule.difficulty must be between 1 and 10.'));
    }
    const scheduledDays = schedule.scheduledDays;
    if (typeof scheduledDays !== 'number' || !Number.isFinite(scheduledDays) || scheduledDays < 0) {
      issues.push(
        issue('schedule.scheduledDays', 'bad-number', 'schedule.scheduledDays must be a finite, non-negative number.'),
      );
    }
    if (!isNonNegativeInteger(schedule.learningStep)) {
      issues.push(
        issue('schedule.learningStep', 'bad-number', 'schedule.learningStep must be a non-negative integer.'),
      );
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
  if (!identity || typeof identity !== 'object') return false;
  return (identity as Partial<ModelIdentity>).model === 'FSRS-7';
}

function kindOfValidRecord(record: EngineRecord): Exclude<RecordKind, 'invalid'> {
  if (record.schedule === null) return record.introducedAt ? 'introduced' : 'never-studied';
  return record.schedule.state;
}

/** Summary only; `invalid` means "do not touch this card until it is repaired". */
export function classifyRecord(record: EngineRecord | null | undefined): RecordKind {
  if (record == null) return 'never-studied';
  const validation = validateRecord(record);
  return validation.ok ? validation.kind : 'invalid';
}

/** Fractional days since the last rating, never negative. */
export function elapsedDays(record: EngineRecord, now: Date): number {
  if (record.lastReviewAt === null) return 0;
  const last = new Date(record.lastReviewAt).getTime();
  const elapsed = (now.getTime() - last) / 86_400_000;
  return Number.isFinite(elapsed) && elapsed > 0 ? elapsed : 0;
}

/** Exact comparison: the adapter knows nothing about local calendar days. */
export function recordIsDue(record: EngineRecord, now: Date): boolean {
  if (record.dueAt === null) return false;
  return new Date(record.dueAt).getTime() <= now.getTime();
}

/** Bytes of the record as stored, for the per-record cost note in the phase doc. */
export function recordBytes(record: EngineRecord): number {
  return JSON.stringify(record).length;
}

export function createRecord(input: {
  wordId: string;
  now: Date;
  introducedAt?: Date | null;
  identity: ModelIdentity;
}): EngineRecord {
  return Object.freeze({
    wordId: input.wordId,
    introducedAt: input.introducedAt ? toTimestamp(input.introducedAt) : null,
    lastReviewAt: null,
    dueAt: null,
    reps: 0,
    lapses: 0,
    schedule: null,
    model: input.identity,
  });
}


/* ------------------------------------------------------------------------- *
 * The stored memory record
 *
 * The calls below used to live with the FSRS-6 scheduler, which is deleted.
 * They are about the record, not about any model: a card is empty, a card is
 * corrupt, a card is due, a card is mastered. Nothing here schedules.
 * ------------------------------------------------------------------------- */

export function emptyMemory(now: Date = new Date()): Memory {
  return {
    due: now.toISOString(),
    stability: 0,
    difficulty: 0,
    elapsedDays: 0,
    scheduledDays: 0,
    reps: 0,
    lapses: 0,
    state: 'New',
    lastReview: null,
    learningSteps: 0,
    exposures: 0,
    correct: 0,
    wrong: 0,
    introducedAt: null,
    lastRating: null,
  };
}

const MEMORY_STATES: MemoryState[] = ['New', 'Learning', 'Review', 'Relearning'];

function finite(value: unknown, fallback = 0): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

function nonNegativeInt(value: unknown, fallback = 0): number {
  return Math.max(0, Math.round(finite(value, fallback)));
}

function validDate(value: unknown): Date | null {
  if (typeof value !== 'string') return null;
  const date = new Date(value);
  return Number.isFinite(date.getTime()) ? date : null;
}

/**
 * Coerce a persisted record into something a scheduler can accept. Valid
 * historical parameters pass through unchanged; only corrupt fields are
 * repaired.
 */
export function sanitizeMemory(memory: Memory, now: Date = new Date()): Memory {
  let state: MemoryState = MEMORY_STATES.includes(memory.state) ? memory.state : 'New';
  let stability = Math.max(0, finite(memory.stability));
  let difficulty = Math.max(0, finite(memory.difficulty));
  let due = validDate(memory.due) ?? now;
  let lastReview = validDate(memory.lastReview);
  let learningSteps = nonNegativeInt(memory.learningSteps);

  // A non-New card without a positive stability/difficulty cannot be fed to a
  // scheduler. It is not a valid historical record; start it as a New card.
  if (state !== 'New' && (stability <= 0 || difficulty <= 0)) {
    state = 'New';
    stability = 0;
    difficulty = 0;
    due = now;
    lastReview = null;
    learningSteps = 0;
  }
  if (state === 'New') {
    stability = 0;
    difficulty = 0;
    due = now;
    lastReview = null;
    learningSteps = 0;
  } else {
    difficulty = Math.min(10, Math.max(1, difficulty));
  }

  const lastRating =
    memory.lastRating === 1 || memory.lastRating === 2 || memory.lastRating === 3 || memory.lastRating === 4
      ? (memory.lastRating as Rating)
      : null;
  const introducedAt = validDate(memory.introducedAt);

  const next: Memory = {
    ...memory,
    due: due.toISOString(),
    stability,
    difficulty,
    elapsedDays: nonNegativeInt(memory.elapsedDays),
    scheduledDays: nonNegativeInt(memory.scheduledDays),
    reps: nonNegativeInt(memory.reps),
    lapses: nonNegativeInt(memory.lapses),
    state,
    lastReview: lastReview ? lastReview.toISOString() : null,
    learningSteps,
    exposures: nonNegativeInt(memory.exposures),
    correct: nonNegativeInt(memory.correct),
    wrong: nonNegativeInt(memory.wrong),
    introducedAt: introducedAt ? introducedAt.toISOString() : null,
    lastRating,
  };
  // A record forced back to New must not keep FSRS-7 fields: `stabilityFast`
  // plus a model stamp is exactly what `hasEngine7State` reads, so leaving them
  // produced a hybrid record that a later reader would trust (STAB-036).
  if (state === 'New') {
    delete next.stabilityFast;
    delete next.model;
  }
  return next;
}

/**
 * A stored schedule that cannot be believed: a state this build does not know,
 * or a non-New record without the stability/difficulty a scheduler needs.
 * `sanitizeMemory` repairs it; callers use this to notice the repair instead of
 * losing the learner's counters with it.
 */
export function isCorruptSchedule(memory: Memory): boolean {
  if (!MEMORY_STATES.includes(memory.state)) return true;
  return memory.state !== 'New' && (finite(memory.stability) <= 0 || finite(memory.difficulty) <= 0);
}

/**
 * Mastery — transparent, conservative, and deliberately not "proficiency".
 *
 * A word counts as mastered when a scheduler put it in the Review state with at
 * least 21 days of stability after at least three successful reviews. This
 * measures recall of one word pair; it is not a CEFR certificate.
 */
export const MASTERY_STABILITY_DAYS = 21;
export const MASTERY_MIN_REPS = 3;

export function masteryOf(memory: Memory | undefined): boolean {
  if (!memory) return false;
  return memory.state === 'Review' && memory.stability >= MASTERY_STABILITY_DAYS && memory.reps >= MASTERY_MIN_REPS;
}

export function isDue(memory: Memory | undefined, now: Date = new Date()): boolean {
  if (!memory || memory.state === 'New') return false;
  const due = new Date(memory.due).getTime();
  // An unreadable due date belongs to a card that was scheduled once and can
  // still be answered. Treating it as "not due" made it unreachable forever;
  // treating it as due lets the next answer repair the record.
  if (!Number.isFinite(due)) return true;
  return due <= now.getTime();
}

export function isOverdue(memory: Memory | undefined, now: Date = new Date()): boolean {
  if (!memory || memory.state === 'New') return false;
  const due = new Date(memory.due).getTime();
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

/**
 * Seed a plausible memory record without replaying history.
 *
 * Used only to build demo scenarios and fixtures; a seeded card behaves like a
 * real one from its first answer, because the first answer schedules it.
 */
export function seededMemory(input: {
  state: MemoryState;
  stability: number;
  difficulty: number;
  dueInDays: number;
  reps?: number;
  lapses?: number;
  now?: Date;
  lastRating?: Rating;
}): Memory {
  const now = input.now ?? new Date();
  const due = addDays(now, input.dueInDays);
  const reps = input.reps ?? (input.state === 'Review' ? 6 : input.state === 'New' ? 0 : 2);
  return {
    due: due.toISOString(),
    stability: input.stability,
    difficulty: input.difficulty,
    elapsedDays: Math.max(0, Math.round(-input.dueInDays + input.stability * 0.8)),
    scheduledDays: Math.max(0, Math.round(input.stability)),
    reps,
    lapses: input.lapses ?? 0,
    state: input.state,
    lastReview:
      input.state === 'New' ? null : addDays(now, -Math.max(1, Math.round(input.stability * 0.6))).toISOString(),
    learningSteps: 0,
    exposures: reps,
    correct: Math.max(0, reps - (input.lapses ?? 0)),
    wrong: input.lapses ?? 0,
    introducedAt: input.state === 'New' ? null : addDays(now, -30).toISOString(),
    lastRating: input.lastRating ?? 3,
  };
}
