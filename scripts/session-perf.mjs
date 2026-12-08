/**
 * Session entry performance, measured rather than assumed.
 *
 *   BASE_URL=http://localhost:8082 node --import ./scripts/ts-resolve.mjs scripts/session-perf.mjs --runs=5
 *
 * For each run it opens a stored review card and reports:
 *   - the time from navigation start to the vocabulary card being visible
 *   - the same for a cloze card typing field
 *   - the JavaScript transferred to render the route
 *
 * The stored session is written before the first read, exactly as the e2e
 * fixtures do, so every run measures the same card.
 */
import { chromium } from '@playwright/test';
import { buildV4Root } from '../tests/e2e/v4.ts';

const BASE = process.env.BASE_URL ?? 'http://localhost:8082';
// The dock exists on every build, so a before/after comparison can share it even
// when the card's own markup changed.
const DOCK = process.env.PERF_TARGET ?? '[data-testid="session-footer"]';
const runs = Number(
  (process.argv.find((argument) => argument.startsWith('--runs=')) ?? '--runs=3').split('=')[1]
);

function reviewRoot() {
  const root = JSON.parse(buildV4Root({ introduced: 40, due: 4, overdue: 4 }));
  const now = new Date().toISOString();
  root.learning.session = {
    id: 'perf-review',
    kind: 'review',
    label: 'Scheduled review',
    steps: [{ kind: 'rate', wordId: 'en-a1-0003' }],
    index: 0,
    answers: [],
    total: 1,
    startedAt: now,
    activeMs: 0,
    activeSince: now,
    activeIntervals: [],
    revealed: false,
    feedback: null,
    done: 0,
    finished: false,
    undo: [],
    newlyIntroduced: 0,
  };
  return JSON.stringify(root);
}

function clozeRoot() {
  const root = JSON.parse(buildV4Root({ introduced: 40 }));
  const now = new Date().toISOString();
  root.learning.session = {
    id: 'perf-cloze',
    kind: 'practice',
    mode: 'cloze',
    label: 'Fill in the Blank',
    steps: [
      {
        kind: 'cloze',
        wordId: 'en-a1-0011',
        before: 'Where do you ',
        after: '?',
        answer: 'come from',
        hint: 'اهل جایی بودن',
      },
    ],
    index: 0,
    answers: [],
    total: 1,
    startedAt: now,
    activeMs: 0,
    activeSince: now,
    activeIntervals: [],
    revealed: false,
    feedback: null,
    done: 0,
    finished: false,
    undo: [],
    newlyIntroduced: 0,
  };
  return JSON.stringify(root);
}

const browser = await chromium.launch();
const results = [];

for (let run = 0; run < runs; run += 1) {
  for (const scenario of [
    {
      name: 'review-card',
      root: reviewRoot(),
      target: DOCK === 'auto' ? '[data-testid="vocab-card"]' : DOCK,
    },
    {
      name: 'cloze-card',
      root: clozeRoot(),
      target: DOCK === 'auto' ? '[data-testid="cloze-prompt"]' : DOCK,
    },
  ]) {
    const context = await browser.newContext({
      viewport: { width: 390, height: 844 },
      colorScheme: 'dark',
    });
    const page = await context.newPage();
    let scriptBytes = 0;
    page.on('response', async (response) => {
      const type = response.request().resourceType();
      if (type !== 'script') return;
      const length = Number(response.headers()['content-length'] ?? 0);
      if (Number.isFinite(length)) scriptBytes += length;
    });
    await page.addInitScript(
      ({ key, value }) => localStorage.setItem(key, value),
      { key: 'memory:v4:root', value: scenario.root }
    );
    const start = Date.now();
    await page.goto(`${BASE}/session`, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector(scenario.target, { state: 'visible', timeout: 60_000 });
    const visibleMs = Date.now() - start;
    const timing = await page.evaluate(() => {
      const entry = performance.getEntriesByType('navigation')[0];
      return {
        domContentLoaded: entry ? Math.round(entry.domContentLoadedEventEnd) : null,
        load: entry ? Math.round(entry.loadEventEnd) : null,
      };
    });
    results.push({ scenario: scenario.name, run, visibleMs, scriptBytes, ...timing });
    await context.close();
  }
}

await browser.close();

const summary = {};
for (const row of results) {
  const bucket = (summary[row.scenario] ??= { runs: 0, visibleMs: [], scriptBytes: [] });
  bucket.runs += 1;
  bucket.visibleMs.push(row.visibleMs);
  bucket.scriptBytes.push(row.scriptBytes);
}
const median = (values) => {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)];
};
console.log(JSON.stringify({ base: BASE, runs, results }, null, 2));
for (const [name, bucket] of Object.entries(summary)) {
  console.log(
    `${name}: card visible median ${median(bucket.visibleMs)}ms (${Math.min(
      ...bucket.visibleMs
    )}–${Math.max(...bucket.visibleMs)}), scripts ${Math.round(
      median(bucket.scriptBytes) / 1024
    )} KiB`
  );
}
