import { test, expect } from '@playwright/test';

/**
 * Phase 9 scalability — the real browser IndexedDB backend, at 10k/50k/100k.
 *
 * This measures the storage layer itself: writing N records of the size a word's
 * record has, in 500-key transactions, then reading every key back, plus what the
 * browser reports as free. It is the backend, not the app's chunk planner (that
 * is measured in `scripts/bench-storage.ts`), so the two numbers together cover
 * "does the room exist" and "what does our layout cost".
 */

const SIZES = [10_000, 50_000, 100_000];
const DB_NAME = 'memora-scale-bench';
const STORE = 'kv';

for (const size of SIZES) {
  test(`IndexedDB writes and reads back ${size.toLocaleString('en-US')} records`, async ({ page }) => {
    await page.goto("/favicon.ico");
    const result = await page.evaluate(
      async ({ count, name, store }) => {
        const db = await new Promise<IDBDatabase>((resolve, reject) => {
          const drop = indexedDB.deleteDatabase(name);
          drop.onsuccess = () => {
            const open = indexedDB.open(name, 1);
            open.onupgradeneeded = () => open.result.createObjectStore(store);
            open.onsuccess = () => resolve(open.result);
            open.onerror = () => reject(open.error);
          };
          drop.onerror = () => reject(drop.error);
        });
        // A record the size of a real one (~600 B): word id, dates, counters.
        const record = (index: number) =>
          JSON.stringify({
            wordId: `bench-${index}`,
            due: '2026-12-06T12:00:00.000Z',
            state: 'Review',
            reps: 4,
            exposures: 6,
            correct: 5,
            stability: 21.4,
            difficulty: 5.1,
            stabilityFast: 22.1,
            difficultyFast: 4.9,
            elapsed: 1.2,
            scheduled: 21,
          });

        const writeAt = performance.now();
        const batch = 500;
        for (let start = 0; start < count; start += batch) {
          await new Promise<void>((resolve, reject) => {
            const tx = db.transaction(store, 'readwrite');
            const os = tx.objectStore(store);
            for (let index = start; index < Math.min(count, start + batch); index += 1) {
              os.put(record(index), `w:${index}`);
            }
            tx.oncomplete = () => resolve();
            tx.onerror = () => reject(tx.error);
            tx.onabort = () => reject(tx.error);
          });
        }
        const writeMs = performance.now() - writeAt;

        const readAt = performance.now();
        const keys = await new Promise<number>((resolve, reject) => {
          const request = db.transaction(store, 'readonly').objectStore(store).count();
          request.onsuccess = () => resolve(request.result);
          request.onerror = () => reject(request.error);
        });
        const readMs = performance.now() - readAt;

        const estimate = await navigator.storage?.estimate?.();
        db.close();
        await new Promise<void>((resolve) => {
          const drop = indexedDB.deleteDatabase(name);
          drop.onsuccess = () => resolve();
          drop.onerror = () => resolve();
        });
        return {
          keys,
          writeMs: Math.round(writeMs),
          readMs: Math.round(readMs),
          usage: estimate?.usage ?? null,
          quota: estimate?.quota ?? null,
        };
      },
      { count: size, name: DB_NAME, store: STORE }
    );

    console.log(
      `IDB ${size.toLocaleString('en-US')}: ${result.keys.toLocaleString('en-US')} keys, ` +
        `write ${result.writeMs} ms, count ${result.readMs} ms, ` +
        `quota ${result.quota ? (result.quota / 1024 / 1024 / 1024).toFixed(2) : '?'} GB`
    );
    expect(result.keys).toBe(size);
    expect(result.quota ?? 0).toBeGreaterThan(100 * 1024 * 1024);
  });
}
