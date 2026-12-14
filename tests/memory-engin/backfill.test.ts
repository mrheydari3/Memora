/**
 * Phase 4 — replay tooling and the ledger backfill.
 *
 * The questions these tests answer:
 *
 *   - does the backfill copy history newest-first, so coverage stays a suffix?
 *   - does it refuse, before writing, when the device cannot hold it — and say
 *     exactly how many bytes it needed and had?
 *   - does a failed or interrupted run leave the store byte-identical?
 *   - is a bounded run resumable, and does a broken ledger get refused instead
 *     of extended?
 *   - does the ledger replay to the same digest as the review rows it copied,
 *     twice, and from a second engine boot?
 */

import assert from 'node:assert/strict';
import test from 'node:test';
import { bootEngine, resetEngineBoot } from '../../services/memory/model/bootstrap';
import { planLedgerBackfill } from '../../services/memory/model/backfill';
import {
  ledgerAsEvents,
  replayWords,
  reviewsAsEvents,
  type ReplayEvent,
} from '../../services/memory/model/replay';
import {
  BACKFILL_BUDGET_BYTES,
  backfillLedger,
  type BackfillOutcome,
} from '../../services/storage/ledgerBackfill';
import {
  hydrateLearningState,
  rootToken,
  saveLearningStateToStorage,
} from '../../services/storage/persistence';
import type { LearningStorage } from '../../services/storage/persistence';
import { readAppState } from '../../services/storage/schema';
import { V4_ROOT_KEY } from '../../services/storage/migrate';
import { auditEventLedger } from '../../services/engines/ledger';
import { ALL_WORDS } from '../../services/engines/curriculum';
import type { AppState, LedgerEvent } from '../../services/engines/types';
import { buildFixture, emptyState, FixtureStorage, recordOf, type FixtureId } from './fixtures';

const NOW = new Date('2026-12-06T12:00:00.000Z');

class MemoryStorage implements LearningStorage {
  readonly map = new Map<string, string>();
  failOn: ((key: string) => boolean) | null = null;

  async getItem(key: string): Promise<string | null> {
    return this.map.get(key) ?? null;
  }
  async setItem(key: string, value: string): Promise<void> {
    if (this.failOn?.(key)) throw new DOMException('The quota has been exceeded.', 'QuotaExceededError');
    this.map.set(key, value);
  }
  async removeItem(key: string): Promise<void> {
    this.map.delete(key);
  }
  async getAllKeys(): Promise<string[]> {
    return [...this.map.keys()];
  }
  digest(): string {
    return JSON.stringify([...this.map.entries()].sort(([a], [b]) => a.localeCompare(b)));
  }
}

async function load(id: FixtureId): Promise<{ storage: MemoryStorage; state: AppState; root: unknown }> {
  const spec = await buildFixture(id, NOW);
  const storage = new MemoryStorage();
  for (const [key, value] of Object.entries(spec.entries)) storage.map.set(key, value);
  const root = JSON.parse(spec.entries[V4_ROOT_KEY]) as never;
  return { storage, state: await hydrateLearningState(root, storage), root };
}

async function engine() {
  const boot = await bootEngine();
  assert.equal(boot.ok, true);
  if (!boot.ok) throw new Error('engine did not boot');
  return boot.engine;
}

function expectBackfilled(outcome: BackfillOutcome): Extract<BackfillOutcome, { status: 'backfilled' }> {
  assert.equal(outcome.status, 'backfilled', JSON.stringify(outcome).slice(0, 400));
  if (outcome.status !== 'backfilled') throw new Error('not backfilled');
  return outcome;
}

// ---- Planning ----------------------------------------------------------------

test('the plan copies the newest history first and leaves a strict prefix', async () => {
  const { state } = await load('F1');
  assert.equal(state.ledger, undefined);

  const plan = planLedgerBackfill(state, { limit: 5 });
  assert.equal(plan.rows.length, 5);
  assert.equal(plan.historyBefore, 12);
  assert.equal(plan.historyRemaining, 7, 'the oldest seven stay uncovered');
  assert.equal(plan.complete, false);
  assert.equal(plan.misaligned, false);

  const newest = (state.reviews ?? []).slice(-5).map((review) => review.id);
  assert.deepEqual(
    plan.rows.map((row) => row.id),
    newest,
    'the copied rows are the newest five, in their order'
  );
  for (const row of plan.rows) {
    const review = (state.reviews ?? []).find((candidate) => candidate.id === row.id)!;
    assert.equal(row.key, `history:${review.id}`);
    assert.equal(row.wordId, review.wordId);
    assert.equal(row.at, review.at);
    assert.equal(row.rating, review.rating);
    assert.equal(row.correct, review.correct);
    assert.equal(row.source, review.source);
    assert.equal(row.exercise, 'unknown', 'a review row never recorded the exercise');
    assert.equal(row.backfilled, true);
  }
  assert.deepEqual(
    plan.rows.map((row) => row.seq),
    [1, 2, 3, 4, 5],
    'sequence numbers start at the head of an empty ledger'
  );

  const audit = auditEventLedger(plan.state);
  assert.equal(audit.history, 7);
  assert.equal(audit.historyIsPrefix, true);
  assert.equal(audit.aligned, true, audit.notes.join(' '));
});

test('planning is idempotent: the same rows are never copied twice', async () => {
  const { state } = await load('F1');
  const once = planLedgerBackfill(state);
  const again = planLedgerBackfill(once.state);
  assert.equal(once.rows.length, 12);
  assert.equal(again.rows.length, 0);
  assert.equal(again.complete, true);
});

// ---- Replay ------------------------------------------------------------------

test('replay reports replayed, unreplayed and failed words with reasons', async () => {
  const boot = await engine();
  const memory = {
    [ALL_WORDS[0].id]: recordOf({
      wordId: ALL_WORDS[0].id,
      state: 'Review',
      stability: 9,
      difficulty: 5,
      reps: 1,
      due: NOW.toISOString(),
      lastReview: NOW.toISOString(),
      introducedAt: NOW.toISOString(),
    }),
    [ALL_WORDS[1].id]: recordOf({
      wordId: ALL_WORDS[1].id,
      state: 'Review',
      stability: 9,
      difficulty: 5,
      reps: 1,
      due: NOW.toISOString(),
      lastReview: NOW.toISOString(),
      introducedAt: NOW.toISOString(),
    }),
  };
  const state: AppState = {
    ...emptyState(NOW),
    memory,
    reviews: [
      { id: 'r1', wordId: ALL_WORDS[0].id, at: '2026-01-01T08:00:00.000Z', rating: 3, correct: true, source: 'review' },
      { id: 'r2', wordId: ALL_WORDS[0].id, at: '2026-01-03T08:00:00.000Z', rating: 4, correct: true, source: 'review' },
    ],
  };

  const result = replayWords({
    state,
    events: reviewsAsEvents(state),
    reschedule: (history) => boot.reschedule({ history }),
  });

  assert.equal(result.report.words, 2);
  assert.equal(result.report.replayed, 1);
  assert.equal(result.report.unreplayed, 1);
  assert.equal(result.report.failed, 0);
  assert.equal(result.report.events, 2);
  assert.equal(result.report.reasons['no-history'], 1);
  assert.match(result.report.digest, /^[0-9a-f]{8}$/);
});

test('the replay digest is stable across runs and across engine boots', async () => {
  const { state } = await load('F2');
  const first = await engine();
  const runA = replayWords({
    state,
    events: reviewsAsEvents(state),
    reschedule: (history) => first.reschedule({ history }),
  });

  resetEngineBoot();
  const second = await engine();
  assert.notEqual(second, first, 'a second boot is a second scheduler');
  const runB = replayWords({
    state,
    events: reviewsAsEvents(state),
    reschedule: (history) => second.reschedule({ history }),
  });

  assert.equal(runA.report.digest, runB.report.digest, 'same evidence, same state');

  // A changed history must change the digest, or the digest proves nothing.
  const changed: AppState = {
    ...state,
    reviews: (state.reviews ?? []).map((review, index) =>
      index === (state.reviews ?? []).length - 1 ? { ...review, rating: 1 as const } : review
    ),
  };
  const runC = replayWords({
    state: changed,
    events: reviewsAsEvents(changed),
    reschedule: (history) => second.reschedule({ history }),
  });
  assert.notEqual(runC.report.digest, runA.report.digest);
});

test('a full history replays in measured time at the worst case', async (t) => {
  const { state } = await load('F4');
  const boot = await engine();
  const result = replayWords({
    state,
    events: reviewsAsEvents(state),
    reschedule: (history) => boot.reschedule({ history }),
  });

  t.diagnostic(
    `F4 replay: ${result.report.words} words, ${result.report.events} events, ` +
      `${result.report.replayed} replayed, ${result.report.unreplayed} unreplayed, ` +
      `${result.report.failed} failed, ${result.report.ms} ms, digest ${result.report.digest}`
  );
  assert.equal(result.report.events, 18_250);
  assert.equal(result.report.replayed + result.report.unreplayed + result.report.failed, result.report.words);
  assert.ok(result.report.ms < 10_000, 'replay is a tooling cost, not an interaction cost');
});

// ---- Backfill ----------------------------------------------------------------

test('a complete backfill covers F1, verifies by replay, and leaves the review rows alone', async () => {
  const { storage, state } = await load('F1');
  const boot = await engine();
  const reviewsBefore = JSON.stringify((state.reviews ?? []));

  const outcome = expectBackfilled(await backfillLedger({ storage, engine: boot }));
  assert.equal(outcome.rowsWritten, 12);
  assert.equal(outcome.coverage.historyRemaining, 0);
  assert.equal(outcome.coverage.backfilled, 12);
  assert.ok(outcome.replay?.verified, 'the ledger replays like the review rows');

  const root = JSON.parse(storage.map.get(V4_ROOT_KEY)!) as never;
  const after = await hydrateLearningState(root, storage);
  assert.equal(JSON.stringify((after.reviews ?? [])), reviewsBefore, 'no review row changed');
  assert.equal(after.ledger?.length, 12);
  assert.equal(after.ledger?.every((row) => row.backfilled === true), true);
  const audit = auditEventLedger(after);
  assert.equal(audit.aligned, true, audit.notes.join(' '));
  assert.equal(audit.history, 0);
  assert.equal(audit.matched, (after.reviews ?? []).length);
  assert.equal(audit.backfilled, 12);
  assert.ok(readAppState(after), 'the backfilled state still validates');
});

test('a second run is already-complete and writes nothing', async () => {
  const { storage } = await load('F1');
  const boot = await engine();
  expectBackfilled(await backfillLedger({ storage, engine: boot }));
  const settled = storage.digest();

  const again = await backfillLedger({ storage, engine: boot });
  assert.equal(again.status, 'already-complete');
  assert.equal(storage.digest(), settled, 'no key was touched');
});

test('F4 is refused under the 5 MiB floor before anything is written', async (t) => {
  const { storage } = await load('F4');
  const before = storage.digest();

  const outcome = await backfillLedger({ storage });
  assert.equal(outcome.status, 'insufficient-capacity');
  if (outcome.status !== 'insufficient-capacity') return;

  t.diagnostic(
    `F4 backfill at the 5 MiB floor: needs ${outcome.requiredBytes} B, has ${outcome.freeBytes} B ` +
      `(${outcome.rows} rows, ${outcome.historyRemaining} uncovered)`
  );
  assert.equal(outcome.historyRemaining, 18_250);
  assert.equal(outcome.budgetBytes, BACKFILL_BUDGET_BYTES);
  assert.ok(outcome.requiredBytes > outcome.freeBytes);
  assert.equal(storage.digest(), before, 'a refusal is not a partial write');
});

test('F4 backfills when the budget allows, and the copy is replay-identical', async (t) => {
  const { storage, state } = await load('F4');
  const boot = await engine();
  const reviewsBefore = JSON.stringify((state.reviews ?? []));

  const outcome = expectBackfilled(
    await backfillLedger({ storage, engine: boot, budgetBytes: 64 * 1024 * 1024 })
  );
  t.diagnostic(
    `F4 backfill: ${outcome.rowsWritten} rows, ${outcome.mode}, ${outcome.chunkWrites} chunk writes, ` +
      `${outcome.chunkBytes} B chunk data, root ${outcome.rootBytes} B, store +${outcome.bytes} B, ` +
      `${outcome.ms} ms, ${Math.round(outcome.chunkBytes / outcome.rowsWritten)} B per row`
  );

  assert.equal(outcome.rowsWritten, 18_250);
  assert.equal(outcome.coverage.historyRemaining, 0);
  assert.ok(outcome.replay?.verified);
  assert.equal(
    (outcome.replay?.reviews ?? []).digest,
    outcome.replay?.ledger.digest,
    'the ledger replays exactly like the review rows'
  );
  assert.equal((outcome.replay?.reviews ?? []).events, 18_250);

  const root = JSON.parse(storage.map.get(V4_ROOT_KEY)!) as never;
  const after = await hydrateLearningState(root, storage);
  assert.equal(JSON.stringify((after.reviews ?? [])), reviewsBefore, 'no review row changed');
  assert.equal(auditEventLedger(after).aligned, true);
  assert.equal(auditEventLedger(after).history, 0);
});

test('an aborted run leaves the store byte-identical', async () => {
  const { storage } = await load('F1');
  const before = storage.digest();
  const controller = new AbortController();
  controller.abort();

  const outcome = await backfillLedger({ storage, signal: controller.signal });
  assert.equal(outcome.status, 'aborted');
  assert.equal(storage.digest(), before);
});

test('a quota failure mid-write restores the store byte for byte', async () => {
  const { storage, state } = await load('F2');
  const before = storage.digest();

  let writes = 0;
  storage.failOn = () => {
    writes += 1;
    return writes > 3;
  };
  const outcome = await backfillLedger({ storage, budgetBytes: 64 * 1024 * 1024 });
  storage.failOn = null;

  assert.equal(outcome.status, 'failed');
  assert.equal(storage.digest(), before, 'no orphan chunk and no half-written root');
  const root = JSON.parse(storage.map.get(V4_ROOT_KEY)!) as never;
  const after = await hydrateLearningState(root, storage);
  assert.equal(auditEventLedger(after).history, (state.reviews ?? []).length, 'coverage did not advance');
});

test('a bounded run is resumable and keeps the prefix invariant', async () => {
  const { storage } = await load('F2');

  const first = expectBackfilled(
    await backfillLedger({ storage, limit: 500, budgetBytes: 64 * 1024 * 1024 })
  );
  assert.equal(first.rowsWritten, 500);
  assert.equal(first.coverage.historyRemaining, 1_900);
  assert.equal(first.coverage.backfilled, 500);

  const root = JSON.parse(storage.map.get(V4_ROOT_KEY)!) as never;
  const mid = await hydrateLearningState(root, storage);
  const midAudit = auditEventLedger(mid);
  assert.equal(midAudit.history, 1_900);
  assert.equal(midAudit.historyIsPrefix, true, 'the uncovered rows are all older');
  assert.equal(midAudit.aligned, true);

  const second = expectBackfilled(
    await backfillLedger({ storage, limit: 500, budgetBytes: 64 * 1024 * 1024 })
  );
  assert.equal(second.rowsWritten, 500);
  assert.equal(second.coverage.historyRemaining, 1_400);
  assert.equal(second.coverage.rows, 1_000, 'the ledger kept what the first run wrote');

  const third = expectBackfilled(await backfillLedger({ storage, budgetBytes: 64 * 1024 * 1024 }));
  assert.equal(third.rowsWritten, 1_400, 'the last run finishes the rest');
  assert.equal(third.coverage.historyRemaining, 0);
});

test('a ledger that is not a clean prefix is refused, not extended', async () => {
  const { storage, state } = await load('F1');
  // Cover only the oldest review row: the rows after it are unledgered, so the
  // ledger no longer covers a suffix and copying more would preserve a gap.
  const gapped: LedgerEvent = {
    seq: 1,
    id: (state.reviews ?? [])[0].id,
    key: `history:${(state.reviews ?? [])[0].id}`,
    wordId: (state.reviews ?? [])[0].wordId,
    at: (state.reviews ?? [])[0].at,
    kind: 'answer',
    source: (state.reviews ?? [])[0].source,
    rating: (state.reviews ?? [])[0].rating,
    correct: (state.reviews ?? [])[0].correct,
    exercise: 'unknown',
    backfilled: true,
  };
  const root = JSON.parse(storage.map.get(V4_ROOT_KEY)!) as never;
  const saved = await saveLearningStateToStorage(
    { ...state, ledger: [gapped], ledgerHead: 1 },
    storage,
    rootToken(root)
  );
  assert.equal(saved.ok, true, saved.ok ? '' : saved.error.message);
  const before = storage.digest();

  const outcome = await backfillLedger({ storage });
  assert.equal(outcome.status, 'unverifiable');
  assert.match(
    outcome.status === 'unverifiable' ? outcome.reason : '',
    /unledgered review row follows a covered one|not a clean|left as it is/
  );
  assert.equal(storage.digest(), before, 'nothing was written');
});

test('backfill evidence survives the schema and a reload', async () => {
  const { storage } = await load('F2');
  expectBackfilled(await backfillLedger({ storage, budgetBytes: 64 * 1024 * 1024 }));

  const root = JSON.parse(storage.map.get(V4_ROOT_KEY)!) as never;
  const reloaded = await hydrateLearningState(root, storage);
  assert.ok(readAppState(reloaded));
  assert.equal(reloaded.ledger?.length, (reloaded.reviews ?? []).length);
  assert.equal(
    reloaded.ledger?.every((row) => typeof row.key === 'string' && row.key.startsWith('history:')),
    true
  );

  // Replaying the reloaded ledger reproduces the review-row digest.
  const boot = await engine();
  const fromReviews = replayWords({
    state: reloaded,
    events: reviewsAsEvents(reloaded),
    reschedule: (history) => boot.reschedule({ history }),
  });
  const fromLedger = replayWords({
    state: reloaded,
    events: ledgerAsEvents(reloaded),
    reschedule: (history) => boot.reschedule({ history }),
  });
  assert.equal(fromLedger.report.digest, fromReviews.report.digest);
  assert.equal(fromLedger.report.events, fromReviews.report.events);
});

/** Kept so a future event shape change fails here rather than silently. */
const _eventShapeCheck: ReplayEvent = { id: 'x', wordId: 'en-a1-0001', at: NOW.toISOString(), rating: 3 };
void _eventShapeCheck;
