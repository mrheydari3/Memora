/**
 * Phase 8 — one derivation layer, stamped with provenance.
 *
 * Three questions this module answers, and nothing else:
 *
 *   1. what the library has actually answered (totals and per-word evidence),
 *      read from the ledger, which is the canonical record;
 *   2. what the scheduler would say a word is, re-derived from that evidence,
 *      on the engine that word is actually on — never one engine for the whole
 *      library, because a partly switched store has two;
 *   3. whether the stored record and the derivation agree, reported and never
 *      silently repaired.
 *
 * What it does not do: write anything, migrate anything, install an engine, or
 * decide that a word missing FSRS-7 state should gain it. A projection that
 * repaired what it measured would make every later audit meaningless.
 *
 * On caching: the cache is in memory and keyed by the ledger head's digest, so a
 * projection cannot be stale within a process. It is not persisted. Phase 7
 * measured what a second copy of a library costs at the 5 MiB floor, and a
 * projection has no claim on that room; rebuilding one is a pass over memory,
 * not a replay of the scheduler.
 */

import { auditEventLedger, ledgerHead, type EventLedgerAudit } from '../../engines/ledger';
import { recordMastery, recordStateName } from './record';
import type { AppState, Rating } from '../../engines/types';
import type { EngineRecord } from './types';
import { checksumOf } from './checksum';
import { installedSchedulingEngine } from './live';
import { hasEngine7State, schedulingModeFor, type SchedulingMode } from './live';
import { ledgerAsEvents } from './replay';

/**
 * Bump when the shape of a stamp or a derived number changes. A stamp with any
 * other number is refused rather than reinterpreted: a projection from an older
 * layer is not a slightly wrong answer, it is a different question.
 */
export const PROJECTION_VERSION = 1;

export type ProjectionEngine = {
  readonly id: string;
  readonly model: string;
  readonly library: string;
  readonly weights: string;
  readonly policy: string;
};

/**
 * Identity of the evidence a projection was built from.
 *
 * `head` is the ledger's last sequence number; `checksum` covers every row's
 * sequence and identity, so a cross-tab merge that renumbers rows is caught even
 * when the count is unchanged. `engine` is the library marker, not a per-word
 * engine — a word's engine is read per word, from its own record.
 */
export type ProjectionStamp = {
  readonly projection: number;
  readonly engine: ProjectionEngine | null;
  readonly head: number;
  readonly checksum: string;
  readonly rows: number;
};

export function projectionStamp(state: AppState): ProjectionStamp {
  const ledger = state.ledger ?? [];
  const engine = state.engine
    ? {
        id: state.engine.id,
        model: state.engine.model,
        library: state.engine.library,
        weights: state.engine.weights,
        policy: state.engine.policy,
      }
    : null;
  return {
    projection: PROJECTION_VERSION,
    engine,
    head: ledgerHead(state),
    checksum: checksumOf(ledger.map((row) => [row.seq, row.id])),
    rows: ledger.length,
  };
}

export type StampMismatch = 'other-version' | 'other-engine' | 'stale-head';

/** Why a cached projection cannot be reused, or null when it can. */
export function stampMismatch(
  stamp: ProjectionStamp,
  state: AppState
): StampMismatch | null {
  if (stamp.projection !== PROJECTION_VERSION) return 'other-version';
  const current = projectionStamp(state);
  const before = stamp.engine;
  const after = current.engine;
  const sameEngine =
    before === null
      ? after === null
      : after !== null &&
        before.id === after.id &&
        before.model === after.model &&
        before.weights === after.weights &&
        before.policy === after.policy;
  if (!sameEngine) return 'other-engine';
  if (stamp.head !== current.head || stamp.checksum !== current.checksum) return 'stale-head';
  return null;
}

/**
 * Where a totalled number came from.
 *
 * `ledger` is used only when the audit says the ledger covers the review rows it
 * sits beside. A store from before the ledger, or one the backfill has not
 * finished, reports `reviews` and says so: the number a learner sees is the same
 * either way, but the provenance is not pretended.
 */
export type TotalsSource = 'ledger' | 'reviews';

export type LibraryTotals = {
  readonly stamp: ProjectionStamp;
  readonly source: TotalsSource;
  /** Scheduled review answers (lesson answers and practice are separate). */
  readonly reviews: number;
  readonly correct: number;
  readonly accuracy: number;
  readonly practiceAnswers: number;
  readonly lessonAnswers: number;
  readonly audited: EventLedgerAudit | null;
  readonly note: string | null;
};

function reviewRowTotals(state: AppState): { reviews: number; correct: number } {
  // Only a store that predates the ledger has review rows; a 5.1.0 store has
  // none, and its totals come from the ledger.
  let reviews = 0;
  let correct = 0;
  for (const row of state.reviews ?? []) {
    if (row.source !== 'review') continue;
    reviews += 1;
    if (row.correct) correct += 1;
  }
  return { reviews, correct };
}

/**
 * The review rows that predate the ledger, counted once. The audit names the
 * rows it reconciled as a prefix of the history, so a row it covered is in the
 * ledger already and must not be added a second time.
 */
function historyTotals(
  state: AppState,
  audit: EventLedgerAudit
): { reviews: number; correct: number; practice: number; lessons: number } {
  const covered = new Set(audit.ledgerIds);
  const totals = { reviews: 0, correct: 0, practice: 0, lessons: 0 };
  for (const row of state.reviews ?? []) {
    if (covered.has(row.id)) continue;
    if (row.source === 'lesson') totals.lessons += 1;
    else {
      totals.reviews += 1;
      if (row.correct) totals.correct += 1;
    }
  }
  return totals;
}

function ledgerReviewTotals(state: AppState, undoVoids: ReadonlySet<number>) {
  let reviews = 0;
  let correct = 0;
  let practice = 0;
  let lessons = 0;
  for (const row of state.ledger ?? []) {
    if (row.kind !== 'answer' || row.rating === null) continue;
    if (undoVoids.has(row.seq)) continue;
    if (row.source === 'practice') practice += 1;
    else if (row.source === 'lesson') lessons += 1;
    else {
      reviews += 1;
      if (row.correct) correct += 1;
    }
  }
  return { reviews, correct, practice, lessons };
}

function undoVoidsOf(state: AppState): Set<number> {
  const voids = new Set<number>();
  for (const row of state.ledger ?? []) {
    if (row.kind === 'undo' && typeof row.voids === 'number') voids.add(row.voids);
  }
  return voids;
}

/**
 * Totals for every surface: one definition, one provenance.
 *
 * The ledger is used when it covers the reviews (`audit.aligned`), and its
 * undo rows are subtracted so an undone answer is not counted twice. Otherwise
 * the review rows are used, with a note explaining why.
 */
export function libraryTotals(state: AppState): LibraryTotals {
  const cached = totalsCache.get(state);
  if (cached) return cached;
  const totals = computeTotals(state);
  totalsCache.set(state, totals);
  return totals;
}

function computeTotals(state: AppState): LibraryTotals {
  const stamp = projectionStamp(state);
  const rows = reviewRowTotals(state);
  const ledgerPresent = Array.isArray(state.ledger);
  const audit = ledgerPresent ? auditEventLedger(state) : null;

  if (ledgerPresent && audit && audit.aligned) {
    const ledgerTotals = ledgerReviewTotals(state, undoVoidsOf(state));
    // The ledger holds the answers recorded since it was introduced, and a store
    // that still carries the review rows it replaced holds the history before
    // it. Neither is the whole record on its own: the totals are the two added
    // together, with any row the ledger already carries counted once.
    const history = historyTotals(state, audit);
    const reviews = ledgerTotals.reviews + history.reviews;
    const correct = ledgerTotals.correct + history.correct;
    return {
      stamp,
      source: 'ledger',
      reviews,
      correct,
      accuracy: reviews === 0 ? 0 : correct / reviews,
      practiceAnswers: ledgerTotals.practice + history.practice,
      lessonAnswers: ledgerTotals.lessons + history.lessons,
      audited: audit,
      note: null,
    };
  }

  return {
    stamp,
    source: 'reviews',
    reviews: (rows.reviews ?? []),
    correct: rows.correct,
    accuracy: rows.reviews === 0 ? 0 : rows.correct / (rows.reviews ?? []),
    practiceAnswers: 0,
    lessonAnswers: 0,
    audited: audit,
    note: ledgerPresent
      ? 'The ledger does not cover every review yet; totals come from the review rows and will move to the ledger when the backfill completes.'
      : 'This store predates the ledger; totals come from the review rows.',
  };
}

/**
 * A projection reused only when its stamp still describes this state.
 *
 * The refusal reason is returned rather than swallowed: a caller showing a
 * number should be able to say why it was rebuilt.
 */
export function totalsWithCache(
  state: AppState,
  cached?: { stamp: ProjectionStamp; totals: LibraryTotals } | null
): { totals: LibraryTotals; rebuilt: boolean; refusal: StampMismatch | null } {
  if (cached) {
    const refusal = stampMismatch(cached.stamp, state);
    if (refusal === null) return { totals: cached.totals, rebuilt: false, refusal: null };
    return { totals: libraryTotals(state), rebuilt: true, refusal };
  }
  return { totals: libraryTotals(state), rebuilt: true, refusal: null };
}

/** Drop the in-memory cache. The next read rebuilds from the same evidence. */
export function clearProjections(): void {
  evidenceCache = new WeakMap();
  totalsCache = new WeakMap();
  masteryCache = new WeakMap();
}

let evidenceCache = new WeakMap<AppState, Map<string, WordEvidence>>();
let totalsCache = new WeakMap<AppState, LibraryTotals>();

export type WordEvidence = {
  readonly wordId: string;
  readonly rows: number;
  /** Graded answers that still stand (undo rows void their target). */
  readonly answers: number;
  readonly undone: number;
  readonly byRating: Readonly<Record<Rating, number>>;
  readonly correct: number;
  readonly wrong: number;
  /** The grade of the most recent standing answer, or null with none. */
  readonly lastRating: Rating | null;
  readonly firstAt: string | null;
  readonly lastAt: string | null;
};

function evidenceOf(state: AppState, wordId: string): WordEvidence {
  const voids = undoVoidsOf(state);
  let answers = 0;
  let undone = 0;
  let correct = 0;
  let wrong = 0;
  let firstAt: string | null = null;
  let lastAt: string | null = null;
  let lastRating: Rating | null = null;
  const byRating: Record<Rating, number> = { 1: 0, 2: 0, 3: 0, 4: 0 };

  for (const row of state.ledger ?? []) {
    if (row.wordId !== wordId) continue;
    if (row.kind === 'undo') {
      undone += 1;
      continue;
    }
    if (row.rating === null) continue;
    if (voids.has(row.seq)) continue;
    answers += 1;
    byRating[row.rating] += 1;
    if (row.correct) correct += 1;
    else wrong += 1;
    if (firstAt === null || row.at < firstAt) firstAt = row.at;
    if (lastAt === null || row.at >= lastAt) {
      lastAt = row.at;
      lastRating = row.rating;
    }
  }

  return { wordId, rows: answers + undone, answers, undone, byRating, correct, wrong, lastRating, firstAt, lastAt };
}

/** Per-word evidence from the ledger. Cached per state, never written. */
export function wordEvidence(state: AppState, wordId: string): WordEvidence {
  let byWord = evidenceCache.get(state);
  if (!byWord) {
    byWord = new Map();
    evidenceCache.set(state, byWord);
  }
  const cached = byWord.get(wordId);
  if (cached) return cached;
  const evidence = evidenceOf(state, wordId);
  byWord.set(wordId, evidence);
  return evidence;
}

export type WordProjection =
  | {
      readonly status: 'derived';
      /** The engine this word is on, from its own record. */
      readonly mode: SchedulingMode;
      readonly events: number;
      readonly due: string;
      readonly state: number;
      readonly stability: number;
      readonly stabilityFast: number;
      readonly difficulty: number;
      readonly mismatches: readonly Divergence['field'][];
      readonly matchesStored: boolean;
    }
  /**
   * The store has not been activated: there is nothing to derive, and pretending
   * otherwise would be a migration in a read. The numbers a surface shows for
   * such a store are the stored ones.
   */
  | { readonly status: 'not-activated'; readonly reason: 'not-activated' }
  /** An activated store, but this word still carries FSRS-6 state. */
  | { readonly status: 'legacy-word'; readonly reason: 'no-engine-state' }
  | { readonly status: 'no-history'; readonly reason: 'no-history' }
  | { readonly status: 'unavailable'; readonly reason: 'engine-unavailable' | 'derivation-failed' };

/**
 * What the word's own evidence says it should be, on the engine of that word.
 *
 * Lesson and scheduled-review rows are evidence (the scheduler takes both, as it
 * always has); practice rows carry no rating and are excluded by construction.
 */
export function projectWord(input: {
  state: AppState;
  wordId: string;
  now?: Date;
}): WordProjection {
  const memory = input.state.memory[input.wordId];
  const mode = schedulingModeFor(input.state, memory);
  if (!input.state.engine) return { status: 'not-activated', reason: 'not-activated' };
  if (mode === 'fsrs-6' && memory && memory.state !== null && !hasEngine7State(memory)) {
    return { status: 'legacy-word', reason: 'no-engine-state' };
  }
  if (mode !== 'fsrs-7') return { status: 'not-activated', reason: 'not-activated' };

  const engine = installedSchedulingEngine();
  if (!engine) return { status: 'unavailable', reason: 'engine-unavailable' };

  const events = ledgerAsEvents(input.state).filter((event) => event.wordId === input.wordId);
  if (events.length === 0) return { status: 'no-history', reason: 'no-history' };
  if (events.some((event) => !Number.isFinite(Date.parse(event.at)))) {
    return { status: 'unavailable', reason: 'derivation-failed' };
  }

  let card;
  try {
    card = engine.reschedule({
      history: events.map((event) => ({ rating: event.rating, reviewTime: new Date(event.at) })),
    });
  } catch {
    return { status: 'unavailable', reason: 'derivation-failed' };
  }

  return {
    status: 'derived',
    mode,
    events: events.length,
    /** What the engine would schedule next. Informational: the due date is the
     * learner's, preserved by the migration and by every answer since. */
    due: card.dueAt.toISOString(),
    state: card.state,
    stability: card.stability,
    stabilityFast: card.stabilityFast,
    difficulty: card.difficulty,
    mismatches: mismatches(memory, card.state, card.stability, card.stabilityFast, card.difficulty),
    matchesStored: mismatches(memory, card.state, card.stability, card.stabilityFast, card.difficulty).length === 0,
  };
}

const STATE_FROM_ADAPTER: Record<number, string> = {
  1: 'Learning',
  2: 'Review',
  3: 'Relearning',
};

/**
 * The fields a replay may claim, and only those.
 *
 * `due` is deliberately absent. The migration preserves the learner's due dates
 * (ADR 0003: nothing owed moves later) and every answer since has written the
 * real next date; a replay's `dueAt` is what the model *would* say, not what the
 * store promised. Comparing it would report a divergence on every word and mean
 * nothing.
 */
function mismatches(
  record: EngineRecord | undefined,
  state: number,
  stability: number,
  stabilityFast: number,
  difficulty: number
): Divergence['field'][] {
  if (!record) return ['state'];
  const found: Divergence['field'][] = [];
  if (recordStateName(record) !== STATE_FROM_ADAPTER[state]) found.push('state');
  const scheduled = record.state !== null;
  if (!scheduled || Math.abs((record.stability ?? 0) - stability) >= 1e-9) found.push('stability');
  if (typeof record.stabilityFast !== 'number' || Math.abs(record.stabilityFast - stabilityFast) >= 1e-9) {
    found.push('stability-fast');
  }
  if (!scheduled || Math.abs((record.difficulty ?? 0) - difficulty) >= 1e-9) found.push('difficulty');
  return found;
}

export type Divergence = {
  readonly wordId: string;
  /** The first model field that disagrees, in report order. */
  readonly field: 'state' | 'stability' | 'stability-fast' | 'difficulty';
  readonly stored: string | number;
  readonly derived: string | number;
  readonly events: number;
};

export type ReconcileReport = {
  readonly stamp: ProjectionStamp;
  readonly activated: boolean;
  readonly eligible: number;
  readonly checked: number;
  readonly replayed: number;
  readonly diverged: number;
  readonly skipped: {
    readonly notActivated: number;
    readonly legacy: number;
    readonly noHistory: number;
    readonly unavailable: number;
  };
  /** First few disagreements, with enough detail to investigate one. */
  readonly examples: readonly Divergence[];
  readonly note: string | null;
  readonly ms: number;
};

/**
 * Compare stored records with their derivation, over a deterministic sample.
 *
 * The sample is every Nth eligible word so a 6,080-word store does not replay
 * three thousand histories on a screen render, and so two runs check the same
 * words. Nothing is written: a divergence is a report, not a repair.
 */
export function reconcile(input: {
  state: AppState;
  now?: Date;
  limit?: number;
}): ReconcileReport {
  const started = Date.now();
  const stamp = projectionStamp(input.state);
  const activated = input.state.engine?.id === 'FSRS-7';
  const wordIds = Object.keys(input.state.memory).sort();
  const limit = Math.max(1, input.limit ?? 250);

  const skipped = { notActivated: 0, legacy: 0, noHistory: 0, unavailable: 0 };
  const eligibleIds: string[] = [];
  for (const wordId of wordIds) {
    const memory = input.state.memory[wordId];
    const mode = schedulingModeFor(input.state, memory);
    if (!activated) {
      skipped.notActivated += 1;
      continue;
    }
    if (mode === 'fsrs-6') {
      skipped.legacy += 1;
      continue;
    }
    eligibleIds.push(wordId);
  }

  const stride = Math.max(1, Math.ceil(eligibleIds.length / limit));
  const examples: Divergence[] = [];
  let checked = 0;
  let replayed = 0;
  let diverged = 0;

  for (let index = 0; index < eligibleIds.length; index += stride) {
    const wordId = eligibleIds[index];
    const projected = projectWord({ state: input.state, wordId, now: input.now });
    checked += 1;
    if (projected.status === 'no-history') {
      skipped.noHistory += 1;
      continue;
    }
    if (projected.status !== 'derived') {
      skipped.unavailable += 1;
      continue;
    }
    replayed += 1;
    if (!projected.matchesStored) {
      diverged += 1;
      if (examples.length < 5) {
        const field = projected.mismatches[0] ?? 'state';
        const memory = input.state.memory[wordId];
        const stored = field === 'stability' ? memory.stability
          : field === 'stability-fast' ? memory.stabilityFast
          : field === 'difficulty' ? memory.difficulty
          : recordStateName(memory);
        const derived = field === 'stability' ? projected.stability
          : field === 'stability-fast' ? projected.stabilityFast
          : field === 'difficulty' ? projected.difficulty
          : String(projected.state);
        examples.push({ wordId, field, stored: stored ?? 'missing', derived, events: projected.events });
      }
    }
  }

  return {
    stamp,
    activated,
    eligible: eligibleIds.length,
    checked,
    replayed,
    diverged,
    skipped,
    examples,
    note: activated
      ? null
      : 'This library has not been switched to the new scheduler, so there is no derivation to compare. Counts come from the stored records.',
    ms: Date.now() - started,
  };
}

/** A learner-facing sentence for the report, or null when all is well. */
export function reconcileLines(report: ReconcileReport): string[] {
  if (!report.activated) return [];
  const lines: string[] = [];
  if (report.replayed === 0) {
    lines.push('There was no answer history to check on this device.');
    return lines;
  }
  lines.push(
    `Checked ${report.checked} of ${report.eligible} switched words (${report.replayed} replayed): ` +
      `${report.diverged} disagree${report.diverged === 1 ? 's' : ''} with the saved record.`
  );
  if (report.skipped.legacy > 0) {
    lines.push(`${report.skipped.legacy} words are not switched yet and were not checked.`);
  }
  if (report.diverged > 0) {
    lines.push('Nothing was changed. The saved records are what the app uses; this is a report.');
  }
  return lines;
}

// ---- Mastery (Phase 9) -------------------------------------------------------
//
// "Mastered" used to be read off the stored record: Review state, 21 days of
// stability, three reps. Those are the scheduler's numbers, not evidence of
// recall — a record can carry them while the learner has never recalled the word
// after a long gap, and a word can be recalled a year apart while its record
// says Learning.
//
// The definition here is one sentence a learner could repeat: *a word is
// mastered when the answers show it was recalled at least three times, the most
// recent of those recalls came after at least three weeks, and there has been no
// failure since.* It is derived from the ledger, which is the canonical record of
// what was actually answered.
//
// The uncertainty rule: evidence decides when there is evidence. A word with no
// ledger rows at all — a store from before the ledger, or one whose backfill has
// not reached it — falls back to the stored record and says so. Evidence that is
// merely thin (fewer than three successes, a short last interval, a lapse) is not
// a reason to fall back; it is a reason not to claim mastery.

/** The gap that makes a recall evidence of durable memory, in days. */
export const MASTERY_LAST_GAP_DAYS = 21;
/** Successful recalls required before the word can be called mastered. */
export const MASTERY_MIN_SUCCESSES = 3;

export type MasterySignals = {
  readonly rows: number;
  readonly successes: number;
  readonly failures: number;
  readonly lastSuccessAt: string | null;
  readonly lastFailureAt: string | null;
  /** Days between the two most recent successes, or null with fewer than two. */
  readonly lastGapDays: number | null;
};

export type MasteryVerdict = {
  readonly mastered: boolean;
  /** `ledger` when the answers decided it, `record` when there are none to read. */
  readonly source: 'ledger' | 'record' | 'none';
  readonly reason:
    | 'not-started'
    | 'no-ledger-rows'
    | 'too-few-successes'
    | 'interval-too-short'
    | 'lapsed'
    | 'recalled-after-long-interval'
    | 'record-says-mastered'
    | 'record-says-not-yet';
  readonly signals: MasterySignals | null;
};

let masteryCache = new WeakMap<AppState, Map<string, MasterySignals>>();

/**
 * One pass over the ledger for every word, cached per state.
 *
 * Building this per word would be O(words x rows) — 6,080 x 18,250 on the worst
 * case — so the dictionary's filter over the whole curriculum costs one pass, the
 * same as the level tallies.
 */
export function masterySignals(state: AppState): Map<string, MasterySignals> {
  const cached = masteryCache.get(state);
  if (cached) return cached;

  const voids = undoVoidsOf(state);
  const times = new Map<string, string[]>();
  const failures = new Map<string, string | null>();
  const rows = new Map<string, number>();

  for (const row of state.ledger ?? []) {
    if (row.kind !== 'answer' || row.rating === null) continue;
    if (voids.has(row.seq)) continue;
    rows.set(row.wordId, (rows.get(row.wordId) ?? 0) + 1);
    if (row.correct) {
      const list = times.get(row.wordId);
      if (list) list.push(row.at);
      else times.set(row.wordId, [row.at]);
    } else {
      const before = failures.get(row.wordId);
      if (!before || row.at > before) failures.set(row.wordId, row.at);
    }
  }

  const signals = new Map<string, MasterySignals>();
  for (const [wordId, list] of times) {
    list.sort();
    const last = list[list.length - 1] ?? null;
    const previous = list[list.length - 2];
    const lastGapDays =
      last && previous
        ? (Date.parse(last) - Date.parse(previous)) / 86_400_000
        : null;
    signals.set(wordId, {
      rows: rows.get(wordId) ?? 0,
      successes: list.length,
      failures: list.filter((at) => at !== null).length,
      lastSuccessAt: last,
      lastFailureAt: failures.get(wordId) ?? null,
      lastGapDays: lastGapDays === null ? null : Math.max(0, lastGapDays),
    });
  }
  // Words with rows but no successes still need an entry: thin evidence is a
  // verdict, not an absence.
  for (const [wordId, count] of rows) {
    if (signals.has(wordId)) continue;
    signals.set(wordId, {
      rows: count,
      successes: 0,
      failures: count,
      lastSuccessAt: null,
      lastFailureAt: failures.get(wordId) ?? null,
      lastGapDays: null,
    });
  }

  masteryCache.set(state, signals);
  return signals;
}

/**
 * The verdict for one word, from its own evidence.
 *
 * `recordFallback` is the pre-Phase-9 definition. It is used only when there is
 * nothing to read, never to overturn something that was read.
 */
export function masteryOf(
  state: AppState,
  wordId: string,
  recordFallback: (record: EngineRecord) => boolean = recordMastery
): MasteryVerdict {
  const memory = state.memory[wordId];
  if (!memory || !memory.introducedAt) {
    return { mastered: false, source: 'none', reason: 'not-started', signals: null };
  }
  const signals = masterySignals(state).get(wordId) ?? null;
  if (!signals || signals.rows === 0) {
    const mastered = recordFallback(memory);
    return {
      mastered,
      source: 'record',
      reason: mastered ? 'record-says-mastered' : 'record-says-not-yet',
      signals: null,
    };
  }
  if (signals.successes < MASTERY_MIN_SUCCESSES) {
    return { mastered: false, source: 'ledger', reason: 'too-few-successes', signals };
  }
  if (signals.lastGapDays === null || signals.lastGapDays < MASTERY_LAST_GAP_DAYS) {
    return { mastered: false, source: 'ledger', reason: 'interval-too-short', signals };
  }
  if (
    signals.lastFailureAt !== null &&
    signals.lastSuccessAt !== null &&
    signals.lastFailureAt >= signals.lastSuccessAt
  ) {
    return { mastered: false, source: 'ledger', reason: 'lapsed', signals };
  }
  return { mastered: true, source: 'ledger', reason: 'recalled-after-long-interval', signals };
}

/** Drop the mastery index with the other projections. */
export function clearMastery(): void {
  masteryCache = new WeakMap();
}
