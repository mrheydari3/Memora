/**
 * Phase 9 — the offline storage section of Settings, in Chromium and WebKit.
 *
 * The section shows values the app already has, so the tests drive the real
 * paths that produce them: an empty store, a filled store, a browser that will
 * not estimate, a refused persist answer, a control that frees space, and a
 * control that fails. Nothing here is mocked below the browser: the service
 * worker, the card store and the budget manager are the product's own.
 *
 * The two rules that matter most are asserted directly: the control never
 * removes the app shell, and it never removes a learning record.
 */

import { expect, test, type Page } from '@playwright/test';

import type { ActiveSession } from '../../services/engines/types';
import type { EngineRecord } from '../../services/memory/model/types';
import { BUILD_HINT, DIST_EXISTS, startDistServer, stopDistServer } from '../boot/distServer';
import { readRoot, seedV4, waitForLaunch } from './v4';

const PORT = Number(process.env.OFFLINE_SETTINGS_PORT ?? '3123');
const CAPACITY = 100;

// One worker for this file: every test starts the same `dist` server, and two
// workers would fight over its port.
test.describe.configure({ mode: 'serial' });

test.skip(!DIST_EXISTS, BUILD_HINT);
test.use({ viewport: { width: 390, height: 844 }, colorScheme: 'dark' });

let base = '';

test.beforeAll(async () => {
  base = await startDistServer(PORT);
});

test.afterAll(() => {
  stopDistServer();
});

type StoredCard = { id: string };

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
    return all;
  });
}

async function cacheNames(page: Page): Promise<string[]> {
  return page.evaluate(() => caches.keys());
}

async function memoryCount(page: Page): Promise<number> {
  const root = await readRoot<{ learning: { memory: Record<string, EngineRecord> } }>(page);
  return Object.keys(root.learning.memory).length;
}

async function session(page: Page): Promise<ActiveSession | null> {
  const root = await readRoot<{ learning: { session: ActiveSession | null } }>(page);
  return root.learning.session;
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

async function openSettings(page: Page): Promise<void> {
  await page.goto(`${base}/settings`, { waitUntil: 'domcontentloaded' });
  await waitForLaunch(page);
}

test('a fresh install shows zero words and the measured room', async ({ page }) => {
  await seedV4(page, { introduced: 0, due: 0, overdue: 0 });
  await openSettings(page);

  const words = page.getByLabel('Words ready offline: 0');
  await expect(words).toBeVisible();
  await expect(page.getByText('No words stored yet. They arrive when the app is idle and online.')).toBeVisible();

  // The room is measured, so the line names the room left and never the ceiling.
  const space = page.getByLabel(/^Space used: .*Room left:/);
  await expect(space).toBeVisible();
  await expect(page.getByText(/does not estimate storage/)).toHaveCount(0);

  // Nothing was reclaimed on a fresh install, so there is no counter line.
  await expect(page.getByTestId('offline-reclaimed')).toHaveCount(0);
});

test('the count follows the store, and a browser that will not estimate is named', async ({ page, browser }) => {
  await seedV4(page, { introduced: 40, due: 2, overdue: 2 });
  await cacheShell(page);
  await page.goto(`${base}/home`, { waitUntil: 'domcontentloaded' });
  await waitForLaunch(page);
  await expect.poll(async () => (await cards(page)).length, { timeout: 60_000 }).toBe(CAPACITY);

  await openSettings(page);
  await expect(page.getByLabel(`Words ready offline: ${CAPACITY}`)).toBeVisible();

  // A second context whose browser answers nonsense: the section must say the
  // number is the declared ceiling, not a measurement.
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, colorScheme: 'dark' });
  const other = await context.newPage();
  await other.addInitScript(() => {
    const storage = {
      estimate: async () => ({ quota: 0, usage: 0 }),
      persist: async () => false,
      persisted: async () => false,
    };
    try {
      Object.defineProperty(navigator, 'storage', { configurable: true, get: () => storage });
    } catch {
      // A locked-down navigator still gets the rest of the test.
    }
  });
  try {
    await seedV4(other, { introduced: 40, due: 2, overdue: 2 });
    // Opening this screen is what asks the platform to persist, once.
    await openSettings(other);
    // The section loads its own chunk and measures before it draws: wait for it.
    await expect(other.getByLabel(/^Words ready offline:/)).toBeVisible({ timeout: 30_000 });
    await expect(other.getByText(/does not estimate storage\. Showing the 512 MB ceiling\./)).toBeVisible();
    // A refused persist answer is one quiet line, and it is not a button.
    await expect(other.getByLabel(/^Persistent storage: Off\./)).toBeVisible({ timeout: 20_000 });
    await expect(other.getByText(/The browser may remove cached files when space is low/)).toBeVisible();
  } finally {
    await context.close();
  }
});

test('free space now asks first, then keeps the shell and the learning record', async ({ page }) => {
  await seedV4(page, { introduced: 40, due: 2, overdue: 2 });
  await cacheShell(page);
  await page.goto(`${base}/home`, { waitUntil: 'domcontentloaded' });
  await waitForLaunch(page);
  await expect.poll(async () => (await cards(page)).length, { timeout: 60_000 }).toBe(CAPACITY);

  // A lesson opens, so the control has cards it may not take.
  await page.goto(`${base}/review`, { waitUntil: 'domcontentloaded' });
  await waitForLaunch(page);
  await page.getByRole('button', { name: /^Review 2 words$/ }).click();
  await expect(page).toHaveURL(/\/session$/);
  const active = await session(page);
  const stepWord = active?.steps[0]?.wordId;
  expect(stepWord).toBeTruthy();
  const learned = await memoryCount(page);
  const shellBefore = (await cacheNames(page)).filter((name) => name.startsWith('memora-v4-shell'));

  await openSettings(page);
  const control = page.getByRole('button', { name: /^Free space now/ });
  await expect(control).toBeVisible();
  await control.click();

  // It says what goes and what stays before it acts.
  await expect(page.getByText(/It keeps the app itself, the current content pack, your progress and your review history\./)).toBeVisible();
  const confirm = page.getByRole('button', { name: /^Remove cached files/ });
  await expect(confirm).toBeVisible();
  await confirm.click();

  await expect(page.getByTestId('offline-free-result')).toBeVisible({ timeout: 30_000 });
  await expect(page.getByTestId('offline-free-result')).toContainText(/^Freed /);

  // The shell is still there, the lesson's card is still there, and no learning
  // record moved.
  const shellAfter = (await cacheNames(page)).filter((name) => name.startsWith('memora-v4-shell'));
  expect(shellAfter).toEqual(shellBefore);
  const after = await cards(page);
  expect(after.some((card) => card.id === stepWord), 'the open lesson keeps its card').toBe(true);
  expect(after.length).toBeLessThan(CAPACITY);
  expect(await memoryCount(page)).toBe(learned);

  // The counter line appears once something was reclaimed.
  await expect(page.getByTestId('offline-reclaimed')).toBeVisible();
  await expect(page.getByTestId('offline-reclaimed')).toContainText(/Reclaimed /);
});

test('a control that cannot remove anything says so and changes nothing', async ({ page }) => {
  await seedV4(page, { introduced: 40, due: 2, overdue: 2 });
  await cacheShell(page);
  await page.goto(`${base}/home`, { waitUntil: 'domcontentloaded' });
  await waitForLaunch(page);
  await expect.poll(async () => (await cards(page)).length, { timeout: 60_000 }).toBe(CAPACITY);

  // The store refuses every delete, as a blocked IndexedDB would, and the cache
  // refuses too, so nothing at all can be removed.
  await page.addInitScript(() => {
    const original = IDBObjectStore.prototype.delete;
    IDBObjectStore.prototype.delete = function patched(this: IDBObjectStore, key: IDBValidKey) {
      if (this.name === 'cards') throw new DOMException('blocked', 'InvalidStateError');
      return original.call(this, key);
    };
    const drop = CacheStorage.prototype.delete;
    CacheStorage.prototype.delete = function patched(this: CacheStorage, name: string) {
      if (String(name).startsWith('memora-v4-runtime')) return Promise.reject(new Error('blocked'));
      return drop.call(this, name);
    };
  });
  await openSettings(page);
  const before = await cards(page);
  const shellBefore = (await cacheNames(page)).filter((name) => name.startsWith('memora-v4-shell'));

  await page.getByRole('button', { name: /^Free space now/ }).click();
  await page.getByRole('button', { name: /^Remove cached files/ }).click();
  await expect(page.getByTestId('offline-free-result')).toBeVisible({ timeout: 30_000 });
  await expect(page.getByTestId('offline-free-result')).toContainText(/Nothing was removed/);

  expect((await cards(page)).length).toBe(before.length);
  expect((await cacheNames(page)).filter((name) => name.startsWith('memora-v4-shell'))).toEqual(shellBefore);
});

test('the section fits 390 and 320 with no overflow', async ({ page }) => {
  // An empty library keeps the global storage notice out of the picture.
  await seedV4(page, { introduced: 0, due: 0, overdue: 0 });
  await openSettings(page);
  await expect(page.getByLabel(/^Words ready offline:/)).toBeVisible();

  for (const width of [390, 320]) {
    await page.setViewportSize({ width, height: 844 });
    // The section is below the fold: bring it into view before the picture.
    await page.getByLabel(/^Words ready offline:/).scrollIntoViewIfNeeded();
    await page.waitForTimeout(300);
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth
    );
    expect(overflow, `no horizontal overflow at ${width}px`).toBeLessThanOrEqual(0);
    await page.screenshot({ path: `test-results/phase9-settings-${width}.png` });
  }
});
