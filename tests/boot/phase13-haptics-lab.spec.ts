/**
 * The production export must not carry the lab — while the switch layer itself
 * is now a shipped feature, because the owner confirmed it on hardware.
 *
 * The bench is a development tool and stays out of the export; the layer under
 * real buttons is the part that was validated, so a production build is
 * expected to mount it for iOS web and is asserted to do so here.
 *
 * Run against `dist/`, like the rest of this suite.
 */
import { test, expect } from '@playwright/test';
import { BUILD_HINT, DIST_EXISTS, startDistServer, stopDistServer } from './distServer';

const PORT = Number(process.env.BOOT_LAB_PORT ?? '3108');

const IPHONE_UA =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 27_2 like Mac OS X) AppleWebKit/621.1.15 (KHTML, like Gecko) Version/27.2 Mobile/15E148 Safari/604.1';

test.skip(!DIST_EXISTS, BUILD_HINT);

let base = '';

test.beforeAll(async () => {
  base = await startDistServer(PORT);
});

test.afterAll(() => {
  stopDistServer();
});

test("the export redirects the lab route away, even with an iPhone user agent", async ({
  browser,
}) => {
  const context = await browser.newContext({
    userAgent: IPHONE_UA,
    hasTouch: true,
    viewport: { width: 390, height: 844 },
  });
  const page = await context.newPage();

  await page.goto(`${base}/haptics-lab`);
  await page.waitForFunction(() => document.documentElement.dataset.memoraReady === 'true', null, {
    timeout: 90_000,
  });

  await expect(page.getByTestId('haptic-lab')).toHaveCount(0);
  expect(new URL(page.url()).pathname).not.toBe('/haptics-lab');

  // The rollout is `all`, so the redirect lands on a Home whose buttons do
  // carry the island: that is the feature the phone confirmed, not a leak.
  await expect(page.getByTestId('haptic-switch-overlay').first()).toBeVisible();
  expect(await page.getByTestId('haptic-switch-overlay').count()).toBeGreaterThan(0);

  await context.close();
});
