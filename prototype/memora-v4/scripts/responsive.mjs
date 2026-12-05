#!/usr/bin/env node
/**
 * Responsive verification — measures the running prototype at real widths.
 *
 * Checks, per viewport: horizontal overflow on every primary route, which
 * primary navigation is visible, the width of the reading column, the smallest
 * interactive target in the content area, and whether a fixed app bar covers
 * focused content. Measurements are printed, not assumed.
 *
 * Usage: npm run verify:responsive   (expects the dev server on 127.0.0.1:5184)
 */

import { createRequire } from 'node:module';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const require = createRequire(import.meta.url);
const { chromium } = require(join(root, '../../node_modules/playwright'));

const BASE = process.env.PROTOTYPE_URL ?? 'http://127.0.0.1:5184';
const STORAGE_KEY = 'memora.v4.proto.state.v1';

const VIEWPORTS = [
  { width: 320, height: 640, name: '320 · small phone' },
  { width: 360, height: 780, name: '360 · phone' },
  { width: 375, height: 812, name: '375 · phone' },
  { width: 390, height: 844, name: '390 · phone' },
  { width: 430, height: 932, name: '430 · large phone' },
  { width: 600, height: 900, name: '600 · breakpoint' },
  { width: 768, height: 1024, name: '768 · tablet portrait' },
  { width: 1024, height: 768, name: '1024 · tablet landscape' },
  { width: 1440, height: 900, name: '1440 · desktop' },
];

const ROUTES = [
  ['home', '/home'],
  ['learn', '/learn'],
  ['review', '/review'],
  ['practice', '/practice'],
  ['profile', '/profile'],
  ['dictionary', '/dictionary'],
  ['statistics', '/statistics'],
  ['settings', '/settings'],
  ['onboarding', '/onboarding?step=2'],
];

const results = [];
let failures = 0;

function record(viewport, route, metrics) {
  const problems = [];
  if (metrics.overflow > 1) problems.push(`overflow ${metrics.overflow}px`);
  if (metrics.navCount !== 1) problems.push(`${metrics.navCount} primary navs`);
  // Home and Level use the documented wide column (two-column dashboard); every
  // reading screen is held to the 760px content measure.
  const limit = metrics.wide ? 1100 : 820;
  if (metrics.column > limit) problems.push(`column ${metrics.column}px (limit ${limit})`);
  if (metrics.appBarCoversFocus) problems.push('app bar covers focused element');
  if (problems.length) failures += 1;
  results.push({ viewport, route, ...metrics, problems });
}

async function seedState(browser) {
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
  if (!state) throw new Error('Onboarding did not persist prototype state');
  return state;
}

async function measure(page, route) {
  return page.evaluate((currentRoute) => {
    const doc = document.documentElement;
    const overflow = Math.max(doc.scrollWidth, document.body.scrollWidth) - window.innerWidth;
    const dock = document.querySelector('nav.dock');
    const rail = document.querySelector('nav.rail-nav');
    // offsetParent is null for position:fixed, so visibility is decided from layout boxes.
    const visible = (node) => {
      if (!(node instanceof HTMLElement)) return false;
      const style = getComputedStyle(node);
      return (
        style.display !== 'none' &&
        style.visibility !== 'hidden' &&
        Number(style.opacity) > 0 &&
        node.getClientRects().length > 0
      );
    };
    const navCount = [dock, rail].filter((node) => node && visible(node)).length;
    const content = document.querySelector('main .page') ?? document.querySelector('main');
    const column = content ? Math.round(content.getBoundingClientRect().width) : 0;
    const wide = Boolean(content && content.classList.contains('page--wide'));

    const interactive = [...document.querySelectorAll('main button, main a[href], main input, main [role="radio"]')]
      .filter((node) => visible(node) && node.getBoundingClientRect().width > 0)
      .map((node) => {
        const rect = node.getBoundingClientRect();
        return {
          label: (node.getAttribute('aria-label') || node.textContent || '').trim().slice(0, 40),
          width: Math.round(rect.width),
          height: Math.round(rect.height),
        };
      });
    const undersized = interactive.filter((entry) => entry.height < 24 || entry.width < 24);

    const bar = document.querySelector('.appbar');
    const barRect = bar ? bar.getBoundingClientRect() : null;
    const focused = document.activeElement;
    let appBarCoversFocus = false;
    if (barRect && focused && focused !== document.body && focused !== main && visible(focused)) {
      const rect = focused.getBoundingClientRect();
      const inBar = bar.contains(focused);
      if (!inBar) {
        const behind =
          rect.top < barRect.bottom && rect.bottom > barRect.top && rect.left < barRect.right;
        appBarCoversFocus = behind && getComputedStyle(bar).position === 'sticky';
      }
    }

    return {
      route: currentRoute,
      overflow,
      navCount,
      nav: dock && visible(dock) ? 'dock' : rail && visible(rail) ? 'rail' : 'none',
      column,
      wide,
      interactive: interactive.length,
      undersized: undersized.length,
      undersizedSample: undersized.slice(0, 3),
      appBarCoversFocus,
      title: document.title,
    };
  }, route);
}

const browser = await chromium.launch();
const state = await seedState(browser);

for (const viewport of VIEWPORTS) {
  const context = await browser.newContext({ viewport: { width: viewport.width, height: viewport.height } });
  const page = await context.newPage();
  await page.addInitScript(
    ([key, value]) => {
      try {
        localStorage.setItem(key, value);
      } catch {
        /* storage can be unavailable in private modes; the run then reports it */
      }
    },
    [STORAGE_KEY, state]
  );

  for (const [label, route] of ROUTES) {
    await page.goto(`${BASE}/#${route}`, { waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(160);
    const metrics = await measure(page, label);
    record(viewport.name, label, metrics);
  }
  await context.close();
}

await browser.close();

const byViewport = new Map();
for (const row of results) {
  if (!byViewport.has(row.viewport)) byViewport.set(row.viewport, []);
  byViewport.get(row.viewport).push(row);
}

console.log(`Responsive verification — ${results.length} measurements against ${BASE}\n`);
for (const [viewport, rows] of byViewport) {
  const nav = rows[0]?.nav ?? 'none';
  const column = rows[0]?.column ?? 0;
  const overflow = Math.max(...rows.map((row) => row.overflow));
  const undersized = Math.max(...rows.map((row) => row.undersized));
  console.log(`${viewport}`);
  console.log(
    `  nav ${nav} · column ${column}px · max overflow ${overflow}px · smallest-target warnings ${undersized}`
  );
  const columnWidths = rows.map((row) => `${row.route}:${row.column}`).join(' ');
  console.log(`  columns ${columnWidths}`);
  for (const row of rows) {
    if (row.problems.length) console.log(`  FAIL ${row.route}: ${row.problems.join(', ')}`);
  }
}

const overflowRows = results.filter((row) => row.overflow > 1);
const navRows = results.filter((row) => row.navCount !== 1);
const focusRows = results.filter((row) => row.appBarCoversFocus);

console.log('\nSummary');
console.log(`  horizontal overflow      ${overflowRows.length === 0 ? 'PASS' : `FAIL (${overflowRows.length} routes)`}`);
console.log(`  one primary navigation   ${navRows.length === 0 ? 'PASS' : `FAIL (${navRows.length})`}`);
console.log(`  app bar vs focus         ${focusRows.length === 0 ? 'PASS' : `FAIL (${focusRows.length})`}`);
console.log(
  `  reading column <= 820px  ${results.every((row) => row.column <= (row.wide ? 1100 : 820)) ? 'PASS' : 'FAIL'} (wide dashboards may use 1100px)`
);
const totalUndersized = results.reduce((sum, row) => sum + row.undersized, 0);
console.log(
  `  targets below 24px       ${totalUndersized} occurrence(s) — WCAG 2.5.8 allows the inline-text exception; review the samples`
);
for (const row of results.filter((entry) => entry.undersized > 0).slice(0, 4)) {
  console.log(
    `    ${row.viewport} / ${row.route}: ${row.undersizedSample
      .map((sample) => `“${sample.label}” ${sample.width}×${sample.height}`)
      .join(', ')}`
  );
}

if (failures > 0) {
  console.log(`\n${failures} route/viewport combination(s) failed.`);
  process.exitCode = 1;
} else {
  console.log('\nAll measured route/viewport combinations passed.');
}
