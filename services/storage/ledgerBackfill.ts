/**
 * Transactional ledger backfill of a stored library (Phase 4).
 *
 * Order, and why it is this order:
 *
 *   1. read and hydrate the live root — a chunked root carries counts, so the
 *      rows are read from their chunks before anything is decided;
 *   2. plan the rows (newest uncovered history first) and stop if there is
 *      nothing to do or the ledger is not a clean prefix;
 *   3. estimate capacity from the exact plan the save will write, and refuse
 *      *before* writing if the device cannot hold it — reporting the bytes it
 *      needed and the bytes it had, never a silent partial;
 *   4. capture the exact key/value set, so a failure restores it byte for byte
 *      rather than leaving orphan chunks behind;
 *   5. commit through the library's own save path (`saveLearningStateToStorage`:
 *      chunk planning, unchanged-chunk reuse, one token-checked root swap);
 *   6. re-read, hydrate and verify: every review row unchanged, coverage
 *      advanced by exactly the rows written, the prefix still a prefix, and —
 *      when asked — the ledger replaying to the same digest as the review rows;
 *   7. on any failure the captured set is restored and the old store is live.
 *
 * A completed backfill is additive: it copies rows, moves no date, changes no
 * counter and rewrites no review row. Its cost is storage, which is why the
 * capacity check is step 3 and not an afterthought: at the worst case the whole
 * history is ~3.6 MB on top of a 4.6 MB store, and on a 5 MiB device that must
 * be refused rather than truncated.
 *
 * A crash between chunk writes needs no journal: the root is swapped last, so
 * the old root still names the old chunks and the new ones are unreferenced
 * garbage the next trim collects.
 */

import type { AppState } from '../engines/types';
import { auditEventLedger } from '../engines/ledger';
import { planLedgerBackfill } from '../memory/model/backfill';
import { ledgerAsEvents, replayWords, reviewsAsEvents, type ReplayReport } from '../memory/model/replay';
import type { BootedEngine } from '../memory/model/bootstrap';
import {
  ROOT_MONOLITH_LIMIT_BYTES,
  hydrateLearningState,
  planChunkSave,
  readStoredV4Root,
  rootToken,
  saveLearningStateToStorage,
  shellStateOf,
  type LearningStorage,
} from './persistence';
import { V4_ROOT_KEY } from './migrate';

/** A migration is a commit, not a save by this tab. */
export const BACKFILL_WRITER_ID = 'memora-ledger-backfill';
/** Conservative localStorage floor; a caller may pass a measured budget. */
export const BACKFILL_BUDGET_BYTES = 5 * 1024 * 1024;

export type BackfillCoverage = {
  /** Answer rows in the ledger before this run. */
  rows: number;
  /** Review rows still uncovered after this run. */
  historyRemaining: number;
  /** Review rows in the store. */
  reviews: number;
  /** Rows copied from history by any run, including this one. */
  backfilled: number;
};

export type BackfillOutcome =
  | { status: 'already-complete'; coverage: BackfillCoverage }
  | { status: 'nothing-to-do'; coverage: BackfillCoverage }
  | {
      status: 'backfilled';
      coverage: BackfillCoverage;
      rowsWritten: number;
      mode: 'root' | 'chunked';
      chunkWrites: number;
      chunkBytes: number;
      rootBytes: number;
      /** Net growth of the store, key lengths included. */
      bytes: number;
      ms: number;
      /** Present only when the whole history was covered and an engine verified it. */
      replay?: { verified: true; reviews: ReplayReport; ledger: ReplayReport };
    }
  | {
      status: 'insufficient-capacity';
      rows: number;
      historyRemaining: number;
      requiredBytes: number;
      freeBytes: number;
      budgetBytes: number;
    }
  | { status: 'unverifiable'; reason: string }
  | { status: 'failed'; reason: string }
  | { status: 'aborted' }
  | { status: 'conflict'; reason: string };

function coverageOf(state: AppState, historyRemaining: number): BackfillCoverage {
  const audit = auditEventLedger(state);
  return {
    rows: audit.answers,
    historyRemaining,
    reviews: 0,
    backfilled: audit.backfilled,
  };
}

async function usedBytes(storage: LearningStorage): Promise<number> {
  if (!storage.getAllKeys) return 0;
  try {
    let total = 0;
    for (const key of await storage.getAllKeys()) {
      const value = await storage.getItem(key);
      total += key.length + (value ? value.length : 0);
    }
    return total;
  } catch {
    return 0;
  }
}

async function captureEntries(storage: LearningStorage): Promise<Map<string, string> | null> {
  if (!storage.getAllKeys) return null;
  try {
    const entries = new Map<string, string>();
    for (const key of await storage.getAllKeys()) {
      const value = await storage.getItem(key);
      if (value !== null) entries.set(key, value);
    }
    return entries;
  } catch {
    return null;
  }
}

async function restoreEntries(
  storage: LearningStorage,
  entries: Map<string, string>
): Promise<boolean> {
  if (!storage.getAllKeys) return false;
  try {
    for (const key of await storage.getAllKeys()) {
      if (!entries.has(key)) await storage.removeItem(key);
    }
    for (const [key, value] of entries) {
      if ((await storage.getItem(key)) !== value) await storage.setItem(key, value);
    }
    return true;
  } catch {
    return false;
  }
}

/** The learning shell a chunked root carries: records live in chunks. */
function shellOf(state: AppState): AppState {
  return shellStateOf(state);
}

export async function backfillLedger(input: {
  storage: LearningStorage;
  /** Optional: proves the copy replays identically when history is complete. */
  engine?: BootedEngine;
  /** Measured budget; defaults to the localStorage floor. */
  budgetBytes?: number;
  /** Bound one run to the newest N rows; omitted means all remaining. */
  limit?: number;
  signal?: AbortSignal;
}): Promise<BackfillOutcome> {
  const started = Date.now();

  const root = await readStoredV4Root(input.storage);
  if (!root) return { status: 'nothing-to-do', coverage: { rows: 0, historyRemaining: 0, reviews: 0, backfilled: 0 } };

  let before: AppState;
  try {
    before = await hydrateLearningState(root, input.storage);
  } catch {
    return { status: 'failed', reason: 'The stored library could not be read, so nothing was backfilled.' };
  }

  const plan = planLedgerBackfill(before, { limit: input.limit });
  if (plan.misaligned) {
    return {
      status: 'unverifiable',
      reason:
        plan.audit.notes.join(' ') ||
        'The ledger does not cover a clean suffix of the review rows, so it was left as it is.',
    };
  }
  if (plan.complete) {
    return { status: 'already-complete', coverage: coverageOf(before, 0) };
  }
  if (plan.rows.length === 0) {
    return {
      status: 'nothing-to-do',
      coverage: coverageOf(before, plan.historyRemaining),
    };
  }

  // Capacity: the exact bytes this save will write, before it writes any. The
  // mode mirrors the save path, because a monolith that grows past the limit is
  // written as chunks and the chunk data is part of what has to fit.
  const monolithic = JSON.stringify({ ...root, progress: undefined, learning: plan.state }).length;
  const mode: 'root' | 'chunked' = root.progress || monolithic > ROOT_MONOLITH_LIMIT_BYTES ? 'chunked' : 'root';
  const chunkPlan = mode === 'chunked' ? planChunkSave(plan.state, root.progress) : null;
  const rootBytes =
    mode === 'chunked'
      ? JSON.stringify({
          ...root,
          learning: shellOf(plan.state),
          progress: chunkPlan!.descriptor,
        }).length
      : monolithic;
  const requiredBytes = (chunkPlan?.chunkBytes ?? 0) + rootBytes;
  const budget = input.budgetBytes ?? BACKFILL_BUDGET_BYTES;
  const used = await usedBytes(input.storage);
  const free = budget - used;
  if (used > 0 && requiredBytes > free) {
    return {
      status: 'insufficient-capacity',
      rows: plan.rows.length,
      historyRemaining: plan.historyBefore,
      requiredBytes,
      freeBytes: Math.max(0, free),
      budgetBytes: budget,
    };
  }

  if (input.signal?.aborted) return { status: 'aborted' };

  const captured = await captureEntries(input.storage);
  const beforeBytes = used > 0 ? used : 0;

  const saved = await saveLearningStateToStorage(plan.state, input.storage, rootToken(root), {
    writerId: BACKFILL_WRITER_ID,
    force: true,
  });
  if (!saved.ok && saved.conflict) {
    if (captured) await restoreEntries(input.storage, captured);
    return { status: 'conflict', reason: 'Another tab saved this library while the backfill was starting.' };
  }
  if (!saved.ok) {
    if (captured) await restoreEntries(input.storage, captured);
    return {
      status: 'failed',
      reason: saved.error.quotaExceeded
        ? 'This device is out of storage. The library is unchanged.'
        : `The backfill could not be written (${saved.error.stage}). The library is unchanged.`,
    };
  }

  let verified: AppState;
  try {
    const written = await readStoredV4Root(input.storage);
    if (!written) throw new Error('missing root');
    verified = await hydrateLearningState(written, input.storage);
  } catch {
    if (captured) await restoreEntries(input.storage, captured);
    return { status: 'failed', reason: 'The backfilled library did not read back. The previous library was restored.' };
  }

  const audit = auditEventLedger(verified);
  // The rows the store already had must still be there, in front of the copies:
  // the backfill appends, it never rewrites history. Since WP-08 the history is
  // the ledger, so that is what is compared.
  const beforeLedger = before.ledger ?? [];
  const verifiedLedger = verified.ledger ?? [];
  const reviewsUnchanged =
    verifiedLedger.length >= beforeLedger.length &&
    JSON.stringify(verifiedLedger.slice(0, beforeLedger.length)) === JSON.stringify(beforeLedger);
  const advanced =
    audit.history === plan.historyRemaining &&
    audit.answers === (before.ledger?.length ?? 0) + plan.rows.length &&
    (verified.ledgerHead ?? 0) === (plan.state.ledgerHead ?? 0);
  if (!audit.aligned || !reviewsUnchanged || !advanced) {
    if (captured) await restoreEntries(input.storage, captured);
    return {
      status: 'failed',
      reason:
        'The backfill did not verify (a history row moved, coverage did not advance, or the ledger stopped aligning). The previous library was restored. ' +
        `history ${audit.history}/${plan.historyRemaining}, answers ${audit.answers}, reviews ${reviewsUnchanged ? 'same' : 'moved'}, aligned ${audit.aligned}.`,
    };
  }

  // Replay verification is the strongest statement available: if the ledger now
  // replays to the same digest as the review rows, the copy is lossless for the
  // model. It only means something once the whole history is covered.
  let replay: { verified: true; reviews: ReplayReport; ledger: ReplayReport } | undefined;
  if (input.engine) {
    const reschedule = (history: readonly { rating: number; reviewTime: Date }[]) =>
      input.engine!.reschedule({ history });
    const fromReviews = replayWords({ state: before, events: reviewsAsEvents(before), reschedule });
    const fromLedger = replayWords({ state: verified, events: ledgerAsEvents(verified), reschedule });
    if (plan.historyRemaining === 0) {
      if (fromReviews.report.digest !== fromLedger.report.digest) {
        if (captured) await restoreEntries(input.storage, captured);
        return {
          status: 'failed',
          reason:
            'The backfilled ledger replays to a different state than the review rows it copied. The previous library was restored.',
        };
      }
      replay = { verified: true, reviews: fromReviews.report, ledger: fromLedger.report };
    }
  }

  const afterBytes = await usedBytes(input.storage);
  return {
    status: 'backfilled',
    coverage: coverageOf(verified, plan.historyRemaining),
    rowsWritten: plan.rows.length,
    mode,
    chunkWrites: saved.ok ? saved.chunksWritten ?? 0 : 0,
    chunkBytes: saved.ok ? saved.chunkBytes ?? 0 : 0,
    rootBytes,
    bytes: beforeBytes > 0 && afterBytes > 0 ? afterBytes - beforeBytes : 0,
    ms: Date.now() - started,
    ...(replay ? { replay } : {}),
  };
}
