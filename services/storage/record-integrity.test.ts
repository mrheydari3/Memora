/**
 * Phase 1 (Adaptive Cache Engine) — a learning record belongs to its word id,
 * not to the pack.
 *
 * The invariant these tests pin: a record for a word whose curriculum entry is
 * not loaded is kept, validated, saved, hydrated, backed up, restored and
 * migrated unchanged. It is never dropped, filtered or reported as corrupt.
 * Content may be absent for a legitimate reason — not fetched yet, evicted, or
 * removed from a release — and the study history must outlive it.
 *
 * The reverse direction is allowed and is the normal case: an entry with no
 * record is simply a new card.
 */

import test from 'node:test';
import assert from 'node:assert/strict';

import { defaultV3CardState } from '../../data/v3Card';
import type { Deck, Flashcard } from '../../data/types';
import { ALL_ENTRIES, entriesByIds, findEntry, resolveCards, resolveEntries } from '../content/vocabulary';
import type { AppState, ReviewEvent } from '../engines/types';
import type { EngineRecord } from '../memory/model/types';
import { readAppState, readStorageV4 } from './schema';
import { V4_ROOT_KEY, buildStorageV4, type StorageV3Snapshot, type StorageV4 } from './migrate';
import { createV4Backup, restoreV4Backup } from './backup';
import {
  hydrateLearningState,
  saveLearningStateToStorage,
  type LearningStorage,
} from './persistence';
import { STORE_VERSION } from '../../services/storage/storeKeys';

const NOW = new Date('2026-12-09T12:00:00.000Z');
const DAY = 86_400_000;

/**
 * A well-formed id the pack does not hold. It is shaped exactly like a real one
 * so nothing but presence can tell them apart — which is the point.
 */
const ABSENT = 'en-z9-0001';

const RECORD_IDENTITY = {
  engine: '7.0.0',
  model: 'FSRS-7',
  library: 'ts-fsrs@6.0.1',
  weights: 's:test',
  policy: 'ptest',
} as const;

function memoryRecord(offset = 0): EngineRecord {
  return {
    introducedAt: new Date(NOW.getTime() - 5 * DAY).toISOString(),
    lastReviewAt: new Date(NOW.getTime() - DAY).toISOString(),
    dueAt: new Date(NOW.getTime() + offset * DAY).toISOString(),
    reps: 3,
    lapses: 0,
      stability: 21.5,
      stabilityFast: 13.3,
      difficulty: 5.1,
      state: 'review',
      scheduledDays: 9,
      learningStep: 0,
    model: RECORD_IDENTITY,
    legacy: { exposures: 3, correct: 3, wrong: 0, lastRating: 3 },
  };
}

function memoryStorage(initial: Record<string, string> = {}) {
  const map = new Map<string, string>(Object.entries(initial));
  const storage: LearningStorage & { map: Map<string, string> } = {
    map,
    getItem: async (key: string) => map.get(key) ?? null,
    setItem: async (key: string, value: string) => {
      map.set(key, value);
    },
    removeItem: async (key: string) => {
      map.delete(key);
    },
    getAllKeys: async () => [...map.keys()],
  };
  return storage;
}

/** A state that names one loaded word and one word whose content is absent. */
function stateWithAbsentWord(): AppState {
  return {
    version: 1,
    scenario: 'live',
    prefs: {
      level: 'A1',
      dailyNewGoal: 20,
      dailyReviewLimit: 80,
      voice: 'en-US',
      speechRate: 0.9,
      autoPronounce: false,
      sound: true,
      haptics: true,
      reducedMotion: false,
      offlineCache: true,
      onboardingComplete: true,
    },
    memory: { [ALL_ENTRIES[0].id]: memoryRecord(), [ABSENT]: memoryRecord(2) },
    reviews: [
      {
        id: 'review-loaded',
        wordId: ALL_ENTRIES[0].id,
        at: NOW.toISOString(),
        rating: 3,
        correct: true,
        source: 'review',
      },
      {
        id: 'review-absent',
        wordId: ABSENT,
        at: NOW.toISOString(),
        rating: 2,
        correct: false,
        source: 'review',
      },
    ],
    mistakes: [
      {
        id: 'mistake-absent',
        wordId: ABSENT,
        at: NOW.toISOString(),
        exercise: 'choice',
        chosen: 'wrong',
        expected: 'right',
      },
    ],
    bookmarks: [ABSENT],
    lessons: {
      'l-a1-01': {
        lessonId: 'l-a1-01',
        startedAt: NOW.toISOString(),
        completedAt: null,
        introduced: [ABSENT],
      },
    },
    practice: [],
    session: {
      id: 's-1',
      kind: 'lesson',
      label: 'Lesson',
      steps: [{ kind: 'intro', wordId: ABSENT }],
      index: 1,
      answers: [
        {
          wordId: ABSENT,
          stepIndex: 0,
          correct: true,
          chosen: 'x',
          expected: 'x',
          at: NOW.toISOString(),
        },
      ],
      total: 1,
      startedAt: NOW.toISOString(),
      revealed: false,
      feedback: null,
      done: 1,
      finished: false,
      undo: [],
    },
    newByDay: { '2026-12-09': 2 },
    simulatedOffline: false,
    studyLog: [],
    lastResult: {
      kind: 'lesson',
      label: 'Lesson',
      total: 1,
      correct: 1,
      durationMs: 1000,
      newWords: 1,
      finishedAt: NOW.toISOString(),
      words: [{ wordId: ABSENT, correct: true }],
    },
    createdAt: NOW.toISOString(),
  };
}

function rootFor(state: AppState): StorageV4 {
  return {
    version: STORE_VERSION,
    migratedAt: NOW.toISOString(),
    source: 'v3',
    library: {
      decks: [],
      folders: [],
      gameRecords: {},
      cards: { key: 'memory:cards:all', count: 0, deckIds: [] },
    },
    learning: state,
    legacy: { reviewLog: [], streakSkips: [] },
    settings: null,
    starterPacks: null,
    initialized: true,
    revision: 1,
    writerId: 'w-phase1',
    updatedAt: NOW.toISOString(),
  };
}

test('a record for a word the pack does not hold passes validation', () => {
  const state = stateWithAbsentWord();
  assert.ok(readAppState(state), 'the learning state is valid');
  assert.equal(findEntry(ABSENT), undefined, 'the pack really does not hold this id');

  const root = readStorageV4(JSON.parse(JSON.stringify(rootFor(state))));
  assert.ok(root, 'the stored root is valid');
  if (!root) return;
  assert.deepEqual(root.learning.memory[ABSENT], memoryRecord(2), 'the memory row is unchanged');
  assert.deepEqual(root.learning.bookmarks, [ABSENT]);
  assert.deepEqual(root.learning.lessons['l-a1-01'].introduced, [ABSENT]);
  assert.equal((root.learning.reviews ?? [])[1].wordId, ABSENT);
  assert.equal((root.learning.mistakes ?? [])[0].wordId, ABSENT);
});

test('a chunked save hydrates the record for an absent word unchanged', async () => {
  const storage = memoryStorage();
  // More rows than one chunk holds, so the save takes the chunked path: the
  // root shell then carries no memory at all and hydration is the only reader.
  const base = stateWithAbsentWord();
  const memory: Record<string, EngineRecord> = { ...base.memory };
  // 2,600 rows take the root past `ROOT_MONOLITH_LIMIT_BYTES`, so the save chunks.
  for (const entry of ALL_ENTRIES.slice(0, 2600)) memory[entry.id] = memoryRecord(1);

  const saved = await saveLearningStateToStorage({ ...base, memory }, storage);
  assert.equal(saved.ok, true);
  if (!saved.ok) return;
  assert.equal(saved.mode, 'chunked');

  const root = readStorageV4(JSON.parse(storage.map.get(V4_ROOT_KEY) ?? 'null'));
  assert.ok(root, 'the chunked root shell is valid');
  if (!root) return;
  assert.deepEqual(root.learning.memory, {}, 'the shell carries no rows to validate');

  const hydrated = await hydrateLearningState(root, storage);
  assert.deepEqual(hydrated.memory[ABSENT], memoryRecord(2), 'the absent record survives hydration');
  assert.equal(
    Object.keys(hydrated.memory).length,
    2601,
    'no record was dropped (2,600 loaded ids share one row with the first entry)'
  );
});

test('a backup carries the record for an absent word and a restore keeps it', async () => {
  const storage = memoryStorage();
  await saveLearningStateToStorage(stateWithAbsentWord(), storage);

  const backup = await createV4Backup({ storage, now: NOW });
  assert.deepEqual(
    backup.root.learning.memory[ABSENT],
    memoryRecord(2),
    'the export contains the absent record'
  );

  const target = memoryStorage();
  const restored = await restoreV4Backup(JSON.stringify(backup), { storage: target, now: NOW });
  assert.equal(restored.status, 'restored');
  if (restored.status !== 'restored') return;
  assert.deepEqual(
    restored.root.learning.memory[ABSENT],
    memoryRecord(2),
    'the restore keeps the absent record'
  );
  assert.deepEqual(restored.root.learning.bookmarks, [ABSENT]);
});

test('a v3 card the pack does not hold migrates with its schedule', () => {
  const card: Flashcard = {
    id: 'custom-v3-42',
    deckId: 'deck-custom',
    front: { text: 'a word of my own', direction: 'ltr' },
    back: { text: 'یک واژه', direction: 'rtl' },
    createdAt: NOW.getTime() - 10 * DAY,
    fsrs: {
      ...defaultV3CardState(),
      due: new Date(NOW.getTime() + 2 * DAY).toISOString(),
      stability: 12.5,
      difficulty: 6.2,
      elapsed_days: 5,
      scheduled_days: 9,
      reps: 4,
      state: 'Review',
      last_review: new Date(NOW.getTime() - DAY).toISOString(),
    },
  };
  const snapshot: StorageV3Snapshot = {
    decks: [{ id: 'deck-custom', name: 'Mine' } as unknown as Deck],
    folders: [],
    cardsByDeck: { 'deck-custom': [card] },
    reviewLog: [
      {
        cardId: card.id,
        rating: 3,
        reviewedAt: NOW.getTime() - DAY,
      } as unknown as StorageV3Snapshot['reviewLog'][number],
    ],
    streakSkips: [],
    settings: null,
    settingsRaw: null,
    gameRecords: {},
    starterPacks: null,
    initialized: true,
  };

  const root = buildStorageV4(snapshot, NOW);
  assert.equal(root.learning.memory[card.id].stability, 12.5, 'the schedule is copied, not reset');
  assert.equal(root.learning.memory[card.id].reps, 4);
  assert.ok(readStorageV4(JSON.parse(JSON.stringify(root))), 'the migrated root validates');
  assert.equal(findEntry(card.id), undefined, 'the pack does not hold this card');
});

test('a malformed address is still refused', () => {
  const cases = ['', ' ', 'en-a1 0001', 'en-a1-0001\n', 'x'.repeat(500)];
  for (const id of cases) {
    const state = { ...stateWithAbsentWord(), memory: { [id]: memoryRecord() } };
    assert.equal(readAppState(state), null, `memory key ${JSON.stringify(id)} is refused`);
    assert.equal(
      readAppState({ ...stateWithAbsentWord(), bookmarks: [id] }),
      null,
      `bookmark ${JSON.stringify(id)} is refused`
    );
  }
});

test('the vocabulary source resolves an absent id as unresolved and keeps the record', () => {
  const memory = { [ALL_ENTRIES[0].id]: memoryRecord(), [ABSENT]: memoryRecord(3) };
  const ids = [ALL_ENTRIES[0].id, ABSENT];

  assert.deepEqual(
    resolveEntries(ids).map((row) => row.status),
    ['resolved', 'unresolved']
  );
  assert.equal(entriesByIds(ids).length, 1, 'the missing entry is skipped, not invented');

  const cards = resolveCards(ids, memory);
  assert.equal(cards[0].status, 'ready');
  assert.equal(cards[1].status, 'unresolved-entry');
  assert.equal(cards[1].entry, null);
  assert.deepEqual(cards[1].record, memoryRecord(3), 'the record is returned as stored');
  assert.equal(cards.length, 2, 'nothing is filtered out of the list');
});
