/**
 * The production export must not carry the lab, and must not mount the layer
 * outside it while the rollout is still `lab`.
 *
 * Both are promises to the owner rather than features: the bench is a
 * development tool, and an experiment that is visible to every iPhone user
 * before it has been confirmed on hardware is not an experiment.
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

  // And no production button carries a switch island while the rollout is
  // limited to the lab: an iPhone user still gets today's behaviour.
  await expect(page.getByTestId('haptic-switch-overlay')).toHaveCount(0);

  await context.close();
});
