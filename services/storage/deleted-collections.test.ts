/**
 * A store written before the deletion still loads (WP-07 Step 2b-ii).
 *
 * It carries `reviews`, `mistakes` and `newByDay` beside a ledger. 5.1.0 writes
 * none of them and reads none of them: every count comes from the ledger's rows,
 * and a session runs on the loaded state. The collections are ignored, not
 * rejected — a store written on this branch last week is not broken by the
 * deletion.
 */
import test from 'node:test';
import assert from 'node:assert/strict';

import { ALL_WORDS } from '../engines/curriculum';
import { attemptAnswer } from '../engines/session';
import type { ActiveSession, AppState, LedgerEvent, Step } from '../engines/types';
import {
  allowanceUsed,
  mistakesFromLedger,
  newWordsByDay,
} from '../memory/ledgerProjections';
import { hydrateLearningState, readStoredV4Root, type LearningStorage } from './persistence';
import { STORE_KEY_PREFIX } from './storeKeys';
import { stateWith } from './testSupport/fixtures';

const NOW = new Date('2026-12-06T12:00:00.000Z');

function memStorage(map = new Map<string, string>()): LearningStorage & { map: Map<string, string> } {
  return {
    map,
    getItem: async (key) => map.get(key) ?? null,
    setItem: async (key, value) => {
      map.set(key, value);
    },
    removeItem: async (key) => {
      map.delete(key);
    },
    getAllKeys: async () => [...map.keys()],
    multiRemove: async (keys) => {
      for (const key of keys) map.delete(key);
    },
  };
}

/** The ledger a Step 1 store leaves: one review, one wrong answer, one new word. */
function ledgerRows(): LedgerEvent[] {
  const [first, second] = [ALL_WORDS[0].id, ALL_WORDS[1].id];
  return [
    { seq: 1, id: 'r1', key: 'k1', wordId: first, at: NOW.toISOString(), kind: 'answer', source: 'review', rating: 3, correct: true, exercise: 'rate', stateBefore: 'Review' },
    { seq: 2, id: 'r2', key: 'k2', wordId: second, at: NOW.toISOString(), kind: 'answer', source: 'lesson', rating: 1, correct: false, exercise: 'choice', detail: { chosen: 'wrong', expected: 'right' }, stateBefore: 'New' },
    { seq: 3, id: 'r3', key: 'k3', wordId: second, at: NOW.toISOString(), kind: 'answer', source: 'lesson', rating: 3, correct: true, exercise: 'choice', newWord: true, stateBefore: 'New' },
  ];
}

async function stepOneStore(): Promise<{ storage: LearningStorage; state: AppState }> {
  const storage = memStorage();
  const base = stateWith(10, 0);
  const state: AppState = { ...base, ledger: ledgerRows(), ledgerHead: 3 };
  // The two collections a Step 1 store still wrote go into the stored JSON as
  // unknown keys, claiming far more than the rows do. The type no longer has
  // them, which is the point: a store may carry them and load anyway.
  const stored = {
    ...state,
    mistakes: Array.from({ length: 7 }, (_, index) => ({
      id: `m${index}`,
      wordId: ALL_WORDS[index % 10].id,
      at: NOW.toISOString(),
      exercise: 'choice',
      chosen: 'x',
      expected: 'y',
    })),
    newByDay: { '2026-12-06': 9 },
  };
  await storage.setItem(`${STORE_KEY_PREFIX}:root`, JSON.stringify({
    version: 5,
    migratedAt: NOW.toISOString(),
    source: 'fresh',
    library: { decks: [], folders: [], gameRecords: {}, cards: { key: 'k', count: 0, deckIds: [] } },
    learning: stored,
    legacy: { reviewLog: [] },
  }));
  return { storage, state };
}

test('a store with the three collections loads and its counts come from the ledger', async () => {
  const { storage } = await stepOneStore();
  const root = await readStoredV4Root(storage);
  assert.ok(root, 'the store is a valid v5 root');
  const loaded = await hydrateLearningState(root, storage);

  assert.equal(Object.keys(loaded.memory).length, 10, 'the library loads');
  assert.equal(allowanceUsed(loaded, NOW), 1, 'one review today, from the row, not from the reviews array');
  assert.equal(newWordsByDay(loaded)['2026-12-06'], 1, 'one introduction, not nine');
  assert.equal(mistakesFromLedger(loaded).length, 1, 'one wrong answer, not seven');
});

test('a session finishes on a store written before the deletion', async () => {
  const { storage } = await stepOneStore();
  const root = await readStoredV4Root(storage);
  assert.ok(root);
  const loaded = await hydrateLearningState(root, storage);

  const wordId = ALL_WORDS[0].id;
  const step: Step = {
    kind: 'choice',
    wordId,
    direction: 'en-fa',
    prompt: 'prompt',
    options: [
      { id: wordId, text: 'right', correct: true },
      { id: ALL_WORDS[1].id, text: 'wrong', correct: false },
    ],
  } as Step;
  const session: ActiveSession = {
    id: 'session-lesson',
    kind: 'lesson',
    label: 'lesson',
    steps: [step],
    index: 0,
    answers: [],
    total: 1,
    startedAt: NOW.toISOString(),
    activeMs: 0,
    activeSince: null,
    activeIntervals: [],
    revealed: false,
    feedback: null,
    done: 0,
    finished: false,
    undo: [],
    newlyIntroduced: 0,
  };

  const before = allowanceUsed(loaded, NOW);
  const answered = attemptAnswer({ ...loaded, session }, { kind: 'option', optionId: wordId }, NOW);
  assert.equal(answered.ok, true, 'the answer is accepted on a Step 1 store');

  const after = answered.state;
  assert.equal(after.session?.answers.length, 1, 'the session records the answer');
  // A refused schedule writes no row (WP-08): the history gains the answer only
  // when the engine accepted it, and never gains anything for a refusal.
  const added = (after.ledger ?? []).length - (loaded.ledger ?? []).length;
  assert.equal(added, after.memory[wordId]?.dueAt === loaded.memory[wordId]?.dueAt ? 0 : 1);
  assert.equal(allowanceUsed(after, NOW), before, 'a lesson answer spends no review allowance');
});
