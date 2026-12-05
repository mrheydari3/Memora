#!/usr/bin/env node
/**
 * Accessibility audit with axe-core (dev-only dependency, injected into the page).
 *
 * Audits the static screens plus one live lesson step and the open prototype-tools
 * sheet, at phone and desktop widths. Reports every violation with its WCAG tag,
 * impact and the failing selectors — no score, because a score hides which rule
 * failed.
 *
 * Usage: npm run verify:a11y   (needs the dev server on 127.0.0.1:5184)
 */

import { createRequire } from 'node:module';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const require = createRequire(import.meta.url);
const { chromium } = require(join(root, '../../node_modules/playwright'));
const axePath = require.resolve('axe-core/axe.min.js');

const BASE = process.env.PROTOTYPE_URL ?? 'http://127.0.0.1:5184';
const STORAGE_KEY = 'memora.v4.proto.state.v1';

const ROUTES = [
  ['home', '/home'],
  ['learn', '/learn'],
  ['level', '/learn/A1'],
  ['lesson overview', '/learn/A1/u-a1-1/l-a1-01'],
  ['review', '/review'],
  ['practice', '/practice'],
  ['profile', '/profile'],
  ['statistics', '/statistics'],
  ['dictionary', '/dictionary'],
  ['word details', '/dictionary/a1-001'],
  ['settings', '/settings'],
  ['onboarding step 2', '/onboarding?step=2'],
  ['gallery', '/gallery'],
];

const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'];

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
  await page.getByRole('button', { name: 'Exit session' }).click();
  await page.waitForTimeout(200);
  const keep = page.getByRole('button', { name: /Keep going/i });
  if (await keep.count()) await keep.first().click();
  await page.waitForTimeout(200);
  const state = await page.evaluate((key) => localStorage.getItem(key), STORAGE_KEY);
  await context.close();
  return state;
}

async function audit(page, label) {
  await page.addScriptTag({ path: axePath });
  const results = await page.evaluate(async (tags) => {
    // eslint-disable-next-line no-undef
    return await window.axe.run(document, {
      runOnly: { type: 'tag', values: tags },
      resultTypes: ['violations'],
    });
  }, TAGS);
  return results.violations.map((violation) => ({
    id: violation.id,
    impact: violation.impact,
    help: violation.help,
    wcag: (violation.tags ?? []).filter((tag) => tag.startsWith('wcag')).join(', '),
    nodes: violation.nodes
      .slice(0, 3)
      .map((node) => `${node.target.join(' ')} :: ${node.html.slice(0, 120)}`),
    count: violation.nodes.length,
    label,
  }));
}

const browser = await chromium.launch();
const state = await seed(browser);
if (!state) {
  console.error('Could not seed a prototype state; run the dev server and try again.');
  process.exit(1);
}

const findings = [];
const viewports = [
  { width: 390, height: 844, name: 'phone 390' },
  { width: 1280, height: 900, name: 'desktop 1280' },
];

for (const viewport of viewports) {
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
    await page.waitForTimeout(220);
    const violations = await audit(page, `${viewport.name} · ${label}`);
    findings.push(...violations);
  }

  // A live lesson step, because session screens are the hardest surfaces.
  await page.goto(`${BASE}/#/learn/A1`, { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(200);
  const startLesson = page.getByRole('button', { name: /Start|Resume|lesson/i }).first();
  if (await startLesson.count()) {
    await startLesson.click().catch(() => undefined);
    await page.waitForTimeout(500);
    const startButton = page.getByRole('button', { name: /^Start lesson$/i });
    if (await startButton.count()) await startButton.first().click();
    await page.waitForTimeout(500);
    if (page.url().includes('/session/')) {
      findings.push(...(await audit(page, `${viewport.name} · lesson session`)));
    }
  }

  // The prototype-tools sheet, which is portalled and traps focus.
  await page.goto(`${BASE}/#/home`, { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(200);
  const tools = page.getByRole('button', { name: 'Prototype tools' }).first();
  if (await tools.count()) {
    await tools.click();
    await page.waitForTimeout(300);
    findings.push(...(await audit(page, `${viewport.name} · prototype tools sheet`)));
  }

  await context.close();
}

await browser.close();

const unique = new Map();
for (const finding of findings) {
  const key = `${finding.id}|${finding.label}`;
  if (!unique.has(key)) unique.set(key, finding);
}

const byRule = new Map();
for (const finding of unique.values()) {
  const entry = byRule.get(finding.id) ?? { ...finding, where: [] };
  entry.where.push(finding.label.replace(/^(phone|desktop) \d+ · /, ''));
  byRule.set(finding.id, entry);
}

const blocking = [...byRule.values()].filter(
  (finding) => finding.impact === 'critical' || finding.impact === 'serious'
);

console.log(`axe-core ${require('axe-core/package.json').version} — ${ROUTES.length + 2} surfaces × 2 widths`);
console.log(`Tags: ${TAGS.join(', ')}\n`);

if (byRule.size === 0) {
  console.log('No violations reported.');
} else {
  for (const finding of [...byRule.values()].sort((a, b) => (a.impact > b.impact ? -1 : 1))) {
    console.log(`${finding.impact?.toUpperCase()} · ${finding.id}`);
    console.log(`  ${finding.help}`);
    console.log(`  WCAG: ${finding.wcag || 'best-practice only'}`);
    console.log(`  ${finding.count} node(s), e.g. ${finding.nodes.join(' | ')}`);
    console.log(`  seen on: ${[...new Set(finding.where)].join(', ')}\n`);
  }
}

console.log(`Summary: ${byRule.size} distinct rule violation(s); ${blocking.length} serious or critical.`);
process.exitCode = blocking.length > 0 ? 1 : 0;
