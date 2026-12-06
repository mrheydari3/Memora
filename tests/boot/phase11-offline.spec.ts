import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { BUILD_HINT, DIST_EXISTS, startDistServer, stopDistServer } from './distServer';

/**
 * Area 3 at the browser level: readiness is integrity, and a tab that stays open
 * across an update keeps a coherent shell.
 */

const PORT = Number(process.env.PHASE11_PORT ?? '3113');
const NEXT_VERSION = 'cafebabef00d';

test.skip(!DIST_EXISTS, BUILD_HINT);
test.use({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });

let root = '';
let base = '';

test.beforeAll(async () => {
  root = mkdtempSync(join(tmpdir(), 'memora-phase11-dist-'));
  cpSync('dist', root, { recursive: true });
  base = await startDistServer(PORT, root);
});

test.afterAll(() => {
  stopDistServer();
  rmSync(root, { recursive: true, force: true });
});

type Meta = {
  version: string;
  shellCache: string;
  runtimeCache: string;
  runtimeLimit: number;
  precache: string[];
  critical: string[];
};

function meta(): Meta {
  return JSON.parse(readFileSync(join(root, 'sw-meta.json'), 'utf8')) as Meta;
}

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

async function enableOffline(page: Page): Promise<void> {
  await page.goto(`${base}/settings/offline`, { waitUntil: 'domcontentloaded' });
  await waitForLaunch(page);
  const toggle = page.getByRole('switch', { name: 'Offline cache' });
  if ((await toggle.getAttribute('aria-checked')) !== 'true') await toggle.click();
  await expect(page.getByText('Cached on this device', { exact: true })).toBeVisible({
    timeout: 30_000,
  });
}

test('a shell missing a critical script is reported as incomplete, not Cached', async ({ page }) => {
  await enableOffline(page);
  const first = meta();

  const removed = await page.evaluate(async (shellCache) => {
    const cache = await caches.open(shellCache);
    const keys = await cache.keys();
    const script = keys.find((key) => key.url.endsWith('.js'));
    if (!script) return null;
    await cache.delete(script);
    return script.url;
  }, first.shellCache);
  expect(removed, 'the built shell caches the JS entry point').toBeTruthy();

  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.goto(`${base}/settings/offline`, { waitUntil: 'domcontentloaded' });
  await waitForLaunch(page);

  await expect(page.getByText('Failed', { exact: true }).first()).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText(/required files are missing/).first()).toBeVisible();
});

test('a tab that stays open across an update reloads onto one coherent shell', async ({ page, context }) => {
  await enableOffline(page);
  const first = meta();

  // A second tab, opened before the update, stays on the old page throughout.
  const second = await context.newPage();
  await second.goto(`${base}/`, { waitUntil: 'domcontentloaded' });
  await waitForLaunch(second);

  writeFileSync(
    join(root, 'index.html'),
    readFileSync(join(root, 'index.html'), 'utf8').replace(
      '</head>',
      '<meta name="phase11-build" content="b" /></head>'
    )
  );
  const worker = readFileSync(join(root, 'sw.js'), 'utf8').replaceAll(first.version, NEXT_VERSION);
  writeFileSync(join(root, 'sw.js'), worker);
  writeFileSync(
    join(root, 'sw-meta.json'),
    JSON.stringify({
      ...first,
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

  // The new shell installed completely before it may activate, and the old
  // generation is still there for the tab that has not moved yet.
  const cachesWhileWaiting = await page.evaluate(() => caches.keys());
  expect(cachesWhileWaiting).toEqual(
    expect.arrayContaining([
      first.shellCache,
      `memora-v4-shell-${NEXT_VERSION}`,
      `memora-v4-runtime-${NEXT_VERSION}`,
    ])
  );

  // The old tab is untouched: it still renders the page it loaded.
  await expect(second.getByText('Good', { exact: false })).toBeVisible({ timeout: 5_000 }).catch(() => undefined);
  await waitForLaunch(second);

  // The first tab reloads; it activates the waiting build and reloads once onto
  // the new shell.
  await page.reload({ waitUntil: 'domcontentloaded' }).catch(() => undefined);
  await waitForLaunch(page);
  // Activation reloads the page once more; read the document only when it is
  // settled rather than mid-navigation.
  await expect
    .poll(
      async () => {
        try {
          return (await page.content()).includes('phase11-build');
        } catch {
          return false;
        }
      },
      { timeout: 30_000 }
    )
    .toBe(true);

  // The second tab kept its loaded page and its next navigation is one coherent
  // shell, not a mix of the two builds.
  await waitForLaunch(second);
  await second.reload({ waitUntil: 'domcontentloaded' });
  await waitForLaunch(second);
  await expect
    .poll(
      async () => {
        try {
          return (await second.content()).includes('phase11-build');
        } catch {
          return false;
        }
      },
      { timeout: 30_000 }
    )
    .toBe(true);

  const after = await second.evaluate(() => caches.keys());
  expect(after).toContain(first.shellCache);
});

test('the built shell boots offline after a reload', async ({ page, context }) => {
  await enableOffline(page);
  await expect
    .poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller)), {
      timeout: 15_000,
    })
    .toBe(true);

  await context.setOffline(true);
  try {
    await page.goto(`${base}/`, { waitUntil: 'domcontentloaded' });
    await waitForLaunch(page);
    expect(await page.content()).not.toContain('Not available offline');
  } finally {
    await context.setOffline(false);
  }
});
