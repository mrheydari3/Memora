import test from 'node:test';
import assert from 'node:assert/strict';

import { ALL_WORDS } from '../engines/curriculum';
import type { AppState, LedgerEvent } from '../engines/types';
import type { EngineRecord } from '../memory/model/types';
import {
  V4_PROGRESS_PREFIX,
  V4_ROOT_TEMP_KEY,
  hydrateLearningState,
  resetCommittedRootCache,
  resetLearningSaveBackoff,
  SAVE_PAUSE_RETRY_MS,
  saveLearningStateToStorage,
  trimStaleProgress,
  type LearningStorage,
} from './persistence';
import {
  V4_BACKUP_CARDS_PREFIX,
  V4_BACKUP_KEY,
  V4_CHUNK_PREFIX,
  V4_ROOT_KEY,
  type StorageV4,
} from './migrate';
import { STORE_KEY_PREFIX, STORE_VERSION } from '../../services/storage/storeKeys';

const NOW = new Date('2026-12-05T12:00:00.000Z');

function quotaError(limit = 5 * 1024 * 1024): Error {
  const error = new Error('The quota has been exceeded.');
  error.name = 'QuotaExceededError';
  Object.assign(error, { code: 22, quota: limit });
  return error;
}

type StubOptions = {
  totalLimit?: number;
  perKeyLimit?: number;
  failRootWrites?: boolean;
};

function memoryStorage(initial: Record<string, string> = {}, options: StubOptions = {}) {
  const map = new Map<string, string>(Object.entries(initial));
  const writes: { key: string; bytes: number }[] = [];

  const totalAfter = (key: string, value: string) => {
    let total = 0;
    for (const [entryKey, entryValue] of map) {
      total += entryKey.length + (entryKey === key ? value.length : entryValue.length);
    }
    if (!map.has(key)) total += key.length + value.length;
    return total;
  };

  const storage: LearningStorage & { map: Map<string, string>; writes: typeof writes } = {
    map,
    writes,
    getItem: async (key) => map.get(key) ?? null,
    setItem: async (key, value) => {
      if (options.failRootWrites && (key === V4_ROOT_KEY || key === V4_ROOT_TEMP_KEY)) {
        throw quotaError(options.totalLimit);
      }
      if (options.perKeyLimit !== undefined && value.length > options.perKeyLimit) {
        throw quotaError(options.perKeyLimit);
      }
      if (options.totalLimit !== undefined && totalAfter(key, value) > options.totalLimit) {
        throw quotaError(options.totalLimit);
      }
      map.set(key, value);
      writes.push({ key, bytes: value.length });
    },
    removeItem: async (key) => {
      map.delete(key);
    },
    getAllKeys: async () => [...map.keys()],
    multiRemove: async (keys) => {
      for (const key of keys) map.delete(key);
    },
  };
  return storage;
}

const RECORD_IDENTITY = {
  engine: '7.0.0',
  model: 'FSRS-7',
  library: 'ts-fsrs@6.0.1',
  weights: 's:test',
  policy: 'ptest',
} as const;

function memoryRecord(index: number): EngineRecord {
  const due = new Date(NOW.getTime() + index * 86_400_000).toISOString();
  return {
    introducedAt: due,
    lastReviewAt: due,
    dueAt: due,
    reps: 5,
    lapses: 1,
      stability: 31.5,
      stabilityFast: 19.4,
      difficulty: 5.2,
      state: 'review',
      scheduledDays: 10,
      learningStep: 0,
    model: RECORD_IDENTITY,
    legacy: { exposures: 5, correct: 4, wrong: 1, lastRating: 3 },
  };
}

function stateWith(memoryCount: number, reviewCount = memoryCount): AppState {
  const memory: Record<string, EngineRecord> = {};
  ALL_WORDS.slice(0, memoryCount).forEach((word, index) => {
    memory[word.id] = memoryRecord(index);
  });
  // The history is the ledger's (WP-07): one answer row per review the fixture
  // used to write, same count, same instants.
  const ledger: LedgerEvent[] = Array.from({ length: reviewCount }, (_, index) => ({
    seq: index + 1,
    id: `review-${index}`,
    key: `k-review-${index}`,
    wordId: ALL_WORDS[index % ALL_WORDS.length].id,
    at: new Date(NOW.getTime() - index * 60_000).toISOString(),
    kind: 'answer',
    source: 'review',
    rating: 3,
    correct: true,
    exercise: 'rate',
    stateBefore: 'Review',
  }));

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
    memory,
    ledger,
    ledgerHead: reviewCount,
    bookmarks: [],
    lessons: {},
    practice: [],
    session: null,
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
  };
}

test('a full 5,746-word root is written as bounded chunks and hydrates exactly', async () => {
  const oldState = stateWith(0, 0);
  const storage = memoryStorage({ [V4_ROOT_KEY]: JSON.stringify(rootFor(oldState)) }, {
    perKeyLimit: 300_000,
    totalLimit: 20_000_000,
  });
  const state = stateWith(ALL_WORDS.length, ALL_WORDS.length);

  const result = await saveLearningStateToStorage(state, storage);
  assert.equal(result.ok, true);
  if (!result.ok) return;

  assert.equal(result.mode, 'chunked');
  assert.ok(result.rootBytes > 2_000_000, `full root was only ${result.rootBytes} bytes`);
  assert.ok(result.payloadBytes < 10_000, `root shell was ${result.payloadBytes} bytes`);

  const rootRaw = storage.map.get(V4_ROOT_KEY) ?? '';
  assert.ok(rootRaw.length < 10_000);
  const root = JSON.parse(rootRaw) as StorageV4;
  assert.equal(root.progress?.version, 2);
  if (root.progress?.version !== 2) return;
  assert.equal(root.progress.memory.count, 5746);
  assert.equal(root.progress.memory.keys.length, 58);
  assert.ok(root.progress.ledger, 'the history is a chunked part of the root');
  assert.equal(root.progress.ledger.count, 5746);
  assert.equal(root.progress.ledger.keys.length, 58);
  assert.equal((root.progress.reviews?.count ?? 0), 0, '5.1.0 writes no review rows');
  assert.deepEqual(root.learning.memory, {});
  assert.deepEqual((root.learning.ledger ?? []), []);

  const chunkKeys = [...storage.map.keys()].filter(
    (key) => key.startsWith(V4_PROGRESS_PREFIX) || key.startsWith(V4_CHUNK_PREFIX)
  );
  assert.ok(chunkKeys.length > 100, `expected chunk keys, found ${chunkKeys.length}`);
  for (const key of chunkKeys) {
    assert.ok((storage.map.get(key) ?? '').length < 300_000, `${key} exceeded the key budget`);
  }

  const hydrated = await hydrateLearningState(root, storage);
  assert.equal(Object.keys(hydrated.memory).length, 5746);
  assert.equal((hydrated.ledger ?? []).length, 5746);
  assert.deepEqual(hydrated.memory['en-a1-0001'], state.memory['en-a1-0001']);
  assert.equal(hydrated.memory[ALL_WORDS[0].id].dueAt, state.memory[ALL_WORDS[0].id].dueAt);
});

test('legacy streak skips hydrate into v4 state without touching history', async () => {
  const root = rootFor(stateWith(0, 0));
  root.legacy.streakSkips = [
    { date: '2026-12-04', weekKey: '2026-W49', createdAt: NOW.getTime() },
  ];

  const hydrated = await hydrateLearningState(root, memoryStorage());
  assert.deepEqual(hydrated.streakSkips, [
    { date: '2026-12-04', weekKey: '2026-W49', createdAt: NOW.getTime() },
  ]);
  assert.deepEqual((hydrated.ledger ?? []), []);
  assert.deepEqual(hydrated.memory, {});
});

test('a fresh install creates its first root on the first save', async () => {
  const storage = memoryStorage();
  const state = stateWith(1, 1);
  const result = await saveLearningStateToStorage(state, storage);
  assert.equal(result.ok, true);
  if (!result.ok) return;
  assert.equal(result.mode, 'root');
  const root = JSON.parse(storage.map.get(V4_ROOT_KEY) ?? '{}') as StorageV4;
  assert.equal(root.source, 'fresh');
  assert.equal(Object.keys(root.learning.memory).length, 1);
  assert.equal((root.learning.ledger ?? []).length, 1);
});

test('a quota failure reports the real error and leaves the previous root intact', async () => {
  const oldState = stateWith(2, 1);
  const oldRoot = JSON.stringify(rootFor(oldState));
  const storage = memoryStorage({ [V4_ROOT_KEY]: oldRoot }, { failRootWrites: true });
  const next = stateWith(3, 2);

  const result = await saveLearningStateToStorage(next, storage);
  assert.equal(result.ok, false);
  if (result.ok) return;

  assert.equal(result.error.name, 'QuotaExceededError');
  assert.equal(result.error.code, 22);
  assert.equal(result.error.quotaExceeded, true);
  assert.ok(result.error.message.length > 0);
  assert.ok(result.rootBytes > 0);
  assert.ok(result.error.stage.length > 0);
  assert.equal(result.prunedBackup, false);
  assert.deepEqual(result.trimmed, { progressKeys: 0, backup: false });

  assert.equal(storage.map.get(V4_ROOT_KEY), oldRoot);
  assert.equal(storage.map.has(V4_ROOT_TEMP_KEY), false);
  assert.deepEqual(JSON.parse(oldRoot).learning.memory['en-a1-0001'], oldState.memory['en-a1-0001']);
});

test('a quota failure prunes the old backup and retries once successfully', async () => {
  const oldState = stateWith(1, 0);
  const oldRoot = JSON.stringify(rootFor(oldState));
  const backupManifest = JSON.stringify({
    version: 3,
    createdAt: NOW.toISOString(),
    snapshot: {},
    cards: { prefix: V4_BACKUP_CARDS_PREFIX, chunks: 5, count: 500, deckIds: [] },
    previousRoot: null,
  });
  const initial: Record<string, string> = { [V4_ROOT_KEY]: oldRoot, [V4_BACKUP_KEY]: backupManifest };
  for (let index = 0; index < 5; index += 1) {
    initial[`${V4_BACKUP_CARDS_PREFIX}${index}`] = 'x'.repeat(20_000);
  }
  // The backup makes a temp-root write fail; removing it makes the retry fit.
  const storage = memoryStorage(initial, { totalLimit: 103_000 });
  const next = stateWith(20, 20);

  const result = await saveLearningStateToStorage(next, storage);
  assert.equal(result.ok, true);
  if (!result.ok) return;

  assert.equal(result.prunedBackup, true);
  assert.equal(result.trimmed.backup, true);
  assert.equal(result.mode, 'root');
  assert.equal(storage.map.has(V4_BACKUP_KEY), false);
  assert.equal(storage.map.has(`${V4_BACKUP_CARDS_PREFIX}0`), false);
  const root = JSON.parse(storage.map.get(V4_ROOT_KEY) ?? '{}') as StorageV4;
  assert.ok(root.backupPrunedAt);
  assert.deepEqual(root.learning.memory['en-a1-0020'], next.memory['en-a1-0020']);
});

test('a chunk failure removes its new generation and keeps the old root readable', async () => {
  const oldState = stateWith(1, 0);
  const oldRoot = JSON.stringify(rootFor(oldState));
  const storage = memoryStorage({ [V4_ROOT_KEY]: oldRoot }, { perKeyLimit: 100 });
  const next = stateWith(2500, 2500);

  const result = await saveLearningStateToStorage(next, storage);
  assert.equal(result.ok, false);
  if (result.ok) return;

  assert.equal(result.mode, 'chunked');
  assert.equal(result.error.quotaExceeded, true);
  assert.match(result.error.stage, /chunk|root/);
  assert.equal(storage.map.get(V4_ROOT_KEY), oldRoot);
  assert.equal(storage.map.has(V4_ROOT_TEMP_KEY), false);
  assert.equal([...storage.map.keys()].some((key) => key.startsWith(V4_PROGRESS_PREFIX)), false);
});

test('a missing chunk fails hydration instead of emptying memory', async () => {
  const storage = memoryStorage(
    { [V4_ROOT_KEY]: JSON.stringify(rootFor(stateWith(0, 0))) },
    { perKeyLimit: 300_000, totalLimit: 20_000_000 }
  );
  const result = await saveLearningStateToStorage(stateWith(2500, 2500), storage);
  assert.equal(result.ok, true);
  const root = JSON.parse(storage.map.get(V4_ROOT_KEY) ?? '{}') as StorageV4;
  assert.ok(root.progress);

  storage.map.delete(root.progress.version === 2 ? root.progress.memory.keys[0] : `${root.progress.memory.prefix}0`);
  await assert.rejects(() => hydrateLearningState(root, storage), /missing/);
});

test('quota cleanup removes only stale progress generations and keeps the backup', async () => {
  const base = rootFor(stateWith(1, 0));
  const root: StorageV4 = {
    ...base,
    progress: {
      version: 1,
      generation: 'current',
      prefix: `${STORE_KEY_PREFIX}:progress:current:`,
      memory: { prefix: `${STORE_KEY_PREFIX}:progress:current:m:`, chunks: 0, count: 0 },
      reviews: { prefix: `${STORE_KEY_PREFIX}:progress:current:r:`, chunks: 0, count: 0 },
    },
  };
  const storage = memoryStorage({
    [`${STORE_KEY_PREFIX}:progress:old:m:0`]: 'stale',
    [`${STORE_KEY_PREFIX}:progress:current:m:0`]: 'current',
    [V4_BACKUP_KEY]: 'backup',
  });

  const removed = await trimStaleProgress(storage, root);
  assert.equal(removed, 1);
  assert.equal(storage.map.has(`${STORE_KEY_PREFIX}:progress:old:m:0`), false);
  assert.equal(storage.map.has(`${STORE_KEY_PREFIX}:progress:current:m:0`), true);
  assert.equal(storage.map.has(V4_BACKUP_KEY), true);
});

test('a stale tab is rejected instead of overwriting a newer root', async () => {
  const storage = memoryStorage();
  const first = stateWith(1, 0);
  const base = await saveLearningStateToStorage(first, storage);
  assert.equal(base.ok, true);
  if (!base.ok) return;

  const tabA = { ...first, bookmarks: ['en-a1-0001'] };
  const tabB = { ...first, bookmarks: ['en-a1-0002'] };
  const [a, b] = await Promise.all([
    saveLearningStateToStorage(tabA, storage, base.revision),
    saveLearningStateToStorage(tabB, storage, base.revision),
  ]);

  assert.equal(a.ok, true);
  assert.equal(b.ok, false);
  if (b.ok) return;
  assert.equal(b.conflict, true);
  const root = JSON.parse(storage.map.get(V4_ROOT_KEY) ?? '{}') as StorageV4;
  assert.deepEqual(root.learning.bookmarks, ['en-a1-0001']);
  assert.equal(root.revision, base.revision + 1);
});

test('the synchronous monolith save lands before the caller yields', async () => {
  const storage = memoryStorage();
  const map = new Map<string, string>();
  const syncStorage = {
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => {
      map.set(key, value);
    },
    removeItem: (key: string) => {
      map.delete(key);
    },
  };
  const previousWindow = (globalThis as { window?: unknown }).window;
  (globalThis as { window?: unknown }).window = { localStorage: syncStorage };
  try {
    const state = { ...stateWith(1, 0), bookmarks: ['en-a1-0001'] };
    const pending = saveLearningStateToStorage(state, storage);
    // The answer is already readable before the promise settles, which is what
    // makes a same-turn reload resume the answered step.
    const written = JSON.parse(map.get(V4_ROOT_KEY) ?? '{}') as StorageV4;
    assert.deepEqual(written.learning.bookmarks, ['en-a1-0001']);
    assert.ok(written.revision);
    assert.equal((await pending).ok, true);
  } finally {
    (globalThis as { window?: unknown }).window = previousWindow;
  }
});

test('D-1.10 a failed synchronous swap does not leave the temp root behind', async () => {
  // The async path must fail too, otherwise it succeeds and the temp is moot.
  const storage = memoryStorage({}, { failRootWrites: true });
  const map = new Map<string, string>();
  const syncStorage = {
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => {
      // The temp write succeeds; the swap to the root key is what fails.
      if (key === V4_ROOT_KEY) throw quotaError();
      map.set(key, value);
    },
    removeItem: (key: string) => {
      map.delete(key);
    },
  };
  const previousWindow = (globalThis as { window?: unknown }).window;
  (globalThis as { window?: unknown }).window = { localStorage: syncStorage };
  try {
    const result = await saveLearningStateToStorage(stateWith(2, 0), storage);
    assert.equal(result.ok, false);
    assert.equal(
      map.has(V4_ROOT_TEMP_KEY),
      false,
      'the temp value does not survive a failed swap'
    );
  } finally {
    (globalThis as { window?: unknown }).window = previousWindow;
  }
});

test('D-1.8 repeated storage failures stop attempting the full serialisation', async () => {
  resetLearningSaveBackoff();
  const storage = memoryStorage({}, { failRootWrites: true });
  let attempts = 0;
  const counted = {
    ...storage,
    setItem: async (key: string, value: string) => {
      attempts += 1;
      return storage.setItem(key, value);
    },
  };
  const state = stateWith(30, 30);

  for (let index = 0; index < 3; index += 1) {
    const result = await saveLearningStateToStorage(state, counted);
    assert.equal(result.ok, false);
  }
  const attemptsAtPause = attempts;
  assert.ok(attemptsAtPause > 0);

  for (let index = 0; index < 3; index += 1) {
    const result = await saveLearningStateToStorage(state, counted);
    assert.equal(result.ok, false);
    if (!result.ok) assert.equal(result.error.stage, 'backoff');
  }
  assert.equal(attempts, attemptsAtPause, 'paused saves do not touch storage');

  // A smaller payload is worth one more attempt: the learner may have freed
  // space or removed data, and the goal of the pause is to stop doomed work.
  await saveLearningStateToStorage(stateWith(1, 1), counted);
  assert.ok(attempts > attemptsAtPause, 'a smaller state resumes trying');
  resetLearningSaveBackoff();
});

test('a library moved to IndexedDB never writes its chunks into the local quota', async () => {
  const storage = memoryStorage();
  const withBulk = { ...storage, bulk: 'indexeddb' as const };
  const syncMap = new Map<string, string>();
  const syncStorage = {
    getItem: (key: string) => syncMap.get(key) ?? null,
    setItem: (key: string, value: string) => {
      syncMap.set(key, value);
    },
    removeItem: (key: string) => {
      syncMap.delete(key);
    },
  };
  const previousWindow = (globalThis as { window?: unknown }).window;
  (globalThis as { window?: unknown }).window = { localStorage: syncStorage };
  try {
    // Large enough to be chunked, which is the shape that used to overflow the
    // 5 MiB local quota after the library had already moved off localStorage.
    const result = await saveLearningStateToStorage(stateWith(2500, 2500), withBulk);
    assert.equal(result.ok, true);
    if (!result.ok) return;
    assert.equal(result.mode, 'chunked');
    const isChunk = (key: string) =>
      key.startsWith(V4_PROGRESS_PREFIX) || key.startsWith(V4_CHUNK_PREFIX);
    const localChunks = [...syncMap.keys()].filter(isChunk);
    assert.deepEqual(localChunks, [], 'the synchronous localStorage shortcut must not run');
    assert.ok([...storage.map.keys()].some(isChunk), 'the split store received the chunks');
  } finally {
    (globalThis as { window?: unknown }).window = previousWindow;
    resetLearningSaveBackoff();
  }
});

test('D-1.8b the pause probes storage again after the recovery window', async () => {
  resetLearningSaveBackoff();
  const storage = memoryStorage({}, { failRootWrites: true });
  const state = stateWith(30, 30);

  for (let index = 0; index < 3; index += 1) {
    const result = await saveLearningStateToStorage(state, storage);
    assert.equal(result.ok, false);
  }
  const paused = await saveLearningStateToStorage(state, storage);
  assert.equal(paused.ok, false);
  if (!paused.ok) assert.equal(paused.error.stage, 'backoff');

  const realNow = Date.now;
  try {
    // The learner freed space (or the browser did). Waiting out the window is
    // enough: no reload and no lost answers.
    Date.now = () => realNow() + SAVE_PAUSE_RETRY_MS + 1;
    const retried = await saveLearningStateToStorage(state, storage);
    assert.equal(retried.ok, false, 'the probe still reports the real failure');
    if (!retried.ok) {
      assert.notEqual(retried.error.stage, 'backoff', 'the window re-enables a real attempt');
    }
  } finally {
    Date.now = realNow;
    resetLearningSaveBackoff();
  }
});

test('D-4.2 a second answer re-uses the root it just committed', async () => {
  resetCommittedRootCache();
  const storage = memoryStorage();
  const map = new Map<string, string>();
  const syncStorage = {
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => {
      map.set(key, value);
    },
    removeItem: (key: string) => {
      map.delete(key);
    },
  };
  const previousWindow = (globalThis as { window?: unknown }).window;
  (globalThis as { window?: unknown }).window = { localStorage: syncStorage };
  const realParse = JSON.parse;
  let rootParses = 0;
  try {
    const first = await saveLearningStateToStorage(stateWith(1, 0), storage);
    assert.equal(first.ok, true);

    JSON.parse = ((text: string, reviver?: unknown) => {
      if (typeof text === 'string' && text.includes('"revision"')) rootParses += 1;
      return realParse(text, reviver as never);
    }) as typeof JSON.parse;

    // Same bytes on disk: the answer plans from the object it wrote.
    const second = await saveLearningStateToStorage(stateWith(1, 0), storage);
    assert.equal(second.ok, true);
    assert.equal(rootParses, 0, 'the root this tab committed is not parsed again');

    // A foreign tab commits: the bytes change, so the root is read again and the
    // stale save is refused rather than overwriting it.
    const foreign = realParse(map.get(V4_ROOT_KEY) ?? '{}') as StorageV4;
    foreign.revision = (foreign.revision ?? 0) + 1;
    foreign.writerId = 'another-tab';
    map.set(V4_ROOT_KEY, JSON.stringify(foreign));
    const third = await saveLearningStateToStorage(stateWith(1, 0), storage);
    assert.equal(rootParses, 1, 'a changed root is parsed exactly once');
    assert.equal(third.ok, false);
    if (!third.ok) assert.equal(third.conflict, true);
  } finally {
    JSON.parse = realParse;
    (globalThis as { window?: unknown }).window = previousWindow;
    resetCommittedRootCache();
  }
});

test('a chunked answer save is also durable before the next render', async () => {
  const storage = memoryStorage();
  const syncStorage = {
    getItem: (key: string) => storage.map.get(key) ?? null,
    setItem: (key: string, value: string) => {
      storage.map.set(key, value);
    },
    removeItem: (key: string) => {
      storage.map.delete(key);
    },
  };
  const previousWindow = (globalThis as { window?: unknown }).window;
  (globalThis as { window?: unknown }).window = { localStorage: syncStorage };
  try {
    const state = stateWith(2500, 2500);
    const pending = saveLearningStateToStorage(state, storage);
    const written = JSON.parse(storage.map.get(V4_ROOT_KEY) ?? '{}') as StorageV4;
    assert.ok(written.progress);
    assert.equal(written.learning.memory && Object.keys(written.learning.memory).length, 0);
    const result = await pending;
    assert.equal(result.ok, true);
    if (!result.ok) return;
    assert.equal(result.mode, 'chunked');
    const hydrated = await hydrateLearningState(written, storage);
    assert.equal(Object.keys(hydrated.memory).length, 2500);
  } finally {
    (globalThis as { window?: unknown }).window = previousWindow;
  }
});
