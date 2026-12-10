/**
 * Quiet Focus capture — the before/after evidence for 4.3.0.
 *
 *   npm run build:web
 *   node --import ./scripts/ts-resolve.mjs scripts/capture-quiet-focus.mjs before
 *
 * It builds nothing. It serves the existing `dist`, seeds the product's own v4
 * fixture, and writes one screenshot per route per width to
 * `/tmp/memora-quiet-focus/<label>/<engine>/`.
 *
 * Chromium and WebKit only. The cross-browser gate is those two engines, and
 * this script has no third.
 *
 * A session is captured the way a learner reaches one: press the review button
 * on /review and wait for the card, so the shot is the real first step.
 */

import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { chromium, webkit } from '@playwright/test';

import { startDistServer, stopDistServer } from '../tests/boot/distServer.ts';
import { reviewResult, seedV4, waitForLaunch } from '../tests/e2e/v4.ts';
import { LEVELS } from '../services/engines/curriculum.ts';

const label = process.argv[2] ?? 'capture';
const outRoot = process.argv[3] ?? join('/tmp', 'memora-quiet-focus', label);
const widths = (process.env.WIDTHS ?? '390,1440').split(',').map(Number);
const engineNames = (process.env.ENGINES ?? 'chromium').split(',');
const PORT = Number(process.env.CAPTURE_PORT ?? '3187');

const ENGINES = { chromium, webkit };

const a1 = LEVELS[0];
const firstUnit = a1.units[0];
const firstLesson = firstUnit.lessons[0];

const ROUTES = [
  { name: 'home', path: '/home' },
  { name: 'learn', path: '/learn' },
  { name: 'review', path: '/review' },
  { name: 'practice', path: '/practice' },
  { name: 'profile', path: '/profile' },
  { name: 'statistics', path: '/statistics' },
  { name: 'achievements', path: '/achievements' },
  { name: 'results', path: '/results', lastResult: true },
  { name: 'dictionary', path: '/dictionary' },
  { name: 'saved', path: '/saved' },
  { name: 'difficult', path: '/difficult' },
  { name: 'level', path: `/level/${a1.code}` },
  { name: 'unit', path: `/unit/${firstUnit.id}` },
  { name: 'lesson', path: `/lesson/${firstLesson.id}` },
  { name: 'word', path: `/word/${a1.words[0].id}` },
  { name: 'settings', path: '/settings' },
  { name: 'settings-tts', path: '/settings/tts' },
  { name: 'settings-offline', path: '/settings/offline' },
  { name: 'session', path: '/review', session: true },
];

const base = await startDistServer(PORT);

try {
  for (const engineName of engineNames) {
    const browser = await ENGINES[engineName].launch();
    try {
      for (const width of widths) {
        const dir = join(outRoot, engineName, `${width}`);
        mkdirSync(dir, { recursive: true });
        const height = width < 600 ? 844 : 900;
        for (const route of ROUTES) {
          const context = await browser.newContext({
            viewport: { width, height },
            deviceScaleFactor: 1,
            colorScheme: 'dark',
            reducedMotion: 'reduce',
          });
          const page = await context.newPage();
          // 28 words, one review record each: the fixture's own numbers, with
          // no unreplayable word, so the storage notice does not cover the
          // screen being photographed.
          await seedV4(page, {
            introduced: 28,
            reviews: 28,
            due: 4,
            overdue: 4,
            lastResult: route.lastResult ? reviewResult() : undefined,
            level: 'A1',
          });
          await page.goto(`${base}${route.path}`);
          await waitForLaunch(page);
          if (route.session) {
            await page.getByRole('button', { name: /^Review \d+ words?$/ }).click();
            await page.getByTestId('vocab-card').waitFor();
          }
          // Settle: the entrance is a 260 ms fade and the shot is the resting UI.
          await page.waitForTimeout(700);
          await page.screenshot({ path: join(dir, `${route.name}.png`), fullPage: true });
          await context.close();
          process.stdout.write(`${engineName} ${width} ${route.name}\n`);
        }
      }
    } finally {
      await browser.close();
    }
  }
  process.stdout.write(`\ncaptured ${label} into ${outRoot}\n`);
} finally {
  stopDistServer();
}
