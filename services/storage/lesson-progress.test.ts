/**
 * Phase 2 pre-step — lesson progress is an address too.
 *
 * Phase 1 ended the rule that a learning record must be resolvable against the
 * bundle. The same coupling was still here: `state.lessons` refused a key the
 * curriculum did not hold, so one lesson that was renamed, removed or not
 * fetched yet would have made the whole root look corrupt.
 *
 * These tests pin the new rule: a lesson key whose lesson is not in the loaded
 * curriculum is kept — validated, saved, hydrated, exported, restored and
 * migrated unchanged — and read as unresolved rather than dropped.
 */

import test from 'node:test';
import assert from 'node:assert/strict';

import { ALL_ENTRIES } from '../content/vocabulary';
import { getLesson } from '../engines/curriculum';
import type { AppState } from '../engines/types';
import type { EngineRecord, ModelIdentity } from '../memory/model/types';
import { readAppState, readStorageV4 } from './schema';
import { V4_ROOT_KEY, type StorageV4 } from './migrate';
import { createV4Backup, restoreV4Backup } from './backup';
import {
  hydrateLearningState,
  saveLearningStateToStorage,
  type LearningStorage,
} from './persistence';
import { STORE_VERSION } from '../../services/storage/storeKeys';

const NOW = new Date('2026-12-09T12:00:00.000Z');
const DAY = 86_400_000;
/** A well-formed lesson id the curriculum does not hold. */
const ABSENT_LESSON = 'l-z9-99';

const RECORD_IDENTITY: ModelIdentity = {
  engine: '7.0.0',
  model: 'FSRS-7',
  library: 'ts-fsrs@6.0.1',
  weights: 's:test',
  policy: 'ptest',
};

function memoryRecord(offset = 0): EngineRecord {
  return {
    introducedAt: new Date(NOW.getTime() - 4 * DAY).toISOString(),
    lastReviewAt: new Date(NOW.getTime() - DAY).toISOString(),
    dueAt: new Date(NOW.getTime() + offset * DAY).toISOString(),
    reps: 2,
    lapses: 0,
      stability: 18,
      stabilityFast: 11,
      difficulty: 5,
      state: 'review',
      scheduledDays: 7,
      learningStep: 0,
    model: RECORD_IDENTITY,
    legacy: { exposures: 2, correct: 2, wrong: 0, lastRating: 3 },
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

function stateWithAbsentLesson(): AppState {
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
    memory: { [ALL_ENTRIES[0].id]: memoryRecord() },
    reviews: [],
    mistakes: [],
    bookmarks: [],
    lessons: {
      [ABSENT_LESSON]: {
        lessonId: ABSENT_LESSON,
        startedAt: new Date(NOW.getTime() - 2 * DAY).toISOString(),
        completedAt: new Date(NOW.getTime() - DAY).toISOString(),
        introduced: [ALL_ENTRIES[0].id],
      },
    },
    practice: [],
    session: null,
    newByDay: {},
    simulatedOffline: false,
    studyLog: [],
    lastResult: null,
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
    writerId: 'w-phase2',
    updatedAt: NOW.toISOString(),
  };
}

test('a lesson key the curriculum does not hold passes validation', () => {
  assert.equal(getLesson(ABSENT_LESSON), undefined, 'the curriculum really does not hold it');
  const state = stateWithAbsentLesson();
  assert.ok(readAppState(state), 'the learning state is valid');
  const root = readStorageV4(JSON.parse(JSON.stringify(rootFor(state))));
  assert.ok(root, 'the stored root is valid');
  if (!root) return;
  assert.equal(root.learning.lessons[ABSENT_LESSON].completedAt !== null, true);
  assert.deepEqual(root.learning.lessons[ABSENT_LESSON].introduced, [ALL_ENTRIES[0].id]);
});

test('a chunked save hydrates the row for an absent lesson unchanged', async () => {
  const storage = memoryStorage();
  const base = stateWithAbsentLesson();
  const memory: Record<string, EngineRecord> = { ...base.memory };
  // Past the monolith limit, so the save splits and lessons travel in the cold parts.
  for (const entry of ALL_ENTRIES.slice(0, 2600)) memory[entry.id] = memoryRecord(1);

  const saved = await saveLearningStateToStorage({ ...base, memory }, storage);
  assert.equal(saved.ok, true);
  if (!saved.ok) return;
  assert.equal(saved.mode, 'chunked');

  const root = readStorageV4(JSON.parse(storage.map.get(V4_ROOT_KEY) ?? 'null'));
  assert.ok(root);
  if (!root) return;
  const hydrated = await hydrateLearningState(root, storage);
  assert.deepEqual(hydrated.lessons[ABSENT_LESSON], base.lessons[ABSENT_LESSON]);
});

test('a backup carries the lesson row and a restore keeps it', async () => {
  const storage = memoryStorage();
  await saveLearningStateToStorage(stateWithAbsentLesson(), storage);
  const backup = await createV4Backup({ storage, now: NOW });
  assert.deepEqual(backup.root.learning.lessons[ABSENT_LESSON], stateWithAbsentLesson().lessons[ABSENT_LESSON]);

  const target = memoryStorage();
  const restored = await restoreV4Backup(JSON.stringify(backup), { storage: target, now: NOW });
  assert.equal(restored.status, 'restored');
  if (restored.status !== 'restored') return;
  assert.deepEqual(restored.root.learning.lessons[ABSENT_LESSON], stateWithAbsentLesson().lessons[ABSENT_LESSON]);
});

test('a malformed lesson key is still refused', () => {
  for (const key of ['', 'l a1 01', 'x'.repeat(500)]) {
    const state = stateWithAbsentLesson();
    state.lessons = {
      [key]: {
        lessonId: key || 'l-a1-01',
        startedAt: NOW.toISOString(),
        completedAt: null,
        introduced: [],
      },
    };
    assert.equal(readAppState(state), null, `lesson key ${JSON.stringify(key)} is refused`);
  }
});
