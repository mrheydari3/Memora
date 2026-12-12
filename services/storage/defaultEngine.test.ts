/**
 * Phase 10 — FSRS-7 is the default, not an opt-in.
 *
 * The questions:
 *
 *   - does a stored library come out of launch on FSRS-7, with every word
 *     carrying the state its answers rebuilt?
 *   - is the move idempotent, so a second launch writes nothing?
 *   - does a library that cannot move wholly stay exactly as it was, with a
 *     refusal that names the bytes?
 */

import assert from 'node:assert/strict';
import test from 'node:test';
import { defaultEngineMarker, ensureDefaultEngine } from './engineDefault';
import { activateStoredEngineAllOrNothing, deactivateStoredEngine } from './engineActivation';
import { bootEngine } from '../memory-engin/bootstrap';
import {
  installSchedulingEngine,
  isActivated,
  isNewLibrary,
  scheduleAnswer,
  schedulingModeFor,
} from '../memory-engin/live';
import { initialAppState } from './learning';
import { V4_ROOT_KEY } from './migrate';
import { hydrateLearningState, type LearningStorage } from './persistence';
import { buildFixture, type FixtureId } from '../../tests/memory-engin/fixtures';
import type { AppState } from '../engines/types';

const NOW = new Date('2026-12-06T12:00:00.000Z');

class MemoryStorage implements LearningStorage {
  readonly map = new Map<string, string>();
  writes = 0;
  async getItem(key: string): Promise<string | null> {
    return this.map.get(key) ?? null;
  }
  async setItem(key: string, value: string): Promise<void> {
    this.writes += 1;
    this.map.set(key, value);
  }
  async removeItem(key: string): Promise<void> {
    this.writes += 1;
    this.map.delete(key);
  }
  async getAllKeys(): Promise<string[]> {
    return [...this.map.keys()];
  }
  digest(): string {
    return JSON.stringify([...this.map.entries()].sort(([a], [b]) => a.localeCompare(b)));
  }
}

/**
 * The browser's layout: root and snapshot local, chunks bulk. Production runs
 * exactly this (IndexedDB up), and a library in this layout is what the launch
 * move has to fit into 5 MiB of local storage.
 */
class HybridStorage extends MemoryStorage {
  readonly bulk = 'indexeddb';
}

async function load(id: FixtureId, hybrid = true): Promise<MemoryStorage> {
  const spec = await buildFixture(id, NOW);
  const storage = hybrid ? new HybridStorage() : new MemoryStorage();
  for (const [key, value] of Object.entries(spec.entries)) storage.map.set(key, value);
  return storage;
}

async function hydrate(storage: MemoryStorage): Promise<AppState> {
  return hydrateLearningState(JSON.parse(storage.map.get(V4_ROOT_KEY)!) as never, storage);
}

test('a stored library is on FSRS-7 as soon as launch finishes', async (t) => {
  const storage = await load('F3');
  const phases: string[] = [];
  const outcome = await ensureDefaultEngine({
    storage,
    now: NOW,
    onStatus: (text) => phases.push(text),
  });
  assert.equal(outcome.status, 'activated', JSON.stringify(outcome));
  if (outcome.status !== 'activated') return;
  t.diagnostic(`default-on: ${outcome.words} words, ${outcome.movedDueDates} due dates moved, ${outcome.ms} ms`);
  assert.ok(outcome.words > 0);
  assert.equal(outcome.movedDueDates, 0, 'the default move does not move a due date');
  assert.ok(phases.length > 0, 'the launch migration reports what it is doing');

  // Read the store again, as the next launch would.
  const state = await hydrate(storage);
  assert.equal(state.engine?.id, 'FSRS-7');
  const words = Object.values(state.memory);
  assert.equal(words.filter((record) => typeof record.stabilityFast === 'number').length, words.length);
});

test('a second launch is a no-op', async () => {
  const storage = await load('F3');
  await ensureDefaultEngine({ storage, now: NOW });
  const digest = storage.digest();
  const writes = storage.writes;
  const again = await ensureDefaultEngine({ storage, now: NOW });
  assert.equal(again.status, 'already-active', JSON.stringify(again));
  assert.equal(storage.digest(), digest, 'nothing was rewritten');
  assert.equal(storage.writes, writes);
});

test('a library with no room is left exactly as it was, and says the bytes', async (t) => {
  // No IndexedDB: the whole library lives in the local half, so its copy cannot
  // fit beside it. That is the honest refusal, with numbers.
  const storage = await load('F4', false);
  const before = storage.digest();
  const outcome = await ensureDefaultEngine({ storage, now: NOW });
  assert.equal(outcome.status, 'refused', JSON.stringify(outcome).slice(0, 300));
  if (outcome.status !== 'refused') return;
  t.diagnostic(`refused at launch: ${outcome.message}`);
  assert.ok(outcome.requiredBytes > outcome.freeBytes);
  assert.match(outcome.message, /MB/);
  assert.equal(storage.digest(), before, 'a refusal writes nothing');

  const state = await hydrate(storage);
  assert.equal(state.engine?.id, undefined, 'the marker is not written on a refusal');
  for (const record of Object.values(state.memory)) {
    assert.equal(record.stabilityFast, undefined);
  }
});

test('an empty stored library is left untouched and stays on the default scheduler', async (t) => {
  const storage = await load('F1', false);
  let state = await hydrate(storage);
  state = { ...state, memory: {}, reviews: [], ledger: [], session: null };
  const { saveLearningStateToStorage, readStoredV4Root, rootToken } = await import('./persistence');
  const root = await readStoredV4Root(storage);
  assert.ok(root);
  const saved = await saveLearningStateToStorage(state, storage, rootToken(root), { force: true });
  assert.equal(saved.ok, true, JSON.stringify(saved));

  const outcome = await ensureDefaultEngine({ storage, now: NOW });
  assert.equal(outcome.status, 'nothing-stored', JSON.stringify(outcome));
  t.diagnostic(`empty library: ${outcome.status}`);
  const after = await hydrate(storage);
  assert.equal(after.engine?.id, undefined, 'launch writes no marker for a library with no word');
  assert.equal(isNewLibrary(after), true);
});

test('a brand-new install schedules its first card on FSRS-7', async (t) => {
  // The regression: a new origin has no root at launch, so `nothing-stored`
  // returned before any marker existed. The first session recorded FSRS-6 state
  // with `model: null`, and only the *second* launch moved it. Launch now writes
  // nothing — there is nothing to move — but the empty library is FSRS-7 by
  // default, and the marker lands with the answer that records the first word.
  const storage = new MemoryStorage();
  const outcome = await ensureDefaultEngine({ storage, now: NOW });
  assert.equal(outcome.status, 'nothing-stored', JSON.stringify(outcome));
  assert.equal(storage.map.size, 0, 'launch writes nothing for a library with no words');
  t.diagnostic(`fresh install at launch: ${outcome.status}, nothing written`);

  const fresh = initialAppState(NOW);
  assert.equal(isNewLibrary(fresh), true);
  assert.equal(schedulingModeFor(fresh, undefined), 'fsrs-7');

  const boot = await bootEngine();
  assert.equal(boot.ok, true);
  if (!boot.ok) return;
  installSchedulingEngine(boot.engine);
  try {
    const answer = scheduleAnswer({
      state: fresh,
      wordId: 'en-a1-0001',
      memory: undefined,
      rating: 3,
      now: NOW,
    });
    assert.equal(answer.ok, true);
    if (!answer.ok) return;
    assert.equal(answer.mode, 'fsrs-7', 'the very first answer is scheduled by FSRS-7');
    assert.equal(answer.memory.model?.model, 'FSRS-7');

    // The store writes the marker with that first answer; the next launch reads
    // the library as activated rather than new.
    const saved = {
      ...fresh,
      engine: defaultEngineMarker(boot.engine, NOW),
      memory: { 'en-a1-0001': answer.memory },
    };
    assert.equal(isActivated(saved), true);
    assert.equal(isNewLibrary(saved), false);
    assert.equal(schedulingModeFor(saved, saved.memory['en-a1-0001']), 'fsrs-7');
  } finally {
    installSchedulingEngine(null);
  }
});

test('returning to the previous scheduler survives the next launch', async (t) => {
  const storage = await load('F3');
  assert.equal((await ensureDefaultEngine({ storage, now: NOW })).status, 'activated');

  const returned = await deactivateStoredEngine({ storage, now: NOW });
  assert.equal(returned.status, 'deactivated', JSON.stringify(returned));
  const afterReturn = await hydrate(storage);
  assert.equal(afterReturn.engine, undefined, 'the marker is gone');
  assert.ok(afterReturn.engineOptOut?.at, 'the learner’s choice is stored');

  const digest = storage.digest();
  const relaunch = await ensureDefaultEngine({ storage, now: NOW });
  assert.equal(relaunch.status, 'opted-out', JSON.stringify(relaunch));
  assert.equal(storage.digest(), digest, 'launch writes nothing for an opt-out');

  const after = await hydrate(storage);
  assert.equal(after.engine, undefined, 'no forced re-migration');
  for (const record of Object.values(after.memory)) {
    assert.equal(record.stabilityFast, undefined, 'no word is put back on FSRS-7');
  }
  t.diagnostic(`opt-out honoured at launch: ${relaunch.status}`);
});

test('a cancel before the write phase leaves the library byte-for-byte unchanged', async (t) => {
  const storage = await load('F3');
  const boot = await bootEngine();
  assert.equal(boot.ok, true);
  if (!boot.ok) return;
  const before = storage.digest();
  const controller = new AbortController();
  const phases: string[] = [];

  const outcome = await activateStoredEngineAllOrNothing({
    storage,
    engine: boot.engine,
    now: NOW,
    budgetBytes: 256 * 1024 * 1024,
    signal: controller.signal,
    onPhase: (phase) => {
      phases.push(phase);
      // The learner taps Stop while the library is being rebuilt, before any
      // new schedule is written.
      if (phase === 'replaying') controller.abort();
    },
  });

  assert.equal(outcome.status, 'aborted', JSON.stringify(outcome).slice(0, 300));
  assert.deepEqual(phases, ['reading', 'replaying'], 'the write phase was never reached');
  assert.equal(storage.digest(), before, 'a cancel before the write changes no byte');
  const state = await hydrate(storage);
  assert.equal(state.engine?.id, undefined, 'no activation marker is left behind');
  t.diagnostic(`cancelled after ${phases.join(' → ')}`);
});
