import test from 'node:test';
import assert from 'node:assert/strict';

import { defaultV3CardState } from '../../data/v3Card';
import { STORAGE_KEYS } from '../../data/storageKeys';
import { sampleCards, sampleDecks } from '../../data/seed';
import type { FSRSCardState, ReviewLogEntry, Settings } from '../../data/types';
import { buildLessonSession } from '../engines/session';
import { localDateKey } from '../engines/format';
import {
  V4_BACKUP_CARDS_PREFIX,
  V4_BACKUP_KEY,
  V4_ROOT_KEY,
  buildLearningState,
  buildStorageV4,
  ensureV4Root,
  rollbackV4,
  writeV3Snapshot,
  type StorageKV,
  type StorageV3Snapshot,
  type StorageV4, V4_STORAGE_VERSION
} from './migrate';

const NOW = new Date('2026-12-05T12:00:00.000Z');
const DAY = 86_400_000;
const iso = (offsetDays: number) => new Date(NOW.getTime() + offsetDays * DAY).toISOString();

function memoryStorage(initial: Record<string, string> = {}) {
  const map = new Map<string, string>(Object.entries(initial));
  const storage: StorageKV & { map: Map<string, string> } = {
    map,
    getItem: async (key) => map.get(key) ?? null,
    setItem: async (key, value) => {
      map.set(key, value);
    },
    removeItem: async (key) => {
      map.delete(key);
    },
  };
  return storage;
}

const SETTINGS: Settings = {
  ttsEnabled: true,
  ttsReadWholeCard: false,
  ttsAutoPlay: true,
  ttsFrontVoiceLang: 'en-US',
  ttsBackVoiceLang: 'fa-IR',
  offlineCacheEnabled: true,
  pwaInstalled: false,
  soundEnabled: false,
  hapticsEnabled: true,
  librarySort: 'recent',
};

const reviewed: FSRSCardState = {
  ...defaultV3CardState(),
  due: iso(3),
  stability: 31.5,
  difficulty: 5.2,
  elapsed_days: 6,
  scheduled_days: 10,
  reps: 5,
  lapses: 1,
  state: 'Review',
  last_review: iso(-4),
};

const learning: FSRSCardState = {
  ...defaultV3CardState(),
  due: iso(0),
  stability: 0.4,
  difficulty: 6.1,
  elapsed_days: 0,
  scheduled_days: 1,
  reps: 1,
  lapses: 0,
  state: 'Learning',
  last_review: iso(0),
};

function fixture(): StorageV3Snapshot {
  const deck = sampleDecks[0];
  const emptyDeck = { ...sampleDecks[1], id: 'deck-empty-partial', name: 'Empty partial deck' };
  const source = sampleCards[deck.id].slice(0, 3);
  const reviewedCard = { ...source[0], fsrs: reviewed, marked: true };
  const newCard = { ...source[1] };
  const learningCard = { ...source[2], fsrs: learning };

  const reviewLog: ReviewLogEntry[] = [
    {
      cardId: reviewedCard.id,
      deckId: deck.id,
      rating: 3,
      reviewedAt: NOW.getTime() - 10 * DAY,
      elapsedMs: 3000,
      cardWasNew: true,
    },
    {
      cardId: reviewedCard.id,
      deckId: deck.id,
      rating: 1,
      reviewedAt: NOW.getTime() - 4 * DAY,
      elapsedMs: 5000,
    },
    {
      cardId: learningCard.id,
      deckId: deck.id,
      rating: 4,
      reviewedAt: NOW.getTime() - 1 * DAY,
      elapsedMs: 2000,
      cardWasNew: true,
    },
    // A card deleted after review: its history must still survive.
    {
      cardId: 'deleted-card',
      deckId: deck.id,
      rating: 2,
      reviewedAt: NOW.getTime() - 2 * DAY,
      elapsedMs: 4000,
    },
  ];

  return {
    decks: [deck, emptyDeck],
    folders: [],
    cardsByDeck: { [deck.id]: [reviewedCard, newCard, learningCard], 'deck-empty-partial': [] },
    reviewLog,
    streakSkips: [],
    settings: SETTINGS,
    gameRecords: {},
    starterPacks: { version: 1, installed: ['english-cefr-v1'] },
    initialized: true,
  };
}

async function migratedFixture() {
  const snapshot = fixture();
  const storage = memoryStorage();
  await writeV3Snapshot(storage, snapshot);
  const result = await ensureV4Root({ storage, readSnapshot: async () => snapshot, now: NOW });
  return { snapshot, storage, result };
}

test('an existing install migrates to a versioned root without touching the library', async () => {
  const { snapshot, storage, result } = await migratedFixture();
  assert.equal(result.status, 'migrated');
  if (result.status !== 'migrated') return;

  assert.equal(result.root.version, V4_STORAGE_VERSION);
  assert.deepEqual(result.root.library.decks, snapshot.decks);
  assert.equal(result.root.library.cards.count, 3);
  assert.deepEqual(result.root.library.cards.deckIds, Object.keys(snapshot.cardsByDeck));
  assert.deepEqual(
    JSON.parse(storage.map.get(STORAGE_KEYS.allCards) ?? '{}'),
    snapshot.cardsByDeck
  );
  assert.deepEqual(result.root.library.folders, snapshot.folders);
  assert.deepEqual(result.root.legacy.reviewLog, snapshot.reviewLog);
  assert.deepEqual(result.root.settings, snapshot.settings);
  assert.equal(result.root.initialized, true);
  assert.equal(result.counts.cards, 3);
  assert.equal((result.counts.reviews ?? []), 4);
});

test('reviewed cards keep their exact FSRS schedule; untouched cards stay out of memory', async () => {
  const { result, snapshot } = await migratedFixture();
  assert.equal(result.status, 'migrated');
  if (result.status !== 'migrated') return;
  const memory = result.root.learning.memory;
  const deckId = snapshot.decks[0].id;
  const [reviewedCard, newCard, learningCard] = snapshot.cardsByDeck[deckId];

  assert.equal(Object.keys(memory).length, 2);
  assert.equal(memory[newCard.id], undefined);

  const kept = memory[reviewedCard.id];
  assert.equal(kept.dueAt, reviewed.due);
  assert.equal(kept.stability, reviewed.stability);
  assert.equal(kept.difficulty, reviewed.difficulty);
  assert.equal(kept.reps, reviewed.reps);
  assert.equal(kept.lapses, reviewed.lapses);
  assert.equal(kept.state, 'review');
  assert.equal(kept.lastReviewAt, reviewed.last_review);
  // The four counters a 5.0.10 record kept are preserved as legacy data.
  assert.equal(kept.legacy?.correct, 1);
  assert.equal(kept.legacy?.wrong, 1);
  assert.equal(kept.legacy?.lastRating, 1);
  assert.equal(kept.introducedAt, new Date(NOW.getTime() - 10 * DAY).toISOString());
  assert.equal(memory[learningCard.id].state, 'learning');
});

test('every logged review becomes one event, including deleted cards', async () => {
  const { result, snapshot } = await migratedFixture();
  assert.equal(result.status, 'migrated');
  if (result.status !== 'migrated') return;
  const events = (result.root.learning.ledger ?? []);
  assert.equal(events.length, snapshot.reviewLog.length);
  assert.equal(events.filter((event) => event.wordId === 'deleted-card').length, 1);
  // The ledger is in the order the log happened, so the ratings are compared as
  // a set of answers, not as the order the v3 log happened to be written in.
  assert.deepEqual(
    [...events.map((event) => event.rating)].sort(),
    [...snapshot.reviewLog.map((entry) => entry.rating)].sort()
  );
  assert.equal(new Set(events.map((event) => event.id)).size, events.length);
});

test('new-word days, bookmarks and settings survive the upgrade', async () => {
  const { result, snapshot } = await migratedFixture();
  assert.equal(result.status, 'migrated');
  if (result.status !== 'migrated') return;
  const root = result.root;
  assert.equal(root.learning.prefs.sound, false);
  assert.equal(root.learning.prefs.offlineCache, true);
  assert.deepEqual(root.learning.bookmarks, [snapshot.cardsByDeck[snapshot.decks[0].id][0].id]);
  // The v3 log is carried across, so a word answered that day is still there to
  // read: the new-word count now projects from these rows, not from a counter.
  const introducedDay = localDateKey(NOW.getTime() - 10 * DAY);
  assert.ok((root.learning.ledger ?? []).some((row) => localDateKey(Date.parse(row.at)) === introducedDay));
  assert.equal(root.learning.prefs.onboardingComplete, true);
});

test('the backup is written and read back before the root exists', async () => {
  const snapshot = fixture();
  const storage = memoryStorage();
  await writeV3Snapshot(storage, snapshot);
  const result = await ensureV4Root({ storage, readSnapshot: async () => snapshot, now: NOW });
  assert.equal(result.status, 'migrated');

  const backup = JSON.parse(storage.map.get(V4_BACKUP_KEY) ?? '{}');
  assert.equal(backup.version, 3);
  assert.equal(backup.snapshot.cardsByDeck, undefined);
  assert.equal(backup.cards.count, 3);
  assert.equal(backup.cards.chunks, 1);
  assert.deepEqual(backup.snapshot.decks, snapshot.decks);
  assert.deepEqual(backup.snapshot.reviewLog, snapshot.reviewLog);
  const chunk = JSON.parse(storage.map.get(`${V4_BACKUP_CARDS_PREFIX}0`) ?? '{}');
  assert.equal(chunk.cards.length, 3);
  assert.equal(backup.previousRoot, null);
  assert.ok(storage.map.has(V4_ROOT_KEY));
});

test('a second boot reads the root instead of migrating again', async () => {
  const { storage, result } = await migratedFixture();
  assert.equal(result.status, 'migrated');
  const rootBefore = storage.map.get(V4_ROOT_KEY);
  const again = await ensureV4Root({
    storage,
    readSnapshot: async () => {
      throw new Error('must not read v3 again');
    },
    now: new Date(NOW.getTime() + DAY),
  });
  assert.equal(again.status, 'current');
  assert.equal(storage.map.get(V4_ROOT_KEY), rootBefore);
});

test('an in-progress session in an existing root is preserved, not rebuilt', async () => {
  const snapshot = fixture();
  const session = buildLessonSession('l-a1-01', NOW);
  assert.ok(session);
  const learningState = { ...buildLearningState(snapshot, NOW), session };
  const root: StorageV4 = { ...buildStorageV4(snapshot, NOW), learning: learningState };
  const storage = memoryStorage({ [V4_ROOT_KEY]: JSON.stringify(root) });

  const result = await ensureV4Root({ storage, readSnapshot: async () => snapshot, now: NOW });
  assert.equal(result.status, 'current');
  if (result.status !== 'current') return;
  assert.equal(result.root.learning.session?.id, session.id);
  assert.equal(result.root.learning.session?.index, session.index);
  assert.equal(result.root.learning.memory['en-a1-0001']?.dueAt, learningState.memory['en-a1-0001']?.dueAt);
});

test('a corrupt root is preserved and never replaced by a legacy migration', async () => {
  const snapshot = fixture();
  const raw = '{not json';
  const storage = memoryStorage({ [V4_ROOT_KEY]: raw });
  const result = await ensureV4Root({ storage, readSnapshot: async () => snapshot, now: NOW });
  assert.equal(result.status, 'failed');
  assert.match(result.status === 'failed' ? result.reason : '', /corrupt|preserved/i);
  assert.equal(storage.map.get(V4_ROOT_KEY), raw);
  assert.equal(storage.map.has(V4_BACKUP_KEY), false);
  assert.equal(storage.map.get(STORAGE_KEYS.decks), undefined);
});

test('an unknown-version root is refused and preserved instead of being migrated over', async () => {
  const snapshot = fixture();
  const raw = JSON.stringify({ version: 99, future: { learning: true } });
  const storage = memoryStorage({ [V4_ROOT_KEY]: raw });
  const result = await ensureV4Root({ storage, readSnapshot: async () => snapshot, now: NOW });
  assert.equal(result.status, 'failed');
  assert.match(result.status === 'failed' ? result.reason : '', /unsupported|version 99/i);
  assert.equal(storage.map.get(V4_ROOT_KEY), raw);
  assert.equal(storage.map.has(V4_BACKUP_KEY), false);
});

test('rollback restores every v3 key exactly and removes the root', async () => {
  const { snapshot, storage, result } = await migratedFixture();
  assert.equal(result.status, 'migrated');
  const originalBackup = storage.map.get(V4_BACKUP_KEY);

  // Simulate the app writing legacy keys after the upgrade.
  await storage.setItem(STORAGE_KEYS.decks, '[]');
  await storage.setItem(STORAGE_KEYS.reviewLog, '[]');

  const rolled = await rollbackV4({ storage });
  assert.equal(rolled.status, 'rolled-back');
  if (rolled.status !== 'rolled-back') return;
  assert.equal(rolled.counts.decks, snapshot.decks.length);
  assert.equal((rolled.counts.reviews ?? []), snapshot.reviewLog.length);

  assert.deepEqual(JSON.parse(storage.map.get(STORAGE_KEYS.decks) ?? '[]'), snapshot.decks);
  assert.deepEqual(JSON.parse(storage.map.get(STORAGE_KEYS.allCards) ?? '{}'), snapshot.cardsByDeck);
  assert.deepEqual(JSON.parse(storage.map.get(STORAGE_KEYS.reviewLog) ?? '[]'), snapshot.reviewLog);
  assert.deepEqual(JSON.parse(storage.map.get(STORAGE_KEYS.folders) ?? '[]'), snapshot.folders);
  assert.deepEqual(JSON.parse(storage.map.get(STORAGE_KEYS.settings) ?? 'null'), snapshot.settings);
  assert.equal(storage.map.get(STORAGE_KEYS.initialized), '1');
  assert.equal(storage.map.get(V4_ROOT_KEY), undefined);
  // The backup stays for a second attempt or a manual recovery.
  assert.equal(storage.map.get(V4_BACKUP_KEY), originalBackup);
});

test('the full 5,746-card install keeps every value inside Android storage limits', async () => {
  const snapshot: StorageV3Snapshot = {
    ...fixture(),
    decks: sampleDecks,
    cardsByDeck: sampleCards,
    reviewLog: [],
    initialized: true,
  };
  const storage = memoryStorage();
  const result = await ensureV4Root({ storage, readSnapshot: async () => snapshot, now: NOW });
  assert.equal(result.status, 'migrated');
  if (result.status !== 'migrated') return;

  const rootBytes = (storage.map.get(V4_ROOT_KEY) ?? '').length;
  assert.ok(rootBytes < 1_000_000, `root is ${rootBytes} bytes; it must stay small`);
  const manifest = JSON.parse(storage.map.get(V4_BACKUP_KEY) ?? '{}');
  assert.equal(manifest.cards.count, 5746);
  assert.equal(manifest.cards.chunks, 58);
  for (let index = 0; index < manifest.cards.chunks; index += 1) {
    const bytes = (storage.map.get(`${V4_BACKUP_CARDS_PREFIX}${index}`) ?? '').length;
    assert.ok(bytes < 2_000_000, `chunk ${index} is ${bytes} bytes`);
  }
});

test('rollback with no backup is a no-op, not a wipe', async () => {
  const storage = memoryStorage({ [STORAGE_KEYS.decks]: '[]' });
  const rolled = await rollbackV4({ storage });
  assert.equal(rolled.status, 'no-backup');
  assert.equal(storage.map.get(STORAGE_KEYS.decks), '[]');
});

test('a fresh install is left for the seeder: no root, no backup', async () => {
  const storage = memoryStorage();
  const result = await ensureV4Root({
    storage,
    readSnapshot: async () => ({
      decks: [],
      folders: [],
      cardsByDeck: {},
      reviewLog: [],
      streakSkips: [],
      settings: null,
      gameRecords: {},
      starterPacks: null,
      initialized: false,
    }),
    now: NOW,
  });
  assert.equal(result.status, 'fresh');
  assert.equal(storage.map.size, 0);
});

test('a failed read leaves the legacy data alone', async () => {
  const storage = memoryStorage({ [STORAGE_KEYS.decks]: '[{"id":"x"}]' });
  const result = await ensureV4Root({
    storage,
    readSnapshot: async () => {
      throw new Error('disk unavailable');
    },
    now: NOW,
  });
  assert.equal(result.status, 'failed');
  assert.equal(storage.map.get(STORAGE_KEYS.decks), '[{"id":"x"}]');
  assert.equal(storage.map.has(V4_ROOT_KEY), false);
});
