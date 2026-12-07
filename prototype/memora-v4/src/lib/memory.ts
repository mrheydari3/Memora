/**
 * Memory engine: the FSRS-6 scheduler, wrapped for the prototype.
 *
 * LEGACY (Memory Engin 7.0, Phase 1). This is a duplicate of the production
 * engine, kept only so the prototype still runs. It is not part of the app bundle
 * (the prototype has its own package.json and Metro config, and the root
 * tsconfig excludes `prototype/`), and no production code imports it.
 *
 * Phase 2 rewrites the prototype onto `services/memory-engin/` (or removes the
 * prototype copy) and deletes this file's private scheduler. Until then: do not
 * add features here, and do not copy this preset anywhere — the single source
 * for policy values is `services/memory-engin/policy.ts`.
 *
 * Scheduling is real: the interval previews, due dates and retrievability come
 * from the algorithm rather than a mock. Nothing here touches production state
 * — the memory records live in the prototype's own localStorage namespace.
 */

import { fsrs, generatorParameters, type Card, type Grade, type ReviewLog } from 'ts-fsrs';
import type { Memory, MemoryState, Rating } from './types';

const RATING_ENUM: Record<Rating, Grade> = { 1: 1, 2: 2, 3: 3, 4: 4 };
const STATE_TO_ENUM: Record<MemoryState, number> = {
  New: 0,
  Learning: 1,
  Review: 2,
  Relearning: 3,
};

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

function toCard(memory: Memory): Card {
  return {
    due: new Date(memory.due),
    stability: memory.stability,
    difficulty: memory.difficulty,
    elapsed_days: memory.elapsedDays,
    scheduled_days: memory.scheduledDays,
    reps: memory.reps,
    lapses: memory.lapses,
    state: STATE_TO_ENUM[memory.state] as Card['state'],
    last_review: memory.lastReview ? new Date(memory.lastReview) : undefined,
    learning_steps: memory.learningSteps,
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
): { memory: Memory; log: ReviewLog } {
  const result = scheduler.next(toCard(memory), now, RATING_ENUM[rating]);
  const next: Memory = {
    ...memory,
    ...fromCard(result.card),
    exposures: memory.exposures + 1,
    introducedAt: memory.introducedAt ?? now.toISOString(),
    correct: memory.correct + (rating === 1 ? 0 : 1),
    wrong: memory.wrong + (rating === 1 ? 1 : 0),
    lastRating: rating,
  };
  return { memory: next, log: result.log };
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
  if (diff <= 60) return '<1m';
  return formatInterval(diff);
}

/** The four interval previews a review card shows before the learner chooses. */
export function intervalPreviews(memory: Memory, now: Date = new Date()): Preview[] {
  const preview = scheduler.repeat(toCard(memory), now) as unknown as Record<
    number,
    { card: Card; log: ReviewLog } | undefined
  >;
  return ([1, 2, 3, 4] as Rating[]).map((rating) => {
    const entry = preview[RATING_ENUM[rating]];
    const due = entry?.card?.due ?? now;
    return { rating, label: formatDueIn(due.toISOString(), now), due: due.toISOString() };
  });
}

/** Current recall probability 0–1, or null for a card that was never reviewed. */
export function retrievability(memory: Memory, now: Date = new Date()): number | null {
  if (memory.state === 'New' || memory.stability <= 0) return null;
  const value = scheduler.get_retrievability(toCard(memory), now, false);
  return Number.isFinite(value) ? value : null;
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
  return new Date(memory.due).getTime() <= now.getTime();
}

export function isOverdue(memory: Memory | undefined, now: Date = new Date()): boolean {
  if (!memory || memory.state === 'New') return false;
  return new Date(memory.due).getTime() < startOfLocalDay(now);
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
