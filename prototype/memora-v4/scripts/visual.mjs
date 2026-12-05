/**
 * Visual capture for the design review.
 *
 * Seeds a rich learner state, then writes one PNG per screen at each requested
 * width. Output is a review artefact, not an assertion: it exists so a designer
 * can look at every destination with real content instead of trusting numbers.
 *
 *   node scripts/visual.mjs [width...] [--out DIR]
 *
 * Defaults: 390 768 1440 into /tmp/memora-visual.
 */

import { createRequire } from 'node:module';
import { mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const { chromium } = require(join(root, '../../node_modules/playwright'));

const BASE = process.env.PROTO_BASE ?? 'http://127.0.0.1:5184';
const STORAGE_KEY = 'memora.v4.proto.state.v1';

const args = process.argv.slice(2);
const outFlag = args.indexOf('--out');
const outDir = outFlag >= 0 ? args[outFlag + 1] : '/tmp/memora-visual';
const widths = args
  .filter((arg, index) => !arg.startsWith('--') && (outFlag < 0 || index !== outFlag + 1))
  .map(Number)
  .filter((value) => Number.isFinite(value) && value >= 320);
const VIEWPORTS = widths.length > 0 ? widths : [390, 768, 1440];

const STATIC_SCREENS = [
  ['home', '/home'],
  ['learn', '/learn'],
  ['level', '/learn/A1'],
  ['review', '/review'],
  ['practice', '/practice'],
  ['profile', '/profile'],
  ['statistics', '/statistics'],
  ['achievements', '/achievements'],
  ['streak', '/streak'],
  ['dictionary', '/dictionary'],
  ['word-detail', '/dictionary/en-a1-0001'],
  ['settings', '/settings'],
  ['backup', '/settings/backup'],
  ['onboarding', '/onboarding?step=3'],
  ['gallery', '/gallery'],
];

const browser = await chromium.launch();
let captured = 0;

for (const width of VIEWPORTS) {
  const height = width >= 1000 ? 900 : 844;
  const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 1 });
  const directory = join(outDir, String(width));
  mkdirSync(directory, { recursive: true });

  await page.goto(`${BASE}/#/home`, { waitUntil: 'networkidle' });
  await page.evaluate(
    async ({ key }) => {
      const module = await import('/src/lib/scenarios.ts');
      const state = module.buildScenario('advanced');
      localStorage.setItem(key, JSON.stringify(state));
    },
    { key: STORAGE_KEY }
  );
  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForTimeout(350);

  const shot = async (name) => {
    await page.waitForTimeout(220);
    await page.screenshot({ path: join(directory, `${name}.png`) });
    captured += 1;
  };

  for (const [name, route] of STATIC_SCREENS) {
    await page.goto(`${BASE}/#${route}`, { waitUntil: 'domcontentloaded' });
    await shot(name);
  }

  // A lesson in progress.
  await page.goto(`${BASE}/#/learn/A1`, { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(300);
  const lessonRow = page.getByRole('button', { name: /Lesson 1/i }).first();
  if ((await lessonRow.count()) > 0) {
    await lessonRow.click();
    await page.waitForTimeout(350);
    const start = page.getByRole('button', { name: /^Start lesson$/i });
    if ((await start.count()) > 0) {
      await start.first().click();
      await page.waitForTimeout(450);
      await shot('session-lesson');
      const revealIntro = page.getByRole('button', { name: /^Show meaning$/ });
      if ((await revealIntro.count()) > 0) {
        await revealIntro.first().click();
        await shot('session-lesson-revealed');
      }
    }
  }

  // A scheduled review.
  await page.goto(`${BASE}/#/review`, { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(300);
  const reviewStart = page.getByRole('button', { name: /Start (review|session)|Review \d+ due/i }).first();
  if ((await reviewStart.count()) > 0) {
    await reviewStart.click();
    await page.waitForTimeout(450);
    await shot('session-review');
    const reveal = page.getByRole('button', { name: /^Show answer$/ });
    if ((await reveal.count()) > 0) {
      await reveal.first().click();
      await shot('session-review-revealed');
    }
  }

  // A results screen from a completed practice run.
  await page.goto(`${BASE}/#/practice`, { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(300);
  const mode = page.locator('button.level-card').first();
  if ((await mode.count()) > 0) {
    await mode.click();
    await page.waitForTimeout(300);
    const start = page.getByRole('button', { name: /^Start/ }).last();
    if (await start.count()) await start.click();
    await page.waitForTimeout(300);
    for (let step = 0; step < 60; step += 1) {
      if (page.url().includes('/results/')) break;
      const option = page.locator('button.option:not([disabled])');
      const cont = page.getByRole('button', { name: /^Continue$/ });
      if (await option.count()) await option.first().click();
      else if (await cont.count()) await cont.first().click();
      await page.waitForTimeout(90);
    }
    if (page.url().includes('/results/')) await shot('results');
  }

  await page.close();
  console.log(`${width}px — ${captured} images so far`);
}

await browser.close();
console.log(`Captured ${captured} screenshots into ${outDir}`);
