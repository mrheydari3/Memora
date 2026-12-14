/**
 * The scheduler adapter: the only seam anything else may use.
 *
 * Every method returns a result object. A failure carries a typed error and
 * nothing else — no record, no event, no log — so "the scheduler failed" cannot
 * be mistaken for "the card was rated". The adapter never mutates its input and
 * never touches storage; the caller decides what to save.
 *
 * Fractional days are used throughout. `scheduledDays` from the model is
 * fractional (a 10-minute step is 0.00694), and `elapsedDays()` is computed from
 * exact milliseconds rather than floored calendar days. The library is booted
 * with `fractionalDays: true` and the bootstrap refuses a scheduler without it.
 *
 * This module imports `ts-fsrs` for types only. The single runtime import lives
 * in `bootstrap.ts`, where the scheduler is constructed (see the import guard
 * test).
 */

import { describeCause, engineFailure, type EngineFailure } from './errors';
import { ENGINE_VERSION, LIBRARY_ID, MODEL_VERSION, stampOf, type WeightsProvenance } from './identity';
import type { PolicyOrigin, ResolvedPolicy } from './policy';
import {
  createRecord,
  elapsedDays,
  recordIsDue,
  isExactTimestamp,
  toTimestamp,
  validateRecord,
  type RecordValidation,
  scheduleOf,
} from './record';
import type {
  EngineRating,
  EngineRecord,
  ModelIdentity,
  RecordKind,
  ReviewEvent,
  ReviewLog,
  ScheduledCardState,
} from './types';
import { isEngineRating } from './types';

/**
 * The library boundary is described structurally, not through `ts-fsrs`'
 * generated generics: the adapter depends on exactly these fields, and naming
 * them here is what makes a library change a compile error at the seam instead
 * of a silent runtime surprise somewhere in a screen.
 */
type LibraryCard = {
  cardId: string | number;
  state: number;
  scheduleStatus: string;
  stability: number;
  stabilityFast: number;
  difficulty: number;
  dueAt: Date;
  lastReviewAt: Date | null;
  reps: number;
  lapses: number;
  scheduledDays: number;
  learningStep: number;
};

type LibraryRevlog = Omit<LibraryCard, 'reps' | 'lapses'> & { reviewTime: Date; rating: number };

export type SchedulerRuntime = {
  review(input: { card: LibraryCard; now: Date; grade: number }): { card: LibraryCard; revlog: LibraryRevlog };
  preview(input: { card: LibraryCard; now: Date }): Iterable<{ card: LibraryCard; revlog: LibraryRevlog; grade: number }>;
  forward(input: {
    history: readonly { rating: number; reviewTime: Date }[];
    initialCard: LibraryCard;
  }): readonly { card: LibraryCard; revlog: LibraryRevlog }[];
  rollback(input: { card: LibraryCard; revlog: LibraryRevlog }): LibraryCard;
  newCard(input: { now: Date }): LibraryCard;
  model: {
    config: { weights: readonly number[] };
    forgettingCurve(memory: LibraryCard, elapsedDays: number): number;
  };
  config: { fractionalDays?: boolean };
  schema: {
    card: { '~standard': { validate(input: unknown): { issues?: readonly { message?: string }[] } } };
  };
};

const STATE_CODES: Readonly<Record<ScheduledCardState, number>> = Object.freeze({
  learning: 1,
  review: 2,
  relearning: 3,
});

const STATE_NAMES: Readonly<Record<number, ScheduledCardState | undefined>> = Object.freeze({
  1: 'learning',
  2: 'review',
  3: 'relearning',
});

const MS_PER_DAY = 86_400_000;

export type CreateInput = {
  readonly wordId: string;
  readonly now: Date;
  readonly introducedAt?: Date | null;
};

export type PreviewItem = {
  readonly rating: EngineRating;
  readonly dueAt: string;
  readonly intervalDays: number;
  readonly scheduledDays: number;
  readonly state: ScheduledCardState;
};

export type CreateOutcome =
  | { readonly ok: true; readonly record: EngineRecord }
  | { readonly ok: false; readonly error: EngineFailure };

export type RateOutcome =
  | {
      readonly ok: true;
      readonly record: EngineRecord;
      readonly event: ReviewEvent;
      readonly log: ReviewLog;
      readonly intervalDays: number;
    }
  | { readonly ok: false; readonly error: EngineFailure };

export type PreviewOutcome =
  | { readonly ok: true; readonly items: readonly PreviewItem[] }
  | { readonly ok: false; readonly error: EngineFailure };

export type RetrievabilityOutcome =
  | { readonly ok: true; readonly value: number | null; readonly elapsedDays: number }
  | { readonly ok: false; readonly error: EngineFailure };

export type DueOutcome =
  | {
      readonly ok: true;
      readonly kind: Exclude<RecordKind, 'invalid'>;
      readonly due: boolean;
      readonly dueAt: string | null;
      readonly elapsedDays: number;
    }
  | { readonly ok: false; readonly error: EngineFailure };

export type ReplayInput = {
  readonly wordId: string;
  readonly now: Date;
  readonly history: readonly { readonly rating: EngineRating; readonly at: Date | string }[];
  readonly introducedAt?: Date | null;
};

export type ReplayOutcome =
  | {
      readonly ok: true;
      readonly record: EngineRecord;
      readonly events: readonly ReviewEvent[];
      readonly logs: readonly ReviewLog[];
      readonly steps: number;
    }
  | { readonly ok: false; readonly error: EngineFailure };

export type RollbackOutcome =
  | { readonly ok: true; readonly record: EngineRecord }
  | { readonly ok: false; readonly error: EngineFailure };

export type ParameterSets = {
  readonly active: {
    readonly id: string;
    readonly origin: PolicyOrigin;
    readonly desiredRetention: number;
    readonly maximumIntervalDays: number;
    readonly learningSteps: readonly string[];
    readonly relearningSteps: readonly string[];
    readonly graduatingIntervalDays: number;
    readonly allowModelOverride: boolean;
    readonly enableFuzz: boolean;
    readonly enableShortTerm: boolean;
  };
  readonly weights: WeightsProvenance;
  readonly available: readonly { readonly id: string; readonly source: 'shipped' | 'optimizer' }[];
  readonly library: string;
  readonly model: string;
};

export type AdapterDiagnostics = {
  readonly engine: string;
  readonly model: string;
  readonly library: string;
  readonly policyId: string;
  readonly policyOrigin: PolicyOrigin;
  readonly weights: WeightsProvenance;
  readonly fractionalDays: boolean;
  readonly cardIdScheme: 'wordId';
  readonly capabilities: {
    readonly create: true;
    readonly rate: true;
    readonly preview: true;
    readonly retrievability: true;
    readonly validate: true;
    readonly due: true;
    readonly replay: true;
    readonly rollback: true;
    readonly parameterSets: true;
  };
};

export type SchedulerAdapter = {
  readonly policy: ResolvedPolicy;
  readonly identity: ModelIdentity;
  readonly weights: WeightsProvenance;
  readonly fractionalDays: boolean;
  create(input: CreateInput): CreateOutcome;
  rate(wordId: string, record: EngineRecord, rating: EngineRating, now: Date): RateOutcome;
  preview(wordId: string, record: EngineRecord, now: Date): PreviewOutcome;
  retrievability(wordId: string, record: EngineRecord, now: Date): RetrievabilityOutcome;
  validate(wordId: string, record: unknown): RecordValidation;
  due(wordId: string, record: EngineRecord, now: Date): DueOutcome;
  replay(input: ReplayInput): ReplayOutcome;
  rollback(wordId: string, record: EngineRecord, log: ReviewLog): RollbackOutcome;
  parameterSets(): ParameterSets;
  elapsedDays(record: EngineRecord, now: Date): number;
  diagnostics(): AdapterDiagnostics;
};

export type AdapterOptions = {
  readonly policy: ResolvedPolicy;
  readonly scheduler: SchedulerRuntime;
  readonly runtimeWeights: readonly number[];
  readonly identity: ModelIdentity;
  readonly weights: WeightsProvenance;
  readonly fractionalDays: boolean;
};

function isValidDate(value: unknown): value is Date {
  return value instanceof Date && Number.isFinite(value.getTime());
}

/**
 * The instant the scheduler may use. FSRS refuses a review before the card's own
 * last review, so a device clock that steps backwards (or a record written by a
 * device whose clock ran ahead) must not make a due card unratable. The engine
 * runs at the last review instant and its event records that instant; the review
 * row keeps the device's true time.
 */
function schedulingInstant(record: EngineRecord, now: Date): Date {
  if (record.lastReviewAt === null) return now;
  const last = Date.parse(record.lastReviewAt);
  return Number.isFinite(last) && now.getTime() < last ? new Date(last) : now;
}

function finiteNumber(value: unknown): number {
  const number = Number(value);
  if (!Number.isFinite(number)) throw new Error('The scheduler returned a non-finite number.');
  return number;
}

function nonNegative(value: unknown): number {
  const number = finiteNumber(value);
  return number < 0 ? 0 : number;
}

function stateCode(state: ScheduledCardState): number {
  return STATE_CODES[state];
}

function freshCard(wordId: string, at: Date): LibraryCard {
  return {
    cardId: wordId,
    state: 0,
    scheduleStatus: 'new',
    stability: 0,
    stabilityFast: 0,
    difficulty: 0,
    dueAt: at,
    lastReviewAt: null,
    reps: 0,
    lapses: 0,
    scheduledDays: 0,
    learningStep: 0,
  };
}

function cardFromRecord(wordId: string, record: EngineRecord): LibraryCard {
  if (record.state === null || record.dueAt === null) {
    throw new Error('A record without a schedule cannot be reviewed.');
  }
  const schedule = scheduleOf(record)!;
  // A pre-5.1.0 record has a schedule and no fast trace. The boundary refuses it
  // before it gets here; if one does, it is a bug, not a card to fill in.
  if (typeof schedule.stabilityFast !== 'number') {
    throw new Error('A record without FSRS-7 state cannot be reviewed.');
  }
  return {
    cardId: wordId,
    state: stateCode(schedule.state),
    // The library needs a schedule status on input; the learning arm covers both
    // learning and relearning, which is what it reports for those states.
    scheduleStatus: schedule.state === 'review' ? 'review' : 'learning',
    stability: schedule.stability,
    stabilityFast: schedule.stabilityFast,
    difficulty: schedule.difficulty,
    dueAt: new Date(record.dueAt),
    lastReviewAt: record.lastReviewAt ? new Date(record.lastReviewAt) : null,
    reps: record.reps,
    lapses: record.lapses,
    scheduledDays: schedule.scheduledDays,
    learningStep: schedule.learningStep,
  };
}

function recordFromCard(
  card: LibraryCard,
  base: {
    readonly introducedAt: string | null;
    readonly identity: ModelIdentity;
    /** The counters a pre-5.1.0 store saved, carried through every answer. */
    readonly legacy?: EngineRecord['legacy'];
  },
): EngineRecord {
  const code = Number(card.state);
  if (code === 0) {
    return {
        introducedAt: base.introducedAt,
      lastReviewAt: null,
      dueAt: null,
      reps: nonNegative(card.reps),
      lapses: nonNegative(card.lapses),
      stability: null,
      stabilityFast: null,
      difficulty: null,
      state: null,
      scheduledDays: null,
      learningStep: null,
      model: stampOf(base.identity),
      ...(base.legacy ? { legacy: base.legacy } : {}),
    };
  }
  const state = STATE_NAMES[code];
  if (!state) throw new Error(`The scheduler returned an unknown state (${String(card.state)}).`);
  return {
    introducedAt: base.introducedAt,
    lastReviewAt: toTimestamp(card.lastReviewAt),
    dueAt: toTimestamp(card.dueAt),
    reps: nonNegative(card.reps),
    lapses: nonNegative(card.lapses),
      stability: nonNegative(card.stability),
      stabilityFast: nonNegative(card.stabilityFast),
      difficulty: finiteNumber(card.difficulty),
      state,
      scheduledDays: nonNegative(card.scheduledDays),
      learningStep: nonNegative(card.learningStep),
    model: stampOf(base.identity),
    ...(base.legacy ? { legacy: base.legacy } : {}),
  };
}

function logFromRevlog(revlog: LibraryRevlog): ReviewLog {
  return {
    cardId: String(revlog.cardId),
    rating: finiteNumber(revlog.rating),
    reviewedAt: toTimestamp(revlog.reviewTime),
    state: finiteNumber(revlog.state),
    scheduleStatus: String(revlog.scheduleStatus),
    dueAt: toTimestamp(revlog.dueAt),
    lastReviewAt: revlog.lastReviewAt == null ? null : toTimestamp(revlog.lastReviewAt),
    stability: finiteNumber(revlog.stability),
    stabilityFast: finiteNumber(revlog.stabilityFast),
    difficulty: finiteNumber(revlog.difficulty),
    scheduledDays: finiteNumber(revlog.scheduledDays),
    learningStep: finiteNumber(revlog.learningStep),
  };
}

function revlogInput(log: ReviewLog): LibraryRevlog {
  return {
    cardId: log.cardId,
    rating: log.rating,
    reviewTime: new Date(log.reviewedAt),
    state: log.state,
    scheduleStatus: log.scheduleStatus,
    dueAt: new Date(log.dueAt),
    lastReviewAt: log.lastReviewAt === null ? null : new Date(log.lastReviewAt),
    stability: log.stability,
    stabilityFast: log.stabilityFast,
    difficulty: log.difficulty,
    scheduledDays: log.scheduledDays,
    learningStep: log.learningStep,
  };
}

function intervalDays(from: Date, to: Date): number {
  return (to.getTime() - from.getTime()) / MS_PER_DAY;
}

export function createSchedulerAdapter(options: AdapterOptions): SchedulerAdapter {
  const { policy, scheduler, identity, weights, fractionalDays } = options;

  const create = (input: CreateInput): CreateOutcome => {
    if (!input || typeof input.wordId !== 'string' || input.wordId.trim() === '') {
      return {
        ok: false,
        error: engineFailure('invalid-input', 'A record needs a word id.', { details: { field: 'wordId' } }),
      };
    }
    if (!isValidDate(input.now)) {
      return {
        ok: false,
        error: engineFailure('invalid-input', 'A record needs a valid creation time.', { details: { field: 'now' } }),
      };
    }
    if (input.introducedAt != null && !isValidDate(input.introducedAt)) {
      return {
        ok: false,
        error: engineFailure('invalid-input', 'introducedAt must be a valid Date or null.', {
          details: { field: 'introducedAt' },
        }),
      };
    }
    return { ok: true, record: createRecord({ ...input, identity }) };
  };

  const validate = (wordId: string, record: unknown): RecordValidation => {
    const structural = validateRecord(record);
    if (!structural.ok) return structural;
    const value = record as EngineRecord;
    if (value.state !== null) {
      try {
        const parsed = scheduler.schema.card['~standard'].validate(cardFromRecord(wordId, value));
        if (parsed.issues && parsed.issues.length > 0) {
          return {
            ok: false,
            kind: 'invalid',
            issues: parsed.issues.map((item, index) => ({
              field: `schedule[${index}]`,
              code: 'library-rejected',
              message: item.message ?? 'The scheduler rejected the stored schedule.',
            })),
          };
        }
      } catch (error) {
        return {
          ok: false,
          kind: 'invalid',
          issues: [
            {
              field: 'schedule',
              code: 'library-rejected',
              message: describeCause(error),
            },
          ],
        };
      }
    }
    return structural;
  };

  const rate = (wordId: string, record: EngineRecord, rating: EngineRating, now: Date): RateOutcome => {
    if (!isEngineRating(rating)) {
      return {
        ok: false,
        error: engineFailure('invalid-input', 'A rating must be 1 (Again), 2 (Hard), 3 (Good) or 4 (Easy).', {
          details: { field: 'rating' },
        }),
      };
    }
    if (!isValidDate(now)) {
      return {
        ok: false,
        error: engineFailure('invalid-input', 'A rating needs a valid review time.', { details: { field: 'now' } }),
      };
    }
    const checked = validate(wordId, record);
    if (!checked.ok) {
      return {
        ok: false,
        error: engineFailure('invalid-record', 'This card cannot be rescheduled until its stored state is repaired.', {
          details: { issues: checked.issues.length },
        }),
      };
    }
    try {
      const at = schedulingInstant(record, now);
      const result = scheduler.review({
        card: record.state === null ? freshCard(wordId, now) : cardFromRecord(wordId, record),
        now: at,
        grade: rating,
      });
      const next = recordFromCard(result.card, {
        introducedAt: record.introducedAt,
        identity,
        legacy: record.legacy,
      });
      const nextCheck = validateRecord(next);
      if (!nextCheck.ok) {
        return {
          ok: false,
          error: engineFailure('scheduler-failed', 'The scheduler produced a state this engine cannot store.', {
            cause: nextCheck.issues[0]?.message,
            details: { issues: nextCheck.issues.length },
          }),
        };
      }
      const due = new Date(next.dueAt as string);
      const event: ReviewEvent = Object.freeze({
        kind: 'review' as const,
        wordId,
        at: at.toISOString(),
        rating,
        dueAt: next.dueAt as string,
        intervalDays: intervalDays(at, due),
        model: identity,
      });
      return {
        ok: true,
        record: next,
        event,
        log: logFromRevlog(result.revlog),
        intervalDays: event.intervalDays,
      };
    } catch (error) {
      return {
        ok: false,
        error: engineFailure('scheduler-failed', 'The scheduler could not rate this card.', { cause: error }),
      };
    }
  };

  const preview = (wordId: string, record: EngineRecord, now: Date): PreviewOutcome => {
    if (!isValidDate(now)) {
      return {
        ok: false,
        error: engineFailure('invalid-input', 'A preview needs a valid time.', { details: { field: 'now' } }),
      };
    }
    const checked = validate(wordId, record);
    if (!checked.ok) {
      return {
        ok: false,
        error: engineFailure('invalid-record', 'This card cannot be previewed until its stored state is repaired.', {
          details: { issues: checked.issues.length },
        }),
      };
    }
    try {
      const items: PreviewItem[] = [];
      const at = schedulingInstant(record, now);
      const iterator = scheduler.preview({
        card: record.state === null ? freshCard(wordId, now) : cardFromRecord(wordId, record),
        now: at,
      });
      for (const item of iterator) {
        const code = Number(item.card.state);
        const state = STATE_NAMES[code];
        if (!state) throw new Error(`The scheduler previewed an unknown state (${String(item.card.state)}).`);
        const dueAt = toTimestamp(item.card.dueAt);
        items.push(
          Object.freeze({
            rating: Number(item.grade) as EngineRating,
            dueAt,
            intervalDays: intervalDays(at, new Date(dueAt)),
            scheduledDays: nonNegative(item.card.scheduledDays),
            state,
          }),
        );
      }
      items.sort((a, b) => a.rating - b.rating);
      return { ok: true, items: Object.freeze(items) };
    } catch (error) {
      return {
        ok: false,
        error: engineFailure('scheduler-failed', 'The scheduler could not preview this card.', { cause: error }),
      };
    }
  };

  const retrievability = (wordId: string, record: EngineRecord, now: Date): RetrievabilityOutcome => {
    if (!isValidDate(now)) {
      return {
        ok: false,
        error: engineFailure('invalid-input', 'Retrievability needs a valid time.', { details: { field: 'now' } }),
      };
    }
    const checked = validate(wordId, record);
    if (!checked.ok) {
      return {
        ok: false,
        error: engineFailure('invalid-record', 'This card cannot be measured until its stored state is repaired.', {
          details: { issues: checked.issues.length },
        }),
      };
    }
    const days = elapsedDays(record, now);
    if (record.state === null) {
      return { ok: true, value: null, elapsedDays: days };
    }
    try {
      const value = scheduler.model.forgettingCurve(cardFromRecord(wordId, record), days);
      if (!Number.isFinite(value)) throw new Error('The scheduler returned a non-finite retrievability.');
      return { ok: true, value: Math.min(1, Math.max(0, value)), elapsedDays: days };
    } catch (error) {
      return {
        ok: false,
        error: engineFailure('scheduler-failed', 'The scheduler could not measure retrievability.', { cause: error }),
      };
    }
  };

  const due = (wordId: string, record: EngineRecord, now: Date): DueOutcome => {
    if (!isValidDate(now)) {
      return {
        ok: false,
        error: engineFailure('invalid-input', 'A due check needs a valid time.', { details: { field: 'now' } }),
      };
    }
    const checked = validate(wordId, record);
    if (!checked.ok) {
      return {
        ok: false,
        error: engineFailure('invalid-record', 'This card cannot be checked until its stored state is repaired.', {
          details: { issues: checked.issues.length },
        }),
      };
    }
    if (checked.kind === 'never-studied') {
      return { ok: true, kind: checked.kind, due: false, dueAt: null, elapsedDays: 0 };
    }
    if (checked.kind === 'introduced') {
      // A word that has been shown but never rated is due for its first review.
      return { ok: true, kind: checked.kind, due: true, dueAt: null, elapsedDays: 0 };
    }
    return {
      ok: true,
      kind: checked.kind,
      due: recordIsDue(record, now),
      dueAt: record.dueAt,
      elapsedDays: elapsedDays(record, now),
    };
  };

  const replay = (input: ReplayInput): ReplayOutcome => {
    if (!input || typeof input.wordId !== 'string' || input.wordId.trim() === '') {
      return {
        ok: false,
        error: engineFailure('invalid-input', 'A replay needs a word id.', { details: { field: 'wordId' } }),
      };
    }
    if (!isValidDate(input.now)) {
      return {
        ok: false,
        error: engineFailure('invalid-input', 'A replay needs a valid end time.', { details: { field: 'now' } }),
      };
    }
    if (!Array.isArray(input.history)) {
      return {
        ok: false,
        error: engineFailure('invalid-input', 'A replay needs an array of history rows.', { details: { field: 'history' } }),
      };
    }
    if (input.history.length === 0) {
      const created = create({ wordId: input.wordId, now: input.now, introducedAt: input.introducedAt ?? null });
      if (!created.ok) return created;
      return { ok: true, record: created.record, events: Object.freeze([]), logs: Object.freeze([]), steps: 0 };
    }

    const rows: { rating: EngineRating; at: Date }[] = [];
    for (let index = 0; index < input.history.length; index += 1) {
      const row = input.history[index];
      if (!row || !isEngineRating(row.rating)) {
        return {
          ok: false,
          error: engineFailure('invalid-input', 'Every history row needs a rating from 1 to 4.', {
            details: { field: `history[${index}].rating` },
          }),
        };
      }
      const at = row.at instanceof Date ? row.at : new Date(row.at);
      if (!isValidDate(at)) {
        return {
          ok: false,
          error: engineFailure('invalid-input', 'Every history row needs a valid review time.', {
            details: { field: `history[${index}].at` },
          }),
        };
      }
      if (rows.length > 0 && at.getTime() < rows[rows.length - 1].at.getTime()) {
        return {
          ok: false,
          error: engineFailure('invalid-input', 'History must be in review order; this row is earlier than the one before it.', {
            details: { field: `history[${index}].at` },
          }),
        };
      }
      if (at.getTime() > input.now.getTime()) {
        return {
          ok: false,
          error: engineFailure('invalid-input', 'History cannot contain a review after the replay end time.', {
            details: { field: `history[${index}].at` },
          }),
        };
      }
      rows.push({ rating: row.rating, at });
    }

    try {
      const initialCard = freshCard(input.wordId, rows[0].at);
      const history = rows.map((row) => ({ rating: row.rating as number, reviewTime: row.at }));
      const results = scheduler.forward({ history, initialCard });
      if (!Array.isArray(results) || results.length !== rows.length) {
        return {
          ok: false,
          error: engineFailure('scheduler-failed', 'The scheduler replayed a different number of reviews.', {
            details: { expected: rows.length, received: Array.isArray(results) ? results.length : 0 },
          }),
        };
      }
      const events: ReviewEvent[] = [];
      const logs: ReviewLog[] = [];
      let record: EngineRecord | null = null;
      for (let index = 0; index < results.length; index += 1) {
        const step = results[index];
        record = recordFromCard(step.card, {
          introducedAt: input.introducedAt ? toTimestamp(input.introducedAt) : null,
          identity,
        });
        events.push(
          Object.freeze({
            kind: 'review' as const,
            wordId: input.wordId,
            at: rows[index].at.toISOString(),
            rating: rows[index].rating,
            dueAt: record.dueAt as string,
            intervalDays: intervalDays(rows[index].at, new Date(record.dueAt as string)),
            model: identity,
          }),
        );
        logs.push(logFromRevlog(step.revlog));
      }
      const last = record as EngineRecord;
      const checked = validateRecord(last);
      if (!checked.ok) {
        return {
          ok: false,
          error: engineFailure('scheduler-failed', 'The replayed state cannot be stored.', {
            cause: checked.issues[0]?.message,
          }),
        };
      }
      return { ok: true, record: last, events: Object.freeze(events), logs: Object.freeze(logs), steps: rows.length };
    } catch (error) {
      return {
        ok: false,
        error: engineFailure('scheduler-failed', 'The scheduler could not replay this history.', { cause: error }),
      };
    }
  };

  const rollback = (wordId: string, record: EngineRecord, log: ReviewLog): RollbackOutcome => {
    const checked = validate(wordId, record);
    if (!checked.ok) {
      return {
        ok: false,
        error: engineFailure('invalid-record', 'This card cannot be rolled back until its stored state is repaired.', {
          details: { issues: checked.issues.length },
        }),
      };
    }
    if (record.state === null) {
      return {
        ok: false,
        error: engineFailure('not-scheduled', 'A card with no rating has nothing to roll back.'),
      };
    }
    if (!log || !isExactTimestamp(log.reviewedAt)) {
      return {
        ok: false,
        error: engineFailure('invalid-input', 'A rollback needs the log of the rating being undone.', {
          details: { field: 'log.reviewedAt' },
        }),
      };
    }
    try {
      const back = scheduler.rollback({
        card: cardFromRecord(wordId, record),
        revlog: revlogInput(log),
      });
      const restored = recordFromCard(back, {
        introducedAt: record.introducedAt,
        identity,
        legacy: record.legacy,
      });
      const restoredCheck = validateRecord(restored);
      if (!restoredCheck.ok) {
        return {
          ok: false,
          error: engineFailure('scheduler-failed', 'The rolled-back state cannot be stored.', {
            cause: restoredCheck.issues[0]?.message,
          }),
        };
      }
      return { ok: true, record: restored };
    } catch (error) {
      return {
        ok: false,
        error: engineFailure('scheduler-failed', 'The scheduler could not roll this rating back.', { cause: error }),
      };
    }
  };

  const parameterSets = (): ParameterSets =>
    Object.freeze({
      active: Object.freeze({
        id: policy.id,
        origin: policy.origin,
        desiredRetention: policy.desiredRetention,
        maximumIntervalDays: policy.maximumIntervalDays,
        learningSteps: Object.freeze([...policy.learningSteps]),
        relearningSteps: Object.freeze([...policy.relearningSteps]),
        graduatingIntervalDays: policy.graduatingIntervalDays,
        allowModelOverride: policy.allowModelOverride,
        enableFuzz: policy.enableFuzz,
        enableShortTerm: policy.enableShortTerm,
      }),
      weights,
      available: Object.freeze([
        Object.freeze({ id: 'fsrs7-shipped', source: 'shipped' as const }),
        ...(weights.source === 'optimizer' ? [Object.freeze({ id: weights.id, source: 'optimizer' as const })] : []),
      ]),
      library: LIBRARY_ID,
      model: MODEL_VERSION,
    });

  const diagnostics = (): AdapterDiagnostics =>
    Object.freeze({
      engine: ENGINE_VERSION,
      model: MODEL_VERSION,
      library: LIBRARY_ID,
      policyId: policy.id,
      policyOrigin: policy.origin,
      weights,
      fractionalDays,
      cardIdScheme: 'wordId' as const,
      capabilities: Object.freeze({
        create: true as const,
        rate: true as const,
        preview: true as const,
        retrievability: true as const,
        validate: true as const,
        due: true as const,
        replay: true as const,
        rollback: true as const,
        parameterSets: true as const,
      }),
    });

  return Object.freeze({
    policy,
    identity,
    weights,
    fractionalDays,
    create,
    rate,
    preview,
    retrievability,
    validate,
    due,
    replay,
    rollback,
    parameterSets,
    elapsedDays: (record: EngineRecord, now: Date) =>
      isValidDate(now) && record ? elapsedDays(record, now) : 0,
    diagnostics,
  });
}
