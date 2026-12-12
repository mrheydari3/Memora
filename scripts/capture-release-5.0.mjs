/**
 * 5.0 trust surfaces — the four screens the release adds or changes, at every
 * mobile width in both engines.
 *
 *   npx expo start --web --port 8099   # a dev server: the labs and the update
 *   BASE_URL=http://127.0.0.1:8099 WIDTHS=320,390,430 ENGINES=chromium,webkit \
 *     node --import ./scripts/ts-resolve.mjs scripts/capture-release-5.0.mjs
 *
 * The update bar needs a waiting worker, which a development server cannot
 * produce, so the test-only hook (`memora:test:update-waiting`) stands in for
 * one. The hook does not exist in a production export. The labs exist only in a
 * development build. Both are why this pass is not run against `dist`.
 *
 * Every context seeds the product's own v4 fixture, so nothing on the device is
 * read or written.
 */
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { chromium, webkit } from '@playwright/test';

import { seedV4, waitForLaunch } from '../tests/e2e/v4.ts';

const BASE = process.env.BASE_URL ?? 'http://127.0.0.1:8099';
const OUT = process.env.OUT_DIR ?? join('artifacts', 'release-5.0', 'trust');
const widths = (process.env.WIDTHS ?? '320,390,430').split(',').map(Number);
const engineNames = (process.env.ENGINES ?? 'chromium,webkit').split(',');

const ENGINES = { chromium, webkit };

const HEIGHT = { 320: 568, 360: 640, 390: 844, 430: 932 };

/** Three completed sessions: the install row's threshold. */
const THREE_SESSIONS = [
  { daysAgo: 3, ms: 90_000 },
  { daysAgo: 2, ms: 90_000 },
  { daysAgo: 1, ms: 90_000 },
];

const SCREENS = [
  {
    name: 'not-found',
    path: '/this-page-is-gone',
    seed: { introduced: 12 },
  },
  {
    name: 'today-install',
    path: '/home',
    seed: { introduced: 12, study: THREE_SESSIONS },
    before: async (page) => {
      await page.evaluate(() => {
        window.dispatchEvent(new Event('beforeinstallprompt', { cancelable: true }));
      });
    },
  },
  {
    name: 'today-update',
    path: '/home',
    seed: { introduced: 12 },
    before: async (page) => {
      await page.addInitScript(() => {
        sessionStorage.setItem('memora:test:update-waiting', '1');
      });
      await page.reload();
      await waitForLaunch(page);
    },
  },
  { name: 'haptics-lab', path: '/haptics-lab', seed: { introduced: 12 } },
];

mkdirSync(OUT, { recursive: true });
let count = 0;

for (const engineName of engineNames) {
  const browser = await ENGINES[engineName].launch();
  try {
    for (const width of widths) {
      const dir = join(OUT, engineName, `${width}x${HEIGHT[width] ?? 844}`);
      mkdirSync(dir, { recursive: true });
      for (const screen of SCREENS) {
        const context = await browser.newContext({
          viewport: { width, height: HEIGHT[width] ?? 844 },
          deviceScaleFactor: 2,
          colorScheme: 'dark',
          hasTouch: true,
          reducedMotion: 'reduce',
        });
        const page = await context.newPage();
        await seedV4(page, screen.seed);
        await page.goto(`${BASE}${screen.path}`, { waitUntil: 'load', timeout: 60_000 });
        await waitForLaunch(page);
        if (screen.before) await screen.before(page);
        await page.waitForTimeout(800);
        await page.screenshot({ path: join(dir, `${screen.name}.png`), fullPage: true });
        count += 1;
        process.stdout.write(`${engineName} ${width} ${screen.name}\n`);
        await context.close();
      }
    }
  } finally {
    await browser.close();
  }
}

process.stdout.write(`captured ${count} images into ${OUT}\n`);
