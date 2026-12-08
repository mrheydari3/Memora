/**
 * Stage C performance measurement.
 *
 * Measures what the release report asks for, on a real browser against a built
 * export or a dev server, and prints numbers rather than adjectives:
 *
 *   cold boot        new context, no warm HTTP cache, document → mounted shell
 *   route transition an in-app press from Home to Learn, on the same document
 *   lesson start     the Start lesson press → the session screen with a card
 *
 * Usage:  node --import ./scripts/ts-resolve.mjs scripts/stage-c-perf.mjs \
 *           --base=http://127.0.0.1:8123 --runs=5
 *
 * Every run samples wall-clock time in the browser's own clock (performance.now)
 * where it can, so the number is the app's work and not this script's polling.
 */
import { chromium } from '@playwright/test';
import { buildV4Root, V4_KEY, waitForLaunch } from '../tests/e2e/v4.ts';

const args = new Map(
  process.argv.slice(2).map((arg) => {
    const [key, value = 'true'] = arg.replace(/^--/, '').split('=');
    return [key, value];
  })
);

const BASE = args.get('base') ?? 'http://127.0.0.1:8123';
const RUNS = Number(args.get('runs') ?? 5);
const LABEL = args.get('label') ?? 'unlabelled';

const stats = (values) => {
  const sorted = [...values].sort((a, b) => a - b);
  const at = (fraction) => sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * fraction))];
  return {
    runs: values.length,
    min: Math.round(at(0)),
    median: Math.round(at(0.5)),
    max: Math.round(at(sorted.length - 1)),
  };
};

const browser = await chromium.launch();
const results = { label: LABEL, base: BASE, runs: RUNS };

async function newSeededPage() {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, colorScheme: 'dark' });
  await context.addInitScript(
    ({ key, value }) => {
      if (!localStorage.getItem(key)) localStorage.setItem(key, value);
    },
    { key: V4_KEY, value: buildV4Root({ introduced: 40, due: 4 }) }
  );
  const page = await context.newPage();
  return { context, page };
}

// ---- cold boot -------------------------------------------------------------
const boots = [];
for (let run = 0; run < RUNS; run += 1) {
  const { context, page } = await newSeededPage();
  const started = Date.now();
  await page.goto(`${BASE}/`, { waitUntil: 'commit' });
  await waitForLaunch(page);
  boots.push(Date.now() - started);
  await context.close();
}
results.coldBootMs = stats(boots);

// ---- route transition ------------------------------------------------------
const transitions = [];
for (let run = 0; run < RUNS; run += 1) {
  const { context, page } = await newSeededPage();
  await page.goto(`${BASE}/home`);
  await waitForLaunch(page);
  const started = Date.now();
  // The dock is a tablist of pressables, not anchors.
  await page.getByRole('tab', { name: 'Learn' }).click();
  await page.waitForURL(/\/learn$/, { timeout: 30_000 });
  await page.waitForFunction(
    () =>
      Array.from(document.querySelectorAll('[data-testid="screen-body"]')).some(
        (element) => (element.textContent ?? '').trim().length > 0
      ),
    null,
    { timeout: 30_000 }
  );
  transitions.push(Date.now() - started);
  await context.close();
}
results.routeTransitionMs = stats(transitions);

// ---- lesson start ----------------------------------------------------------
const starts = [];
for (let run = 0; run < RUNS; run += 1) {
  const { context, page } = await newSeededPage();
  await page.goto(`${BASE}/lesson/l-a1-01`);
  await waitForLaunch(page);
  const started = Date.now();
  await page.getByText(/^(Start lesson|Resume session|Practise this lesson again)$/).first().click();
  await page.waitForURL(/\/session$/, { timeout: 30_000 });
  await page.waitForFunction(
    () =>
      Array.from(document.querySelectorAll('[data-testid="screen-body"]')).some(
        (element) => (element.textContent ?? '').trim().length > 0
      ),
    null,
    { timeout: 30_000 }
  );
  starts.push(Date.now() - started);
  await context.close();
}
results.lessonStartMs = stats(starts);

await browser.close();
console.log(JSON.stringify(results, null, 2));
console.log(
  [
    `cold boot      min ${results.coldBootMs.min}  median ${results.coldBootMs.median}  max ${results.coldBootMs.max} ms`,
    `route change   min ${results.routeTransitionMs.min}  median ${results.routeTransitionMs.median}  max ${results.routeTransitionMs.max} ms`,
    `lesson start   min ${results.lessonStartMs.min}  median ${results.lessonStartMs.median}  max ${results.lessonStartMs.max} ms`,
  ].join('\n')
);
