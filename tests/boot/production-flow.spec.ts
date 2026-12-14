import { mkdirSync } from 'node:fs';
import { expect, test, type Browser, type Page } from '@playwright/test';
import { buildV4Root, V4_KEY, waitForLaunch, type V4SeedOptions } from '../e2e/v4';
import { exitSession } from '../e2e/session-exit';
import { BUILD_HINT, DIST_EXISTS, startDistServer, stopDistServer } from './distServer';

/**
 * Phase Ten production-build flow pass.
 *
 * The normal e2e gate drives the Expo dev server because two of its specs use a
 * development-only hydration seam. This spec drives the exported `dist/` build
 * through the user-facing flows instead: fresh install, lesson, review,
 * statistics, settings, a cold deep link, a mid-session reload and an offline
 * cold load.
 *
 * It is intentionally serial: the static server and the screenshots are shared,
 * and a clean pass must not depend on four browser workers competing for one
 * export.
 */

const PORT = Number(process.env.FLOW_PORT ?? '3109');
const SHOTS = 'screenshots/phase10';

test.skip(!DIST_EXISTS, BUILD_HINT);
test.describe.configure({ mode: 'serial' });
test.use({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });

let base = '';

test.beforeAll(async () => {
  mkdirSync(SHOTS, { recursive: true });
  base = await startDistServer(PORT);
});

test.afterAll(() => {
  stopDistServer();
});

async function seed(page: Page, options: V4SeedOptions = {}): Promise<void> {
  await page.addInitScript(
    ({ key, value }) => {
      if (!localStorage.getItem(key)) localStorage.setItem(key, value);
    },
    { key: V4_KEY, value: buildV4Root(options) }
  );
}

async function shot(page: Page, name: string): Promise<void> {
  await page.screenshot({ path: `${SHOTS}/${name}.png` });
}

async function newPage(browser: Browser, width: number, height: number): Promise<Page> {
  const context = await browser.newContext({
    viewport: { width, height },
    reducedMotion: 'reduce',
    colorScheme: 'dark',
  });
  return context.newPage();
}

test('fresh install opens Today, starts a lesson and survives a reload', async ({ page, browser }) => {
  await page.goto(`${base}/home`, { waitUntil: 'domcontentloaded' });
  await waitForLaunch(page);

  // There is no separate onboarding wizard in v4. A fresh profile lands on the
  // Home plan with the first lesson as its single recommended action.
  await expect(page.getByRole('heading', { name: 'Memora', exact: true })).toBeVisible();
  await expect(page.getByRole('tab', { name: 'Today', exact: true })).toHaveAttribute(
    'aria-selected',
    'true'
  );
  const start = page.getByRole('button', { name: /Continue learning|Start lesson|Start a short lesson|Start Lesson 1/ });
  await expect(start).toBeVisible();
  await shot(page, '01-onboarding-home-390');

  await start.click();
  await expect(page).toHaveURL(/\/session$/);
  await expect(page.getByRole('progressbar', { name: /Session progress: 0 of \d+ steps/ })).toBeVisible();
  await shot(page, '02-lesson-session-390');

  await page.getByRole('button', { name: 'Show meaning' }).click();
  await page.getByRole('button', { name: 'Continue' }).click();
  await page.getByRole('radio').first().click();
  await expect(page.getByText(/Correct|Not quite/).first()).toBeVisible();

  // The rating must settle before the reload; then the runner resumes at the
  // same step instead of restarting or growing the denominator.
  await page.waitForTimeout(800);
  await page.reload();
  await waitForLaunch(page);
  await expect(page.getByText('Resumed', { exact: true })).toBeVisible();
  await expect(page.getByRole('progressbar', { name: /Session progress: 1 of \d+ steps/ })).toBeVisible();
  await shot(page, '03-lesson-resumed-390');
  await exitSession(page);
  await expect(page).toHaveURL(/\/home$/);

  const desktop = await newPage(browser, 1440, 900);
  await desktop.goto(`${base}/home`, { waitUntil: 'domcontentloaded' });
  await waitForLaunch(desktop);
  await expect(desktop.getByRole('heading', { name: 'Today', exact: true }).first()).toBeVisible();
  await shot(desktop, '04-onboarding-home-1440');
  await desktop.context().close();
});

test('review, Statistics, Settings and a cold deep link render from the export', async ({
  page,
  browser,
}) => {
  await seed(page, { introduced: 40, due: 4, overdue: 4, reviews: 28, coverIntroduced: true });
  await page.goto(`${base}/home`, { waitUntil: 'domcontentloaded' });
  await waitForLaunch(page);

  await page.getByRole('button', { name: 'Start review', exact: true }).click();
  await expect(page).toHaveURL(/\/session$/);
  await page.getByRole('button', { name: 'Show answer', exact: true }).click();
  await page.getByRole('button', { name: /^Good/ }).click();
  await expect(page.getByRole('progressbar', { name: 'Session progress: 1 of 4 steps' })).toBeVisible();
  await shot(page, '05-review-session-390');

  await page.waitForTimeout(800);
  await page.reload();
  await waitForLaunch(page);
  await expect(page.getByText('Resumed', { exact: true })).toBeVisible();
  await expect(page.getByRole('progressbar', { name: 'Session progress: 1 of 4 steps' })).toBeVisible();
  await shot(page, '06-review-resumed-390');

  for (let index = 0; index < 3; index += 1) {
    await page.getByRole('button', { name: 'Show answer', exact: true }).click();
    await page.getByRole('button', { name: /^Good/ }).click();
  }
  await expect(page).toHaveURL(/\/results$/);
  await expect(page.getByText('Review complete', { exact: true })).toBeVisible();
  await shot(page, '07-results-390');

  await page.goto(`${base}/statistics`, { waitUntil: 'domcontentloaded' });
  await waitForLaunch(page);
  await expect(page.getByRole('heading', { name: 'Your record' })).toBeVisible();
  await expect(page.getByText('Reviews done', { exact: true }).locator('..')).toContainText('32');
  await shot(page, '08-statistics-390');

  await page.goto(`${base}/settings`, { waitUntil: 'domcontentloaded' });
  await waitForLaunch(page);
  await expect(page.getByRole('heading', { name: 'Settings', exact: true })).toBeVisible();
  await shot(page, '09-settings-390');

  const desktop = await newPage(browser, 1440, 900);
  await seed(desktop, { introduced: 40, due: 4, overdue: 4, reviews: 28 });
  await desktop.goto(`${base}/review`, { waitUntil: 'domcontentloaded' });
  await waitForLaunch(desktop);
  await shot(desktop, '10-review-1440');

  await desktop.goto(`${base}/statistics`, { waitUntil: 'domcontentloaded' });
  await waitForLaunch(desktop);
  await expect(desktop.getByRole('heading', { name: 'Your record' })).toBeVisible();
  await shot(desktop, '11-statistics-1440');

  await desktop.goto(`${base}/settings`, { waitUntil: 'domcontentloaded' });
  await waitForLaunch(desktop);
  await expect(desktop.getByRole('heading', { name: 'Settings', exact: true })).toBeVisible();
  await shot(desktop, '12-settings-1440');

  // A cold deep link in a brand-new context: no in-app navigation state, no
  // prior route mount, just the static server's SPA fallback and the router.
  const cold = await newPage(browser, 390, 844);
  await cold.goto(`${base}/word/en-a1-0360`, { waitUntil: 'domcontentloaded' });
  await waitForLaunch(cold);
  await expect(cold.getByRole('heading', { name: 'hi', exact: true })).toBeVisible();
  await expect(cold.getByText('سلام', { exact: true }).first()).toBeVisible();
  await shot(cold, '13-deep-link-cold-390');
  await cold.context().close();
  await desktop.context().close();
});

test('the installed shell reopens in-app routes with the network cut', async ({ page, context }) => {
  await seed(page, { introduced: 40, due: 4, overdue: 4 });
  await page.goto(`${base}/settings/offline`, { waitUntil: 'domcontentloaded' });
  await waitForLaunch(page);

  const toggle = page.getByRole('switch', { name: 'Offline cache' });
  await expect(toggle).not.toBeChecked();
  await toggle.click();
  await expect(toggle).toBeChecked();
  await expect(page.getByText('Cached on this device', { exact: true })).toBeVisible({
    timeout: 30_000,
  });

  // The first load installs and activates the worker; reload once online so
  // the next document is controlled before the network is cut.
  await page.reload({ waitUntil: 'domcontentloaded' });
  await waitForLaunch(page);
  await expect(page.getByText('Cached on this device', { exact: true })).toBeVisible();

  await context.setOffline(true);
  try {
    // The visited settings document and shell reopen from cache with no network.
    await page.reload({ waitUntil: 'domcontentloaded' });
    await waitForLaunch(page);
    await expect(page.getByText('Cached on this device', { exact: true })).toBeVisible();
    await shot(page, '14-offline-cold-390');

    // An in-app route reopens from the cached shell even when this exact URL was
    // never loaded as a document: the SPA resolves it offline as it does online.
    const appRoute = await page.goto(`${base}/statistics`, { waitUntil: 'domcontentloaded' });
    expect(appRoute?.status()).toBe(200);
    await waitForLaunch(page);
    await expect(page.getByText('This page isn’t available offline.', { exact: true })).toHaveCount(0);
    await shot(page, '15-offline-app-route-390');

    // A URL that is not an app route has no shell to fall back to, so it still
    // fails honestly instead of rendering a blank screen behind a 200.
    const missing = await page.goto(`${base}/not-an-app-route.html`, { waitUntil: 'domcontentloaded' });
    expect(missing?.status()).toBe(503);
    await expect(page.getByText('This page isn’t available offline.', { exact: true })).toBeVisible();
    await expect(page.getByText(/Reconnect once to open it/)).toBeVisible();
    await shot(page, '15-offline-never-visited-390');
  } finally {
    await context.setOffline(false);
  }
});
