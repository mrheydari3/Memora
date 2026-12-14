/**
 * Smart offline (WP-11): the offline list is a projection of `rank()`.
 *
 * The list used to be a fourth ranking of its own — due timestamp, then lesson,
 * then unit, then level — with no idea of forgetting risk. It is now the one
 * order, cut to a budget, with the words of an interrupted session in front so a
 * tunnel cannot break a run.
 *
 * No local memory formula lives here: `rank()` and `retrievabilityFor` only.
 */

import { ALL_WORDS } from '../../engines/curriculum';
import { rank } from './ranking';
import { retrievabilityFor } from './schedule';
import type { AppState } from '../../engines/types';

export const DEFAULT_OFFLINE_TARGET = 100;

export type OfflineReason = 'active-session' | 'due' | 'overdue' | 'new' | 'upcoming';

export type OfflinePriority = {
  /** At most `target` ids, most needed first. */
  ids: string[];
  keep: ReadonlySet<string>;
  rank: ReadonlyMap<string, number>;
  reasons: ReadonlyMap<string, readonly OfflineReason[]>;
};

/** What the ranking needs from a store; a test may hold only `memory`. */
export type SelectionState = Pick<AppState, 'memory'> &
  Partial<Pick<AppState, 'session' | 'bookmarks' | 'prefs' | 'lessons'>>;

export type OfflineInput = {
  state: SelectionState;
  now: number | Date;
  target?: number;
};

function reasonFor(state: SelectionState, wordId: string, at: number): OfflineReason[] {
  const record = state.memory[wordId];
  if (!record || record.introducedAt === null) return ['new'];
  const due = record.dueAt === null ? at : Date.parse(record.dueAt);
  if (!Number.isFinite(due)) return ['due'];
  if (due <= at) return due < at - 86_400_000 ? ['overdue'] : ['due'];
  return due - at <= 14 * 86_400_000 ? ['upcoming'] : [];
}

export function offlinePriority(input: OfflineInput): OfflinePriority {
  const now = input.now instanceof Date ? input.now : new Date(input.now);
  const target = Math.max(0, input.target ?? DEFAULT_OFFLINE_TARGET);

  // An interrupted session must survive a tunnel: its words come first, in step
  // order, and are not re-sorted.
  const active = (input.state.session?.steps ?? []).flatMap((step) => {
    if (step.kind === 'match') return step.pairs.map((pair) => pair.id);
    return 'wordId' in step && step.wordId ? [step.wordId] : [];
  });

  const candidates = ALL_WORDS.map((word) => word.id);
  const ordered = rank({ ...input.state, bookmarks: input.state.bookmarks } as AppState, candidates, {
    now,
    retrievability: (wordId) =>
      retrievabilityFor({ wordId, record: input.state.memory[wordId], now }),
  });

  const ids: string[] = [];
  const seen = new Set<string>();
  for (const wordId of [...active, ...ordered]) {
    if (seen.has(wordId) || ids.length >= target) continue;
    seen.add(wordId);
    ids.push(wordId);
  }

  const order = new Map(ids.map((wordId, index) => [wordId, index]));
  const reasons = new Map<string, readonly OfflineReason[]>(
    ids.map((wordId) => [
      wordId,
      active.includes(wordId) ? ['active-session'] : reasonFor(input.state, wordId, now.getTime()),
    ])
  );
  return { ids, keep: new Set(ids), rank: new Map(order), reasons };
}
