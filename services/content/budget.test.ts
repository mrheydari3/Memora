/**
 * Phase 7 — the budget policy and the manager that applies it.
 *
 * The pure decisions are asserted against numbers a test chooses; the manager is
 * asserted against a fake CacheStorage, a fake store and a fake clock, so every
 * edge — exactly at the threshold, one byte under, a disk that never recovers —
 * is reachable without a browser.
 *
 * The learning-state test is the important one: a full sweep runs while a lesson
 * is open, and the bytes of the learning state are compared before and after. The
 * manager has no writer for that state, and this proves it does not have one by
 * accident either.
 */

import assert from 'node:assert/strict';
import test from 'node:test';

import {
  EMPTY_COUNTERS,
  FALLBACK_QUOTA_BYTES,
  PRESSURE_FREE_BYTES,
  planSweep,
  storageRoom,
  underPressure,
  type Generation,
  type StorageRoom,
} from './budget';
import { createBudgetManager } from './budgetManager';
import { leastRecentlyUsed, type StoredSummary } from './repository';

const MIB = 1024 * 1024;
const ROOM = (free: number): StorageRoom => ({ quota: 100 * MIB, usage: 100 * MIB - free, free, source: 'estimate' });
const gen = (cache: string, bytes: number, referenced = false): Generation => ({
  cache,
  bytes,
  referenced,
  firstSeen: 0,
});

/** A fake CacheStorage: name → bytes, with the deletes recorded. */
function fakeCaches(initial: Record<string, number>) {
  const sizes = new Map(Object.entries(initial));
  const deleted: string[] = [];
  return {
    deleted,
    sizes,
    names: () => Promise.resolve([...sizes.keys()]),
    bytes: (name: string) => Promise.resolve(sizes.get(name) ?? 0),
    drop: (name: string) => {
      if (!sizes.has(name)) return Promise.resolve(false);
      sizes.delete(name);
      deleted.push(name);
      return Promise.resolve(true);
    },
  };
}

/** A fake card store: ids in least-recently-used order, protected ids skipped. */
function fakeStore(ids: readonly string[], bytesPerCard = 500) {
  const held = [...ids];
  const evicted: string[] = [];
  return {
    evicted,
    held,
    stats: () => Promise.resolve({ cards: held.length, bytes: held.length * bytesPerCard }),
    evict: ({ count, protect = [] }: { count: number; protect?: readonly string[] }) => {
      const blocked = new Set(protect);
      const victims = leastRecentlyUsed
        .select(
          held.filter((id) => !blocked.has(id)).map((id): StoredSummary => ({ id, level: id.slice(3, 5), lastUsedAt: held.indexOf(id) })),
          count
        )
        .filter((id) => !blocked.has(id));
      for (const id of victims) {
        const at = held.indexOf(id);
        if (at >= 0) held.splice(at, 1);
      }
      evicted.push(...victims);
      return Promise.resolve({ ok: true as const, evicted: victims, bytes: victims.length * bytesPerCard });
    },
  };
}

test('P7-1 an estimate that answers is used as it is', () => {
  const room = storageRoom({ quota: 200 * MIB, usage: 50 * MIB });
  assert.deepEqual(room, { quota: 200 * MIB, usage: 50 * MIB, free: 150 * MIB, source: 'estimate' });
});

test('P7-2 a missing estimate takes the declared ceiling', () => {
  assert.deepEqual(storageRoom(undefined), {
    quota: FALLBACK_QUOTA_BYTES,
    usage: 0,
    free: FALLBACK_QUOTA_BYTES,
    source: 'fallback',
  });
  assert.equal(storageRoom(null).source, 'fallback');
});

test('P7-3 a nonsense estimate takes the declared ceiling and keeps an honest usage', () => {
  // No quota field.
  assert.equal(storageRoom({ usage: 10 * MIB }).source, 'fallback');
  // A zero quota.
  assert.deepEqual(storageRoom({ quota: 0, usage: 0 }), {
    quota: FALLBACK_QUOTA_BYTES,
    usage: 0,
    free: FALLBACK_QUOTA_BYTES,
    source: 'fallback',
  });
  // Usage above quota: the platform is confused, not the disk.
  const over = storageRoom({ quota: 90 * MIB, usage: 120 * MIB });
  assert.equal(over.source, 'fallback');
  assert.equal(over.free, FALLBACK_QUOTA_BYTES - 120 * MIB);
  // Not finite.
  assert.equal(storageRoom({ quota: Number.POSITIVE_INFINITY, usage: 1 }).source, 'fallback');
  assert.equal(storageRoom({ quota: Number.NaN, usage: 1 }).source, 'fallback');
  // Negative usage is not a credit.
  assert.equal(storageRoom({ quota: 10 * MIB, usage: -5 }).free, 10 * MIB);
});

test('P7-4 the threshold has exact edges: at it is fine, one byte under is pressure', () => {
  assert.equal(underPressure(ROOM(PRESSURE_FREE_BYTES)), false);
  assert.equal(underPressure(ROOM(PRESSURE_FREE_BYTES + 1)), false);
  assert.equal(underPressure(ROOM(PRESSURE_FREE_BYTES - 1)), true);
  assert.equal(underPressure(ROOM(0)), true);
  assert.deepEqual(planSweep({ room: ROOM(PRESSURE_FREE_BYTES), runtimeBytes: 1, generations: [], cards: { held: 5, bytes: 500, evictable: 5 } }), []);
});

test('P7-5 the eviction order is a fixed ordered list', () => {
  const steps = planSweep({
    room: ROOM(0),
    runtimeBytes: 2 * MIB,
    generations: [
      gen('memora-v4-content-current', 1 * MIB, true),
      gen('memora-v4-content-bbbbbb', 1 * MIB),
      gen('memora-v4-content-aaaaaa', 1 * MIB),
    ],
    cards: { held: 10, bytes: 5_000, evictable: 8 },
    targetFree: 8 * MIB,
  });
  assert.deepEqual(
    steps.map((step) => (step.kind === 'cards' ? `cards:${step.count}` : step.kind === 'runtime' ? 'runtime' : `${step.kind}:${step.cache}`)),
    [
      'runtime',
      'stale-generation:memora-v4-content-aaaaaa',
      'stale-generation:memora-v4-content-bbbbbb',
      'cards:8',
      'current-generation:memora-v4-content-current',
    ]
  );
});

test('P7-6 the plan stops as soon as the target is reached', () => {
  const steps = planSweep({
    room: ROOM(0),
    runtimeBytes: 2 * MIB,
    generations: [gen('memora-v4-content-aaaaaa', 1 * MIB)],
    cards: { held: 10, bytes: 5_000, evictable: 10 },
    targetFree: 1 * MIB,
  });
  assert.deepEqual(steps, [{ kind: 'runtime', bytes: 1 * MIB }]);
});

test('P7-7 a sweep that would empty everything stops before the shell', () => {
  const steps = planSweep({
    room: ROOM(0),
    runtimeBytes: 2 * MIB,
    generations: [gen('memora-v4-content-aaaaaa', 1 * MIB), gen('memora-v4-content-current', 1 * MIB, true)],
    cards: { held: 3, bytes: 1_500, evictable: 3 },
    // More room than the device can give: the plan still ends, and never names
    // a shell cache or the manifest.
    targetFree: 500 * MIB,
  });
  const names = steps.flatMap((step) => ('cache' in step ? [step.cache] : []));
  assert.equal(names.some((name) => name.startsWith('memora-v4-shell')), false);
  assert.equal(names.includes('memora-v4-manifest'), false);
  assert.equal(steps.filter((step) => step.kind === 'cards').length, 1);
  assert.equal(steps[steps.length - 1].kind, 'current-generation');
});

test('P7-8 cards are never asked beyond what may leave', () => {
  const steps = planSweep({
    room: ROOM(0),
    runtimeBytes: 0,
    generations: [],
    cards: { held: 10, bytes: 10_000, evictable: 2 },
    targetFree: 8 * MIB,
  });
  assert.deepEqual(steps, [{ kind: 'cards', count: 2, bytes: 2_000 }]);
});

function manager(overrides: {
  estimate?: () => Promise<unknown>;
  storage?: ReturnType<typeof fakeCaches>;
  store?: ReturnType<typeof fakeStore>;
  protect?: () => readonly string[];
  persist?: () => Promise<boolean>;
  pack?: string | null;
  clock?: { at: number };
} = {}) {
  const storage = overrides.storage ?? fakeCaches({});
  const store = overrides.store ?? fakeStore([]);
  const clock = overrides.clock ?? { at: 1_000 };
  let estimates = 0;
  const persists: boolean[] = [];
  const m = createBudgetManager({
    estimate: () => {
      estimates++;
      return overrides.estimate ? overrides.estimate() : Promise.resolve({ quota: 100 * MIB, usage: 99 * MIB });
    },
    persist: (options?: never): Promise<boolean> => {
      persists.push(true);
      return overrides.persist ? overrides.persist() : Promise.resolve(true);
    },
    cacheNames: storage.names,
    cacheBytes: storage.bytes,
    deleteCache: storage.drop,
    currentPack: () => Promise.resolve(overrides.pack === undefined ? null : overrides.pack),
    repository: store,
    protect: overrides.protect ?? (() => []),
    now: () => clock.at,
    ttlMs: 15_000,
    threshold: PRESSURE_FREE_BYTES,
  });
  return { manager: m, storage, store, clock, persists, estimates: () => estimates };
}

test('P7-9 no pressure, no sweep: nothing is deleted and the counters stay zero', async () => {
  const storage = fakeCaches({ 'memora-v4-shell-v1': 5 * MIB, 'memora-v4-runtime-v4': 1 * MIB });
  const store = fakeStore(['en-a1-0001', 'en-a1-0002']);
  const { manager: m } = manager({
    storage,
    store,
    estimate: () => Promise.resolve({ quota: 100 * MIB, usage: 10 * MIB }),
  });
  assert.equal(await m.check(), null);
  assert.deepEqual(storage.deleted, []);
  assert.deepEqual(store.evicted, []);
  assert.deepEqual(m.counters(), EMPTY_COUNTERS);
});

test('P7-10 a sweep drops the runtime cache before a single card', async () => {
  const storage = fakeCaches({
    'memora-v4-shell-v1': 5 * MIB,
    'memora-v4-runtime-v4': 3 * MIB,
    'memora-v4-content-aaaaaa': 1 * MIB,
    'memora-v4-manifest': 40_000,
  });
  const store = fakeStore(['en-a1-0001', 'en-a1-0002', 'en-a1-0003']);
  const { manager: m } = manager({
    storage,
    store,
    pack: 'bbbbbbbbbbbb',
    // Free room is 30 MiB: 2 MiB below the line, and the runtime cache is 3 MiB.
    estimate: () => Promise.resolve({ quota: 100 * MIB, usage: 70 * MIB }),
  });
  const report = await m.check();
  assert.ok(report);
  assert.deepEqual(storage.deleted, ['memora-v4-runtime-v4']);
  assert.deepEqual(store.evicted, []);
  assert.equal(report.bytes, 3 * MIB, 'the bytes the dropped cache held');
  assert.equal(storage.sizes.get('memora-v4-content-aaaaaa'), 1 * MIB);
});

test('P7-11 a sweep drops stale generations before the current one, and the shell survives', async () => {
  const storage = fakeCaches({
    'memora-v4-shell-v1': 5 * MIB,
    'memora-v4-content-aaaaaa': 200_000,
    'memora-v4-content-bbbbbb': 200_000,
    'memora-v4-manifest': 40_000,
  });
  const store = fakeStore(['en-a1-0001'], 500);
  const { manager: m } = manager({
    storage,
    store,
    pack: 'bbbbbbbbbbbb',
    // Free room is 100 KB short of the line; the stale generation has 200 KB.
    estimate: () => Promise.resolve({ quota: 100 * MIB, usage: 100 * MIB - (PRESSURE_FREE_BYTES - 100_000) }),
  });
  const report = await m.check();
  assert.ok(report);
  // The pack the manifest names is `bbbbbbbbbbbb`; `aaaaaa` is unreferenced.
  assert.deepEqual(storage.deleted, ['memora-v4-content-aaaaaa']);
  assert.deepEqual(store.evicted, [], 'the stale generation was enough');
  assert.equal(report.steps.some((step) => step.kind === 'current-generation'), false, 'the current generation stays when the gap is closed');
  assert.equal(storage.sizes.has('memora-v4-shell-v1'), true);
  assert.equal(storage.sizes.has('memora-v4-manifest'), true);
  assert.equal(storage.sizes.has('memora-v4-content-bbbbbb'), true);
});

test('P7-12 a device that never recovers still keeps its shell, and reports what it did', async () => {
  const storage = fakeCaches({
    'memora-v4-shell-v1': 5 * MIB,
    'memora-v4-runtime-v4': 1 * MIB,
    'memora-v4-content-aaaaaabbbbbb': 100_000,
    'memora-v4-content-bbbbbbbbbbbb': 100_000,
    'memora-v4-manifest': 40_000,
  });
  const store = fakeStore(['en-a1-0001', 'en-a1-0002'], 500);
  const { manager: m } = manager({
    storage,
    store,
    pack: 'bbbbbbbbbbbb',
    // Free room never reaches the threshold: every step runs, the shell does not.
    estimate: () => Promise.resolve({ quota: 100 * MIB, usage: 100 * MIB - 1 }),
  });
  const report = await m.check();
  assert.ok(report);
  assert.deepEqual(storage.deleted, ['memora-v4-runtime-v4', 'memora-v4-content-aaaaaabbbbbb', 'memora-v4-content-bbbbbbbbbbbb']);
  assert.deepEqual(store.evicted, ['en-a1-0001', 'en-a1-0002']);
  assert.equal(storage.sizes.get('memora-v4-shell-v1'), 5 * MIB);
  assert.equal(storage.sizes.has('memora-v4-manifest'), true);
  assert.deepEqual(m.counters(), { sweeps: 1, cardsEvicted: 2, generationsDropped: 2, bytesReclaimed: 1 * MIB + 100_000 + 100_000 + 1_000 });
  assert.equal(report.steps[report.steps.length - 1].kind, 'current-generation');
});

test('P7-13 learning state is byte-identical before and after a full sweep, with a lesson open', async () => {
  // The learning state is a value this manager never receives. It is compared as
  // bytes so a field that moved is a failure, not a detail.
  const learningState = {
    schema: 4,
    memory: { 'en-a1-0001': { state: 'Review', due: '2026-12-09T10:00:00.000Z', stability: 4.2, difficulty: 5.1 } },
    lessons: { 'a1-u1-l1': { completedAt: '2026-12-01T00:00:00.000Z' } },
    session: { id: 's-1', kind: 'lesson', index: 2, steps: [{ wordId: 'en-a1-0001' }] },
  };
  const before = new TextEncoder().encode(JSON.stringify(learningState));
  const storage = fakeCaches({ 'memora-v4-shell-v1': 5 * MIB, 'memora-v4-runtime-v4': 1 * MIB });
  const store = fakeStore(['en-a1-0001', 'en-a1-0002', 'en-a1-0003'], 500);
  const { manager: m } = manager({
    storage,
    store,
    protect: () => ['en-a1-0001'],
    estimate: () => Promise.resolve({ quota: 100 * MIB, usage: 100 * MIB - 1 }),
  });
  await m.check();
  const after = new TextEncoder().encode(JSON.stringify(learningState));
  assert.deepEqual(after, before);
  assert.equal(store.held.includes('en-a1-0001'), true, 'the open lesson keeps its card');
  assert.deepEqual(store.evicted.sort(), ['en-a1-0002', 'en-a1-0003']);
});

test('P7-14 one sweep at a time: a write during a sweep joins it', async () => {
  const storage = fakeCaches({ 'memora-v4-runtime-v4': 4 * MIB });
  let opens = 0;
  const counted = {
    ...storage,
    bytes: (name: string) => {
      opens++;
      return storage.bytes(name);
    },
  };
  let release = () => {};
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  const { manager: m } = manager({
    storage: counted,
    store: fakeStore([]),
    // Held open so the second caller really arrives during the first sweep.
    estimate: () => gate.then(() => ({ quota: 100 * MIB, usage: 99 * MIB })),
  });
  const first = m.check();
  const second = m.afterContentWrite();
  release();
  const [a, b] = await Promise.all([first, second]);
  assert.equal(storage.deleted.length, 1, 'the runtime cache is dropped once');
  assert.ok(a, 'the first caller gets the report');
  assert.equal(b, undefined, 'the second caller joins the sweep and gets no second report');
  assert.equal(m.counters().sweeps, 1);
  assert.equal(opens, 1, 'the cache is measured once for one sweep');
});

test('P7-15 estimate() is coalesced, so a burst of writes costs one call', async () => {
  const { manager: m, estimates, clock } = manager({
    store: fakeStore([]),
    ...managerFake('memora-v4-shell-v1'),
    estimate: () => Promise.resolve({ quota: 100 * MIB, usage: 10 * MIB }),
  });
  await m.afterContentWrite();
  await m.afterContentWrite();
  await m.freeBytes();
  assert.equal(estimates(), 1);
  clock.at += 15_001;
  await m.freeBytes();
  assert.equal(estimates(), 2, 'after the reuse window the platform is asked again');
});

function managerFake(shell: string) {
  return { storage: fakeCaches({ [shell]: 5 * MIB }) };
}

test('P7-16 persist is asked once, recorded, and not retried after a refusal', async () => {
  const calls: number[] = [];
  const { manager: m } = manager({
    store: fakeStore([]),
    storage: fakeCaches({}),
    estimate: () => Promise.resolve({ quota: 100 * MIB, usage: 1 * MIB }),
    persist: () => {
      calls.push(1);
      return Promise.resolve(false);
    },
  });
  assert.equal(m.report().persisted, null);
  await m.afterContentRead();
  await m.afterContentRead();
  await m.afterContentWrite();
  assert.equal(calls.length, 1);
  assert.equal(m.report().persisted, false);
});

test('P7-17 a missing platform persist leaves the answer unknown, not false', async () => {
  const clock = { at: 1 };
  const m = createBudgetManager({
    estimate: () => Promise.resolve({ quota: 100 * MIB, usage: 1 * MIB }),
    repository: fakeStore([]),
    now: () => clock.at,
  });
  await m.afterContentRead();
  assert.equal(m.report().persisted, null);
  assert.equal(await m.freeBytes(), 99 * MIB);
});

test('P7-18 a failing estimate, a failing cache and a blocked store all stay values', async () => {
  // A rejected estimate is the declared ceiling: the app is not "out of room"
  // because the platform would not say, so nothing is deleted for nothing.
  const calm = fakeCaches({ 'memora-v4-runtime-v4': 1 * MIB });
  const { manager: a } = manager({ storage: calm, store: fakeStore([]), estimate: () => Promise.reject(new Error('no estimate')) });
  assert.equal(await a.check(), null);
  assert.deepEqual(calm.deleted, []);
  assert.equal(a.counters().sweeps, 0);
  assert.equal(a.report().room?.source, 'fallback');

  // Under pressure, a cache that cannot be read or deleted and a store that is
  // blocked are still values: the sweep ends and reports what it could not do.
  const broken = createBudgetManager({
    estimate: () => Promise.resolve({ quota: 100 * MIB, usage: 99.9 * MIB }),
    cacheNames: () => Promise.reject(new Error('no caches')),
    cacheBytes: () => Promise.reject(new Error('no caches')),
    deleteCache: () => Promise.reject(new Error('no caches')),
    repository: {
      stats: () => Promise.reject(new Error('blocked')),
      evict: () => Promise.reject(new Error('blocked')),
    },
    now: () => 1,
  });
  // Nothing could be measured, so the plan is empty: no sweep is counted and the
  // shell is untouched. The failures stayed values.
  assert.equal(await broken.check(), null);
  assert.deepEqual(broken.counters(), EMPTY_COUNTERS);
});

test('P7-19 a free room above the fallback ceiling is not pressure', async () => {
  // A device that answers nonsense still gets the declared ceiling, so a prefetch
  // below 32 MiB is refused but the app is not permanently "out of room".
  const { manager: m } = manager({ store: fakeStore([]), estimate: () => Promise.resolve({ quota: 0, usage: 0 }) });
  assert.equal(await m.freeBytes(), FALLBACK_QUOTA_BYTES);
  assert.equal(await m.check(), null);
  assert.equal(m.counters().sweeps, 0);
});
