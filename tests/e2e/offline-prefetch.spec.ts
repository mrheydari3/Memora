/**
 * Phase 5 — prefetch, and a cold start with no network.
 *
 * This spec needs the **built export**, because the only honest offline reload
 * needs the cached shell: the dev server registers no service worker, so an
 * offline document fetch there has nowhere to come from. It starts its own
 * `dist` server and skips only when no build exists, the same guard the boot
 * suite uses (`tests/boot/distServer.ts`).
 *
 * What it proves, in Chromium and in WebKit:
 *
 *   1. **Prefetch fills the store from the CDN.** An idle Home screen fetches the
 *      24-card resources that cover the ranked cards and writes them — no session
 *      running, nothing rendered from them.
 *   2. **The stored card is the card the app shows.** `en` and `fa` in the store
 *      equal the bundle's for the same id.
 *   3. **A cold offline start works.** The shell is cached, the browser goes
 *      offline, `/session` reloads, and the session shows the stored card with the
 *      learning records unchanged.
 *   4. **The session path asks the network for nothing.** With a session running,
 *      no `/content/v2/` request is made at all.
 */

import { expect, test, type Page } from '@playwright/test';

import { ALL_WORDS } from '../../services/engines/curriculum';
import type { ActiveSession } from '../../services/engines/types';
import type { EngineRecord } from '../../services/memory/model/types';
import { BUILD_HINT, DIST_EXISTS, startDistServer, stopDistServer } from '../boot/distServer';
import { readRoot, seedV4, waitForLaunch } from './v4';

const PORT = Number(process.env.PREFETCH_PORT ?? '3111');
const CAPACITY = 100;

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

test('an idle first screen fills the store from the CDN, and a cold offline start shows those cards', async ({
  page,
  context,
}) => {
  await seedV4(page, { introduced: 40, due: 2, overdue: 2 });
  await cacheShell(page);

  // Home is the idle screen: no session, so the prefetch hook is the only writer.
  const fillStarted = Date.now();
  await page.goto(`${base}/home`, { waitUntil: 'domcontentloaded' });
  await waitForLaunch(page);
  await expect
    .poll(async () => (await cards(page)).length, { timeout: 40_000 })
    .toBe(CAPACITY);
  console.log(`prefetch filled the store in ${Date.now() - fillStarted} ms from the idle first screen`);

  const stored = await cards(page);
  for (const card of stored) {
    expect(card.level, `${card.id} is the learner's level`).toBe('a1');
    expect(card.examples.length).toBeGreaterThan(0);
  }
  // What the CDN delivered is the bundle entry: same word, same meaning.
  for (const card of stored.slice(0, 5)) {
    const bundle = ALL_WORDS.find((word) => word.id === card.id);
    expect(bundle, `${card.id} is in the pack`).toBeTruthy();
    expect(card.en).toBe(bundle?.en);
    expect(card.fa).toBe(bundle?.fa);
  }

  // A real session, then the phone goes offline.
  await page.goto(`${base}/review`, { waitUntil: 'domcontentloaded' });
  await waitForLaunch(page);
  await page.getByRole('button', { name: /^Review 2 words$/ }).click();
  await expect(page).toHaveURL(/\/session$/);
  const active = await session(page);
  const stepWord = active?.steps[0]?.wordId;
  expect(stepWord).toBeTruthy();
  const before = await memoryCount(page);
  expect(before).toBeGreaterThan(0);

  await context.setOffline(true);
  try {
    const coldStarted = Date.now();
    await page.reload({ waitUntil: 'domcontentloaded' });
    await waitForLaunch(page);
    const offline = await cards(page);
    expect(offline.length).toBe(CAPACITY);
    const card = offline.find((entry) => entry.id === stepWord);
    const bundle = ALL_WORDS.find((word) => word.id === stepWord);
    expect(card, 'the step card is still on the device').toBeTruthy();
    expect(card?.en).toBe(bundle?.en);
    expect(card?.fa).toBe(bundle?.fa);
    await expect(page.getByRole('heading', { name: card!.en, exact: true })).toBeVisible();
    console.log(`cold offline session ready in ${Date.now() - coldStarted} ms`);
    expect(await memoryCount(page), 'no learning record was lost offline').toBe(before);
  } finally {
    await context.setOffline(false);
  }
});

test('the session path asks the network for nothing', async ({ page }) => {
  await seedV4(page, { introduced: 40, due: 2, overdue: 2 });
  await cacheShell(page);

  const asked: string[] = [];
  page.on('request', (request) => {
    if (request.url().includes('/content/v2/')) asked.push(request.url());
  });

  await page.goto(`${base}/review`, { waitUntil: 'domcontentloaded' });
  await waitForLaunch(page);
  await page.getByRole('button', { name: /^Review 2 words$/ }).click();
  await expect(page).toHaveURL(/\/session$/);

  // The session seeds from the bundle and reads the store; give the idle hook it
  // does not use a window to misbehave.
  await page.waitForTimeout(4_000);
  expect(asked, 'a session never prefetches').toEqual([]);
  expect((await cards(page)).length).toBe(CAPACITY);
});
