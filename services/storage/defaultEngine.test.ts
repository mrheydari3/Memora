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
import { ensureDefaultEngine } from './engineDefault';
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

test('an empty library is marked, so the first answer schedules on FSRS-7', async (t) => {
  const storage = await load('F1', false);
  let state = await hydrate(storage);
  state = { ...state, memory: {}, reviews: [], ledger: [], session: null };
  const { saveLearningStateToStorage, readStoredV4Root, rootToken } = await import('./persistence');
  const root = await readStoredV4Root(storage);
  assert.ok(root);
  const saved = await saveLearningStateToStorage(state, storage, rootToken(root), { force: true });
  assert.equal(saved.ok, true, JSON.stringify(saved));

  const outcome = await ensureDefaultEngine({ storage, now: NOW });
  assert.equal(outcome.status, 'activated', JSON.stringify(outcome));
  t.diagnostic(`empty library marked: ${outcome.status}`);
  const after = await hydrate(storage);
  assert.equal(after.engine?.id, 'FSRS-7');
});
