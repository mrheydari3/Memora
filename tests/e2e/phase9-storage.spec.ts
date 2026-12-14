import { test, expect, type Page } from '@playwright/test';
import { STORE_KEY_PREFIX } from '../../services/storage/storeKeys';
import { V4_KEY, openV4, readRoot, seedV4 } from './v4';

/**
 * Phase 9 — the split store, in a real browser.
 *
 * The root stays in localStorage because its write is the commit and it has to
 * be synchronous; the content-addressed chunks move to IndexedDB because they
 * are what outgrow 5 MiB. These tests prove the split exists, that the move is
 * verified and marked, and that a chunk written locally before the move ends up
 * in IndexedDB and is read back by the app.
 */

const DB_NAME = 'memora-storage';
const STORE = 'kv';
const MARKER = `${STORE_KEY_PREFIX}:backend`;
const CHUNK = `${STORE_KEY_PREFIX}:c:e2e-moved-chunk`;

async function idbGet(page: Page, key: string): Promise<string | null> {
  return page.evaluate(
    async ({ name, store, entry }) => {
      try {
        const db = await new Promise<IDBDatabase>((resolve, reject) => {
          const open = indexedDB.open(name, 1);
          open.onupgradeneeded = () => {
            if (!open.result.objectStoreNames.contains(store)) open.result.createObjectStore(store);
          };
          open.onsuccess = () => resolve(open.result);
          open.onerror = () => reject(open.error);
        });
        const value = await new Promise<string | null>((resolve, reject) => {
          const request = db.transaction(store, 'readonly').objectStore(store).get(entry);
          request.onsuccess = () => resolve(typeof request.result === 'string' ? request.result : null);
          request.onerror = () => reject(request.error);
        });
        db.close();
        return value;
      } catch {
        return null;
      }
    },
    { name: DB_NAME, store: STORE, entry: key }
  );
}

test('chunks move to IndexedDB and the root stays where the commit is', async ({ page }) => {
  await page.addInitScript(
    ({ chunk }) => {
      if (!localStorage.getItem(chunk)) localStorage.setItem(chunk, JSON.stringify({ items: [] }));
    },
    { chunk: CHUNK }
  );
  await seedV4(page);
  await openV4(page, '/');

  await expect.poll(async () => (await idbGet(page, MARKER)) !== null, { timeout: 20_000 }).toBe(true);
  expect(await idbGet(page, CHUNK)).toBe(JSON.stringify({ items: [] }));
  expect(await page.evaluate((key) => localStorage.getItem(key), CHUNK)).toBeNull();
  // The commit path is still synchronous, so the root must not have moved.
  expect(await page.evaluate((key) => localStorage.getItem(key), V4_KEY)).not.toBeNull();
});

test('a moved chunk is read back after a reload, and the app still hydrates', async ({ page }) => {
  await page.addInitScript(
    ({ chunk }) => {
      if (!localStorage.getItem(chunk)) localStorage.setItem(chunk, JSON.stringify({ items: [] }));
    },
    { chunk: CHUNK }
  );
  await seedV4(page);
  await openV4(page, '/');
  await expect.poll(async () => (await idbGet(page, MARKER)) !== null, { timeout: 20_000 }).toBe(true);

  const before = await readRoot<{ learning: { prefs: { dailyNewGoal: number } } }>(page);
  await page.reload();
  await openV4(page, '/');

  const after = await readRoot<{ learning: { prefs: { dailyNewGoal: number } } }>(page);
  expect(after.learning.prefs.dailyNewGoal).toBe(before.learning.prefs.dailyNewGoal);
  expect(await idbGet(page, CHUNK)).toBe(JSON.stringify({ items: [] }));
});
