/**
 * Reading a pre-5.1.0 store: the flat record as the one stored record.
 *
 * WP-05 makes `EngineRecord` the only stored shape. A store written by 5.0.10
 * holds a flat record — `due`, `state`, `stability`, `difficulty`, `exposures`,
 * `correct`, `wrong`, `lastRating` — and no model stamp on most of its words.
 * This module is the one place that knows how to read that shape. It is deleted
 * with the v4 reader (WP-06); until then every path that opens an old library
 * comes through here, so there is exactly one answer to "what does this old
 * record mean".
 *
 * Two rules, both of them the learner's:
 *
 *   - nothing is filled in. A pre-5.1.0 record has a schedule and no fast trace,
 *     so it is stamped FSRS-6 and the scheduler refuses it until the migration
 *     rebuilds it from answers. A fast trace is never copied from another model.
 *   - nothing is dropped. The four counters a 5.0.10 store kept in the record are
 *     carried over verbatim in `legacy`, because the ledger of such a store does
 *     not cover every answer — a library migrated from v3 has none at all. A
 *     reader that finds no ledger evidence uses these values.
 */

import { stampOf } from './identity';
import type { EngineRecord, LegacyCounters, ModelIdentity, ScheduledCardState } from './types';

/**
 * The model a pre-5.1.0 record came from, as a factual stamp.
 *
 * `weights` and `policy` are the word `legacy` on purpose: they were not
 * recorded then, and inventing a checksum would let a report claim provenance it
 * does not have.
 */
export const LEGACY_IDENTITY: ModelIdentity = Object.freeze({
  engine: '6.0.0',
  model: 'FSRS-6',
  library: 'ts-fsrs@5.4.1',
  weights: 'legacy',
  policy: 'legacy',
});

/** The flat record a 5.0.10 store wrote. Not the stored shape; the input shape. */
export type StoredV4Record = {
  due: string;
  stability: number;
  difficulty: number;
  elapsedDays: number;
  scheduledDays: number;
  reps: number;
  lapses: number;
  state: 'New' | 'Learning' | 'Review' | 'Relearning';
  lastReview: string | null;
  learningSteps: number;
  exposures?: number;
  correct?: number;
  wrong?: number;
  introducedAt: string | null;
  lastRating?: 1 | 2 | 3 | 4 | null;
  stabilityFast?: number;
  model?: ModelIdentity;
};

const SCHEDULE_STATE: Record<Exclude<StoredV4Record['state'], 'New'>, ScheduledCardState> = {
  Learning: 'learning',
  Review: 'review',
  Relearning: 'relearning',
};

function identityOf(stored: StoredV4Record): ModelIdentity {
  const model = stored.model;
  if (
    model &&
    typeof model.engine === 'string' &&
    typeof model.model === 'string' &&
    typeof model.library === 'string' &&
    typeof model.weights === 'string' &&
    typeof model.policy === 'string'
  ) {
    return model;
  }
  return LEGACY_IDENTITY;
}

function legacyOf(stored: StoredV4Record): LegacyCounters | undefined {
  const counters: LegacyCounters = {
    ...(typeof stored.exposures === 'number' ? { exposures: stored.exposures } : {}),
    ...(typeof stored.correct === 'number' ? { correct: stored.correct } : {}),
    ...(typeof stored.wrong === 'number' ? { wrong: stored.wrong } : {}),
    ...(stored.lastRating === null || stored.lastRating === undefined
      ? {}
      : { lastRating: stored.lastRating }),
  };
  return Object.keys(counters).length === 0 ? undefined : Object.freeze(counters);
}

/** The flat 5.0.10 record as the one stored record. Values are copied, not fixed. */
export function fromV4Record(wordId: string, stored: StoredV4Record): EngineRecord {
  const model = identityOf(stored);
  const legacy = legacyOf(stored);
  // A fast trace belongs to an FSRS-7 record. A 5.0.10 store has none; if one is
  // present it is only believed when the stamp that came with it says FSRS-7.
  const fast =
    model.model === 'FSRS-7' && typeof stored.stabilityFast === 'number' && Number.isFinite(stored.stabilityFast)
      ? stored.stabilityFast
      : undefined;

  return {
    wordId,
    introducedAt: stored.introducedAt,
    lastReviewAt: stored.lastReview,
    dueAt: stored.state === 'New' ? null : stored.due,
    reps: stored.reps,
    lapses: stored.lapses,
    stability: stored.state === 'New' ? null : stored.stability,
    stabilityFast: stored.state === 'New' || fast === undefined ? null : fast,
    difficulty: stored.state === 'New' ? null : stored.difficulty,
    state: stored.state === 'New' ? null : SCHEDULE_STATE[stored.state],
    scheduledDays: stored.state === 'New' ? null : stored.scheduledDays,
    learningStep: stored.state === 'New' ? null : stored.learningSteps,
    model: stampOf(model),
    ...(legacy ? { legacy } : {}),
  };
}

/** The four counts a surface shows for one word. */
export type RecordCounts = {
  readonly exposures: number;
  readonly correct: number;
  readonly wrong: number;
  readonly lastRating: 1 | 2 | 3 | 4 | null;
};

/**
 * What the answers say about a word, or the stored counters when there are none.
 *
 * The ledger is the evidence and it wins when it exists. Where it does not — a
 * 5.0.10 store with no ledger, or a word whose history predates it — the stored
 * counters are returned exactly as saved. Nothing is reset to zero to make the
 * two sources agree.
 */
export type EvidenceCounts = Partial<RecordCounts> & {
  /** The graded answers standing in the ledger, which is what an exposure is. */
  readonly answers?: number;
};

export function countsOf(record: EngineRecord, evidence?: EvidenceCounts | null): RecordCounts {
  const stored = record.legacy;
  const pick = (field: keyof RecordCounts): number => {
    const fromEvidence = evidence?.[field];
    if (typeof fromEvidence === 'number') return fromEvidence;
    const fromStore = stored?.[field];
    return typeof fromStore === 'number' ? fromStore : 0;
  };
  const exposures =
    typeof evidence?.exposures === 'number'
      ? evidence.exposures
      : typeof evidence?.answers === 'number'
        ? evidence.answers
        : typeof stored?.exposures === 'number'
          ? stored.exposures
          : 0;
  return {
    exposures,
    correct: pick('correct'),
    wrong: pick('wrong'),
    lastRating: evidence?.lastRating ?? stored?.lastRating ?? null,
  };
}
