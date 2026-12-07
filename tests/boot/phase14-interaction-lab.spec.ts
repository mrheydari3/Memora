/**
 * The production export must not carry the interaction lab.
 *
 * The lab is a development tool: it prints internal event records and offers a
 * button that marks a device as verified. The engine itself ships — the events,
 * the policy is production behaviour — so this asserts the bench, not the feature.
 * (The animated icon mode was removed in 1.1.0; the icons are static drawings.)
 *
 * Run against `dist/`, like the rest of this suite.
 */
import { test, expect } from '@playwright/test';
import { BUILD_HINT, DIST_EXISTS, startDistServer, stopDistServer } from './distServer';

const PORT = Number(process.env.BOOT_INTERACTION_LAB_PORT ?? '3109');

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

test('the export redirects the interaction lab away, even with an iPhone user agent', async ({
  browser,
}) => {
  const context = await browser.newContext({
    userAgent: IPHONE_UA,
    hasTouch: true,
    viewport: { width: 390, height: 844 },
  });
  const page = await context.newPage();

  await page.goto(`${base}/interaction-lab`);
  await page.waitForFunction(() => document.documentElement.dataset.memoraReady === 'true', null, {
    timeout: 90_000,
  });

  await expect(page.getByTestId('interaction-lab')).toHaveCount(0);
  expect(new URL(page.url()).pathname).not.toBe('/interaction-lab');

  // The engine still ships: the redirect lands on a Home whose controls carry the
  // pressed feedback the interaction boundary installs on iOS web.
  await expect(page.getByTestId('haptic-switch-overlay').first()).toBeVisible();

  await context.close();
});
