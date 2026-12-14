/**
 * FSRS-6 → FSRS-7 migration planner (Phase 2).
 *
 * The planner is pure: it reads an `AppState`, replays each word's rated history
 * through the official `Reschedule` mechanism (6.0.1's replay), and returns the
 * next state plus diagnostics. It never writes storage, never touches a review
 * row and never copies an FSRS-6 number into an FSRS-7 field.
 *
 * What moves and what does not:
 *   - replayed: stability, stabilityFast, difficulty, state, scheduledDays and
 *     the learning-step index;
 *   - preserved byte for byte: due, lastReview, reps, lapses, exposures,
 *     correct, wrong, lastRating, introducedAt, and every non-memory field
 *     (bookmarks, lessons, prefs, practice, session, counters, createdAt);
 *   - labelled, not migrated: a word whose rated history is missing or cannot
 *     be replayed keeps its FSRS-6 record and gains `legacy.reason`.
 *
 * The due date is preserved because this is a model-only migration: no review
 * that was owed before the migration becomes owed later or earlier.
 */

import type { AppState, Rating } from '../../engines/types';
import type { RescheduleCard } from './bootstrap';
import type { EngineRecord, ModelIdentity, ScheduledCardState } from './types';
import { stampOf } from './identity';
import { ledgerAsEvents } from './replay';
import { hasEngine7State, isCorruptRecord, validateRecord } from './record';

export type MigrationRefusal =
  | 'no-history'
  | 'bad-rating'
  | 'bad-timestamp'
  | 'replay-failed'
  | 'bad-record';

export const REFUSAL_TEXT: Record<MigrationRefusal, string> = {
  'no-history': 'No rated answer is stored for this word, so FSRS-7 state cannot be derived.',
  'bad-rating': 'A stored answer has a rating outside 1–4.',
  'bad-timestamp': 'A stored answer has an unreadable review time.',
  'replay-failed': 'The official replay rejected this history.',
  'bad-record': 'The stored memory record itself is unreadable.',
};

export type EngineMigrationDiagnostics = {
  /** Words the planner examined (every stored memory record). */
  eligible: number;
  /** Words rebuilt from history in this run. */
  migrated: number;
  /** Words retained as FSRS-6 with a reason. */
  legacy: number;
  /**
   * Words this pass did not examine because it was batched. They keep their
   * record untouched and stay on FSRS-6 until their own batch runs.
   */
  deferred: number;
  /** Words whose stored record is unreadable (a subset of legacy). */
  invalid: number;
  /** Storage orchestration only: restored from a snapshot after a failure. */
  recovered: number;
  /** Storage orchestration only: the run failed and the store was untouched. */
  failed: number;
  /** Facts the planner cannot establish (never guessed). */
  unknown: number;
  legacyReasons: Partial<Record<MigrationRefusal, number>>;
  /** Pre-migration undo steps dropped because their states are FSRS-6. */
  sessionUndoDropped: number;
};

export type EngineMigrationPlan = {
  state: AppState;
  diagnostics: EngineMigrationDiagnostics;
  changed: boolean;
  migratedWordIds: string[];
  legacyWordIds: string[];
};

const STATE_FROM_CODE: Record<number, ScheduledCardState> = {
  1: 'learning',
  2: 'review',
  3: 'relearning',
};

/** The reason a word was left on FSRS-6, kept with the counters it already had. */
export type LegacyLabel = { reason: MigrationRefusal; at: string };

/**
 * The label on an unmigrated record, or null.
 *
 * It lives beside the pre-5.1.0 counters in `legacy`, because both describe the
 * same thing: what this record was before the switch. A migrated record carries
 * neither.
 */
/** The saved counters without the migration label, or undefined with none. */
function countersOf(legacy: EngineRecord['legacy']): EngineRecord['legacy'] {
  if (!legacy) return undefined;
  const { reason, at, ...counters } = legacy;
  void reason;
  void at;
  return Object.keys(counters).length === 0 ? undefined : (counters as EngineRecord['legacy']);
}

export function legacyLabelOf(record: EngineRecord | undefined): LegacyLabel | null {
  const legacy = record?.legacy as (LegacyLabel & { exposures?: number }) | undefined;
  if (!legacy || typeof legacy.reason !== 'string' || typeof legacy.at !== 'string') return null;
  return { reason: legacy.reason as MigrationRefusal, at: legacy.at };
}

function emptyDiagnostics(): EngineMigrationDiagnostics {
  return {
    eligible: 0,
    migrated: 0,
    legacy: 0,
    deferred: 0,
    invalid: 0,
    recovered: 0,
    failed: 0,
    unknown: 0,
    legacyReasons: {},
    sessionUndoDropped: 0,
  };
}

function isRating(value: unknown): value is Rating {
  return value === 1 || value === 2 || value === 3 || value === 4;
}

function isRecordShape(record: EngineRecord): boolean {
  return validateRecord(record).ok && !isCorruptRecord(record);
}

function labelled(record: EngineRecord, reason: MigrationRefusal, now: Date): EngineRecord {
  return {
    ...record,
    legacy: { ...(record.legacy ?? {}), reason, at: now.toISOString() } as EngineRecord['legacy'],
  };
}

export function planEngineMigration(
  state: AppState,
  input: {
    reschedule: (history: readonly { rating: number; reviewTime: Date }[]) => RescheduleCard;
    identity: ModelIdentity;
    now: Date;
    /**
     * One batch of an activation: only these words are replayed. Every other
     * word is copied unchanged and counted as `deferred`, so a batched run is
     * the same plan applied to a slice rather than a second code path.
     */
    wordIds?: readonly string[];
  },
): EngineMigrationPlan {
  const selected = input.wordIds ? new Set(input.wordIds) : null;
  const diagnostics = emptyDiagnostics();
  const byWord = new Map<string, { rating: Rating; at: Date; order: number }[]>();
  // The store's history: the ledger's graded answers, or the review rows a store
  // that predates the ledger still carries.
  const history: { wordId: string; at: string; rating: Rating }[] = ledgerAsEvents(state).map(
    (event) => ({ wordId: event.wordId, at: event.at, rating: event.rating as Rating })
  );
  history.forEach((review, order) => {
    const at = new Date(review.at);
    if (!Number.isFinite(at.getTime())) return;
    const list = byWord.get(review.wordId) ?? [];
    list.push({ rating: review.rating, at, order });
    byWord.set(review.wordId, list);
  });
  for (const list of byWord.values()) {
    list.sort((a, b) => a.at.getTime() - b.at.getTime() || a.order - b.order);
  }

  const memory: Record<string, EngineRecord> = {};
  const migratedWordIds: string[] = [];
  const legacyWordIds: string[] = [];
  let changed = false;

  for (const [wordId, record] of Object.entries(state.memory)) {
    if (selected && !selected.has(wordId)) {
      memory[wordId] = record;
      diagnostics.deferred += 1;
      continue;
    }
    diagnostics.eligible += 1;

    // Idempotent: a record that already carries FSRS-7 state is left as it is.
    if (hasEngine7State(record)) {
      memory[wordId] = record;
      continue;
    }
    if (!isRecordShape(record)) {
      memory[wordId] = labelled(record, 'bad-record', input.now);
      diagnostics.legacy += 1;
      diagnostics.invalid += 1;
      diagnostics.legacyReasons['bad-record'] = (diagnostics.legacyReasons['bad-record'] ?? 0) + 1;
      legacyWordIds.push(wordId);
      changed = true;
      continue;
    }

    const history = byWord.get(wordId) ?? [];
    if (history.length === 0) {
      memory[wordId] = labelled(record, 'no-history', input.now);
      diagnostics.legacy += 1;
      diagnostics.legacyReasons['no-history'] = (diagnostics.legacyReasons['no-history'] ?? 0) + 1;
      legacyWordIds.push(wordId);
      changed = true;
      continue;
    }

    const badRating = history.some((row) => !isRating(row.rating));
    if (badRating) {
      memory[wordId] = labelled(record, 'bad-rating', input.now);
      diagnostics.legacy += 1;
      diagnostics.legacyReasons['bad-rating'] = (diagnostics.legacyReasons['bad-rating'] ?? 0) + 1;
      legacyWordIds.push(wordId);
      changed = true;
      continue;
    }
    const badTimestamp = history.some((row) => !Number.isFinite(row.at.getTime()));
    if (badTimestamp) {
      memory[wordId] = labelled(record, 'bad-timestamp', input.now);
      diagnostics.legacy += 1;
      diagnostics.legacyReasons['bad-timestamp'] = (diagnostics.legacyReasons['bad-timestamp'] ?? 0) + 1;
      legacyWordIds.push(wordId);
      changed = true;
      continue;
    }

    let card: RescheduleCard;
    try {
      card = input.reschedule(history.map((row) => ({ rating: row.rating, reviewTime: row.at })));
    } catch {
      memory[wordId] = labelled(record, 'replay-failed', input.now);
      diagnostics.legacy += 1;
      diagnostics.legacyReasons['replay-failed'] = (diagnostics.legacyReasons['replay-failed'] ?? 0) + 1;
      legacyWordIds.push(wordId);
      changed = true;
      continue;
    }

    const nextState = STATE_FROM_CODE[card.state];
    if (
      !nextState ||
      !Number.isFinite(card.stability) ||
      !Number.isFinite(card.stabilityFast) ||
      !Number.isFinite(card.difficulty) ||
      card.stability < 0 ||
      card.stabilityFast < 0 ||
      card.difficulty < 1 ||
      card.difficulty > 10
    ) {
      memory[wordId] = labelled(record, 'replay-failed', input.now);
      diagnostics.legacy += 1;
      diagnostics.legacyReasons['replay-failed'] = (diagnostics.legacyReasons['replay-failed'] ?? 0) + 1;
      legacyWordIds.push(wordId);
      changed = true;
      continue;
    }

    memory[wordId] = {
      ...record,
        stability: card.stability,
        stabilityFast: card.stabilityFast,
        difficulty: card.difficulty,
        scheduledDays: Number.isFinite(card.scheduledDays)
          ? card.scheduledDays
          : (record.scheduledDays ?? 0),
        state: nextState,
        learningStep: Number.isInteger(card.learningStep)
          ? card.learningStep
          : (record.learningStep ?? 0),
      model: stampOf(input.identity),
      // A migrated record keeps the counters a pre-5.1.0 store saved; only the
      // label that said it was not migrated is gone.
      legacy: countersOf(record.legacy),
    };
    diagnostics.migrated += 1;
    migratedWordIds.push(wordId);
    changed = true;
  }

  let session = state.session;
  if (session && migratedWordIds.length > 0) {
    const migrated = new Set(migratedWordIds);
    const kept = session.undo.filter((entry) => !migrated.has(entry.wordId));
    diagnostics.sessionUndoDropped = session.undo.length - kept.length;
    if (kept.length !== session.undo.length) session = { ...session, undo: kept };
  }

  const nextState: AppState = {
    ...state,
    memory,
    session,
    // An explicit activation is the learner choosing FSRS-7 again, so the
    // persisted opt-out no longer applies. `undefined` is dropped on save, so
    // the stored root carries no stale choice.
    engineOptOut: undefined,
    ...(diagnostics.migrated > 0
      ? {
          engine: {
            id: 'FSRS-7' as const,
            model: input.identity.model,
            library: input.identity.library,
            weights: input.identity.weights,
            policy: input.identity.policy,
            // A batched activation keeps the instant the first batch wrote: the
            // marker records when the switch happened, not when the last batch
            // of it happened, and a restore's cost is counted from there.
            migratedAt: state.engine?.migratedAt ?? input.now.toISOString(),
            from: 'FSRS-6' as const,
          },
        }
      : {}),
  };

  return { state: nextState, diagnostics, changed, migratedWordIds, legacyWordIds };
}
