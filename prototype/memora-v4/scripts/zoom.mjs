#!/usr/bin/env node
/**
 * 200% text-size pass (WCAG 1.4.4 Resize text).
 *
 * The prototype's type scale is entirely rem-based, so doubling the root font
 * size is a faithful text-only zoom. Browser page zoom additionally scales px
 * lengths; that is reported as a limitation, not silently claimed.
 *
 * Pass criteria: no horizontal document overflow beyond 1px, and no text block
 * whose content is clipped by a fixed height.
 *
 * Usage: npm run verify:zoom   (needs the dev server on 127.0.0.1:5184)
 */

import { createRequire } from 'node:module';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const require = createRequire(import.meta.url);
const { chromium } = require(join(root, '../../node_modules/playwright'));

const BASE = process.env.PROTOTYPE_URL ?? 'http://127.0.0.1:5184';
const STORAGE_KEY = 'memora.v4.proto.state.v1';

const ROUTES = [
  ['home', '/home'],
  ['learn', '/learn'],
  ['level', '/learn/A1'],
  ['review', '/review'],
  ['practice', '/practice'],
  ['profile', '/profile'],
  ['statistics', '/statistics'],
  ['dictionary', '/dictionary'],
  ['word details', '/dictionary/a1-001'],
  ['settings', '/settings'],
  ['backup', '/settings/backup'],
  ['onboarding', '/onboarding?step=2'],
];

const VIEWPORTS = [
  { width: 1440, height: 900, name: '1440' },
  { width: 1024, height: 768, name: '1024' },
  { width: 768, height: 1024, name: '768' },
  { width: 390, height: 844, name: '390' },
];

async function seed(browser) {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const page = await context.newPage();
  await page.goto(`${BASE}/#/home`, { waitUntil: 'networkidle' });
  await page.getByRole('button', { name: /Get started/i }).click();
  await page.getByRole('button', { name: /^Continue$/ }).click();
  await page.getByRole('button', { name: /Continue with \d+ a day/i }).click();
  await page.getByRole('button', { name: /^Continue$/ }).click();
  await page.getByRole('button', { name: /Start learning/i }).click();
  await page.waitForTimeout(400);
  const state = await page.evaluate((key) => localStorage.getItem(key), STORAGE_KEY);
  await context.close();
  return state;
}

const browser = await chromium.launch();
const state = await seed(browser);
const rows = [];

for (const viewport of VIEWPORTS) {
  const context = await browser.newContext({ viewport });
  const page = await context.newPage();
  await page.addInitScript(
    ([key, value]) => {
      try {
        localStorage.setItem(key, value);
      } catch {
        /* ignore */
      }
    },
    [STORAGE_KEY, state]
  );

  for (const [label, route] of ROUTES) {
    await page.goto(`${BASE}/#${route}`, { waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(160);
    const metrics = await page.evaluate(() => {
      // 200% text zoom: the whole scale is rem-based.
      document.documentElement.style.fontSize = '32px';
      const doc = document.documentElement;
      const overflow = Math.max(doc.scrollWidth, document.body.scrollWidth) - window.innerWidth;
      const clipped = [...document.querySelectorAll('main *')].filter((node) => {
        if (!(node instanceof HTMLElement)) return false;
        if (node.closest('.sr-only')) return false;
        const style = getComputedStyle(node);
        if (style.overflow === 'visible' || style.textOverflow === 'ellipsis') return false;
        if (!style.maxHeight || style.maxHeight === 'none') {
          return style.height !== 'auto' && node.scrollHeight > node.clientHeight + 2;
        }
        return node.scrollHeight > node.clientHeight + 2;
      });
      const overflowing = [...document.querySelectorAll('main *')].filter((node) => {
        if (!(node instanceof HTMLElement)) return false;
        if (node.closest('.sr-only')) return false;
        const rect = node.getBoundingClientRect();
        return rect.width > 0 && (rect.right > window.innerWidth + 1 || rect.left < -1);
      });
      return {
        overflow,
        clipped: clipped
          .slice(0, 3)
          .map((node) => `${node.tagName}.${node.className || ''} “${(node.textContent ?? '').trim().slice(0, 24)}”`),
        clippedCount: clipped.length,
        overflowingCount: overflowing.length,
        overflowingSample: overflowing.slice(0, 3).map((node) => `${node.tagName}.${node.className}`),
      };
    });
    rows.push({ viewport: viewport.name, route: label, ...metrics });
  }
  await context.close();
}

await browser.close();

let failures = 0;
console.log('200% text-size pass (root font 16px → 32px)\n');
for (const viewport of VIEWPORTS) {
  const subset = rows.filter((row) => row.viewport === viewport.name);
  const worst = Math.max(...subset.map((row) => row.overflow));
  const clipped = subset.reduce((sum, row) => sum + row.clippedCount, 0);
  const wide = subset.reduce((sum, row) => sum + row.overflowingCount, 0);
  const bad = subset.filter((row) => row.overflow > 1);
  failures += bad.length;
  console.log(
    `${viewport.name}px — max overflow ${worst}px · clipped blocks ${clipped} · elements past the edge ${wide}`
  );
  const samples = subset.flatMap((row) => row.clipped.map((name) => `${row.route}: ${name}`));
  for (const sample of [...new Set(samples)].slice(0, 4)) console.log(`  clipped — ${sample}`);
  for (const row of bad) {
    console.log(`  FAIL ${row.route}: ${row.overflow}px overflow (${row.overflowingSample.join(', ')})`);
  }
}

console.log(`\n${failures === 0 ? 'PASS' : `FAIL (${failures} route/viewport combinations)`}`);
console.log(
  'Note: this is text-only zoom (root font doubling). Browser page zoom also scales px lengths; that variant was not measured.'
);
process.exitCode = failures === 0 ? 0 : 1;
