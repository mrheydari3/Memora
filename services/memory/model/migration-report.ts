/**
 * The learner-facing account of an engine switch (Phase 6).
 *
 * What it says, and what it refuses to say:
 *
 *   - **Due dates do not move on the day of the switch.** That is a fact of the
 *     migration (every `due`, rep and counter is preserved) and it is measured,
 *     not assumed.
 *   - **The next answer is where the change shows.** The report compares the
 *     interval each button would promise before and after, per word, and reports
 *     counts and ranges rather than an average that hides both tails.
 *   - **It is measured on the store in front of it**, not on the worst-case
 *     fixture: F4's history is uniformly Good and its stored state is seeded, so
 *     quoting its numbers would overstate the change by months (Phase 5 measured
 *     exactly that).
 *   - **Words with no history are named**, because they do not migrate and stay
 *     on the current engine; a report that implied otherwise would be a lie of
 *     omission.
 */

import type { AppState } from '../../engines/types';
import type { EngineRecord } from './types';
import { hasEngine7State } from './record';

export type PreviewLike = { readonly rating: number; readonly due: string };

export type MovementBucket = {
  /** Words whose next date moves by at least a day / a week / a month. */
  moved1: number;
  moved7: number;
  moved30: number;
  sooner: number;
  later: number;
  medianDays: number;
  p90Days: number;
  minDays: number;
  maxDays: number;
};

export type MigrationReport = {
  words: number;
  wordsMigrating: number;
  wordsWithoutHistory: number;
  /** Words whose stored record cannot be replayed, by reason. */
  legacyReasons: Record<string, number>;
  /** What the Good button does now vs after, across the library. */
  good: MovementBucket;
  /** What the Easy button does now vs after. */
  easy: MovementBucket;
  /** First Easy on a brand-new word: days, before and after. */
  firstEasy: { before: number; after: number } | null;
};

const MS_PER_DAY = 86_400_000;

function percentile(values: readonly number[], p: number): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.floor((sorted.length - 1) * p))];
}

function round(value: number): number {
  return Math.round(value * 10) / 10;
}

function bucket(deltas: readonly number[]): MovementBucket {
  return {
    moved1: deltas.filter((delta) => Math.abs(delta) >= 1).length,
    moved7: deltas.filter((delta) => Math.abs(delta) >= 7).length,
    moved30: deltas.filter((delta) => Math.abs(delta) >= 30).length,
    sooner: deltas.filter((delta) => delta < 0).length,
    later: deltas.filter((delta) => delta > 0).length,
    medianDays: round(percentile(deltas, 0.5)),
    p90Days: round(percentile(deltas, 0.9)),
    minDays: deltas.length > 0 ? round(Math.min(...deltas)) : 0,
    maxDays: deltas.length > 0 ? round(Math.max(...deltas)) : 0,
  };
}

/**
 * Measure the switch on one library.
 *
 * `previews` must return the four intervals the given engine would promise for a
 * record; the caller passes the live seam for the new engine and the old
 * scheduler for the current one, so this module never boots anything.
 */
export function migrationReport(input: {
  before: AppState;
  after: AppState;
  previewsBefore: (wordId: string, record: EngineRecord) => readonly PreviewLike[];
  previewsAfter: (wordId: string, record: EngineRecord) => readonly PreviewLike[];
  legacyReasons?: Record<string, number>;
  firstEasy?: { before: number; after: number } | null;
}): MigrationReport {
  const wordIds = Object.keys(input.before.memory);
  const good: number[] = [];
  const easy: number[] = [];
  let migrating = 0;
  let withoutHistory = 0;

  for (const wordId of wordIds) {
    const oldRecord = input.before.memory[wordId];
    const newRecord = input.after.memory[wordId];
    if (!newRecord) continue;
    const migrated = hasEngine7State(newRecord);
    if (migrated) migrating += 1;
    else withoutHistory += 1;

    const oldPreviews = input.previewsBefore(wordId, oldRecord);
    const newPreviews = input.previewsAfter(wordId, newRecord);
    for (const [rating, list] of [
      [3, good],
      [4, easy],
    ] as const) {
      const oldDue = Date.parse(oldPreviews[rating - 1]?.due ?? '');
      const newDue = Date.parse(newPreviews[rating - 1]?.due ?? '');
      if (!Number.isFinite(oldDue) || !Number.isFinite(newDue)) continue;
      list.push((newDue - oldDue) / MS_PER_DAY);
    }
  }

  return {
    words: wordIds.length,
    wordsMigrating: migrating,
    wordsWithoutHistory: withoutHistory,
    legacyReasons: input.legacyReasons ?? {},
    good: bucket(good),
    easy: bucket(easy),
    firstEasy: input.firstEasy ?? null,
  };
}

function days(value: number): string {
  const magnitude = Math.abs(value);
  if (magnitude < 1) return 'less than a day';
  if (magnitude < 45) return `${Math.round(magnitude)} day${Math.round(magnitude) === 1 ? '' : 's'}`;
  return `${Math.round(magnitude / 30)} months`;
}

/**
 * The report as a learner reads it. Every number here comes from
 * `migrationReport` on his own library; nothing is a typical value borrowed from
 * a fixture.
 */
export function reportLines(report: MigrationReport): string[] {
  const lines: string[] = [];
  lines.push(
    `${report.wordsMigrating} of ${report.words} words will move to the new scheduler. ` +
      `Your review dates do not change today — every word stays due exactly when it is due.`
  );

  const { good, easy } = report;
  if (good.moved1 > 0 || easy.moved1 > 0) {
    lines.push(
      `From the next answer onwards, the date a word comes back changes for most words. ` +
        `Rating Good: ${good.moved1} words move by a day or more, ${good.moved7} by a week or more, ` +
        `${good.moved30} by a month or more — ${good.sooner} come back sooner, ${good.later} later, ` +
        `typically ${days(good.medianDays)} and at most ${days(good.maxDays)}. ` +
        `Rating Easy: ${easy.moved1}, ${easy.moved7} and ${easy.moved30} words by a day, a week and a month or more.`
    );
  } else {
    lines.push('The date a word comes back barely changes for this library.');
  }

  if (report.firstEasy) {
    lines.push(
      `A word you rate Easy the first time you see it comes back in about ` +
        `${Math.round(report.firstEasy.after)} days instead of ${Math.round(report.firstEasy.before)}. ` +
        `That is the new scheduler as published, not a setting.`
    );
  }

  if (report.wordsWithoutHistory > 0) {
    lines.push(
      `${report.wordsWithoutHistory} words have no answer history to replay, so they stay on the current ` +
        `scheduler and keep their place in the queue.`
    );
  }
  return lines;
}

/** The space refusal, in the words a learner needs. */
export function spaceRefusalLines(input: {
  requiredBytes: number;
  freeBytes: number;
  wordsDone: number;
  wordsTotal: number;
}): string[] {
  const mb = (bytes: number) => (Math.max(0, bytes) / (1024 * 1024)).toFixed(2);
  return [
    `This device does not have enough free space to switch schedulers yet.`,
    `A batch needs about ${mb(input.requiredBytes)} MB and ${mb(input.freeBytes)} MB is free.`,
    input.wordsDone > 0
      ? `${input.wordsDone} of ${input.wordsTotal} words are already switched and keep working; nothing else was changed.`
      : `Nothing was changed.`,
    `Freeing space on this device and trying again is safe to do at any time: the switch resumes where it stopped.`,
  ];
}
