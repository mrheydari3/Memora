/**
 * What the Settings screen shows about offline storage, and the one control there.
 *
 * This module reads values that already exist — the card store's own count and
 * bytes (Phase 3), the budget report and its counters (Phase 7) — and turns them
 * into the four lines and one action the screen draws. It owns no state, starts
 * no work and has no timer: the screen calls `readOfflineSummary` when it opens
 * or is focused, and `freeSpaceNow` only when a person confirms.
 *
 * It never reads or writes learning state. The only store it touches is the card
 * store, through the same `stats`/`evict` seam the budget manager uses, and the
 * only caches it deletes are the ones Phase 7 already classifies as rebuildable.
 *
 * The words are here, not in the screen, so the tests can assert the exact
 * sentence a learner reads before a tap.
 */

import type { BudgetCounters, StorageRoom } from './budget';
import type { BudgetManager, SweepReport } from './budgetManager';

export type OfflineSummary = {
  status: 'ready' | 'failed';
  /** Cards in the store right now. The real count, never a declared one. */
  cards: number;
  /** Their bytes, as the store measures them. */
  cardBytes: number;
  /** The measured room, or null before the first measurement. */
  room: StorageRoom | null;
  /** True when the platform answered; false when the declared ceiling did. */
  measured: boolean;
  /** `navigator.storage.persist()` answer, or null when it was never asked. */
  persisted: boolean | null;
  counters: BudgetCounters;
  /** True when anything was ever reclaimed on this device. */
  reclaimed: boolean;
};

export type SummaryDeps = {
  /** The card store's own count and bytes. Nothing else is read from it. */
  repository: { stats: () => Promise<{ cards: number; bytes: number }> };
  budget: Pick<BudgetManager, 'refresh' | 'freeSpace' | 'counters'> & {
    /** Asks the platform once per page life; absent in a test double is fine. */
    persistNow?: () => Promise<boolean | null>;
  };
};

/** Bytes as a person reads them: whole KB, one decimal for MB and GB. */
export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${Math.round(bytes)} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  const mb = bytes / (1024 * 1024);
  if (mb < 1024) return `${mb >= 100 ? Math.round(mb) : Math.round(mb * 10) / 10} MB`;
  const gb = mb / 1024;
  return `${gb >= 100 ? Math.round(gb) : Math.round(gb * 10) / 10} GB`;
}

/** The four lines, as one value. A failed read is a state, not an exception. */
export async function readOfflineSummary(deps: SummaryDeps): Promise<OfflineSummary> {
  let cards = 0;
  let cardBytes = 0;
  let status: OfflineSummary['status'] = 'ready';
  try {
    const stats = await deps.repository.stats();
    cards = stats.cards;
    cardBytes = stats.bytes;
  } catch {
    status = 'failed';
  }

  let room: StorageRoom | null = null;
  let persisted: boolean | null = null;
  let counters: BudgetCounters = { sweeps: 0, cardsEvicted: 0, generationsDropped: 0, bytesReclaimed: 0 };
  try {
    // The screen that reports the answer is the sensible moment to ask, once.
    if (deps.budget.persistNow) await deps.budget.persistNow();
    const report = await deps.budget.refresh();
    room = report.room;
    persisted = report.persisted;
    counters = {
      sweeps: report.sweeps,
      cardsEvicted: report.cardsEvicted,
      generationsDropped: report.generationsDropped,
      bytesReclaimed: report.bytesReclaimed,
    };
  } catch {
    status = 'failed';
  }

  return {
    status,
    cards,
    cardBytes,
    room,
    measured: room?.source === 'estimate',
    persisted,
    counters,
    reclaimed:
      counters.sweeps > 0 ||
      counters.cardsEvicted > 0 ||
      counters.generationsDropped > 0 ||
      counters.bytesReclaimed > 0,
  };
}

export type FreeSpaceResult =
  | { status: 'freed'; bytes: number; cards: number; generations: number }
  | { status: 'nothing' }
  | { status: 'failed' };

/**
 * The control. It runs the Phase 7 manual plan and reports what it freed.
 *
 * A failure is a value and changes nothing: the manager's own steps are all
 * guarded, so a blocked store or a cache error leaves the shell, the manifest,
 * the current generation and every learning record where they were.
 */
export async function freeSpaceNow(deps: Pick<SummaryDeps, 'budget'>): Promise<FreeSpaceResult> {
  let report: SweepReport | null;
  try {
    report = await deps.budget.freeSpace();
  } catch {
    return { status: 'failed' };
  }
  if (!report) return { status: 'nothing' };
  const cards = report.cardsEvicted;
  const generations = report.generationsDropped;
  // A plan with steps that freed nothing is a failure, not an empty device: the
  // store or a cache refused, and the screen must say so.
  if (report.steps.length === 0) return { status: 'nothing' };
  if (report.bytes === 0 && cards === 0 && generations === 0) return { status: 'failed' };
  return { status: 'freed', bytes: report.bytes, cards, generations };
}

/**
 * The exact words the control uses. Kept here so the screen, the tests and the
 * doc cannot drift apart.
 */
export const FREE_SPACE_WORDS = {
  title: 'Free space now',
  subtitle: 'Removes cached pages and words that can be downloaded again',
  confirmTitle: 'Free space now',
  confirmBody:
    'Memora will remove the cached pages it can download again, the older content packs, and the words this lesson is not using. It keeps the app itself, the current content pack, your progress and your review history.',
  confirmAction: 'Remove cached files',
  cancelAction: 'Keep everything',
  nothing: 'There is nothing to remove. Everything on this device is in use.',
  failed: 'Nothing was removed. The device did not allow it.',
} as const;
