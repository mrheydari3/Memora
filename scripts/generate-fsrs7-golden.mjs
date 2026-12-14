#!/usr/bin/env node
/**
 * Generate the pinned FSRS-7 golden fixtures.
 *
 *   node --import ./scripts/ts-resolve.mjs scripts/generate-fsrs7-golden.mjs
 *
 * The fixtures in `tests/fixtures/fsrs7-golden.ts` are the reference for every
 * later 5.1.0 work package: they pin the ratings, intervals, stability, fast
 * stability, difficulty and due timestamps the shipped policy produces today, on
 * a fixed clock. A plumbing change that moves a due date fails the golden test
 * instead of reaching a learner.
 *
 * Regenerate only when the policy or the scheduler library is changed on
 * purpose, and say so in the commit. The script reads the real adapter through
 * the same bootstrap the app uses; nothing here is an approximation.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { bootEngine } from '../services/memory/model/bootstrap';

const OUT = resolve('tests/fixtures/fsrs7-golden.ts');
const T0 = Date.parse('2026-01-01T09:00:00.000Z');
const MIN = 60_000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;

/** A scripted history. Offsets are milliseconds from T0. */
const HISTORIES = [
  { name: 'new card, Again', ratings: [[0, 1]] },
  { name: 'new card, Hard', ratings: [[0, 2]] },
  { name: 'new card, Good', ratings: [[0, 3]] },
  { name: 'new card, Easy', ratings: [[0, 4]] },
  {
    name: 'two learning steps, then graduation',
    ratings: [
      [0, 3],
      [10 * MIN, 3],
      [1 * DAY, 3],
      [4 * DAY, 4],
    ],
  },
  {
    name: 'learning Again resets the step',
    ratings: [
      [0, 3],
      [10 * MIN, 3],
      [20 * MIN, 1],
      [30 * MIN, 3],
    ],
  },
  {
    name: 'review card through five ratings',
    ratings: [
      [0, 3],
      [10 * MIN, 3],
      [1 * DAY, 3],
      [7 * DAY, 3],
      [30 * DAY, 4],
    ],
  },
  {
    name: 'review Hard then Easy',
    ratings: [
      [0, 3],
      [10 * MIN, 3],
      [1 * DAY, 3],
      [3 * DAY, 2],
      [10 * DAY, 4],
    ],
  },
  {
    name: 'review lapse, relearning step, graduation',
    ratings: [
      [0, 3],
      [10 * MIN, 3],
      [1 * DAY, 3],
      [5 * DAY, 1],
      [5 * DAY + 10 * MIN, 3],
      [6 * DAY, 3],
    ],
  },
  {
    name: 'overdue review after thirty-one days',
    ratings: [
      [0, 3],
      [10 * MIN, 3],
      [1 * DAY, 3],
      [31 * DAY, 3],
    ],
  },
  {
    // A device clock that steps backwards: the scheduler runs at the last review.
    name: 'same instant rated twice',
    ratings: [
      [0, 3],
      [0, 3],
    ],
  },
  {
    name: 'early review, one hour after graduation',
    ratings: [
      [0, 3],
      [10 * MIN, 3],
      [1 * DAY, 3],
      [1 * DAY + HOUR, 3],
    ],
  },
  {
    name: 'long run, twelve ratings',
    ratings: [
      [0, 3],
      [10 * MIN, 3],
      [1 * DAY, 3],
      [3 * DAY, 3],
      [8 * DAY, 3],
      [20 * DAY, 2],
      [45 * DAY, 3],
      [90 * DAY, 3],
      [180 * DAY, 4],
      [365 * DAY, 3],
      [500 * DAY, 3],
      [700 * DAY, 1],
    ],
  },
  { name: 'introduced card, first rating', ratings: [[2 * HOUR, 3]], introducedAt: -2 * HOUR },
  { name: 'introduced card, first rating is Again', ratings: [[2 * HOUR, 1]], introducedAt: -2 * HOUR },
];

/** Cases that also pin an exact rollback of their final rating. */
const ROLLBACK_CASES = new Set(['review card through five ratings', 'review lapse, relearning step, graduation']);

const stamp = (record) => ({
  state: record.schedule?.state ?? null,
  stability: record.schedule?.stability ?? 0,
  stabilityFast: record.schedule?.stabilityFast ?? 0,
  difficulty: record.schedule?.difficulty ?? 0,
  scheduledDays: record.schedule?.scheduledDays ?? 0,
  dueAt: record.dueAt,
  lastReviewAt: record.lastReviewAt,
  reps: record.reps,
  lapses: record.lapses,
});

function fail(message, extra) {
  console.error(`generate-fsrs7-golden: ${message}`);
  if (extra !== undefined) console.error(JSON.stringify(extra, null, 2));
  process.exit(1);
}

const boot = await bootEngine();
if (!boot.ok) fail('the engine did not boot', boot.error);
const { adapter, identity } = boot.engine;

const cases = [];
let stepCount = 0;

for (const history of HISTORIES) {
  const wordId = 'en-a1-0001';
  const created = adapter.create({
    wordId,
    now: new Date(T0 + (history.introducedAt ?? 0)),
    introducedAt: history.introducedAt === undefined ? new Date(T0) : new Date(T0 + history.introducedAt),
  });
  if (!created.ok) fail(`create failed for ${history.name}`, created.error);

  let record = created.record;
  const steps = [];
  let lastLog = null;
  let beforeLast = null;

  for (const [offset, rating] of history.ratings) {
    const at = new Date(T0 + offset);
    const result = adapter.rate(record, rating, at);
    if (!result.ok) fail(`rate failed for ${history.name} at ${at.toISOString()}`, result.error);
    beforeLast = record;
    lastLog = result.log;
    record = result.record;
    steps.push({
      at: at.toISOString(),
      rating,
      intervalDays: result.intervalDays,
      eventAt: result.event.at,
      expect: stamp(record),
    });
    stepCount += 1;
  }

  const goldenCase = {
    name: history.name,
    wordId,
    introducedAt: created.record.introducedAt,
    steps,
  };

  if (ROLLBACK_CASES.has(history.name) && lastLog) {
    const back = adapter.rollback(record, lastLog);
    if (!back.ok) fail(`rollback failed for ${history.name}`, back.error);
    goldenCase.rollback = { expectsReturnTo: stamp(beforeLast), restored: stamp(back.record) };
  }

  cases.push(goldenCase);
}

const body = `/**
 * GENERATED FILE — do not edit by hand.
 *
 * Regenerate with:
 *   node --import ./scripts/ts-resolve.mjs scripts/generate-fsrs7-golden.mjs
 *
 * These are the ratings, intervals, stability, fast stability, difficulty and due
 * timestamps the shipped FSRS-7 policy produced at the moment 5.1.0 began. Every
 * later package replays them, so a refactor that moves a due date fails here
 * rather than in front of a learner.
 *
 * Engine: ${identity.engine} · model: ${identity.model} · library: ${identity.library}
 * Weights: ${identity.weights} · policy: ${identity.policy}
 * Generated: ${new Date().toISOString()}
 * Cases: ${cases.length} · rated steps: ${stepCount}
 */

export type GoldenRecordState = {
  readonly state: 'learning' | 'review' | 'relearning' | null;
  readonly stability: number;
  readonly stabilityFast: number;
  readonly difficulty: number;
  readonly scheduledDays: number;
  readonly dueAt: string | null;
  readonly lastReviewAt: string | null;
  readonly reps: number;
  readonly lapses: number;
};

export type GoldenStep = {
  readonly at: string;
  readonly rating: 1 | 2 | 3 | 4;
  readonly intervalDays: number;
  /** The event time the adapter recorded, which may differ from \`at\` on a skewed clock. */
  readonly eventAt: string;
  readonly expect: GoldenRecordState;
};

export type GoldenCase = {
  readonly name: string;
  readonly wordId: string;
  readonly introducedAt: string | null;
  readonly steps: readonly GoldenStep[];
  /** Present when this case also pins an exact rollback of its final rating. */
  readonly rollback?: {
    readonly expectsReturnTo: GoldenRecordState;
    readonly restored: GoldenRecordState;
  };
};

export const FSRS7_GOLDEN_META = {
  engine: ${JSON.stringify(identity.engine)},
  model: ${JSON.stringify(identity.model)},
  library: ${JSON.stringify(identity.library)},
  weights: ${JSON.stringify(identity.weights)},
  policy: ${JSON.stringify(identity.policy)},
  cases: ${cases.length},
  steps: ${stepCount},
} as const;

export const FSRS7_GOLDEN: readonly GoldenCase[] = ${JSON.stringify(cases, null, 2)};
`;

mkdirSync(dirname(OUT), { recursive: true });
writeFileSync(OUT, body, 'utf8');
console.log(`wrote ${OUT}`);
console.log(`cases ${cases.length}, rated steps ${stepCount}`);
console.log(`identity ${identity.engine} · ${identity.model} · ${identity.library} · ${identity.weights} · ${identity.policy}`);
