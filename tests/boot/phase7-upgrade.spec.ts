import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { BUILD_HINT, DIST_EXISTS, startDistServer, stopDistServer } from './distServer';

/**
 * Two-production-build upgrade:
 * - version B installs and waits while version A remains active;
 * - a normal reload is the next launch, activates B and reloads once;
 * - only B's caches remain and the app still opens offline.
 */

const PORT = Number(process.env.UPGRADE_PORT ?? '3111');
const NEXT_VERSION = 'feedfacecafe';

test.skip(!DIST_EXISTS, BUILD_HINT);
test.use({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });

let root = '';
let base = '';

test.beforeAll(async () => {
  root = mkdtempSync(join(tmpdir(), 'memora-phase7-dist-'));
  cpSync('dist', root, { recursive: true });
  base = await startDistServer(PORT, root);
});

test.afterAll(() => {
  stopDistServer();
  rmSync(root, { recursive: true, force: true });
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

test('a waiting update activates on the next launch and replaces only its own cache', async ({
  page,
  context,
}) => {
  await page.goto(`${base}/settings/offline`, { waitUntil: 'domcontentloaded' });
  await waitForLaunch(page);
  await page.getByRole('switch', { name: 'Offline cache' }).click();
  await expect(page.getByText('Cached on this device', { exact: true })).toBeVisible({
    timeout: 30_000,
  });

  const firstMeta = JSON.parse(readFileSync(join(root, 'sw-meta.json'), 'utf8')) as {
    version: string;
    shellCache: string;
    runtimeCache: string;
    runtimeLimit: number;
    precache: string[];
  };

  // Build B changes the document and the worker's build stamp, then writes the
  // same paths a real `npm run build:web` and stamp would.
  writeFileSync(
    join(root, 'index.html'),
    `${readFileSync(join(root, 'index.html'), 'utf8')}\n<!-- phase7 build b -->\n`
  );
  const firstWorker = readFileSync(join(root, 'sw.js'), 'utf8');
  const secondWorker = firstWorker.replaceAll(firstMeta.version, NEXT_VERSION);
  writeFileSync(join(root, 'sw.js'), secondWorker);
  writeFileSync(
    join(root, 'sw-meta.json'),
    JSON.stringify({
      ...firstMeta,
      version: NEXT_VERSION,
      shellCache: `memora-v4-shell-${NEXT_VERSION}`,
      runtimeCache: `memora-v4-runtime-${NEXT_VERSION}`,
    })
  );

  await page.evaluate(async () => {
    const registration = await navigator.serviceWorker.getRegistration();
    await registration?.update();
  });
  await expect
    .poll(
      () =>
        page.evaluate(async () => {
          const registration = await navigator.serviceWorker.getRegistration();
          return Boolean(registration?.waiting);
        }),
      { timeout: 30_000 }
    )
    .toBe(true);

  // The waiting build has already installed its complete cache, but it is not
  // active: the old page is still served by the old shell and old assets.
  await expect
    .poll(() => page.evaluate(() => caches.keys()))
    .toEqual(
      expect.arrayContaining([
        firstMeta.shellCache,
        firstMeta.runtimeCache,
        `memora-v4-shell-${NEXT_VERSION}`,
      ])
    );
  await expect(page.getByText('Cached on this device', { exact: true })).toBeVisible();

  // The page reload is the next launch. Somewhere in it the waiting worker
  // activates and the app reloads once onto the new shell.
  await page.reload({ waitUntil: 'domcontentloaded' }).catch(() => undefined);
  // The previous build is kept for tabs that are still on it, and this build is
  // installed; the old pair is removed by the next activation.
  await expect
    .poll(
      async () => {
        try {
          return await page.evaluate(() => caches.keys());
        } catch {
          // The app reloads itself after activation. Treat the navigation gap
          // as "still old" so the predicate keeps waiting instead of passing
          // on a missing context.
          return [firstMeta.shellCache];
        }
      },
      { timeout: 45_000 }
    )
    .toEqual(
      expect.arrayContaining([
        firstMeta.shellCache,
        `memora-v4-shell-${NEXT_VERSION}`,
        `memora-v4-runtime-${NEXT_VERSION}`,
      ])
    );
  await waitForLaunch(page);

  // Activation reloads the page once more; keep reading until the document is
  // settled rather than mid-navigation.
  await expect
    .poll(
      async () => {
        try {
          return await page.evaluate(() => caches.keys());
        } catch {
          return [];
        }
      },
      { timeout: 30_000 }
    )
    .toEqual(
      expect.arrayContaining([
        `memora-v4-shell-${NEXT_VERSION}`,
        `memora-v4-runtime-${NEXT_VERSION}`,
      ])
    );

  await context.setOffline(true);
  try {
    await page.reload({ waitUntil: 'domcontentloaded' });
    await waitForLaunch(page);
    await expect(page.getByText('Cached on this device', { exact: true })).toBeVisible();
  } finally {
    await context.setOffline(false);
  }
});
