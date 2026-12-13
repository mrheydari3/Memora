/**
 * Phase 9 — one definition of "mastered", read from evidence.
 *
 * The questions:
 *
 *   - does a store with no ledger (his phone's shape) keep exactly the numbers
 *     and the meaning it had?
 *   - does a store with a ledger decide mastery from what was actually answered,
 *     including a word whose stored record disagrees in either direction?
 *   - is thin evidence a refusal, not a fallback?
 *   - does the rest of the app read the same verdict: the filters, the row
 *     labels, the level tallies and the overview?
 */

import assert from 'node:assert/strict';
import test from 'node:test';
import { bootEngine } from '../../services/memory/model/bootstrap';
import {
  MASTERY_LAST_GAP_DAYS,
  MASTERY_MIN_SUCCESSES,
  clearProjections,
  masteryOf,
  masterySignals,
} from '../../services/memory/model/projections';
import { backfillLedger } from '../../services/storage/ledgerBackfill';
import { hydrateLearningState } from '../../services/storage/persistence';
import type { LearningStorage } from '../../services/storage/persistence';
import { V4_ROOT_KEY } from '../../services/storage/migrate';
import { recordMastery } from '../../services/memory/model/record';
import { overview } from '../../services/engines/stats';
import { buildFixture, emptyState, recordOf, type FixtureId } from './fixtures';
import type { EngineRecord } from '../../services/memory/model/types';
import type { StoredV4Record } from '../../services/memory/model/legacyStore';
import type { AppState, LedgerEvent } from '../../services/engines/types';

const NOW = new Date('2026-12-06T12:00:00.000Z');
const BIG = 64 * 1024 * 1024;
const DAY = 86_400_000;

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
}

async function load(id: FixtureId): Promise<{ storage: MemoryStorage; state: AppState }> {
  const spec = await buildFixture(id, NOW);
  const storage = new MemoryStorage();
  for (const [key, value] of Object.entries(spec.entries)) storage.map.set(key, value);
  const root = JSON.parse(spec.entries[V4_ROOT_KEY]) as never;
  return { storage, state: await hydrateLearningState(root, storage) };
}

let seq = 0;
function answer(wordId: string, daysAgo: number, rating: 1 | 3 = 3): LedgerEvent {
  seq += 1;
  return {
    seq,
    id: `mastery-${seq}`,
    key: `mastery:${seq}`,
    wordId,
    at: new Date(NOW.getTime() - daysAgo * DAY).toISOString(),
    kind: 'answer',
    source: 'review',
    rating,
    correct: rating >= 3,
    exercise: 'rate',
  };
}

function stateWith(rows: LedgerEvent[], memory: AppState['memory']): AppState {
  const base = emptyState(NOW);
  return { ...base, memory, ledger: rows, reviews: [] };
}

const record = (overrides: Partial<StoredV4Record> = {}): EngineRecord =>
  recordOf({
    wordId: 'w',
    due: NOW.toISOString(),
    stability: 30,
    difficulty: 5,
    elapsedDays: 1,
    scheduledDays: 10,
    reps: 4,
    lapses: 0,
    state: 'Review',
    lastReview: NOW.toISOString(),
    learningSteps: 0,
    exposures: 6,
    correct: 5,
    wrong: 0,
    introducedAt: new Date(NOW.getTime() - 100 * DAY).toISOString(),
    lastRating: 3,
    ...overrides,
  });

test('a store with no ledger keeps the numbers and the meaning it had', async (t) => {
  const { state } = await load('F4');
  const ids = Object.keys(state.memory);
  const oldRule = ids.filter((wordId) => recordMastery(state.memory[wordId])).length;

  let mastered = 0;
  const sources = new Set<string>();
  for (const wordId of ids) {
    const verdict = masteryOf(state, wordId);
    sources.add(verdict.source);
    if (verdict.mastered) mastered += 1;
  }

  t.diagnostic(
    `F4 without a ledger: ${mastered} mastered (record rule ${oldRule}), sources ${[...sources].join(',')}`
  );
  assert.equal(mastered, oldRule, 'the same words, by the same rule');
  assert.deepEqual([...sources], ['record'], 'every verdict says it came from the record');
});

test('a ledger-covered store decides mastery from answers, and the counts move where they should', async (t) => {
  const { storage } = await load('F4');
  const boot = await bootEngine();
  assert.equal(boot.ok, true);
  if (!boot.ok) return;
  const backfill = await backfillLedger({ storage, engine: boot.engine, budgetBytes: BIG });
  assert.equal(backfill.status, 'backfilled');
  const { readStoredV4Root } = await import('../../services/storage/persistence');
  const live = await hydrateLearningState((await readStoredV4Root(storage))!, storage);

  const ids = Object.keys(live.memory);
  const oldRule = ids.filter((wordId) => recordMastery(live.memory[wordId])).length;
  let mastered = 0;
  for (const wordId of ids) if (masteryOf(live, wordId).mastered) mastered += 1;

  const verdict = masteryOf(live, ids[0]);
  t.diagnostic(
    `F4 backfilled: ${mastered} mastered from the ledger (record rule ${oldRule}); ` +
      `sample ${verdict.reason} over ${verdict.signals?.successes} successes, ` +
      `last gap ${verdict.signals?.lastGapDays?.toFixed(1)} days`
  );
  assert.equal(live.ledger?.length, 18_250);
  assert.equal(verdict.source, 'ledger');
  assert.equal(
    verdict.mastered,
    true,
    'three recalls spread over years is mastery, whatever the record says'
  );
  // Every word in this fixture has three successful recalls with long gaps, so
  // the evidence says every word. It is a count change the report must state.
  assert.equal(mastered, 5_746);
});

test('one recall per word is not mastery, however the records were seeded', async (t) => {
  const { storage } = await load('F3');
  const boot = await bootEngine();
  assert.equal(boot.ok, true);
  if (!boot.ok) return;
  await backfillLedger({ storage, engine: boot.engine, budgetBytes: BIG });
  const { readStoredV4Root } = await import('../../services/storage/persistence');
  const live = await hydrateLearningState((await readStoredV4Root(storage))!, storage);

  const ids = Object.keys(live.memory);
  const oldRule = ids.filter((wordId) => recordMastery(live.memory[wordId])).length;
  const mastered = ids.filter((wordId) => masteryOf(live, wordId).mastered).length;
  t.diagnostic(
    `F3 (one recall per word): ${mastered} mastered from evidence, ${oldRule} by the stored record`
  );
  assert.equal(mastered, 0, 'a single answer cannot show durable recall');
  assert.equal(masteryOf(live, ids[0]).reason, 'too-few-successes');
});

test('a lapse after the qualifying recall revokes mastery; a stored record cannot overrule it', () => {
  const lapsed = stateWith(
    [answer('w', 60), answer('w', 40), answer('w', 10), answer('w', 1, 1)],
    { w: record() }
  );
  const verdict = masteryOf(lapsed, 'w');
  assert.equal(recordMastery(lapsed.memory.w), true, 'the stored record still says mastered');
  assert.equal(verdict.mastered, false);
  assert.equal(verdict.reason, 'lapsed');
});

test('a long gap is mastery even when the record says Learning', () => {
  const recalled = stateWith([answer('w', 60), answer('w', 35), answer('w', 1)], {
    w: record({ state: 'Learning', stability: 4, reps: 3 }),
  });
  assert.equal(recordMastery(recalled.memory.w), false, 'the record does not meet the old rule');
  const verdict = masteryOf(recalled, 'w');
  assert.equal(verdict.mastered, true);
  assert.equal(verdict.reason, 'recalled-after-long-interval');
  assert.equal(verdict.signals?.lastGapDays, 34);
});

test('thin evidence is a refusal, not a fallback to the record', () => {
  const short = stateWith([answer('w', 20), answer('w', 19), answer('w', 18)], { w: record() });
  assert.equal(masteryOf(short, 'w').reason, 'interval-too-short');

  const few = stateWith([answer('w', 40), answer('w', 1)], { w: record() });
  assert.equal(masteryOf(few, 'w').reason, 'too-few-successes');

  const notStarted = stateWith([], {});
  assert.equal(masteryOf(notStarted, 'absent').reason, 'not-started');
});

test('undo rows void their answer before mastery is decided', () => {
  const rows: LedgerEvent[] = [answer('w', 60), answer('w', 35), answer('w', 1)];
  const voided: LedgerEvent = {
    ...answer('w', 0),
    seq: 999,
    kind: 'undo',
    rating: null,
    correct: null,
    voids: rows[2].seq,
  };
  const base = stateWith([...rows, voided], { w: record() });
  const signals = masterySignals(base).get('w');
  assert.equal(signals?.successes, 2, 'the voided recall no longer counts');
  assert.equal(masteryOf(base, 'w').reason, 'too-few-successes');
});

test('the rest of the app reads the same verdict', async (t) => {
  const { storage } = await load('F4');
  const boot = await bootEngine();
  assert.equal(boot.ok, true);
  if (!boot.ok) return;
  await backfillLedger({ storage, engine: boot.engine, budgetBytes: BIG });
  const { readStoredV4Root } = await import('../../services/storage/persistence');
  const live = await hydrateLearningState((await readStoredV4Root(storage))!, storage);

  const verdicts = Object.keys(live.memory).filter((wordId) => masteryOf(live, wordId).mastered).length;
  const view = overview(live, NOW);
  t.diagnostic(`overview: ${view.mastered} mastered, mastery verdicts ${verdicts}`);
  assert.equal(view.mastered, verdicts, 'the overview counts the same definition');

  clearProjections();
  const again = Object.keys(live.memory).filter((wordId) => masteryOf(live, wordId).mastered).length;
  assert.equal(again, verdicts, 'deleting the index reproduces the same count');
});
