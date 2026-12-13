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
    for (const field of ['stability', 'stabilityFast'] as const) {
      const number = schedule[field];
      if (typeof number !== 'number' || !Number.isFinite(number) || number < 0) {
        issues.push(issue(`schedule.${field}`, 'bad-number', `schedule.${field} must be a finite, non-negative number.`));
      }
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
export function isDue(record: EngineRecord, now: Date): boolean {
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
