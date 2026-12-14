import test from 'node:test';
import assert from 'node:assert/strict';

import { buildLessonSession } from '../engines/session';
import type { AppState, ReviewEvent } from '../engines/types';
import type { EngineRecord, ModelIdentity } from '../memory/model/types';
import {
  V4_RESTORE_BACKUP_KEY,
  V4_ROOT_KEY,
  type StorageV4, V4_STORAGE_VERSION
} from './migrate';
import { createV4Backup, restoreV4Backup } from './backup';
import { saveLearningStateToStorage } from './persistence';
import { readRecoveryInfo } from './recovery';
import { STORE_KEY_PREFIX, STORE_VERSION } from '../../services/storage/storeKeys';
import { seedChunkedRoot, stateWith } from './testSupport/fixtures';

const NOW = new Date('2026-12-05T12:00:00.000Z');
const DAY = 86_400_000;

function memoryStorage(initial: Record<string, string> = {}) {
  const map = new Map<string, string>(Object.entries(initial));
  return {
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
}

const RECORD_IDENTITY: ModelIdentity = {
  engine: '7.0.0',
  model: 'FSRS-7',
  library: 'ts-fsrs@6.0.1',
  weights: 's:test',
  policy: 'ptest',
};

function memoryRecord(id: number): EngineRecord {
  return {
    introducedAt: new Date(NOW.getTime() - 8 * DAY).toISOString(),
    lastReviewAt: new Date(NOW.getTime() - DAY).toISOString(),
    dueAt: new Date(NOW.getTime() + id * DAY).toISOString(),
    reps: 3,
    lapses: id % 5 === 0 ? 1 : 0,
      stability: 12,
      stabilityFast: 8,
      difficulty: 5,
      state: 'review',
      scheduledDays: 8,
      learningStep: 0,
    model: RECORD_IDENTITY,
    legacy: { exposures: 4, correct: 3, wrong: 0, lastRating: 3 },
  };
}

function fullState(): AppState {
  const session = buildLessonSession('l-a1-01', NOW);
  assert.ok(session);
  const reviews: ReviewEvent[] = [
    {
      id: 'review-1',
      wordId: 'en-a1-0001',
      at: new Date(NOW.getTime() - DAY).toISOString(),
      rating: 3,
      correct: true,
      source: 'review',
    },
  ];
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
    memory: { 'en-a1-0001': memoryRecord(1), 'en-a1-0002': memoryRecord(2) },
    reviews,
    mistakes: [
      {
        id: 'mistake-1',
        wordId: 'en-a1-0002',
        at: new Date(NOW.getTime() - 2 * DAY).toISOString(),
        exercise: 'choice',
        chosen: 'wrong',
        expected: 'right',
      },
    ],
    bookmarks: ['en-a1-0002'],
    lessons: {
      'l-a1-01': {
        lessonId: 'l-a1-01',
        startedAt: new Date(NOW.getTime() - DAY).toISOString(),
        completedAt: null,
        introduced: ['en-a1-0001', 'en-a1-0002'],
      },
    },
    practice: [
      {
        id: 'practice-1',
        mode: 'quick',
        at: new Date(NOW.getTime() - DAY).toISOString(),
        total: 12,
        correct: 10,
        durationMs: 120_000,
      },
    ],
    session,
    newByDay: { '2026-12-05': 2 },
    simulatedOffline: true,
    studyLog: [
      {
        at: new Date(NOW.getTime() - DAY).toISOString(),
        kind: 'review',
        ms: 120_000,
        items: 1,
      },
    ],
    lastResult: {
      kind: 'review',
      label: 'Scheduled review',
      total: 1,
      correct: 1,
      durationMs: 120_000,
      newWords: 0,
      words: [{ wordId: 'en-a1-0001', correct: true }],
      finishedAt: new Date(NOW.getTime() - 60_000).toISOString(),
    },
    createdAt: new Date(NOW.getTime() - 20 * DAY).toISOString(),
  };
}

function rootFor(state: AppState): StorageV4 {
  return {
    version: STORE_VERSION,
    migratedAt: new Date(NOW.getTime() - DAY).toISOString(),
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
    starterPacks: { firstRun: true },
    initialized: true,
  };
}

test('v4 backup carries every learning field and restores field for field', async () => {
  const storage = memoryStorage();
  const original = rootFor(fullState());
  storage.map.set(V4_ROOT_KEY, JSON.stringify(original));

  const backup = await createV4Backup({ storage, appVersion: '4.0.0', now: NOW });
  assert.equal(backup.format, 'memora-backup');
  assert.equal(backup.version, 2);
  assert.equal(backup.root.learning.memory['en-a1-0001']?.dueAt, original.learning.memory['en-a1-0001'].dueAt);
  assert.equal(backup.root.learning.session?.id, original.learning.session?.id);
  assert.equal(backup.root.learning.lastResult?.label, 'Scheduled review');

  storage.map.clear();
  const restored = await restoreV4Backup(JSON.stringify(backup), { storage, now: NOW });
  assert.equal(restored.status, 'restored');
  if (restored.status !== 'restored') return;
  assert.deepEqual(restored.root.learning, original.learning);
  assert.deepEqual(restored.root.legacy, original.legacy);
  assert.deepEqual(restored.root.starterPacks, original.starterPacks);
  assert.equal(storage.map.has(V4_RESTORE_BACKUP_KEY), false);
});

test('restore preserves the previous root as a recoverable snapshot', async () => {
  const storage = memoryStorage();
  const previous = rootFor(fullState());
  storage.map.set(V4_ROOT_KEY, JSON.stringify(previous));
  const backup = await createV4Backup({ storage, now: NOW });

  const cleared = rootFor({ ...fullState(), bookmarks: [] });
  storage.map.set(V4_ROOT_KEY, JSON.stringify(cleared));
  const restored = await restoreV4Backup(JSON.stringify(backup), { storage, now: NOW });
  assert.equal(restored.status, 'restored');
  // The old key was written and never read; the snapshot is readable, validated
  // and offered in Settings instead.
  assert.equal(storage.map.has(V4_RESTORE_BACKUP_KEY), false);
  const info = await readRecoveryInfo(storage);
  assert.ok(info);
  assert.equal(info.takenAt, NOW.toISOString());
  assert.equal(info.words, Object.keys(cleared.learning.memory).length);
});

test('D-1.6 a restore collects orphaned chunk generations and keeps the snapshot one', async () => {
  const storage = memoryStorage();
  seedChunkedRoot(storage, stateWith(2602, 2602), { revision: 1, generation: 'g0' });
  // Left behind by an earlier failed save: no root references it and no lease
  // protects it, so it is exactly what a restore should reclaim.
  storage.map.set(`${STORE_KEY_PREFIX}:progress:ghost:m:0`, JSON.stringify({ items: [] }));

  const backup = await createV4Backup({ storage, now: NOW });
  const restored = await restoreV4Backup(JSON.stringify(backup), { storage, now: NOW });
  assert.equal(restored.status, 'restored');

  const keys = [...storage.map.keys()];
  assert.equal(
    keys.some((key) => key.includes(':ghost:')),
    false,
    'the unreferenced generation is collected'
  );
  assert.ok(
    keys.some((key) => key.includes(':g0:')),
    'the snapshot generation is pinned and therefore kept'
  );
});

test('D-1.11 a storage read failure makes a restore fail instead of throwing', async () => {
  const storage = memoryStorage();
  await saveLearningStateToStorage(stateWith(2, 2), storage);
  const backup = await createV4Backup({ storage, now: NOW });
  const blocked = {
    ...storage,
    getItem: async () => {
      throw new Error('storage is blocked');
    },
    setItem: async () => {
      throw new Error('storage is blocked');
    },
  };

  await assert.doesNotReject(async () => {
    const result = await restoreV4Backup(JSON.stringify(backup), {
      storage: blocked,
      now: NOW,
    });
    assert.equal(result.status, 'failed');
  });
});

test('an old version-1 v3 export restores into the v4 root', async () => {
  const storage = memoryStorage();
  const oldExport = JSON.stringify({
    format: 'memora-backup',
    version: 1,
    decks: [],
    folders: [],
    cardsByDeck: {},
    reviewLog: [],
    streakSkips: [],
    gameRecords: {},
    settings: null,
  });

  const restored = await restoreV4Backup(oldExport, { storage, now: NOW });
  assert.equal(restored.status, 'restored');
  if (restored.status !== 'restored') return;
  assert.equal(restored.source, 'v3');
  assert.equal(restored.root.version, V4_STORAGE_VERSION);
  assert.equal(storage.map.has(V4_ROOT_KEY), true);
});

test('a chunked live root is hydrated into a complete backup', async () => {
  const storage = memoryStorage();
  const base = fullState();
  const memory = { ...base.memory };
  for (let index = 3; index < 2603; index += 1) {
    memory[`en-a1-${String(index).padStart(4, '0')}`] = memoryRecord(index);
  }
  const saved = await saveLearningStateToStorage({ ...base, memory }, storage);
  assert.equal(saved.ok, true);
  if (!saved.ok) return;
  assert.equal(saved.mode, 'chunked');

  const backup = await createV4Backup({ storage, now: NOW });
  assert.equal(Object.keys(backup.root.learning.memory).length, 2602);
  assert.equal((backup.root.learning.reviews ?? []).length, (base.reviews ?? []).length);
  assert.equal(backup.root.progress, undefined);
});
