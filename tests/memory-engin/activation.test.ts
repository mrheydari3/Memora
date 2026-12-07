/**
 * Phase 5 — live scheduling on FSRS-7, its switch, its way back, and the cost.
 *
 * The questions:
 *
 *   - does an unactivated store schedule exactly as it did (FSRS-6), and an
 *     activated one through the adapter?
 *   - does activation move a due date, a counter or a review row? (it must not)
 *   - what does an answer on the new model actually do to a real store — F4's
 *     6,080 words, 18,250 reviews — and how far do its next intervals move?
 *   - is the way back exact, and what does it cost?
 *   - does a missing engine refuse, instead of quietly scheduling with FSRS-6?
 */

import assert from 'node:assert/strict';
import test from 'node:test';
import { bootEngine, resetEngineBoot } from '../../services/memory-engin/bootstrap';
import {
  hasEngine7State,
  installSchedulingEngine,
  isActivated,
  previewsFor,
  retrievabilityFor,
  scheduleAnswer,
  schedulingModeFor,
} from '../../services/memory-engin/live';
import { ensureSchedulingEngine } from '../../services/memory-engin/install';
import { replayWords, reviewsAsEvents } from '../../services/memory-engin/replay';
import {
  activateStoredEngine,
  deactivateStoredEngine,
} from '../../services/storage/engineActivation';
import { hydrateLearningState, saveLearningStateToStorage, rootToken } from '../../services/storage/persistence';
import type { LearningStorage } from '../../services/storage/persistence';
import { V4_ROOT_KEY } from '../../services/storage/migrate';
import { V4_SNAPSHOT_KEY } from '../../services/storage/recovery';
import { auditEventLedger } from '../../services/engines/ledger';
import { intervalPreviews as legacyPreviews } from '../../services/engines/memory';
import { attemptRating, attemptUndo } from '../../services/engines/session';
import { ALL_WORDS } from '../../services/engines/curriculum';
import type { ActiveSession, AppState } from '../../services/engines/types';
import { buildFixture, type FixtureId } from './fixtures';

const NOW = new Date('2026-12-06T12:00:00.000Z');
const BIG = 64 * 1024 * 1024;

class MemoryStorage implements LearningStorage {
  readonly map = new Map<string, string>();
  async getItem(key: string): Promise<string | null> {
    return this.map.get(key) ?? null;
  }
  async setItem(key: string, value: string): Promise<void> {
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
  bytes(): number {
    let total = 0;
    for (const [key, value] of this.map) total += key.length + value.length;
    return total;
  }
}

async function load(id: FixtureId): Promise<{ storage: MemoryStorage; state: AppState }> {
  const spec = await buildFixture(id, NOW);
  const storage = new MemoryStorage();
  for (const [key, value] of Object.entries(spec.entries)) storage.map.set(key, value);
  const root = JSON.parse(spec.entries[V4_ROOT_KEY]) as never;
  return { storage, state: await hydrateLearningState(root, storage) };
}

async function engine() {
  const boot = await bootEngine();
  assert.equal(boot.ok, true);
  if (!boot.ok) throw new Error('engine did not boot');
  return boot.engine;
}

async function hydrate(storage: MemoryStorage): Promise<AppState> {
  return hydrateLearningState(JSON.parse(storage.map.get(V4_ROOT_KEY)!) as never, storage);
}

function reviewSession(wordId: string): ActiveSession {
  // Two cards, so the first rating leaves the session open and its undo entry
  // reachable: a one-card session finishes and clears itself.
  return {
    id: 'phase5-review',
    kind: 'review',
    label: 'Review',
    steps: [
      { kind: 'rate', wordId },
      { kind: 'rate', wordId },
    ],
    index: 0,
    answers: [],
    total: 2,
    startedAt: NOW.toISOString(),
    revealed: true,
    feedback: null,
    done: 0,
    finished: false,
    undo: [],
  };
}

/** A word with model state (any non-New state) in a loaded store. */
function reviewWord(state: AppState): string {
  const found = Object.entries(state.memory).find(([, record]) => record.state !== 'New');
  assert.ok(found, 'the fixture has a studied word');
  return found[0];
}

function percentile(values: number[], p: number): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.floor((sorted.length - 1) * p))];
}

// ---- The switch ---------------------------------------------------------------

test('an unactivated store schedules exactly as before, on FSRS-6', async () => {
  installSchedulingEngine(null);
  const { state } = await load('F1');
  const wordId = reviewWord(state);
  const before = state.memory[wordId];

  assert.equal(isActivated(state), false);
  assert.equal(schedulingModeFor(state, before), 'fsrs-6');

  const after = scheduleAnswer({ state, wordId, memory: before, rating: 3, now: NOW });
  assert.equal(after.ok, true);
  if (!after.ok) return;
  assert.equal(after.mode, 'fsrs-6');
  assert.equal(after.memory.model, undefined, 'FSRS-6 records carry no model stamp');
  assert.equal(after.memory.stabilityFast, undefined);
  assert.equal(after.memory.reps, before.reps + 1);
});

test('activation switches scheduling to FSRS-7 and stamps each answer', async () => {
  const { storage } = await load('F1');
  const boot = await engine();
  const outcome = await activateStoredEngine({ storage, engine: boot, budgetBytes: BIG, now: NOW });
  assert.equal(outcome.status, 'activated', JSON.stringify(outcome).slice(0, 300));

  const installed = await ensureSchedulingEngine(await hydrate(storage));
  assert.equal(installed.ok, true);

  const state = await hydrate(storage);
  const wordId = reviewWord(state);
  const before = state.memory[wordId];
  assert.equal(isActivated(state), true);
  assert.equal(schedulingModeFor(state, before), 'fsrs-7');

  const after = scheduleAnswer({ state, wordId, memory: before, rating: 3, now: NOW });
  assert.equal(after.ok, true);
  if (!after.ok) return;
  assert.equal(after.mode, 'fsrs-7');
  assert.equal(after.memory.model?.model, 'FSRS-7');
  assert.equal(typeof after.memory.stabilityFast, 'number');
  assert.ok(Number.isFinite(after.memory.stabilityFast as number));
  assert.equal(after.memory.reps, before.reps + 1);
  assert.equal(after.memory.exposures, before.exposures + 1);
  assert.notEqual(after.memory.due, before.due);
  assert.ok(hasEngine7State(after.memory));
});

test('an activated store with no engine refuses instead of using FSRS-6', async () => {
  const { storage } = await load('F1');
  const boot = await engine();
  await activateStoredEngine({ storage, engine: boot, budgetBytes: BIG, now: NOW });
  const state = await hydrate(storage);
  const wordId = reviewWord(state);

  installSchedulingEngine(null);
  const refused = scheduleAnswer({ state, wordId, memory: state.memory[wordId], rating: 3, now: NOW });
  assert.equal(refused.ok, false);
  if (refused.ok) return;
  assert.equal(refused.reason, 'engine-unavailable');

  assert.deepEqual(
    previewsFor({ state, wordId, memory: state.memory[wordId], now: NOW }).map((item) => item.label),
    ['—', '—', '—', '—'],
    'no interval is promised when nothing can schedule'
  );
  assert.equal(retrievabilityFor({ state, wordId, memory: state.memory[wordId], now: NOW }), null);

  // The review path refuses the rating outright: no row, no moved due date.
  const result = attemptRating({ ...state, session: reviewSession(wordId) }, 3, NOW);
  assert.equal(result.ok, false);
  if (result.ok) return;
  assert.equal(result.reason, 'engine-unavailable');
  assert.equal(result.state.memory[wordId].due, state.memory[wordId].due);

  installSchedulingEngine(boot);
});

test('a first Easy answer keeps FSRS-7’s published interval, with no clamp', async () => {
  const { storage } = await load('F1');
  const boot = await engine();
  await activateStoredEngine({ storage, engine: boot, budgetBytes: BIG, now: NOW });
  installSchedulingEngine(boot);
  const state = await hydrate(storage);

  const fresh = ALL_WORDS.find((word) => !state.memory[word.id]);
  assert.ok(fresh, 'a word with no record is available');
  const after = scheduleAnswer({ state, wordId: fresh.id, memory: undefined, rating: 4, now: NOW });
  assert.equal(after.ok, true);
  if (!after.ok) return;

  const days = (Date.parse(after.memory.due) - NOW.getTime()) / 86_400_000;
  assert.ok(
    days > 45 && days < 65,
    `a first Easy keeps the published interval (~54 days, fuzzed to ~57), got ${days.toFixed(2)}`
  );
  assert.equal(after.memory.state, 'Review');
  // And the four buttons promise the same neighbourhood, in the same label
  // format. They are not byte-identical: fuzz is on, so each draw differs by up
  // to 5%, exactly as the FSRS-6 previews already did.
  const previews = previewsFor({ state, wordId: fresh.id, memory: undefined, now: NOW });
  assert.equal(previews.length, 4);
  const previewDays = (Date.parse(previews[3].due) - NOW.getTime()) / 86_400_000;
  assert.ok(Math.abs(previewDays - days) <= days * 0.1, `preview ${previewDays.toFixed(2)} vs answer ${days.toFixed(2)}`);
  assert.equal(previews[0].rating, 1);
  assert.equal(previews[3].rating, 4);
});

// ---- Real store: activation and the cost -------------------------------------

test('F4 is refused on a full web store, before anything is written', async (t) => {
  const { storage } = await load('F4');
  const boot = await engine();
  const before = storage.digest();

  const outcome = await activateStoredEngine({ storage, engine: boot, now: NOW });
  assert.equal(outcome.status, 'insufficient-capacity');
  if (outcome.status !== 'insufficient-capacity') return;
  t.diagnostic(
    `F4 activation at the 5 MiB floor: needs ${outcome.requiredBytes} B, has ${outcome.freeBytes} B`
  );
  assert.ok(outcome.requiredBytes > outcome.freeBytes);
  assert.equal(storage.digest(), before, 'a refusal is not a half-activation');
});

test('F4 activates with room: due dates, counters and review rows all hold', async (t) => {
  const { storage } = await load('F4');
  const boot = await engine();
  const before = await hydrate(storage);
  const reviewsBefore = JSON.stringify(before.reviews);
  const bytesBefore = storage.bytes();

  const outcome = await activateStoredEngine({
    storage,
    engine: boot,
    budgetBytes: BIG,
    now: NOW,
  });
  assert.equal(outcome.status, 'activated', JSON.stringify(outcome).slice(0, 400));
  if (outcome.status !== 'activated') return;
  t.diagnostic(
    `F4 activation: ${outcome.diagnostics.eligible} eligible, ${outcome.diagnostics.migrated} replayed, ` +
      `${outcome.movedDueDates} due dates moved, ${outcome.wordsWithEngineState} words with FSRS-7 state, ` +
      `${outcome.legacyWords} legacy, +${outcome.bytes} B store (${bytesBefore} → ${storage.bytes()}), ` +
      `root ${outcome.rootBytes} B, ${outcome.ms} ms`
  );

  assert.equal(outcome.movedDueDates, 0, 'activation preserves every due date');
  assert.equal(outcome.wordsWithEngineState, 6_080);
  assert.equal(outcome.legacyWords, 0);
  assert.equal(outcome.diagnostics.migrated, 6_080);
  assert.equal(outcome.diagnostics.legacy, 0);
  assert.equal(outcome.diagnostics.failed, 0);

  const after = await hydrate(storage);
  assert.equal(JSON.stringify(after.reviews), reviewsBefore, 'no review row changed');
  assert.equal(after.engine?.id, 'FSRS-7');
  for (const [wordId, record] of Object.entries(after.memory)) {
    assert.equal(record.due, before.memory[wordId].due, `due date for ${wordId}`);
    assert.equal(record.reps, before.memory[wordId].reps);
    assert.equal(record.exposures, before.memory[wordId].exposures);
    assert.equal(record.correct, before.memory[wordId].correct);
    assert.equal(typeof record.stabilityFast, 'number');
  }

  // History is untouched, so replaying it gives the same state as before.
  resetEngineBoot();
  const second = await engine();
  const digestBefore = replayWords({
    state: before,
    events: reviewsAsEvents(before),
    reschedule: (history) => second.reschedule({ history }),
  }).report.digest;
  const digestAfter = replayWords({
    state: after,
    events: reviewsAsEvents(after),
    reschedule: (history) => boot.reschedule({ history }),
  }).report.digest;
  assert.equal(digestAfter, digestBefore, 'activation does not change the evidence');

  const saved = await saveLearningStateToStorage(after, storage, rootToken(JSON.parse(storage.map.get(V4_ROOT_KEY)!) as never));
  assert.equal(saved.ok, true);
});

test('activation is idempotent', async () => {
  const { storage } = await load('F1');
  const boot = await engine();
  await activateStoredEngine({ storage, engine: boot, budgetBytes: BIG, now: NOW });
  const settled = storage.digest();
  const again = await activateStoredEngine({ storage, engine: boot, budgetBytes: BIG, now: NOW });
  assert.equal(again.status, 'already-active');
  assert.equal(storage.digest(), settled, 'a second activation writes nothing');
});

// ---- What a learner feels: the intervals move --------------------------------

function stateCounts(state: AppState): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const record of Object.values(state.memory)) {
    counts[record.state] = (counts[record.state] ?? 0) + 1;
  }
  return counts;
}

async function measureMovement(
  t: { diagnostic: (message: string) => void },
  id: FixtureId,
  label: string
): Promise<void> {
  const { storage } = await load(id);
  const boot = await engine();
  const before = await hydrate(storage);
  const activated = await activateStoredEngine({ storage, engine: boot, budgetBytes: BIG, now: NOW });
  assert.equal(activated.status, 'activated');
  installSchedulingEngine(boot);
  const after = await hydrate(storage);

  const stabilities = new Set(Object.values(after.memory).map((record) => record.stabilityFast));
  t.diagnostic(
    `${label}: ${Object.keys(before.memory).length} words · states ${JSON.stringify(stateCounts(before))} → ` +
      `${JSON.stringify(stateCounts(after))} · ${stabilities.size} distinct FSRS-7 fast stabilities`
  );

  const started = Date.now();
  const words = Object.keys(before.memory);
  const buckets: Record<number, { moved1: number; moved7: number; moved30: number; sooner: number; later: number }> = {
    1: { moved1: 0, moved7: 0, moved30: 0, sooner: 0, later: 0 },
    2: { moved1: 0, moved7: 0, moved30: 0, sooner: 0, later: 0 },
    3: { moved1: 0, moved7: 0, moved30: 0, sooner: 0, later: 0 },
    4: { moved1: 0, moved7: 0, moved30: 0, sooner: 0, later: 0 },
  };
  const deltas: Record<number, number[]> = { 1: [], 2: [], 3: [], 4: [] };

  for (const wordId of words) {
    const oldPreviews = legacyPreviews(before.memory[wordId], NOW);
    const newPreviews = previewsFor({ state: after, wordId, memory: after.memory[wordId], now: NOW });
    for (const rating of [1, 2, 3, 4] as const) {
      const oldDue = Date.parse(oldPreviews[rating - 1].due);
      const newDue = Date.parse(newPreviews[rating - 1].due);
      if (!Number.isFinite(oldDue) || !Number.isFinite(newDue)) continue;
      const delta = (newDue - oldDue) / 86_400_000;
      deltas[rating].push(delta);
      const bucket = buckets[rating];
      if (Math.abs(delta) >= 1) bucket.moved1 += 1;
      if (Math.abs(delta) >= 7) bucket.moved7 += 1;
      if (Math.abs(delta) >= 30) bucket.moved30 += 1;
      if (delta < 0) bucket.sooner += 1;
      if (delta > 0) bucket.later += 1;
    }
  }

  for (const rating of [1, 2, 3, 4] as const) {
    const list = deltas[rating];
    t.diagnostic(
      `rating ${rating}: ${list.length} words · moved ≥1d ${buckets[rating].moved1}, ≥7d ${buckets[rating].moved7}, ` +
        `≥30d ${buckets[rating].moved30} · sooner ${buckets[rating].sooner}, later ${buckets[rating].later} · ` +
        `median ${percentile(list, 0.5).toFixed(2)}d, p90 ${percentile(list, 0.9).toFixed(2)}d, ` +
        `min ${Math.min(...list).toFixed(2)}d, max ${Math.max(...list).toFixed(2)}d`
    );
  }
  t.diagnostic(`interval comparison: ${words.length} words × 4 ratings in ${Date.now() - started} ms`);

  for (const rating of [1, 2, 3, 4] as const) assert.equal(deltas[rating].length, words.length);
}

test('F4 next intervals: measured before and after activation, per rating', async (t) => {
  await measureMovement(t, 'F4', 'F4');
});

test('F2 next intervals: the same measurement on a store with realistic spacing', async (t) => {
  await measureMovement(t, 'F2', 'F2');
});

// ---- First answers on a real store, and the way back -------------------------

test('a real review answer on an activated store: new model, ledger aligned, undo exact', async () => {
  const { storage } = await load('F1');
  const boot = await engine();
  await activateStoredEngine({ storage, engine: boot, budgetBytes: BIG, now: NOW });
  installSchedulingEngine(boot);
  const state = await hydrate(storage);
  const wordId = reviewWord(state);
  const before = state.memory[wordId];

  const previews = previewsFor({ state, wordId, memory: before, now: NOW });
  const result = attemptRating({ ...state, session: reviewSession(wordId) }, 4, NOW);
  assert.equal(result.ok, true, result.ok ? '' : result.reason);
  if (!result.ok) return;

  const after = result.state.memory[wordId];
  assert.equal(after.model?.model, 'FSRS-7');
  assert.equal(after.stabilityFast !== undefined, true);
  // Fuzz is on, so the answer lands within 10% of the button, not on it.
  const promised = Date.parse(previews[3].due);
  const got = Date.parse(after.due);
  const span = Math.max(1, Math.abs(promised - NOW.getTime()));
  assert.ok(
    Math.abs(got - promised) <= span * 0.1,
    `the answer gives the interval the button promised (${previews[3].due} vs ${after.due})`
  );
  assert.equal(after.exposures, before.exposures + 1);
  assert.equal(after.correct, before.correct + 1);

  const audit = auditEventLedger(result.state);
  assert.equal(audit.aligned, true, audit.notes.join(' '));
  assert.equal(result.state.ledger?.length, (state.ledger?.length ?? 0) + 1);

  const undone = attemptUndo(result.state, NOW);
  assert.equal(undone.ok, true);
  if (!undone.ok) return;
  assert.equal(undone.state.memory[wordId].due, before.due, 'undo restores the exact due date');
  assert.equal(undone.state.memory[wordId].stabilityFast, before.stabilityFast);
  assert.equal(auditEventLedger(undone.state).aligned, true);
});

test('deactivation restores the pre-activation store exactly and counts what it costs', async () => {
  const { storage } = await load('F1');
  const boot = await engine();
  const pristine = storage.digest();
  const pristineState = await hydrate(storage);
  const pristineKeys = [...storage.map.keys()].sort();

  await activateStoredEngine({ storage, engine: boot, budgetBytes: BIG, now: NOW });
  installSchedulingEngine(boot);

  // Two graded answers after activation, the kind a restore would discard.
  let state = await hydrate(storage);
  const wordId = reviewWord(state);
  const first = attemptRating({ ...state, session: reviewSession(wordId) }, 3, NOW);
  assert.equal(first.ok, true);
  state = first.ok ? first.state : state;
  const saved = await saveLearningStateToStorage(state, storage, rootToken(JSON.parse(storage.map.get(V4_ROOT_KEY)!) as never));
  assert.equal(saved.ok, true);

  const outcome = await deactivateStoredEngine({ storage, now: NOW });
  assert.equal(outcome.status, 'deactivated', JSON.stringify(outcome));
  if (outcome.status !== 'deactivated') return;
  assert.equal(outcome.discardedAnswers, 1, 'the report names what the restore gives up');

  // The way back is state-exact and key-set-exact: no orphan chunk, no extra
  // key, every record and every review row back where it was. The root's
  // revision advances because a restore is a new commit, so whole-store bytes
  // differ by that envelope and by nothing else.
  assert.deepEqual([...storage.map.keys()].sort(), pristineKeys, 'no key was added or left behind');
  installSchedulingEngine(null);
  const restored = await hydrate(storage);
  assert.equal(restored.engine, undefined);
  assert.equal(isActivated(restored), false);
  assert.equal(schedulingModeFor(restored, restored.memory[wordId]), 'fsrs-6');
  assert.deepEqual(restored.memory, pristineState.memory, 'every record is back');
  assert.deepEqual(restored.reviews, pristineState.reviews, 'every review row is back');
  assert.deepEqual(restored.prefs, pristineState.prefs);
  assert.equal(restored.ledger, undefined, 'the pre-activation store had no ledger');
  assert.notEqual(storage.digest(), pristine, 'the restored root is a new commit, not the old bytes');
});

test('deactivation refuses when the pre-activation snapshot is gone', async () => {
  const { storage } = await load('F1');
  const boot = await engine();
  await activateStoredEngine({ storage, engine: boot, budgetBytes: BIG, now: NOW });
  storage.map.delete(V4_SNAPSHOT_KEY);
  const settled = storage.digest();

  const outcome = await deactivateStoredEngine({ storage, now: NOW });
  assert.equal(outcome.status, 'no-snapshot');
  assert.equal(storage.digest(), settled, 'no snapshot means no change');
});

test('an unactivated store never pays for the engine it does not use', async () => {
  installSchedulingEngine(null);
  resetEngineBoot();
  const { state } = await load('F1');
  const installed = await ensureSchedulingEngine(state);
  assert.equal(installed.ok, true);
  assert.equal(installed.active, false);
  assert.equal(isActivated(state), false);
});
