/**
 * Phase 9 production-build performance harness.
 *
 *   node --import ./scripts/ts-resolve.mjs scripts/phase9-perf.mjs
 *   node --import ./scripts/ts-resolve.mjs scripts/phase9-perf.mjs --runs=5
 *   node --import ./scripts/ts-resolve.mjs scripts/phase9-perf.mjs --base=http://127.0.0.1:4173
 *
 * It serves `dist/` (or uses --base) and seeds the same v4 root the e2e suite
 * uses before the bundle runs. Every sample gets a fresh browser context, so
 * localStorage, caches and the JS heap start cold.
 *
 * Measured from `performance.timeOrigin` (navigation start):
 *   startup   — first tab is painted and both launch layers are gone.
 *   paint     — the browser's first-contentful-paint entry for that document.
 *   session   — Today -> "Words to review" -> /review -> "Review N words" ->
 *               first Show answer.
 *   answer    — Show answer -> rating controls -> Good -> next Show answer.
 *   stats     — Today -> "Open statistics" -> "Your record".
 *
 * The app has four destinations since 4.4.0 (Today · Learn · Practice · You) and
 * Review is a screen the Today page links to, so the harness follows that path
 * instead of the retired "Home" and "Review" tabs. The steps it measures are
 * the same ones it always measured.
 *   large     — startup and route work with 1,000 introduced words and 2,000
 *               scheduled reviews.
 *
 * Evidence is written to `audit/phase9-performance.json` (gitignored). The
 * script prints the median of each sample. It makes no pass/fail claim: the
 * numbers are input for a budget, not a budget themselves.
 */
import { chromium } from '@playwright/test';
import { createReadStream, existsSync, mkdirSync, statSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join, resolve } from 'node:path';
import { buildV4Root, V4_KEY } from '../tests/e2e/v4.ts';

process.env.PLAYWRIGHT_BROWSERS_PATH ??= '0';
if (process.env.PLAYWRIGHT_LIBS_DIR) {
  process.env.LD_LIBRARY_PATH = `${process.env.PLAYWRIGHT_LIBS_DIR}:${process.env.LD_LIBRARY_PATH ?? ''}`;
}

const args = process.argv.slice(2);
const arg = (name, fallback) =>
  args.find((entry) => entry.startsWith(`--${name}=`))?.split('=').slice(1).join('=') ?? fallback;
const RUNS = Math.max(1, Number(arg('runs', '3')) || 3);
const PORT = Number(arg('port', '3199'));
const OUT = arg('out', 'audit/phase9-performance.json');
const ROOT = resolve('dist');
const EXTERNAL_BASE = arg('base', '');
const SMALL = { introduced: 40, due: 4, reviews: 28 };
const LARGE = {
  introduced: 1_000,
  due: 80,
  reviews: 2_000,
  // Keep every recorded review before today so the 80-card allowance is open.
  reviewDaysAgo: 1,
  dailyReviewLimit: 80,
};

if (!EXTERNAL_BASE && !existsSync(join(ROOT, 'index.html'))) {
  console.error('dist/index.html is missing; run npm run build:web first.');
  process.exit(2);
}

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json',
  '.ttf': 'font/ttf',
  '.woff2': 'font/woff2',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.svg': 'image/svg+xml',
  '.mp3': 'audio/mpeg',
};

function serve() {
  const server = createServer((request, response) => {
    const url = new URL(request.url ?? '/', 'http://localhost');
    const requested = decodeURIComponent(url.pathname);
    let file = resolve(join(ROOT, requested));
    if (!file.startsWith(ROOT)) file = join(ROOT, 'index.html');
    if (!existsSync(file) || statSync(file).isDirectory()) {
      file = join(ROOT, requested, 'index.html');
    }
    if (!existsSync(file) || statSync(file).isDirectory()) {
      file = join(ROOT, 'index.html');
    }
    response.writeHead(200, {
      'content-type': TYPES[extname(file)] ?? 'application/octet-stream',
      'cache-control': 'no-store',
    });
    createReadStream(file).pipe(response);
  });
  return new Promise((resolveServer) => {
    server.listen(PORT, '127.0.0.1', () =>
      resolveServer({ server, base: `http://127.0.0.1:${PORT}` })
    );
  });
}

function now(page) {
  return page.evaluate(() => performance.now());
}

async function waitForLaunch(page) {
  await page.waitForFunction(
    () =>
      Array.from(document.querySelectorAll('[data-testid="screen-body"]')).some(
        (element) => (element.textContent ?? '').trim().length > 0
      ),
    null,
    { timeout: 60_000 }
  );
  await page.waitForFunction(
    () =>
      !document.querySelector('#boot-splash') &&
      !document.querySelector('[aria-label="Loading Memora"]'),
    null,
    { timeout: 60_000 }
  );
  // The first destination has been called Today since 4.4.0; older builds on a
  // deployment still say Home, and the harness measures both.
  await page
    .getByRole('tab', { name: /^(Today|Home)$/ })
    .first()
    .waitFor({ state: 'visible', timeout: 15_000 });
  // The launch reveal finishes on the next frames after the overlay is gone.
  await page.waitForTimeout(300);
}

async function launch(context, base, options) {
  const page = await context.newPage();
  await page.addInitScript(
    ({ key, value }) => {
      if (!localStorage.getItem(key)) localStorage.setItem(key, value);
    },
    { key: V4_KEY, value: buildV4Root(options) }
  );
  await page.goto(`${base}/home`, { waitUntil: 'commit' });
  await waitForLaunch(page);
  // First paint is the browser's own entry, recorded before the app's reveal.
  const firstPaintMs = await page.evaluate(() => {
    const paint = performance
      .getEntriesByType('paint')
      .find((entry) => entry.name === 'first-contentful-paint');
    return paint ? Math.round(paint.startTime) : -1;
  });
  return { page, startupMs: await now(page), firstPaintMs };
}

/**
 * Dispatch the click on the control itself. RN Web renders the accessible
 * button with a child layer; Playwright's hit test refuses the parent because
 * that child receives the pointer. A DOM click follows the same handler path
 * without changing app code or waiting on a decorative overlay.
 */
async function clickControl(locator) {
  await locator.evaluate((element) => element.click());
}

async function openSession(page) {
  const started = await now(page);
  const reviewLink = page.getByTestId('today-review-link');
  try {
    await reviewLink.waitFor({ state: 'visible', timeout: 15_000 });
  } catch (error) {
    console.error('review link missing', page.url(), await page.locator('body').innerText());
    throw error;
  }
  await clickControl(reviewLink);
  const startButton = page.getByRole('button', { name: /^Review \d+ words?$/ });
  try {
    await startButton.waitFor({ state: 'visible', timeout: 15_000 });
  } catch (error) {
    console.error('review screen not ready', page.url(), await page.locator('body').innerText());
    throw error;
  }
  await clickControl(startButton);
  await page.getByRole('button', { name: 'Show answer' }).waitFor({
    state: 'visible',
    timeout: 15_000,
  });
  return (await now(page)) - started;
}

async function answerCard(page) {
  const started = await now(page);
  await clickControl(page.getByRole('button', { name: 'Show answer' }));
  const good = page.getByRole('button', { name: /^Good/ });
  await good.waitFor({ state: 'visible', timeout: 15_000 });
  await clickControl(good);
  await page.getByRole('button', { name: 'Show answer' }).waitFor({
    state: 'visible',
    timeout: 15_000,
  });
  return (await now(page)) - started;
}

async function openStatistics(page) {
  const button = page.getByRole('button', { name: 'Open statistics' });
  await button.waitFor({ state: 'visible', timeout: 15_000 });
  const started = await now(page);
  await clickControl(button);
  await page.getByText('Your record').waitFor({ state: 'visible', timeout: 15_000 });
  return (await now(page)) - started;
}

function median(values) {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0
    ? Math.round((sorted[middle - 1] + sorted[middle]) / 2)
    : sorted[middle];
}

function summarize(samples) {
  const keys = Object.keys(samples[0] ?? {});
  return Object.fromEntries(
    keys.map((key) => [key, median(samples.map((sample) => sample[key]))])
  );
}

const startedAt = new Date().toISOString();
const service = EXTERNAL_BASE ? null : await serve();
const base = EXTERNAL_BASE || service.base;
const browser = await chromium.launch();
const results = { startedAt, base, runs: RUNS, small: null, large: null, fixtureBytes: {} };

try {
  const smallRoot = buildV4Root(SMALL);
  const largeRoot = buildV4Root(LARGE);
  results.fixtureBytes = {
    small: Buffer.byteLength(smallRoot),
    large: Buffer.byteLength(largeRoot),
  };

  const smallSamples = [];
  for (let run = 0; run < RUNS; run += 1) {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
    try {
      const { page, startupMs, firstPaintMs } = await launch(context, base, SMALL);
      const sessionMs = await openSession(page);
      const answerMs = await answerCard(page);
      smallSamples.push({ startupMs, firstPaintMs, sessionMs, answerMs });
      await page.close();
    } finally {
      await context.close();
    }
  }

  const largeSamples = [];
  for (let run = 0; run < RUNS; run += 1) {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
    try {
      const { page, startupMs, firstPaintMs } = await launch(context, base, LARGE);
      const sessionMs = await openSession(page);
      const answerMs = await answerCard(page);
      // The answer switches the large fixture to generation-scoped chunks, so
      // this reload also measures the realistic second start.
      await page.goto(`${base}/home`, { waitUntil: 'commit' });
      await waitForLaunch(page);
      const statsMs = await openStatistics(page);
      largeSamples.push({ startupMs, firstPaintMs, statsMs, sessionMs, answerMs });
      await page.close();
    } finally {
      await context.close();
    }
  }

  results.small = { samples: smallSamples, median: summarize(smallSamples) };
  results.large = { samples: largeSamples, median: summarize(largeSamples) };

  mkdirSync(resolve(OUT, '..'), { recursive: true });
  writeFileSync(OUT, `${JSON.stringify(results, null, 2)}\n`);
  console.log(JSON.stringify(results, null, 2));
  console.log(`\nwrote ${OUT}`);
} finally {
  await browser.close();
  if (service) await new Promise((done) => service.server.close(done));
}
