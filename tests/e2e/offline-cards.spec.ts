/**
 * Phase 4 — the on-device store's first real caller.
 *
 * The session path seeds `memora-content` with the 100 cards the ranking puts
 * first, reads its cards back from the store and shows the same content it showed
 * before. This spec proves the real IndexedDB path, not the Phase 3 double, in
 * Chromium and (through `playwright.cross-browser.config.ts`) in WebKit:
 *
 *   1. an **empty** store is filled with exactly 100 A1 cards, the due words of
 *      this session among them, and the card on screen is the card in the store;
 *   2. a **partially filled** store is topped up, and the cards it already held
 *      (which are the ones this session shows) stay;
 *   3. a **full** store of foreign A2 cards is replaced: the ranking's opinion
 *      wins over the least-recently-used order, so no A2 card survives.
 *
 * The dev server has no `/content`, so nothing here may reach the network: the
 * seed comes from the bundle. The screen must not change either — step 1 checks
 * that the visible word still comes from the same entry.
 */

import { expect, test, type Page } from '@playwright/test';

import { ALL_WORDS } from '../../services/engines/curriculum';
import type { ActiveSession } from '../../services/engines/types';
import { openV4, readRoot, seedV4, waitForLaunch } from './v4';

const DB_NAME = 'memora-content';
const STORE = 'cards';
const CAPACITY = 100;

type StoredCard = {
  id: string;
  level: string;
  en: string;
  fa: string;
  examples: string[];
  spans: unknown[];
};

/** The store as the device keeps it, read through a plain IndexedDB open. */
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
    const read = await new Promise<StoredCard[]>((resolve, reject) => {
      const tx = db.transaction('cards', 'readonly');
      const request = tx.objectStore('cards').getAll();
      request.onsuccess = () => resolve(request.result as StoredCard[]);
      request.onerror = () => reject(request.error);
    });
    db.close();
    return read;
  });
}

/** Replace the whole store with these records, in one transaction. */
async function hold(page: Page, records: StoredCard[], lastUsedAt: number): Promise<void> {
  await page.evaluate(
    async ({ records: rows, lastUsedAt: stamp }) => {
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
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction('cards', 'readwrite');
        const store = tx.objectStore('cards');
        store.clear();
        for (const row of rows) store.put({ ...row, schema: 1, lastUsedAt: stamp });
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
        tx.onabort = () => reject(tx.error);
      });
      db.close();
    },
    { records, lastUsedAt }
  );
}

async function session(page: Page): Promise<ActiveSession | null> {
  const root = await readRoot<{ learning: { session: ActiveSession | null } }>(page);
  return root.learning.session;
}

/** Start the scheduled review the seed makes due, so the session path runs. */
async function startReview(page: Page): Promise<void> {
  await openV4(page, '/review');
  await page.getByRole('button', { name: /^Review 2 words$/ }).click();
  await expect(page).toHaveURL(/\/session$/);
}

/** A foreign card the ranking has no opinion about: valid shape, wrong level. */
function foreign(index: number): StoredCard {
  const number = String(index + 1).padStart(4, '0');
  return {
    id: `en-a2-${number}`,
    level: 'a2',
    en: `foreign ${number}`,
    fa: `بیگانه ${number}`,
    examples: [`Foreign example ${number}.`],
    spans: [null],
  };
}

test('an empty store fills to 100 on the session path, and the screen shows the stored card', async ({ page }) => {
  await seedV4(page, { introduced: 40, due: 2, overdue: 2 });
  await startReview(page);

  await expect.poll(async () => (await cards(page)).length, { timeout: 20_000 }).toBe(CAPACITY);
  const held = await cards(page);
  assertOnlyA1(held);

  // The due words of this session are the cards the ranking wants most.
  const active = await session(page);
  const stepWord = active?.steps[0]?.wordId;
  expect(stepWord).toBeTruthy();
  const card = held.find((entry) => entry.id === stepWord);
  expect(card, 'the step card is on the device').toBeTruthy();

  // And the screen renders that same content: same entry, same examples.
  const bundle = ALL_WORDS.find((word) => word.id === stepWord);
  expect(card?.en).toBe(bundle?.en);
  expect(card?.fa).toBe(bundle?.fa);
  // The card's word is the heading on the screen. (The same text also exists in
  // a hidden copy the screen uses to measure the layout, so match the heading.)
  await expect(page.getByRole('heading', { name: card!.en, exact: true })).toBeVisible();
});

test('a partially filled store is topped up and keeps the cards the session needs', async ({ page }) => {
  await seedV4(page, { introduced: 40, due: 2, overdue: 2 });
  await startReview(page);
  await expect.poll(async () => (await cards(page)).length, { timeout: 20_000 }).toBe(CAPACITY);

  const active = await session(page);
  const needed = (active?.steps ?? []).map((step) => step.wordId);
  const held = await cards(page);
  const survivors = held.filter((card) => needed.includes(card.id));
  expect(survivors.length).toBeGreaterThan(0);

  // Three cards on the device, all of them old enough that LRU would drop them.
  await hold(page, survivors, 1);
  await page.reload();
  await waitForLaunch(page);

  // A slow runner may take a moment to hydrate and re-seed; report what the
  // device actually holds when it does not.
  await expect
    .poll(async () => (await cards(page)).length, { timeout: 30_000, message: 'the store refills to 100' })
    .toBe(CAPACITY);
  const refilled = await cards(page);
  assertOnlyA1(refilled);
  for (const card of survivors) {
    expect(
      refilled.some((entry) => entry.id === card.id),
      `${card.id} is still held`
    ).toBe(true);
  }
});

test('a full store of foreign cards is replaced, because the ranking outranks the LRU order', async ({ page }) => {
  await seedV4(page, { introduced: 40, due: 2, overdue: 2 });
  await startReview(page);
  await expect.poll(async () => (await cards(page)).length, { timeout: 20_000 }).toBe(CAPACITY);

  // A full store of A2 cards, stamped as the newest possible so LRU would keep
  // every one of them. The ranking does not want any of them.
  await hold(page, Array.from({ length: CAPACITY }, (_, index) => foreign(index)), Date.now());
  expect((await cards(page)).length).toBe(CAPACITY);

  await page.reload();
  await waitForLaunch(page);

  await expect
    .poll(async () => (await cards(page)).filter((card) => card.level === 'a2').length, { timeout: 20_000 })
    .toBe(0);
  const held = await cards(page);
  expect(held.length).toBe(CAPACITY);
  assertOnlyA1(held);
});

function assertOnlyA1(held: StoredCard[]): void {
  expect(held.length).toBeGreaterThan(0);
  for (const card of held) {
    expect(card.level, `${card.id} is the learner's level`).toBe('a1');
    expect(card.examples.length).toBeGreaterThan(0);
    expect(card.spans.length).toBe(card.examples.length);
  }
}
