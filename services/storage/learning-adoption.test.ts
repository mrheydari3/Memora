/**
 * D-4.4 — one storage change must lead to one adoption per tab.
 *
 * A commit announces itself twice (a `storage` event for the root write and a
 * channel message from the IndexedDB path), and a burst of saves arrives as a
 * burst of both. Before 4.4.4 every announcement ran a full read and hydration,
 * so a second tab paid forty hydrations for twenty saves. These tests count the
 * reads and the adoptions that the real subscription makes.
 */

import test from 'node:test';
import assert from 'node:assert/strict';

import {
  EXTERNAL_ADOPTION_QUIET_MS,
  initialAppState,
  readLatestLearningState,
  subscribeToLearningRoot,
  type LearningSnapshot,
} from './learning';
import { saveLearningStateToStorage, type LearningStorage } from './persistence';
import { V4_ROOT_KEY } from './migrate';

const NOW = new Date('2026-12-11T10:00:00.000Z');
const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

function snapshot(revision: number, writerId: string | null = 'tab-a'): LearningSnapshot {
  return { state: initialAppState(NOW), revision, writerId };
}

type StorageListener = (event: { key: string | null }) => void;

/**
 * The subscription is a browser feature, so the test installs the smallest
 * window that answers it, and switches the channel off: the storage path is the
 * one both browsers deliver, and the channel path shares the same scheduler.
 */
function installBrowser() {
  const listeners = new Set<StorageListener>();
  const target = globalThis as unknown as { window?: unknown; BroadcastChannel?: unknown };
  const previousWindow = target.window;
  const previousChannel = target.BroadcastChannel;
  target.window = {
    addEventListener(type: string, listener: StorageListener) {
      if (type === 'storage') listeners.add(listener);
    },
    removeEventListener(type: string, listener: StorageListener) {
      if (type === 'storage') listeners.delete(listener);
    },
  };
  target.BroadcastChannel = undefined;
  return {
    dispatch(key: string | null = V4_ROOT_KEY) {
      for (const listener of [...listeners]) listener({ key });
    },
    listenerCount: () => listeners.size,
    restore() {
      target.window = previousWindow;
      target.BroadcastChannel = previousChannel;
    },
  };
}

function memoryStorage() {
  const map = new Map<string, string>();
  const storage: LearningStorage = {
    getItem: async (key) => map.get(key) ?? null,
    setItem: async (key, value) => {
      map.set(key, value);
    },
    removeItem: async (key) => {
      map.delete(key);
    },
    getAllKeys: async () => [...map.keys()],
  };
  return storage;
}

test('D-4.4 twenty events for one commit are adopted once, from one read', async () => {
  const browser = installBrowser();
  try {
    let reads = 0;
    const adopted: number[] = [];
    const stop = subscribeToLearningRoot(
      (next) => adopted.push(next.revision),
      {
        quietMs: 5,
        read: async () => {
          reads += 1;
          return snapshot(5);
        },
      }
    );

    for (let event = 0; event < 20; event += 1) browser.dispatch();
    await sleep(60);

    assert.equal(reads, 1, 'twenty announcements of one commit must share one read');
    assert.deepEqual(adopted, [5], 'the commit must be adopted once');

    // A second burst that names the root this tab already has is not an
    // adoption at all: one small read, no change.
    for (let event = 0; event < 20; event += 1) browser.dispatch();
    await sleep(60);

    assert.equal(reads, 2, 'a second burst must not cost a read per event');
    assert.deepEqual(adopted, [5], 'an already-adopted root is never adopted again');

    stop();
    browser.dispatch();
    await sleep(60);
    assert.equal(reads, 2, 'a stopped subscription must not read');
    assert.equal(browser.listenerCount(), 0, 'a stopped subscription must release the listener');
  } finally {
    browser.restore();
  }
});

test('D-4.4 a burst during a read becomes exactly one more read, not one per event', async () => {
  const browser = installBrowser();
  try {
    let reads = 0;
    let resolveRead: ((value: LearningSnapshot | null) => void) | null = null;
    const adopted: number[] = [];
    const stop = subscribeToLearningRoot(
      (next) => adopted.push(next.revision),
      {
        quietMs: 5,
        read: () => {
          reads += 1;
          return new Promise<LearningSnapshot | null>((resolve) => {
            resolveRead = resolve;
          });
        },
      }
    );

    for (let event = 0; event < 10; event += 1) browser.dispatch();
    await sleep(40);
    assert.equal(reads, 1, 'the first burst starts one read');

    // The other tab keeps saving while that read is in flight.
    for (let event = 0; event < 30; event += 1) browser.dispatch();
    await sleep(40);
    assert.equal(reads, 1, 'events during a read must not start another read');

    resolveRead!(snapshot(6));
    await sleep(40);
    assert.equal(reads, 2, 'the burst in flight earns one more read, not thirty');
    assert.deepEqual(adopted, [6], 'the newer revision is adopted');

    resolveRead!(snapshot(7));
    await sleep(40);
    assert.deepEqual(adopted, [6, 7], 'each newer revision is adopted once');

    stop();
  } finally {
    browser.restore();
  }
});

test('D-4.4 the quiet window outlasts a commit that announces itself twice', () => {
  // A root write and its channel message are milliseconds apart. The window is
  // deliberately far below a keystroke, so latency stays invisible.
  assert.ok(EXTERNAL_ADOPTION_QUIET_MS >= 20, 'the window must cover both announcements');
  assert.ok(EXTERNAL_ADOPTION_QUIET_MS <= 120, 'the window must stay imperceptible');
});

test('D-4.4 the token is checked before the state is hydrated', async () => {
  const storage = memoryStorage();
  const saved = await saveLearningStateToStorage(initialAppState(NOW), storage);
  assert.equal(saved.ok, true);
  if (!saved.ok) return;

  const skipped = await readLatestLearningState(storage, { skipToken: saved.token });
  assert.equal(skipped, null, 'the root this tab already holds is not read again');

  const other = await readLatestLearningState(storage, {
    skipToken: { revision: saved.token.revision, writerId: 'another-tab' },
  });
  assert.notEqual(other, null, 'a root from another writer is read and adopted');
  assert.equal(other?.revision, saved.token.revision);
});
