import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { BUILD_HINT, DIST_EXISTS, startDistServer, stopDistServer } from './distServer';

/**
 * The shipped worker must precache only paths that exist in this export, and
 * its runtime cache must stay within the budget it reports.
 */

const PORT = Number(process.env.CACHE_PORT ?? '3109');

test.skip(!DIST_EXISTS, BUILD_HINT);
test.use({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });

let base = '';

test.beforeAll(async () => {
  base = await startDistServer(PORT);
});

test.afterAll(() => {
  stopDistServer();
});

async function waitForLaunch(page: Page): Promise<void> {
  await page.waitForFunction(
    () =>
      Array.from(document.querySelectorAll('[data-testid="screen-body"]')).some(
        (element) => (element.textContent ?? '').trim().length > 0
      ),
    null,
    { timeout: 30_000 }
  );
  await page.waitForFunction(
    () =>
      !document.querySelector('#boot-splash') &&
      !document.querySelector('[aria-label="Loading Memora"]'),
    null,
    { timeout: 30_000 }
  );
}

async function openOffline(page: Page): Promise<void> {
  await page.goto(`${base}/settings/offline`, { waitUntil: 'domcontentloaded' });
  await waitForLaunch(page);
  await expect(page.getByRole('heading', { name: 'Offline', exact: true })).toBeVisible();
}

test('the stamped worker names one build cache and precaches existing paths only', async ({
  request,
}) => {
  const metaResponse = await request.get(`${base}/sw-meta.json`);
  expect(metaResponse.ok()).toBeTruthy();
  const meta = (await metaResponse.json()) as {
    version: string;
    shellCache: string;
    runtimeCache: string;
    runtimeLimit: number;
    precache: string[];
  };

  expect(meta.version).toMatch(/^[a-f0-9]{12}$/);
  expect(meta.shellCache).toBe(`memora-v4-shell-${meta.version}`);
  expect(meta.runtimeCache).toBe(`memora-v4-runtime-${meta.version}`);
  expect(meta.runtimeLimit).toBe(80);
  expect(meta.precache).toEqual(expect.arrayContaining(['/', '/index.html', '/manifest.json']));
  expect(meta.precache.some((path) => path.startsWith('/_expo/static/js/'))).toBe(true);

  for (const path of meta.precache) {
    const response = await request.get(`${base}${path}`);
    expect(response.ok(), `${path} should exist for the offline shell`).toBeTruthy();
  }

  const worker = await (await request.get(`${base}/sw.js`)).text();
  expect(worker).not.toContain('__MEMORA_BUILD__');
  expect(worker).not.toContain('__MEMORA_PRECACHE__');
  expect(worker).toContain(meta.version);
  expect(worker).toContain('memora-v4-shell-');
  expect(worker).toContain('memora-v4-runtime-');
});

test('the runtime cache evicts down to its fixed budget', async ({ page }) => {
  await openOffline(page);
  const toggle = page.getByRole('switch', { name: 'Offline cache' });
  await toggle.click();
  await expect(page.getByText('Cached on this device', { exact: true })).toBeVisible({
    timeout: 30_000,
  });
  await expect
    .poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller)), {
      timeout: 15_000,
    })
    .toBe(true);

  const meta = (await (
    await page.request.get(`${base}/sw-meta.json`)
  ).json()) as { runtimeCache: string; runtimeLimit: number; precache: string[] };

  // The runtime cache holds only what the shell does not (Phase 6): a precached
  // URL is never stored twice, so the budget is driven with a real asset the
  // shell does not carry — a chunk the entry loads at runtime.
  const precached = new Set(meta.precache);
  const asset = readdirSync(join('dist/_expo/static/js/web'))
    .filter((name) => name.endsWith('.js'))
    .map((name) => `/_expo/static/js/web/${name}`)
    .find((path) => !precached.has(path));
  expect(asset, 'the export has a chunk outside the shell precache').toBeTruthy();
  expect(readFileSync(join('dist', asset!.slice(1))).byteLength).toBeGreaterThan(0);

  const count = await page.evaluate(
    async ({ requests, path }) => {
      for (let index = 0; index < requests; index += 1) {
        const response = await fetch(`${path}?phase7-cache=${index}`, { cache: 'no-store' });
        await response.text();
      }
      const cache = await caches.open(
        (await (await fetch('/sw-meta.json')).json()).runtimeCache as string
      );
      return (await cache.keys()).length;
    },
    { requests: 120, path: asset! }
  );

  expect(count).toBeLessThanOrEqual(meta.runtimeLimit);
  expect(count).toBe(meta.runtimeLimit);
});
