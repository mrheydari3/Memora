/**
 * Phase 7 — the storage budget under pressure, in Chromium and WebKit.
 *
 * The browser's quota is faked, because a real device cannot be made full on
 * demand and a test that waits for one is not a test. Everything below the
 * estimate is real: the product's own service worker, the product's own store,
 * the product's own prefetch, and the product's own offline reload.
 *
 * What it proves:
 *
 *   1. **A sweep runs on a real write.** Free room is pushed below the threshold,
 *      a content resource is fetched through the service worker, and the worker's
 *      message reaches the manager — no timer, no polling loop.
 *   2. **The order holds.** The runtime cache and the content generation leave;
 *      the shell cache and the manifest stay. A shell that cannot paint is worse
 *      than a card that must be fetched again.
 *   3. **The open lesson keeps its cards.** The sweep runs with a session on
 *      screen, and the step's card is still in the store afterwards.
 *   4. **Teaching still works offline.** The phone goes offline, the page
 *      reloads, and the same card still teaches with the learning records intact.
 */

import { expect, test, type Page } from '@playwright/test';

import { ALL_WORDS } from '../../services/engines/curriculum';
import type { ActiveSession } from '../../services/engines/types';
import type { EngineRecord } from '../../services/memory/model/types';
import { BUILD_HINT, DIST_EXISTS, startDistServer, stopDistServer } from '../boot/distServer';
import { readRoot, seedV4, waitForLaunch } from './v4';

const PORT = Number(process.env.BUDGET_PORT ?? '3121');
const CAPACITY = 100;
const MIB = 1024 * 1024;

test.skip(!DIST_EXISTS, BUILD_HINT);
test.use({ viewport: { width: 390, height: 844 }, colorScheme: 'dark' });

let base = '';

test.beforeAll(async () => {
  base = await startDistServer(PORT);
});

test.afterAll(() => {
  stopDistServer();
});

type StoredCard = { id: string; level: string; en: string; fa: string; examples: string[] };

/** A faked `navigator.storage`: generous until the test presses it down. */
async function fakeQuota(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const state = { quota: 2 * 1024 ** 3, usage: 1024 ** 3 };
    (window as unknown as { __memoraBudget?: typeof state }).__memoraBudget = state;
    const storage = {
      estimate: async () => ({ quota: state.quota, usage: state.usage }),
      persist: async () => true,
      persisted: async () => false,
    };
    try {
      Object.defineProperty(navigator, 'storage', { configurable: true, get: () => storage });
    } catch {
      // A locked-down navigator still gets the rest of the test.
    }
  });
}

async function cards(page: Page): Promise<StoredCard[]> {
  return page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const open = indexedDB.open('memora-content', 2);
      open.onupgradeneeded = () => {
        const result = open.result;
        if (!result.objectStoreNames.contains('cards')) {
          const store = result.createObjectStore('cards', { keyPath: 'id' });
          store.createIndex('lastUsedAt', 'lastUsedAt');
        }
      };
      open.onsuccess = () => resolve(open.result);
      open.onerror = () => reject(open.error);
    });
    if (!db.objectStoreNames.contains('cards')) {
      db.close();
      return [];
    }
    const all = await new Promise<StoredCard[]>((resolve, reject) => {
      const tx = db.transaction('cards', 'readonly');
      const request = tx.objectStore('cards').getAll();
      request.onsuccess = () => resolve(request.result as StoredCard[]);
      request.onerror = () => reject(request.error);
    });
    db.close();
    return all.sort((a, b) => a.id.localeCompare(b.id));
  });
}

async function cacheNames(page: Page): Promise<string[]> {
  return page.evaluate(() => caches.keys());
}

/** Entries and bytes for every cache, for the doc's before/after numbers. */
async function measured(page: Page): Promise<{ entries: number; bytes: number; caches: Record<string, string> }> {
  return page.evaluate(async () => {
    let entries = 0;
    let bytes = 0;
    const caches: Record<string, string> = {};
    for (const name of await window.caches.keys()) {
      const cache = await window.caches.open(name);
      const keys = await cache.keys();
      let cacheBytes = 0;
      for (const request of keys) {
        const response = await cache.match(request);
        if (!response) continue;
        cacheBytes += Number(response.headers.get('content-length')) || (await response.clone().blob()).size;
      }
      entries += keys.length;
      bytes += cacheBytes;
      caches[name] = `${keys.length} / ${cacheBytes} B`;
    }
    return { entries, bytes, caches };
  });
}

/** The store's own count and bytes, measured the way the manager measures them. */
async function measuredCards(page: Page): Promise<{ cards: number; bytes: number }> {
  const all = await cards(page);
  const bytes = await page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const open = indexedDB.open('memora-content', 2);
      open.onsuccess = () => resolve(open.result);
      open.onerror = () => reject(open.error);
    });
    const records = await new Promise<unknown[]>((resolve) => {
      const request = db.transaction('cards', 'readonly').objectStore('cards').getAll();
      request.onsuccess = () => resolve(request.result as unknown[]);
    });
    db.close();
    return records.reduce(
      (total: number, record) => total + new TextEncoder().encode(JSON.stringify(record)).length,
      0
    );
  });
  return { cards: all.length, bytes };
}

async function session(page: Page): Promise<ActiveSession | null> {
  const root = await readRoot<{ learning: { session: ActiveSession | null; memory: Record<string, EngineRecord> } }>(page);
  return root.learning.session;
}

async function memoryCount(page: Page): Promise<number> {
  const root = await readRoot<{ learning: { memory: Record<string, EngineRecord> } }>(page);
  return Object.keys(root.learning.memory).length;
}

/** The product path: cache the shell, then reload so the worker controls it. */
async function cacheShell(page: Page): Promise<void> {
  await page.goto(`${base}/settings/offline`, { waitUntil: 'domcontentloaded' });
  await waitForLaunch(page);
  const toggle = page.getByRole('switch', { name: 'Offline cache' });
  await expect(toggle).toBeEnabled();
  if (!(await toggle.isChecked())) await toggle.click();
  await expect(page.getByText('Cached on this device', { exact: true })).toBeVisible({ timeout: 30_000 });
  await page.reload({ waitUntil: 'domcontentloaded' });
  await waitForLaunch(page);
}

test('a pressed-down quota sweeps in order and offline teaching still works', async ({ page, context }) => {
  await fakeQuota(page);
  await seedV4(page, { introduced: 40, due: 2, overdue: 2 });
  await cacheShell(page);

  // The idle Home screen fills the store and the content generation from the CDN.
  await page.goto(`${base}/home`, { waitUntil: 'domcontentloaded' });
  await waitForLaunch(page);
  await expect.poll(async () => (await cards(page)).length, { timeout: 60_000 }).toBe(CAPACITY);
  const before = await cacheNames(page);
  const cachesBefore = await measured(page);
  const cardsBefore = await measuredCards(page);
  console.log(`before the sweep: ${cachesBefore.entries} cache entries / ${cachesBefore.bytes} B`, cachesBefore.caches);
  console.log(`before the sweep: ${cardsBefore.cards} cards / ${cardsBefore.bytes} B`);
  expect(before.some((name) => name.startsWith('memora-v4-content-')), 'a content generation exists').toBe(true);
  expect(before.some((name) => name.startsWith('memora-v4-shell')), 'the shell is cached').toBe(true);

  // A lesson opens, so the sweep has cards it may not take.
  await page.goto(`${base}/review`, { waitUntil: 'domcontentloaded' });
  await waitForLaunch(page);
  await page.getByRole('button', { name: /^Review 2 words$/ }).click();
  await expect(page).toHaveURL(/\/session$/);
  const active = await session(page);
  const stepWord = active?.steps[0]?.wordId;
  expect(stepWord).toBeTruthy();
  const learned = await memoryCount(page);

  // Press the quota down: 10 KB free, far below the threshold.
  await page.evaluate(() => {
    const state = (window as unknown as { __memoraBudget: { quota: number; usage: number } }).__memoraBudget;
    state.quota = 100 * 1024 ** 2;
    state.usage = state.quota - 10_000;
  });

  // A real content write through the worker: a resource this device does not
  // hold yet. The write is what wakes the manager — there is no timer to wait.
  const fetchedPath = await page.evaluate(async () => {
    const response = await fetch('/content/v2/manifest.json');
    const manifest = (await response.json()) as { levels: { code: string; resources: { path: string }[] }[] };
    const level = manifest.levels.find((entry) => entry.code === 'a1') ?? manifest.levels[0];
    const path = level.resources[level.resources.length - 1].path;
    const body = await fetch(path);
    return body.ok ? path : '';
  });
  expect(fetchedPath, 'the worker served a content resource').not.toBe('');

  // The plan ran: runtime and the content generation are gone, the shell and the
  // manifest are still there.
  await expect
    .poll(async () => {
      const names = await cacheNames(page);
      return {
        shell: names.some((name) => name.startsWith('memora-v4-shell')),
        manifest: names.includes('memora-v4-manifest'),
        runtime: names.filter((name) => name.startsWith('memora-v4-runtime')).length,
        content: names.filter((name) => name.startsWith('memora-v4-content-')).length,
      };
    }, { timeout: 20_000 })
    .toEqual({ shell: true, manifest: true, runtime: 0, content: 0 });

  const cachesAfter = await measured(page);
  const cardsAfter = await measuredCards(page);
  console.log(`after the sweep: ${cachesAfter.entries} cache entries / ${cachesAfter.bytes} B`, cachesAfter.caches);
  console.log(`after the sweep: ${cardsAfter.cards} cards / ${cardsAfter.bytes} B`);

  // Cards left the store, but not the one this lesson is teaching from.
  const after = await cards(page);
  expect(after.length).toBeLessThan(CAPACITY);
  const kept = after.find((card) => card.id === stepWord);
  const bundle = ALL_WORDS.find((word) => word.id === stepWord);
  expect(bundle).toBeTruthy();
  expect(kept, 'the open lesson keeps its card').toBeTruthy();
  expect(kept?.en).toBe(bundle?.en);
  expect(kept?.fa).toBe(bundle?.fa);

  // The point of all of it: the phone goes offline and the same card still teaches.
  await context.setOffline(true);
  try {
    await page.reload({ waitUntil: 'domcontentloaded' });
    await waitForLaunch(page);
    await expect(page.getByRole('heading', { name: bundle!.en, exact: true })).toBeVisible();
    expect(await memoryCount(page), 'the sweep touched no learning record').toBe(learned);
  } finally {
    await context.setOffline(false);
  }
});
