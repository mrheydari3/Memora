/**
 * Memory engine: the FSRS-6 scheduler that Memora 4.0 ships.
 *
 * LEGACY (Memory Engin 7.0, Phase 1). This module is still the app's scheduling
 * path, so it keeps running on `ts-fsrs@5.4.1`, installed under the alias
 * `ts-fsrs-v5` for exactly that reason. New code must not import `ts-fsrs-v5`
 * and must not add a call site here: the engine seam is
 * `services/memory-engin/` (ADR 0006). Phase 2 moves this file onto that seam
 * and removes the alias.
 *
 * The preset below is the fixed policy the v4 course uses (90% desired
 * retention, 1m/10m learning steps). The interval previews, due dates and
 * retrievability come from the actual algorithm.
 */

import { fsrs, generatorParameters, type Card, type Grade, type ReviewLog } from 'ts-fsrs-v5';
import type { Memory, MemoryState, Rating } from './types';

const RATING_ENUM: Record<Rating, Grade> = { 1: 1, 2: 2, 3: 3, 4: 4 };
const STATE_TO_ENUM: Record<MemoryState, number> = {
  New: 0,
  Learning: 1,
  Review: 2,
  Relearning: 3,
};

/** The shipped FSRS-6 policy. Kept in sync with `services/memory-engin/policy.ts`
 * until Phase 2 replaces this path. */
export const FSRS_PRESET = {
  requestRetention: 0.9,
  maximumInterval: 36500,
  enableFuzz: true,
  enableShortTerm: true,
  learningSteps: ['1m', '10m'],
  relearningSteps: ['10m'],
};

const scheduler = fsrs(
  generatorParameters({
    request_retention: FSRS_PRESET.requestRetention,
    maximum_interval: FSRS_PRESET.maximumInterval,
    enable_fuzz: FSRS_PRESET.enableFuzz,
    enable_short_term: FSRS_PRESET.enableShortTerm,
    learning_steps: FSRS_PRESET.learningSteps as never,
    relearning_steps: FSRS_PRESET.relearningSteps as never,
  })
);

const STATE_FROM_ENUM: Record<number, MemoryState> = {
  0: 'New',
  1: 'Learning',
  2: 'Review',
  3: 'Relearning',
};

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
 * Coerce a persisted record into something FSRS can accept. Valid historical
 * parameters pass through unchanged; only corrupt fields are repaired.
 */
export function sanitizeMemory(memory: Memory, now: Date = new Date()): Memory {
  let state: MemoryState = MEMORY_STATES.includes(memory.state) ? memory.state : 'New';
  let stability = Math.max(0, finite(memory.stability));
  let difficulty = Math.max(0, finite(memory.difficulty));
  let due = validDate(memory.due) ?? now;
  let lastReview = validDate(memory.lastReview);
  let learningSteps = nonNegativeInt(memory.learningSteps);

  // A non-New card without a positive stability/difficulty cannot be fed to
  // FSRS. It is not a valid historical record; start it as a New card.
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
      ? memory.lastRating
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
 * or a non-New record without the stability/difficulty FSRS needs. `sanitizeMemory`
 * repairs it; callers use this to notice the repair instead of losing the
 * learner's counters with it.
 */
export function isCorruptSchedule(memory: Memory): boolean {
  if (!MEMORY_STATES.includes(memory.state)) return true;
  return memory.state !== 'New' && (finite(memory.stability) <= 0 || finite(memory.difficulty) <= 0);
}

/**
 * FSRS refuses a review earlier than the card's own last review. A device clock
 * that stepped backwards would otherwise make a due card unratable, or send it
 * through the fallback below and reset it. The scheduler runs at the last review
 * instant instead; the caller's time is still the true one.
 */
function reviewInstant(memory: Memory, now: Date): Date {
  if (!memory.lastReview) return now;
  const last = new Date(memory.lastReview).getTime();
  return Number.isFinite(last) && now.getTime() < last ? new Date(last) : now;
}

function toCard(memory: Memory, now: Date = new Date()): Card {
  const safe = sanitizeMemory(memory, now);
  return {
    due: new Date(safe.due),
    stability: safe.stability,
    difficulty: safe.difficulty,
    elapsed_days: safe.elapsedDays,
    scheduled_days: safe.scheduledDays,
    reps: safe.reps,
    lapses: safe.lapses,
    state: STATE_TO_ENUM[safe.state] as Card['state'],
    last_review: safe.lastReview ? new Date(safe.lastReview) : undefined,
    learning_steps: safe.learningSteps,
  };
}

function fromCard(card: Card): Partial<Memory> {
  return {
    due: card.due.toISOString(),
    stability: card.stability,
    difficulty: card.difficulty,
    elapsedDays: card.elapsed_days,
    scheduledDays: card.scheduled_days,
    reps: card.reps,
    lapses: card.lapses,
    state: STATE_FROM_ENUM[card.state as number] ?? 'New',
    lastReview: card.last_review ? card.last_review.toISOString() : null,
    learningSteps: card.learning_steps ?? 0,
  };
}

/** Apply one rating. Pure: returns the next record and the raw review log. */
export function rateMemory(
  memory: Memory,
  rating: Rating,
  now: Date = new Date()
): { memory: Memory; log: ReviewLog; repaired: boolean } {
  const repaired = isCorruptSchedule(memory);
  const safe = sanitizeMemory(memory, now);
  const at = reviewInstant(safe, now);
  let result: { card: Card; log: ReviewLog };
  try {
    result = scheduler.next(toCard(safe, at), at, RATING_ENUM[rating]) as {
      card: Card;
      log: ReviewLog;
    };
  } catch {
    // The sanitized record should be acceptable; this protects an older or
    // unexpectedly shaped record from taking the session down.
    result = scheduler.next(toCard(emptyMemory(now), now), now, RATING_ENUM[rating]) as {
      card: Card;
      log: ReviewLog;
    };
  }
  const next: Memory = {
    ...safe,
    ...fromCard(result.card),
    // Repair is not amnesia: a corrupt schedule starts a new one, but the
    // learner's counters and first-introduction date survive it. `repaired`
    // tells the caller, so the repair is visible instead of silent.
    reps: repaired ? Math.max(result.card.reps, safe.reps + 1) : result.card.reps,
    lapses: repaired ? Math.max(result.card.lapses, safe.lapses) : result.card.lapses,
    exposures: safe.exposures + 1,
    introducedAt: safe.introducedAt ?? now.toISOString(),
    correct: safe.correct + (rating === 1 ? 0 : 1),
    wrong: safe.wrong + (rating === 1 ? 1 : 0),
    lastRating: rating,
  };
  return { memory: next, log: result.log, repaired };
}

export type Preview = { rating: Rating; label: string; due: string };

function formatInterval(seconds: number): string {
  const minutes = seconds / 60;
  const hours = minutes / 60;
  const days = hours / 24;
  const months = days / 30;
  if (minutes < 60) return `${Math.max(1, Math.round(minutes))}m`;
  if (hours < 24) return `${Math.round(hours)}h`;
  if (days < 30) return `${Math.round(days)}d`;
  return `${months.toFixed(1)}mo`;
}

/** "Due in" label measured from `now`, matching production's preview format. */
export function formatDueIn(due: string, now: Date = new Date()): string {
  const diff = (new Date(due).getTime() - now.getTime()) / 1000;
  if (!Number.isFinite(diff)) return '—';
  if (diff <= 60) return '<1m';
  return formatInterval(diff);
}

/** The four interval previews a review card shows before the learner chooses. */
export function intervalPreviews(memory: Memory, now: Date = new Date()): Preview[] {
  try {
    const preview = scheduler.repeat(toCard(memory, now), now) as unknown as Record<
      number,
      { card: Card; log: ReviewLog } | undefined
    >;
    return ([1, 2, 3, 4] as Rating[]).map((rating) => {
      const entry = preview[RATING_ENUM[rating]];
      const due = entry?.card?.due ?? now;
      return { rating, label: formatDueIn(due.toISOString(), now), due: due.toISOString() };
    });
  } catch {
    return ([1, 2, 3, 4] as Rating[]).map((rating) => ({
      rating,
      label: '—',
      due: now.toISOString(),
    }));
  }
}

/** Current recall probability 0–1, or null for a card that was never reviewed. */
export function retrievability(memory: Memory, now: Date = new Date()): number | null {
  const safe = sanitizeMemory(memory, now);
  if (safe.state === 'New' || safe.stability <= 0) return null;
  try {
    const value = scheduler.get_retrievability(toCard(safe, now), now, false);
    return Number.isFinite(value) ? value : null;
  } catch {
    return null;
  }
}

/**
 * Mastery — transparent, conservative, and deliberately not "proficiency".
 *
 * A word counts as mastered when FSRS has scheduled it into the Review state
 * with at least 21 days of stability after at least three successful reviews.
 * This measures recall of one word pair; it is not a CEFR certificate.
 */
export const MASTERY_STABILITY_DAYS = 21;
export const MASTERY_MIN_REPS = 3;

export function isMastered(memory: Memory | undefined): boolean {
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
 * Used only to build the demo scenarios; live scheduling still runs through
 * `rateMemory`, so a seeded card behaves like a real one from the first answer.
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
    lastRating: input.lastRating ?? (input.state === 'Review' ? 3 : 3),
  };
}
