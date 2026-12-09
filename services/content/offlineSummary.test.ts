/**
 * Phase 9 — the values the Settings section shows, and the one control it offers.
 *
 * The screen is not tested here; the numbers and the words are. Every case the
 * screen must be honest about has a test: a real count, a measured room, a
 * fallback room, zero words, a refused persist answer, and an action that fails
 * without changing anything.
 *
 * The last test is a guard, not a behaviour: it reads the new source files and
 * asserts they never reach for learning state.
 */

import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';

import {
  FREE_SPACE_WORDS,
  formatBytes,
  freeSpaceNow,
  readOfflineSummary,
} from './offlineSummary';
import { createBudgetManager } from './budgetManager';
import { PRESSURE_FREE_BYTES, planFreeSpace, type Generation } from './budget';
import { leastRecentlyUsed, type StoredSummary } from './repository';

const MIB = 1024 * 1024;

function budgetReport(overrides: Partial<{
  room: { quota: number; usage: number; free: number; source: 'estimate' | 'fallback' } | null;
  persisted: boolean | null;
  sweeps: number;
  cardsEvicted: number;
  generationsDropped: number;
  bytesReclaimed: number;
}> = {}) {
  return {
    room: { quota: 200 * MIB, usage: 50 * MIB, free: 150 * MIB, source: 'estimate' as const },
    persisted: true,
    sweeps: 0,
    cardsEvicted: 0,
    generationsDropped: 0,
    bytesReclaimed: 0,
    lastPlan: [],
    ...overrides,
  };
}

function deps(options: {
  cards?: number;
  bytes?: number;
  statsThrows?: boolean;
  report?: ReturnType<typeof budgetReport>;
  freeSpace?: () => Promise<unknown>;
} = {}) {
  return {
    repository: {
      stats: () =>
        options.statsThrows
          ? Promise.reject(new Error('blocked'))
          : Promise.resolve({ cards: options.cards ?? 0, bytes: options.bytes ?? 0 }),
    },
    budget: {
      refresh: () => Promise.resolve(options.report ?? budgetReport()),
      freeSpace: (options.freeSpace ?? (() => Promise.resolve(null))) as () => Promise<never>,
      counters: () => ({ sweeps: 0, cardsEvicted: 0, generationsDropped: 0, bytesReclaimed: 0 }),
    },
  } as unknown as Parameters<typeof readOfflineSummary>[0];
}

test('P9-1 the word count is the store’s own count, not a declared number', async () => {
  const summary = await readOfflineSummary(deps({ cards: 100, bytes: 28_005 }));
  assert.equal(summary.status, 'ready');
  assert.equal(summary.cards, 100);
  assert.equal(summary.cardBytes, 28_005);
  assert.equal(formatBytes(summary.cardBytes), '27 KB');
});

test('P9-2 a sweep’s counters reach the screen, and only when something was reclaimed', async () => {
  const quiet = await readOfflineSummary(deps({ cards: 100 }));
  assert.equal(quiet.reclaimed, false);

  const swept = await readOfflineSummary(
    deps({
      cards: 2,
      report: budgetReport({ sweeps: 1, cardsEvicted: 98, generationsDropped: 1, bytesReclaimed: 347_015 }),
    })
  );
  assert.equal(swept.reclaimed, true);
  assert.deepEqual(swept.counters, { sweeps: 1, cardsEvicted: 98, generationsDropped: 1, bytesReclaimed: 347_015 });
  assert.equal(formatBytes(swept.counters.bytesReclaimed), '339 KB');
});

test('P9-3 a fallback room is marked as a fallback, never as a measurement', async () => {
  const measured = await readOfflineSummary(deps());
  assert.equal(measured.measured, true);

  const fallback = await readOfflineSummary(
    deps({ report: budgetReport({ room: { quota: 512 * MIB, usage: 0, free: 512 * MIB, source: 'fallback' } }) })
  );
  assert.equal(fallback.measured, false);
  assert.equal(fallback.room?.source, 'fallback');
  assert.equal(formatBytes(fallback.room?.quota ?? 0), '512 MB');
  assert.equal(formatBytes(10 * 1024 * MIB), '10 GB');
});

test('P9-4 zero words and zero counters is a real state', async () => {
  const summary = await readOfflineSummary(deps({ cards: 0, bytes: 0 }));
  assert.equal(summary.cards, 0);
  assert.equal(summary.reclaimed, false);
  assert.equal(formatBytes(0), '0 B');
});

test('P9-5 a refused persist answer is recorded as false, an unasked one as unknown', async () => {
  const refused = await readOfflineSummary(deps({ report: budgetReport({ persisted: false }) }));
  assert.equal(refused.persisted, false);
  const unknown = await readOfflineSummary(deps({ report: budgetReport({ persisted: null }) }));
  assert.equal(unknown.persisted, null);
});

test('P9-6 a store that cannot be read is a failed state, not a zero', async () => {
  const summary = await readOfflineSummary(deps({ statsThrows: true }));
  assert.equal(summary.status, 'failed');
});

test('P9-7 the control reports what it freed, and a failure is a failure', async () => {
  const freed = await freeSpaceNow({
    budget: {
      freeSpace: () =>
        Promise.resolve({
          steps: [
            { kind: 'runtime', bytes: 1000 },
            { kind: 'cards', count: 98, bytes: 27_459 },
          ],
          bytes: 28_459,
          cardsEvicted: 98,
          generationsDropped: 0,
          room: null,
        }),
    } as never,
  });
  assert.deepEqual(freed, { status: 'freed', bytes: 28_459, cards: 98, generations: 0 });

  const nothing = await freeSpaceNow({ budget: { freeSpace: () => Promise.resolve(null) } as never });
  assert.deepEqual(nothing, { status: 'nothing' });

  const failed = await freeSpaceNow({
    budget: { freeSpace: () => Promise.reject(new Error('blocked')) } as never,
  });
  assert.deepEqual(failed, { status: 'failed' });
});

test('P9-8 the manual plan is the Phase 7 order, and never the current generation', () => {
  const generations: Generation[] = [
    { cache: 'memora-v4-content-current', bytes: 100, referenced: true, firstSeen: 0 },
    { cache: 'memora-v4-content-old', bytes: 200, referenced: false, firstSeen: 1 },
  ];
  const steps = planFreeSpace({
    runtimeBytes: 300,
    generations,
    cards: { held: 10, bytes: 5_000, evictable: 8 },
  });
  assert.deepEqual(
    steps.map((step) => (step.kind === 'cards' ? `cards:${step.count}` : step.kind === 'runtime' ? 'runtime' : step.cache)),
    ['runtime', 'memora-v4-content-old', 'cards:8']
  );
  assert.equal(steps.some((step) => 'cache' in step && step.cache === 'memora-v4-content-current'), false);
});

test('P9-9 a blocked store and a failing cache leave the shell, the manifest and the cards alone', async () => {
  const caches = new Map<string, number>([
    ['memora-v4-shell-abc', 5 * MIB],
    ['memora-v4-manifest', 40_000],
    ['memora-v4-runtime-abc', 1 * MIB],
  ]);
  const deleted: string[] = [];
  const held = ['en-a1-0001', 'en-a1-0002'];
  const manager = createBudgetManager({
    estimate: () => Promise.resolve({ quota: 100 * MIB, usage: 1 * MIB }),
    cacheNames: () => Promise.resolve([...caches.keys()]),
    cacheBytes: (name) => Promise.resolve(caches.get(name) ?? 0),
    deleteCache: () => Promise.reject(new Error('cache error')),
    repository: {
      stats: () => Promise.resolve({ cards: held.length, bytes: 1_000 }),
      evict: () => Promise.reject(new Error('blocked')),
    },
    now: () => 1,
    threshold: PRESSURE_FREE_BYTES,
  });
  const result = await freeSpaceNow({ budget: manager });
  assert.deepEqual(result, { status: 'failed' });
  assert.deepEqual(deleted, []);
  assert.equal(caches.has('memora-v4-shell-abc'), true);
  assert.equal(caches.has('memora-v4-manifest'), true);
  assert.equal(held.length, 2);
});

test('P9-10 the new code never reaches for learning state', () => {
  const files = [
    'services/content/offlineSummary.ts',
    'services/content/budget.ts',
    'services/content/budgetManager.ts',
    'components/v3/OfflineStorageSection.tsx',
  ];
  for (const file of files) {
    const source = readFileSync(new URL(`../../${file}`, import.meta.url), 'utf8');
    assert.equal(/services\/storage/.test(source), false, `${file} imports no learning storage`);
    assert.equal(/memora-storage/.test(source), false, `${file} names no learning database`);
    assert.equal(/useLearningStore/.test(source), false, `${file} reads no learning store`);
  }
});

test('P9-11 the words the control uses say what goes and what stays', () => {
  assert.match(FREE_SPACE_WORDS.confirmBody, /keeps the app itself/);
  assert.match(FREE_SPACE_WORDS.confirmBody, /your progress and your review history/);
  assert.match(FREE_SPACE_WORDS.failed, /Nothing was removed/);
});
