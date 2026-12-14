/**
 * The replay engine (Memory Engin 7.0, Phase 4).
 *
 * One job: turn stored evidence into a model state per word, deterministically,
 * and report exactly what could and could not be rebuilt. It reads and returns;
 * it never writes storage.
 *
 * Determinism is the contract, so every input to the digest is explicit:
 *
 *   - events are ordered by instant, then by their position in the source, then
 *     by id — never by object iteration order or by a clock;
 *   - words are sorted by id;
 *   - the resulting card is included field by field, at the precision the
 *     pinned library produced;
 *   - nothing measures time, allocates a random id or reads `now`.
 *
 * Two callers rely on that: migration (Phase 6) needs "the same history always
 * rebuilds the same state", and the ledger audit needs "replaying the review
 * rows and replaying the ledger give the same answer", which is how a backfill
 * proves it copied evidence instead of inventing it.
 */

import { checksumOf } from './checksum';
import type { RescheduleCard } from './bootstrap';
import type { AppState, Rating } from '../../engines/types';

export type ReplayEvent = {
  /** Stable identity of the row this event came from. */
  id: string;
  wordId: string;
  at: string;
  rating: Rating;
};

export type ReplayRefusal =
  | 'no-history'
  | 'bad-rating'
  | 'bad-timestamp'
  | 'replay-failed'
  | 'implausible-state';

export type ReplayWord =
  | { wordId: string; status: 'replayed'; events: number; card: RescheduleCard }
  | { wordId: string; status: 'unreplayed'; events: 0; reason: 'no-history' }
  | {
      wordId: string;
      status: 'failed';
      events: number;
      reason: Exclude<ReplayRefusal, 'no-history'>;
    };

export type ReplayReport = {
  /** Words examined: every stored memory record. */
  words: number;
  replayed: number;
  unreplayed: number;
  failed: number;
  /** Graded events fed to the scheduler. */
  events: number;
  /** Per-refusal counts, so "failed" is never a single unexplained number. */
  reasons: Partial<Record<ReplayRefusal, number>>;
  /** Canonical digest of the ordered evidence and the states it produced. */
  digest: string;
  /** Wall time, excluded from the digest on purpose. */
  ms: number;
};

export type ReplayResult = {
  report: ReplayReport;
  words: ReplayWord[];
};

function isRating(value: unknown): value is Rating {
  return value === 1 || value === 2 || value === 3 || value === 4;
}

/**
 * Order events per word: instant, then source position, then id. The source
 * position breaks ties between two answers recorded in the same millisecond,
 * which a matching round produces routinely.
 */
export function orderEvents(events: readonly ReplayEvent[]): Map<string, ReplayEvent[]> {
  const byWord = new Map<string, { event: ReplayEvent; order: number }[]>();
  events.forEach((event, order) => {
    const list = byWord.get(event.wordId) ?? [];
    list.push({ event, order });
    byWord.set(event.wordId, list);
  });

  const ordered = new Map<string, ReplayEvent[]>();
  for (const [wordId, list] of byWord) {
    ordered.set(
      wordId,
      [...list]
        .sort(
          (a, b) =>
            Date.parse(a.event.at) - Date.parse(b.event.at) ||
            a.order - b.order ||
            (a.event.id < b.event.id ? -1 : a.event.id > b.event.id ? 1 : 0)
        )
        .map((entry) => entry.event)
    );
  }
  return ordered;
}

/**
 * The graded review rows, as replay input.
 *
 * A 5.1.0 store writes none, so this is empty there. A store that predates the
 * ledger still carries them, and they are the only history it has: the launch
 * move reads them here, and the backfill proves its copy against them.
 */
/**
 * The history this store holds, as replay input.
 *
 * A store with a ledger is read from it: since WP-08 the review rows become
 * ledger rows at launch, so asking for "the review rows" of a converted store
 * would ask for a field it no longer has. A store that predates the ledger
 * still answers with its review rows.
 */
export function reviewsAsEvents(state: AppState): ReplayEvent[] {
  if (Array.isArray(state.ledger)) return ledgerAsEvents(state);
  return (state.reviews ?? []).map((row) => ({
    id: row.id,
    wordId: row.wordId,
    at: row.at,
    rating: row.rating,
  }));
}

/**
 * The ledger's graded answers, as replay input.
 *
 * Practice rows are excluded: they carry no rating, because a practice answer
 * never reschedules a word. Including them as anything else would be inventing
 * a grade.
 */
export function ledgerAsEvents(state: AppState): ReplayEvent[] {
  // A store with no ledger predates it, and its review rows are its history.
  if (state.ledger === undefined) return reviewsAsEvents(state);
  return (state.ledger ?? []).flatMap((row) =>
    row.kind === 'answer' && row.rating !== null
      ? [{ id: row.id, wordId: row.wordId, at: row.at, rating: row.rating }]
      : []
  );
}

/**
 * Replay every stored word.
 *
 * A word with no graded history is `unreplayed` — it cannot be rebuilt, and it
 * is reported rather than given a state it never had. A word whose history the
 * scheduler rejects is `failed` with the reason. Neither case invents anything.
 */
export function replayWords(input: {
  state: AppState;
  events: readonly ReplayEvent[];
  reschedule: (history: readonly { rating: number; reviewTime: Date }[]) => RescheduleCard;
}): ReplayResult {
  const started = Date.now();
  const ordered = orderEvents(input.events);
  const wordIds = Object.keys(input.state.memory).sort();
  const words: ReplayWord[] = [];
  const reasons: Partial<Record<ReplayRefusal, number>> = {};
  let events = 0;

  for (const wordId of wordIds) {
    const history = ordered.get(wordId) ?? [];
    if (history.length === 0) {
      words.push({ wordId, status: 'unreplayed', events: 0, reason: 'no-history' });
      reasons['no-history'] = (reasons['no-history'] ?? 0) + 1;
      continue;
    }
    events += history.length;

    if (history.some((event) => !isRating(event.rating))) {
      words.push({ wordId, status: 'failed', events: history.length, reason: 'bad-rating' });
      reasons['bad-rating'] = (reasons['bad-rating'] ?? 0) + 1;
      continue;
    }
    if (history.some((event) => !Number.isFinite(Date.parse(event.at)))) {
      words.push({ wordId, status: 'failed', events: history.length, reason: 'bad-timestamp' });
      reasons['bad-timestamp'] = (reasons['bad-timestamp'] ?? 0) + 1;
      continue;
    }

    let card: RescheduleCard;
    try {
      card = input.reschedule(
        history.map((event) => ({ rating: event.rating, reviewTime: new Date(event.at) }))
      );
    } catch {
      words.push({ wordId, status: 'failed', events: history.length, reason: 'replay-failed' });
      reasons['replay-failed'] = (reasons['replay-failed'] ?? 0) + 1;
      continue;
    }

    if (
      !Number.isFinite(card.stability) ||
      !Number.isFinite(card.stabilityFast) ||
      !Number.isFinite(card.difficulty) ||
      card.stability < 0 ||
      card.stabilityFast < 0 ||
      card.difficulty < 1 ||
      card.difficulty > 10
    ) {
      words.push({
        wordId,
        status: 'failed',
        events: history.length,
        reason: 'implausible-state',
      });
      reasons['implausible-state'] = (reasons['implausible-state'] ?? 0) + 1;
      continue;
    }

    words.push({ wordId, status: 'replayed', events: history.length, card });
  }

  const digest = checksumOf(
    words.map((word) =>
      word.status === 'replayed'
        ? [
            word.wordId,
            'replayed',
            word.events,
            word.card.state,
            word.card.stability,
            word.card.stabilityFast,
            word.card.difficulty,
            word.card.scheduledDays,
            word.card.learningStep,
          ]
        : [word.wordId, word.status, word.events, word.status === 'failed' ? word.reason : 'no-history']
    )
  );

  const failed = words.filter((word) => word.status === 'failed').length;
  return {
    words,
    report: {
      words: wordIds.length,
      replayed: words.length - failed - (reasons['no-history'] ?? 0),
      unreplayed: reasons['no-history'] ?? 0,
      failed,
      events,
      reasons,
      digest,
      ms: Date.now() - started,
    },
  };
}
