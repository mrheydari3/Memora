import { expect, test, type Page } from '@playwright/test';
import { BUILD_HINT, DIST_EXISTS, startDistServer, stopDistServer } from './distServer';

/**
 * Offline behaviour through the product path:
 * - Settings → Offline & install, then the real switch;
 * - one registration, observed caches and a reload;
 * - a genuine browser-offline cold load;
 * - an honest failure for a route that was never cached;
 * - turning the switch off unregisters and removes only Memora-owned caches.
 *
 * This file previously registered `/sw.js` itself and visited `/offline`, a
 * route the app never had. BUG-35 and BUG-36 were both hidden by that test.
 */

const PORT = Number(process.env.OFFLINE_PORT ?? '3108');
const REGISTER_KEY = 'memora:test:sw-register-calls';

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

async function openOffline(page: Page, fromSettings = true): Promise<void> {
  if (fromSettings) {
    await page.goto(`${base}/settings`, { waitUntil: 'domcontentloaded' });
    await waitForLaunch(page);
    await page.getByRole('button', { name: /Offline & install/ }).click();
  } else {
    await page.goto(`${base}/settings/offline`, { waitUntil: 'domcontentloaded' });
    await waitForLaunch(page);
  }
  await expect(page).toHaveURL(/\/settings\/offline$/);
  await expect(page.getByRole('heading', { name: 'Offline', exact: true })).toBeVisible();
}

async function enableAndWait(page: Page): Promise<void> {
  const toggle = page.getByRole('switch', { name: 'Offline cache' });
  await expect(toggle).toBeEnabled();
  await toggle.click();
  await expect(toggle).toBeChecked();
  await expect(page.getByText('Cached on this device', { exact: true })).toBeVisible({
    timeout: 30_000,
  });
}

async function cacheSnapshot(page: Page) {
  return page.evaluate(async () => {
    const registrations = await navigator.serviceWorker.getRegistrations();
    const keys = await caches.keys();
    return {
      registrations: registrations.length,
      keys,
    };
  });
}

test('the real switch registers once, survives reload and reopens with no network', async ({
  page,
  context,
}) => {
  await page.addInitScript((key) => {
    // Count product-path registration calls only. The old boot test called
    // this API directly and could never detect the duplicate owner.
    const prototype = ServiceWorkerContainer.prototype as unknown as {
      register: (...args: unknown[]) => Promise<ServiceWorkerRegistration>;
    };
    const original = prototype.register;
    prototype.register = function register(this: unknown, ...args: unknown[]) {
      const previous = Number(sessionStorage.getItem(key) ?? '0');
      sessionStorage.setItem(key, String(previous + 1));
      return original.apply(this, args);
    };
  }, REGISTER_KEY);

  await openOffline(page);
  const toggle = page.getByRole('switch', { name: 'Offline cache' });
  await expect(toggle).not.toBeChecked();
  await expect(page.getByText('Only online for now', { exact: true })).toBeVisible();
  await page.screenshot({ path: 'screenshots/phase7-settings-cache-off.png' });

  await enableAndWait(page);
  await page.screenshot({ path: 'screenshots/phase7-settings-cache-on.png' });

  await expect
    .poll(() => page.evaluate((key) => Number(sessionStorage.getItem(key) ?? '0'), REGISTER_KEY))
    .toBe(1);

  const metaResponse = await page.request.get(`${base}/sw-meta.json`);
  expect(metaResponse.ok()).toBeTruthy();
  const meta = (await metaResponse.json()) as {
    version: string;
    shellCache: string;
    runtimeCache: string;
  };
  expect(meta.shellCache).toContain(meta.version);

  const online = await cacheSnapshot(page);
  expect(online.registrations).toBe(1);
  expect(online.keys).toContain(meta.shellCache);
  expect(online.keys).toContain(meta.runtimeCache);

  await page.reload({ waitUntil: 'domcontentloaded' });
  await waitForLaunch(page);
  await expect(page.getByRole('switch', { name: 'Offline cache' })).toBeChecked();
  await expect(page.getByText('Cached on this device', { exact: true })).toBeVisible({
    timeout: 30_000,
  });
  await expect
    .poll(() => page.evaluate((key) => Number(sessionStorage.getItem(key) ?? '0'), REGISTER_KEY))
    .toBe(2);

  await context.setOffline(true);
  try {
    await page.reload({ waitUntil: 'domcontentloaded' });
    await waitForLaunch(page);
    await expect(page.getByText('Cached on this device', { exact: true })).toBeVisible();
    await page.screenshot({ path: 'screenshots/phase7-offline-cold-settings.png' });

    const response = await page.goto(`${base}/lesson/phase7-never-visited`, {
      waitUntil: 'domcontentloaded',
    });
    expect(response?.status()).toBe(503);
    await expect(page.getByText('This page isn’t available offline.', { exact: true })).toBeVisible();
    await expect(page.getByText(/Reconnect once to open it/)).toBeVisible();
    await page.screenshot({ path: 'screenshots/phase7-offline-never-visited.png' });
  } finally {
    await context.setOffline(false);
  }
});

test('turning it off unregisters and removes only Memora-owned caches', async ({ page }) => {
  await openOffline(page, false);

  await page.evaluate(async () => {
    for (const name of [
      'foreign-app',
      'memora-v4-runtime--another-app',
      'memory-v8',
      'memory-runtime',
      'memory-runtime-foreign',
    ]) {
      const cache = await caches.open(name);
      await cache.put('/foreign-entry', new Response('foreign'));
    }
  });

  await enableAndWait(page);
  const meta = (await (
    await page.request.get(`${base}/sw-meta.json`)
  ).json()) as { shellCache: string; runtimeCache: string };

  await expect
    .poll(async () => (await cacheSnapshot(page)).keys.sort())
    .toEqual(
      expect.arrayContaining([
        'foreign-app',
        'memora-v4-runtime--another-app',
        'memory-runtime-foreign',
        meta.shellCache,
        meta.runtimeCache,
      ])
    );
  const afterEnable = await cacheSnapshot(page);
  expect(afterEnable.keys).not.toContain('memory-v8');
  expect(afterEnable.keys).not.toContain('memory-runtime');

  await page.evaluate(async () => {
    const cache = await caches.open('foreign-after-enable');
    await cache.put('/still-foreign', new Response('foreign'));
  });

  await page.getByRole('switch', { name: 'Offline cache' }).click();
  await expect(page.getByText('Only online for now', { exact: true })).toBeVisible({
    timeout: 20_000,
  });
  await expect
    .poll(async () => {
      const snapshot = await cacheSnapshot(page);
      return {
        registrations: snapshot.registrations,
        keys: snapshot.keys.sort(),
      };
    })
    .toEqual({
      registrations: 0,
      keys: ['foreign-after-enable', 'foreign-app', 'memora-v4-runtime--another-app', 'memory-runtime-foreign'],
    });
  await page.screenshot({ path: 'screenshots/phase7-settings-cache-cleared.png' });

  await page.reload({ waitUntil: 'domcontentloaded' });
  await waitForLaunch(page);
  await expect(page.getByRole('switch', { name: 'Offline cache' })).not.toBeChecked();
  await expect(page.getByText('Only online for now', { exact: true })).toBeVisible();
});

test('a refused registration is reported instead of drawn as Cached', async ({ page }) => {
  await page.addInitScript(() => {
    const prototype = ServiceWorkerContainer.prototype as unknown as {
      register: (...args: unknown[]) => Promise<ServiceWorkerRegistration>;
    };
    prototype.register = () =>
      Promise.reject(new TypeError('Registration blocked by the Phase Seven fixture'));
  });

  await openOffline(page, false);
  await page.getByRole('switch', { name: 'Offline cache' }).click();
  await expect(page.getByText('Offline cache unavailable', { exact: true })).toBeVisible({
    timeout: 20_000,
  });
  await expect(page.getByText(/could not be registered/i).first()).toBeVisible();
  await expect(page.getByText('Cached on this device', { exact: true })).toHaveCount(0);
  await expect(page.getByRole('switch', { name: 'Offline cache' })).toBeChecked();
  await page.screenshot({ path: 'screenshots/phase7-settings-cache-failed.png' });
  expect((await cacheSnapshot(page)).registrations).toBe(0);
});
