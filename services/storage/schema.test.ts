/**
 * D-5.1 / D-5.2 — the stored state and every imported file are validated in full
 * before anything is allowed to replace good data.
 *
 * The table below is the defect's reproduction list: nulls where objects belong,
 * strings where arrays belong, unknown versions, malformed ids, absurd
 * collections and prototype keys. Every one must be refused and the live root
 * must stay byte-identical.
 *
 * An id that is merely *absent* from the pack is not on this list: since Phase 1
 * of the Adaptive Cache Engine a learning record is addressed by its word id
 * alone, and `record-integrity.test.ts` pins that it survives validation, save,
 * hydration, backup, restore and migration.
 */

import test from 'node:test';
import assert from 'node:assert/strict';

import { ALL_WORDS } from '../engines/curriculum';
import type { AppState } from '../engines/types';
import {
  MAX_BACKUP_BYTES,
  SCHEMA_LIMITS,
  readAppState,
  readSettings,
  readStorageV4,
} from './schema';
import { V4_ROOT_KEY, inspectStoredV4Root, type StorageV4 } from './migrate';
import { createV4Backup, restoreV4Backup } from './backup';
import { readPickedFile } from '../import';
import type { EngineRecord } from '../memory/model/types';

const NOW = new Date('2026-12-05T12:00:00.000Z');

function memoryRecord(): EngineRecord {
  return {
    wordId: 'en-a1-0001',
    introducedAt: NOW.toISOString(),
    lastReviewAt: NOW.toISOString(),
    dueAt: NOW.toISOString(),
    reps: 5,
    lapses: 1,
    schedule: {
      stability: 31.5,
      stabilityFast: 19.4,
      difficulty: 5.2,
      state: 'review',
      scheduledDays: 10,
      learningStep: 0,
    },
    model: {
      engine: '7.0.0',
      model: 'FSRS-7',
      library: 'ts-fsrs@6.0.1',
      weights: 's:test',
      policy: 'ptest',
    },
    legacy: { exposures: 5, correct: 4, wrong: 1, lastRating: 3 },
  };
}

function state(): AppState {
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
    memory: { [ALL_WORDS[0].id]: memoryRecord() },
    reviews: [
      {
        id: 'review-1',
        wordId: ALL_WORDS[0].id,
        at: NOW.toISOString(),
        rating: 3,
        correct: true,
        source: 'review',
      },
    ],
    mistakes: [],
    bookmarks: [ALL_WORDS[0].id],
    lessons: {},
    practice: [],
    session: null,
    newByDay: { '2026-12-05': 1 },
    simulatedOffline: false,
    studyLog: [],
    lastResult: null,
    createdAt: NOW.toISOString(),
  };
}

function root(): StorageV4 {
  return {
    version: 4,
    migratedAt: NOW.toISOString(),
    source: 'v3',
    library: {
      decks: [],
      folders: [],
      gameRecords: {},
      cards: { key: 'memory:cards:all', count: 0, deckIds: [] },
    },
    learning: state(),
    legacy: { reviewLog: [], streakSkips: [] },
    settings: null,
    starterPacks: null,
    initialized: true,
    revision: 3,
    writerId: 'w-test',
    updatedAt: NOW.toISOString(),
  };
}

function withLearning(mutate: (learning: Record<string, unknown>) => void): unknown {
  const base = structuredClone(root()) as unknown as { learning: Record<string, unknown> };
  mutate(base.learning);
  return base;
}

/** The learning half on its own, for the AppState guard. */
function learningWith(mutate: (learning: Record<string, unknown>) => void): unknown {
  const base = { learning: structuredClone(state()) as unknown as Record<string, unknown> };
  mutate(base.learning);
  return base.learning;
}

const MALFORMED: { name: string; value: unknown }[] = [
  { name: 'null', value: null },
  { name: 'an array', value: [] },
  { name: 'a string', value: 'memora' },
  { name: 'an unknown version', value: { ...root(), version: 5 } },
  { name: 'a null learning', value: { ...root(), learning: null } },
  { name: 'a null memory', value: withLearning((l) => { l.memory = null; }) },
  { name: 'a string of reviews', value: withLearning((l) => { l.reviews = 'x'; }) },
  { name: 'a null prefs', value: withLearning((l) => { l.prefs = null; }) },
  { name: 'an array of lessons', value: withLearning((l) => { l.lessons = []; }) },
  {
    name: 'a session whose steps are an object',
    value: withLearning((l) => {
      l.session = { id: 's', kind: 'lesson', label: 'L', steps: {}, index: 0, answers: [], total: 1, startedAt: NOW.toISOString(), revealed: false, feedback: null, done: 0, finished: false, undo: [] };
    }),
  },
  // The state and the stability live inside `schedule` now, so the guard is
  // tested where they are: the same two malformed values, at their new place.
  { name: 'a memory record with an unknown state', value: withLearning((l) => { const schedule = (l.memory as Record<string, { schedule: Record<string, unknown> }>)[ALL_WORDS[0].id].schedule; schedule.state = 'Bogus'; }) },
  { name: 'a memory record with a string stability', value: withLearning((l) => { const schedule = (l.memory as Record<string, { schedule: Record<string, unknown> }>)[ALL_WORDS[0].id].schedule; schedule.stability = 'high'; }) },
  { name: 'a memory record keyed by a blank id', value: withLearning((l) => { l.memory = { '': memoryRecord() }; }) },
  { name: 'a review rating outside 1..4', value: withLearning((l) => { (l.reviews as Record<string, unknown>[])[0].rating = 9; }) },
  { name: 'a review whose word id contains a space', value: withLearning((l) => { (l.reviews as Record<string, unknown>[])[0].wordId = 'en-a1 0001'; }) },
  { name: 'bookmarks that are a string', value: withLearning((l) => { l.bookmarks = 'en-a1-0001'; }) },
  { name: 'a bookmark that is a 500-character id', value: withLearning((l) => { l.bookmarks = ['x'.repeat(500)]; }) },
  { name: 'newByDay that is an array', value: withLearning((l) => { l.newByDay = []; }) },
  { name: 'a study entry with a string duration', value: withLearning((l) => { l.studyLog = [{ at: NOW.toISOString(), kind: 'lesson', ms: 'long', items: 1 }]; }) },
  { name: 'a result with a string total', value: withLearning((l) => { l.lastResult = { kind: 'lesson', label: 'L', total: 'twelve', correct: 1, durationMs: 1, newWords: 0, words: [], finishedAt: NOW.toISOString() }; }) },
  { name: 'a practice mode that does not exist', value: withLearning((l) => { l.practice = [{ id: 'p', mode: 'telepathy', at: NOW.toISOString(), total: 1, correct: 1, durationMs: 1 }]; }) },
  { name: 'an oversized memory map', value: withLearning((l) => { const memory: Record<string, unknown> = {}; for (let index = 0; index < SCHEMA_LIMITS.memory + 1; index += 1) memory[ALL_WORDS[0].id + '-' + index] = memoryRecord(); l.memory = memory; }) },
  { name: 'a prototype key in memory', value: withLearning((l) => { l.memory = JSON.parse('{"__proto__":{"polluted":true}}'); }) },
  { name: 'a prototype key at the root', value: JSON.parse(JSON.stringify(root()).replace('"settings":null', '"__proto__":{"polluted":true},"settings":null')) },
];

test('D-5.1 a valid stored root passes', () => {
  assert.ok(readStorageV4(root()));
  assert.equal(inspectStoredV4Root(JSON.stringify(root())).status, 'current');
});

for (const entry of MALFORMED) {
  test(`D-5.1 refuses ${entry.name}`, () => {
    assert.equal(readStorageV4(entry.value), null);
    const inspected = inspectStoredV4Root(JSON.stringify(entry.value));
    assert.notEqual(inspected.status, 'current');
  });
}

test('D-5.1 a rejected root never replaces the live root', async () => {
  const map = new Map<string, string>();
  const storage = {
    map,
    getItem: async (key: string) => map.get(key) ?? null,
    setItem: async (key: string, value: string) => { map.set(key, value); },
    removeItem: async (key: string) => { map.delete(key); },
    getAllKeys: async () => [...map.keys()],
  };
  map.set(V4_ROOT_KEY, JSON.stringify(root()));
  const before = map.get(V4_ROOT_KEY);

  for (const entry of MALFORMED.slice(0, 8)) {
    const backup = JSON.stringify({
      format: 'memora-backup',
      version: 2,
      exportedAt: NOW.toISOString(),
      root: entry.value,
    });
    const result = await restoreV4Backup(backup, { storage, now: NOW });
    assert.equal(result.status, 'failed', `${entry.name} was accepted`);
    assert.equal(map.get(V4_ROOT_KEY), before, `${entry.name} changed the live root`);
  }
});

test('D-5.1 settings are validated field by field', () => {
  assert.ok(readSettings({ ttsEnabled: true, soundEnabled: false, librarySort: 'manual', pwaInstalled: false, offlineCacheEnabled: false, ttsReadWholeCard: false, ttsAutoPlay: true, ttsFrontVoiceLang: 'en-US', ttsBackVoiceLang: 'fa-IR', hapticsEnabled: true }));
  assert.equal(readSettings({ ttsEnabled: 'yes' }), null);
  assert.equal(readSettings({ librarySort: 'random' }), null);
  assert.ok(readSettings({ ttsFrontVoiceLang: 'fr-FR' }));
  assert.equal(readSettings({ ttsFrontVoiceLang: 'not a language tag!' }), null);
  assert.equal(readSettings([]), null);
  // A partial object from an older build is valid; the store fills defaults.
  assert.ok(readSettings({}));
  assert.equal(readSettings({ __proto__: { polluted: true } }), null);
});

test('D-5.1 the session shape is validated with the state', () => {
  const session = {
    id: 's-1',
    kind: 'lesson',
    label: 'Lesson',
    steps: [{ kind: 'intro', wordId: ALL_WORDS[0].id }],
    index: 0,
    answers: [],
    total: 1,
    startedAt: NOW.toISOString(),
    revealed: false,
    feedback: null,
    done: 0,
    finished: false,
    undo: [],
  };
  assert.ok(readAppState(learningWith((l) => { l.session = session; })));
  assert.equal(
    readAppState(learningWith((l) => { l.session = { ...session, steps: [{ kind: 'intro', wordId: '' }] }; })),
    null
  );
  // A step for a word the pack does not hold is stored state, not corruption.
  assert.ok(
    readAppState(learningWith((l) => { l.session = { ...session, steps: [{ kind: 'intro', wordId: 'en-z9-0001' }] }; }))
  );
  assert.equal(readAppState(learningWith((l) => { l.session = { ...session, total: -1 }; })), null);
});

test('D-5.2 an oversized file is refused before it is read', async () => {
  let read = false;
  const file = {
    size: MAX_BACKUP_BYTES + 1,
    text: async () => {
      read = true;
      return '{}';
    },
  };
  const result = await readPickedFile(file);
  assert.equal(result.status, 'too-large');
  assert.equal(read, false, 'nothing was read from an oversized file');
});

test('D-5.2 an oversized string is refused before JSON.parse', async () => {
  const huge = `{"format":"memora-backup","version":2,"padding":"${'x'.repeat(MAX_BACKUP_BYTES)}"}`;
  const result = await restoreV4Backup(huge, { storage: { map: new Map() } as never, now: NOW });
  assert.equal(result.status, 'failed');
  assert.match(result.status === 'failed' ? result.reason : '', /too large/i);
});

test('D-5.2 truncated, wrong-shape, array and prototype payloads are refused', async () => {
  const map = new Map<string, string>();
  const storage = {
    map,
    getItem: async (key: string) => map.get(key) ?? null,
    setItem: async (key: string, value: string) => { map.set(key, value); },
    removeItem: async (key: string) => { map.delete(key); },
    getAllKeys: async () => [...map.keys()],
  };
  map.set(V4_ROOT_KEY, JSON.stringify(root()));
  const before = map.get(V4_ROOT_KEY);

  const payloads = [
    '{"format":"memora-backup","version":2,"root":',
    JSON.stringify({ format: 'memora-backup', version: 2, root: 'not-a-root' }),
    JSON.stringify([{ format: 'memora-backup', version: 2 }]),
    '{"format":"memora-backup","version":2,"root":{"__proto__":{"polluted":true}}}',
  ];
  for (const payload of payloads) {
    const result = await restoreV4Backup(payload, { storage, now: NOW });
    assert.equal(result.status, 'failed');
    assert.equal(map.get(V4_ROOT_KEY), before);
  }
});

test('D-5.2 a real oversized file on disk is refused', async () => {
  const { writeFileSync, rmSync, statSync } = await import('node:fs');
  const { join } = await import('node:path');
  const { tmpdir } = await import('node:os');
  const path = join(tmpdir(), `memora-oversized-${Date.now()}.json`);
  writeFileSync(path, Buffer.alloc(MAX_BACKUP_BYTES + 1024, 0x20));
  try {
    const size = statSync(path).size;
    const result = await readPickedFile({ size, text: async () => '{}' });
    assert.equal(result.status, 'too-large');
  } finally {
    rmSync(path, { force: true });
  }
});
