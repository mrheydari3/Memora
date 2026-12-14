/**
 * Phase 9 — the storage ceiling, the move that fixes it, and the global switch.
 *
 * The questions:
 *
 *   - does the copy carry every key, verify it, and leave the old library
 *     exactly where it was, so a failure at any point costs nothing?
 *   - is it idempotent — can a second run duplicate anything?
 *   - is a library-wide activation all-or-nothing on a store with no room?
 *   - with room, are all 6,080 words on FSRS-7, and does that survive a reload
 *     of the same store rather than a cached state?
 */

import assert from 'node:assert/strict';
import { hasEngine7State } from '../../services/memory/model/record';
import test from 'node:test';
import { bootEngine } from '../../services/memory/model/bootstrap';
import { moveLibrary, BACKEND_MARKER_KEY, MOVE_BATCH_KEYS } from '../../services/storage/backend';
import { activateStoredEngineAllOrNothing } from '../../services/storage/engineActivation';
import {
  hydrateLearningState,
  readStoredV4Root,
  rootToken,
  saveLearningStateToStorage,
  type LearningStorage,
} from '../../services/storage/persistence';
import { V4_ROOT_KEY } from '../../services/storage/migrate';
import { ALL_WORDS } from '../../services/engines/curriculum';
import { buildFixture, type FixtureId } from '../memory-engin/fixtures';
import { STORE_KEY_PREFIX } from '../../services/storage/storeKeys';
import type { AppState } from '../../services/engines/types';

const NOW = new Date('2026-12-06T12:00:00.000Z');
/** What IndexedDB reports as free on a desktop browser, rounded down. */
const IDB_BUDGET = 256 * 1024 * 1024;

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
  bytes(): number {
    let total = 0;
    for (const [key, value] of this.map) total += key.length + value.length;
    return total;
  }
}

/** A target that batches like IndexedDB: one transaction, all or nothing. */
class BatchStorage extends MemoryStorage {
  multiSetCalls = 0;
  async multiSet(entries: readonly (readonly [string, string])[]): Promise<void> {
    this.multiSetCalls += 1;
    for (const [key, value] of entries) this.map.set(key, value);
  }
}

async function load(id: FixtureId): Promise<MemoryStorage> {
  const spec = await buildFixture(id, NOW);
  const storage = new MemoryStorage();
  for (const [key, value] of Object.entries(spec.entries)) storage.map.set(key, value);
  return storage;
}

async function hydrate(storage: MemoryStorage): Promise<AppState> {
  return hydrateLearningState(JSON.parse(storage.map.get(V4_ROOT_KEY)!) as never, storage);
}

async function engine() {
  const boot = await bootEngine();
  assert.equal(boot.ok, true);
  if (!boot.ok) throw new Error('engine did not boot');
  return boot.engine;
}

// ---- The move ----------------------------------------------------------------

test('the move copies every key, verifies, and never writes the old library', async (t) => {
  const from = await load('F4');
  const original = from.digest();
  const writesBefore = from.writes;
  const to = new BatchStorage();
  let verified = 0;

  const result = await moveLibrary({
    from,
    to,
    verify: async (storage) => {
      verified += 1;
      const state = await hydrateLearningState(
        JSON.parse((await storage.getItem(V4_ROOT_KEY))!) as never,
        storage
      );
      // The library shrank from 6,080 words to 5,746 in 5.1.0. The count is read from
      // the curriculum, not written here, so the next trim moves it by itself.
      assert.equal(Object.keys(state.memory).length, ALL_WORDS.length);
    },
  });

  assert.equal(result.status, 'moved', JSON.stringify(result));
  if (result.status !== 'moved') return;
  t.diagnostic(
    `moved ${result.keys} keys, ${result.bytes} B in ${to.multiSetCalls} transactions ` +
      `(${MOVE_BATCH_KEYS} keys each)`
  );
  assert.equal(verified, 1, 'the copied root hydrates before the move counts as done');
  assert.equal(from.digest(), original, 'the old library is byte-identical');
  assert.equal(from.writes, writesBefore, 'the old library was not written to');
  const targetKeys = await to.getAllKeys?.();
  assert.equal(targetKeys?.length, (await from.getAllKeys()).length + 1, 'every key plus the marker');
  assert.ok(to.map.has(BACKEND_MARKER_KEY));
});

test('a second run cannot duplicate anything', async () => {
  const from = await load('F3');
  const to = new BatchStorage();
  const verify = async (storage: LearningStorage) => {
    await hydrateLearningState(JSON.parse((await storage.getItem(V4_ROOT_KEY))!) as never, storage);
  };
  const first = await moveLibrary({ from, to, verify });
  assert.equal(first.status, 'moved');
  const keysAfterFirst = (await to.getAllKeys()).length;
  const second = await moveLibrary({ from, to, verify });
  assert.deepEqual(second, { status: 'skipped', reason: 'already-moved' });
  assert.equal((await to.getAllKeys()).length, keysAfterFirst);
});

test('a copy that does not verify is reported failed and marked not at all', async (t) => {
  const from = await load('F3');
  const to = new BatchStorage();
  const result = await moveLibrary({
    from,
    to,
    verify: async () => {
      throw new Error('the copied root did not hydrate');
    },
  });
  assert.equal(result.status, 'failed');
  if (result.status !== 'failed') return;
  t.diagnostic(`refused the move: ${result.reason}`);
  assert.equal(to.map.has(BACKEND_MARKER_KEY), false);
  assert.equal(to.map.has(`${STORE_KEY_PREFIX}:backend`), false);
});

test('an empty library has nothing to move', async () => {
  const from = new MemoryStorage();
  const to = new BatchStorage();
  const result = await moveLibrary({ from, to, verify: async () => undefined });
  assert.deepEqual(result, { status: 'skipped', reason: 'nothing-to-copy' });
});

// ---- The global switch -------------------------------------------------------

test('a store with no room is refused whole, not switched in part', async (t) => {
  const storage = await load('F4');
  const boot = await engine();
  const before = storage.digest();
  const writes = storage.writes;

  const outcome = await activateStoredEngineAllOrNothing({ storage, engine: boot, now: NOW });
  assert.equal(outcome.status, 'refused', JSON.stringify(outcome).slice(0, 300));
  if (outcome.status !== 'refused') return;
  t.diagnostic(
    `refused: ${outcome.words} words, needs ${outcome.requiredBytes} B, ${outcome.freeBytes} B free`
  );
  assert.equal(outcome.words, ALL_WORDS.length);
  assert.ok(outcome.requiredBytes > outcome.freeBytes);
  assert.equal(storage.digest(), before, 'a refusal writes nothing');
  assert.equal(storage.writes, writes);
});

test('with IndexedDB room, all 6,080 words move to FSRS-7 in one commit', async (t) => {
  const storage = await load('F4');
  const boot = await engine();
  const bytesBefore = storage.bytes();

  const outcome = await activateStoredEngineAllOrNothing({
    storage,
    engine: boot,
    now: NOW,
    budgetBytes: IDB_BUDGET,
  });
  assert.equal(outcome.status, 'activated', JSON.stringify(outcome).slice(0, 300));
  if (outcome.status !== 'activated') return;
  t.diagnostic(
    `global activation: ${outcome.words} words, ${outcome.wordsWithEngineState} with FSRS-7 state, ` +
      `${outcome.legacyWords} legacy, ${outcome.movedDueDates} due dates moved, ` +
      `${outcome.bytes} B written, ${outcome.ms} ms, store ${bytesBefore} → ${storage.bytes()} B`
  );
  assert.equal(outcome.words, ALL_WORDS.length);
  assert.equal(outcome.wordsWithEngineState, ALL_WORDS.length);
  assert.equal(outcome.legacyWords, 0);
  assert.equal(outcome.movedDueDates, 0);

  // Read the store again, as a reload would: the claim is about bytes, not memory.
  const reloaded = await hydrate(storage);
  assert.equal(reloaded.engine?.id, 'FSRS-7');
  let withState = 0;
  for (const record of Object.values(reloaded.memory)) {
    if (hasEngine7State(record)) withState += 1;
  }
  assert.equal(withState, ALL_WORDS.length, 'every stored word carries FSRS-7 state after a reload');
});

test('the switch is idempotent and never claims a split store is active', async (t) => {
  const storage = await load('F4');
  const boot = await engine();
  await activateStoredEngineAllOrNothing({ storage, engine: boot, now: NOW, budgetBytes: IDB_BUDGET });
  const digest = storage.digest();

  const again = await activateStoredEngineAllOrNothing({
    storage,
    engine: boot,
    now: NOW,
    budgetBytes: IDB_BUDGET,
  });
  assert.equal(again.status, 'already-active', JSON.stringify(again));
  if (again.status !== 'already-active') return;
  t.diagnostic(`re-run: ${again.wordsWithEngineState}/${again.words} words, ${again.legacyWords} legacy`);
  assert.equal(again.legacyWords, 0);
  assert.equal(storage.digest(), digest, 'a second run writes nothing');
});

// ---- The switch never leaves a split library ---------------------------------

test('a word whose history cannot rebuild rolls the whole switch back', async (t) => {
  const storage = await load('F3');
  const boot = await engine();
  const state = await hydrate(storage);
  // A record with a model but no answers is a real shape (progress imported
  // without its review log). One such word is enough to make a full switch
  // impossible, and a full switch is the only kind this device allows.
  const wordId = Object.keys(state.memory).find(
    (id) => state.memory[id].reps > 0 || state.memory[id].state !== null
  );
  assert.ok(wordId, 'the fixture has a studied word');
  const stripped = {
    ...state,
    reviews: (state.reviews ?? []).filter((row) => row.wordId !== wordId),
    ledger: (state.ledger ?? []).filter(
      (row) => !(row.kind === 'answer' && (row as { wordId?: string }).wordId === wordId)
    ),
  };
  const root = await readStoredV4Root(storage);
  assert.ok(root);
  const saved = await saveLearningStateToStorage(stripped, storage, rootToken(root));
  assert.equal(saved.ok, true, JSON.stringify(saved));

  const before = await hydrate(storage);
  const outcome = await activateStoredEngineAllOrNothing({
    storage,
    engine: boot,
    now: NOW,
    budgetBytes: IDB_BUDGET,
  });
  assert.equal(outcome.status, 'rolled-back', JSON.stringify(outcome).slice(0, 400));
  if (outcome.status !== 'rolled-back') return;
  t.diagnostic(`rolled back: ${outcome.legacyWords} of ${outcome.words} words, restored=${outcome.restored}`);
  assert.ok(outcome.legacyWords > 0);
  assert.equal(outcome.restored, true);

  const after = await hydrate(storage);
  assert.equal(after.engine?.id, undefined, 'the marker is not left behind');
  assert.equal(
    Object.values(after.memory).filter((r) => typeof r.stabilityFast === 'number').length,
    0
  );
  for (const [id, record] of Object.entries(before.memory)) {
    assert.equal(after.memory[id].dueAt, record.dueAt, `due date for ${id}`);
    assert.equal(after.memory[id].stability, record.stability, `stability for ${id}`);
  }
});
