/**
 * Batch 7 production-build performance harness.
 *
 *   node --import ./scripts/ts-resolve.mjs scripts/perf-batch7.mjs --runs=7
 *   node --import ./scripts/ts-resolve.mjs scripts/perf-batch7.mjs --only=large
 *   node --import ./scripts/ts-resolve.mjs scripts/perf-batch7.mjs --out=docs/audit/phase11/performance-raw-before.json
 *
 * It serves `dist/` (never the dev server), seeds the v4 root before the bundle
 * runs, and gives every sample a fresh browser context so localStorage, caches
 * and the heap start cold. Sections:
 *
 *   cold      first paint and usable home, fresh and with the worker installed
 *   throttle  slow 3G for shell and fonts, plus a connection dropped mid-load
 *   large     6,080 learned words, five years of reviews, ledger and history
 *   nav       ten cycles across the five destinations
 *   session   100 answers in one session: heap, listeners, save latency
 *   memory    a 64 MB heap cap and a cache eviction mid-session
 *
 * Raw samples go to the JSON path; the Markdown report quotes them. The script
 * makes no pass/fail claim.
 */
import { chromium } from '@playwright/test';
import { createReadStream, existsSync, mkdirSync, statSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { dirname, extname, join, resolve } from 'node:path';
import { ALL_WORDS, LEVELS } from '../services/engines/curriculum.ts';

process.env.PLAYWRIGHT_BROWSERS_PATH ??= '0';
if (process.env.PLAYWRIGHT_LIBS_DIR) {
  process.env.LD_LIBRARY_PATH = `${process.env.PLAYWRIGHT_LIBS_DIR}:${process.env.LD_LIBRARY_PATH ?? ''}`;
}

const args = process.argv.slice(2);
const arg = (name, fallback) =>
  args.find((entry) => entry.startsWith(`--${name}=`))?.split('=').slice(1).join('=') ?? fallback;
const RUNS = Math.max(1, Number(arg('runs', '5')) || 5);
const PORT = Number(arg('port', '3198'));
const OUT = arg('out', 'docs/audit/phase11/performance-raw.json');
const ONLY = arg('only', '');
const REVIEWS_PER_DAY = Number(arg('reviews-per-day', '10'));
const ROOT = resolve(arg('root', 'dist'));
const KEY = 'memory:v4:root';
const DAY = 86_400_000;

if (!existsSync(join(ROOT, 'index.html'))) {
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
    if (!existsSync(file) || statSync(file).isDirectory()) file = join(ROOT, requested, 'index.html');
    if (!existsSync(file) || statSync(file).isDirectory()) file = join(ROOT, 'index.html');
    response.writeHead(200, {
      'content-type': TYPES[extname(file)] ?? 'application/octet-stream',
      'cache-control': 'no-store',
    });
    createReadStream(file).pipe(response);
  });
  return new Promise((done) => {
    server.listen(PORT, '127.0.0.1', () => done({ server, base: `http://127.0.0.1:${PORT}` }));
  });
}

/* ------------------------------------------------------------------ fixtures */

/** The format `services/storage/persistence.ts` writes: 100 items per chunk. */
const CHUNK = 100;

function memoryRecord(now, due) {
  return {
    due: new Date(due).toISOString(),
    stability: 20,
    difficulty: 5,
    elapsedDays: 3,
    scheduledDays: 10,
    reps: 4,
    lapses: 0,
    state: 'Review',
    lastReview: new Date(now - DAY).toISOString(),
    learningSteps: 0,
    exposures: 6,
    correct: 5,
    wrong: 0,
    introducedAt: new Date(now - 30 * DAY).toISOString(),
    lastRating: 3,
  };
}

function chunked(prefix, entries) {
  const chunks = [];
  for (let index = 0; index < entries.length; index += CHUNK) {
    chunks.push(entries.slice(index, index + CHUNK));
  }
  return chunks;
}

/**
 * A large but real history: every bundled word learned, a review on each of the
 * last five years, a ledger entry for each of those days and a long practice
 * history. Stored in the chunked layout because a monolith of this size is
 * exactly what the chunk path exists for.
 */
function buildLargeState() {
  const now = Date.now();
  const ids = ALL_WORDS.map((word) => word.id);
  const memory = ids.map((id, index) => [id, memoryRecord(now, now - (index % 40) * DAY)]);
  const days = 5 * 365;
  const reviews = [];
  let counter = 0;
  for (let day = days; day >= 1; day -= 1) {
    const at = new Date(now - day * DAY).toISOString();
    for (let n = 0; n < REVIEWS_PER_DAY; n += 1) {
      reviews.push({
        id: `r-${counter}`,
        wordId: ids[counter % ids.length],
        at,
        rating: 3,
        correct: counter % 11 !== 0,
        source: 'review',
      });
      counter += 1;
    }
  }
  const studyLog = Array.from({ length: days }, (_, index) => ({
    at: new Date(now - (days - index) * DAY + 18 * 3_600_000).toISOString(),
    kind: 'review',
    ms: 240_000,
    items: REVIEWS_PER_DAY,
  }));
  const practice = Array.from({ length: 2_000 }, (_, index) => ({
    id: `p-${index}`,
    mode: 'quick',
    at: new Date(now - (index % days) * DAY).toISOString(),
    total: 10,
    correct: 8,
    durationMs: 90_000,
  }));
  // Real lesson ids: the stored root is validated against the curriculum, so a
  // fabricated lesson id is exactly the corruption the schema refuses.
  const lessonIds = LEVELS.flatMap((level) => level.lessons.map((lesson) => lesson.id));
  const lessons = Object.fromEntries(
    lessonIds.map((id, index) => [
      id,
      {
        lessonId: id,
        startedAt: new Date(now - (index + 2) * DAY).toISOString(),
        completedAt: new Date(now - (index + 1) * DAY).toISOString(),
        introduced: ids.slice(index * 12, (index + 1) * 12),
      },
    ])
  );

  const memoryChunks = chunked('m', memory);
  const reviewChunks = chunked('r', reviews);
  const generation = 'bulk';
  const prefix = `memory:v4:progress:${generation}:`;
  const entries = [];
  memoryChunks.forEach((items, index) => {
    entries.push([`${prefix}m:${index}`, JSON.stringify({ items })]);
  });
  reviewChunks.forEach((items, index) => {
    entries.push([`${prefix}r:${index}`, JSON.stringify({ items })]);
  });

  const root = {
    version: 4,
    migratedAt: new Date(now - 6 * DAY).toISOString(),
    source: 'v3',
    library: { decks: [], folders: [], gameRecords: {}, cards: { key: 'memory:cards:all', count: 0, deckIds: [] } },
    learning: {
      version: 1,
      scenario: 'live',
      prefs: {
        level: 'C1',
        dailyNewGoal: 20,
        dailyReviewLimit: 80,
        voice: 'en-US',
        speechRate: 0.9,
        autoPronounce: false,
        sound: true,
        haptics: true,
        reducedMotion: false,
        offlineCache: true,
        onboardingComplete: true,
      },
      memory: {},
      reviews: [],
      mistakes: [],
      bookmarks: ids.slice(0, 40),
      lessons,
      practice,
      session: null,
      newByDay: Object.fromEntries(
        Array.from({ length: 400 }, (_, index) => [
          new Date(now - (index + 1) * DAY).toISOString().slice(0, 10),
          6,
        ])
      ),
      simulatedOffline: false,
      studyLog,
      lastResult: null,
      createdAt: new Date(now - days * DAY).toISOString(),
    },
    legacy: { reviewLog: [], streakSkips: [] },
    settings: null,
    starterPacks: null,
    initialized: true,
    progress: {
      version: 1,
      generation,
      prefix,
      memory: { prefix: `${prefix}m:`, chunks: memoryChunks.length, count: memory.length },
      reviews: { prefix: `${prefix}r:`, chunks: reviewChunks.length, count: reviews.length },
    },
    revision: 7,
    writerId: 'seed',
    updatedAt: new Date(now).toISOString(),
  };
  const rootJson = JSON.stringify(root);
  const bytes =
    Buffer.byteLength(rootJson) + entries.reduce((sum, [key, value]) => sum + Buffer.byteLength(key) + Buffer.byteLength(value), 0);
  return {
    entries: [[KEY, rootJson], ...entries],
    stats: {
      words: memory.length,
      reviews: reviews.length,
      studyLog: studyLog.length,
      practice: practice.length,
      lessons: Object.keys(lessons).length,
      chunkKeys: entries.length,
      bytes,
      reviewsPerDay: REVIEWS_PER_DAY,
      years: 5,
    },
  };
}

/** A small root for the cold, throttle, navigation and session sections. */
function buildSmallSeed(options = {}) {
  const now = Date.now();
  const count = options.introduced ?? 40;
  const dueCount = options.due ?? 4;
  const limit = options.dailyReviewLimit ?? 80;
  const ids = ALL_WORDS.slice(0, count).map((word) => word.id);
  const root = {
    version: 4,
    migratedAt: new Date(now - DAY).toISOString(),
    source: 'v3',
    library: { decks: [], folders: [], gameRecords: {}, cards: { key: 'memory:cards:all', count: 0, deckIds: [] } },
    learning: {
      version: 1,
      scenario: 'live',
      prefs: {
        level: 'A1',
        dailyNewGoal: 20,
        dailyReviewLimit: limit,
        voice: 'en-US',
        speechRate: 0.9,
        autoPronounce: false,
        sound: true,
        haptics: true,
        reducedMotion: false,
        offlineCache: true,
        onboardingComplete: true,
      },
      memory: Object.fromEntries(
        ids.map((id, index) => [
          id,
          memoryRecord(now, index < dueCount ? now - 300_000 : now + (index + 1) * DAY),
        ])
      ),
      reviews: Array.from({ length: 28 }, (_, index) => ({
        id: `s-${index}`,
        wordId: ids[index % ids.length],
        at: new Date(now - (index % 6) * DAY).toISOString(),
        rating: 3,
        correct: true,
        source: 'review',
      })),
      mistakes: [],
      bookmarks: [],
      lessons: {},
      practice: [],
      session: null,
      newByDay: { [new Date(now).toISOString().slice(0, 10)]: 12 },
      simulatedOffline: false,
      studyLog: [],
      lastResult: null,
      createdAt: new Date(now - 30 * DAY).toISOString(),
    },
    legacy: { reviewLog: [], streakSkips: [] },
    // Offline caching is opt-in (the default is off), so the worker-installed
    // and offline-reload measurements seed the setting the way a learner does.
    settings: { offlineCacheEnabled: true },
    starterPacks: null,
    initialized: true,
    revision: 3,
    writerId: 'seed',
    updatedAt: new Date(now).toISOString(),
  };
  return {
    entries: [
      [KEY, JSON.stringify(root)],
      // The offline switch lives under its own key; the root copy is not what
      // the settings store hydrates.
      ['memory:settings', JSON.stringify({ offlineCacheEnabled: true })],
    ],
    stats: { bytes: Buffer.byteLength(JSON.stringify(root)) },
  };
}

/**
 * A history that still fits the monolith path (under 512 KB), so the answer save
 * commits every time. This is the fixture that isolates D-4.1: the double
 * serialisation only exists on the synchronous monolith save.
 */
function buildMediumSeed() {
  const now = Date.now();
  const ids = ALL_WORDS.slice(0, 1_000).map((word) => word.id);
  const memory = ids.map((id, index) => [id, memoryRecord(now, index < 60 ? now - 300_000 : now + (index + 1) * DAY)]);
  const reviews = Array.from({ length: 1_400 }, (_, index) => ({
    id: `m-${index}`,
    wordId: ids[index % ids.length],
    at: new Date(now - (index % 300) * DAY).toISOString(),
    rating: 3,
    correct: index % 9 !== 0,
    source: 'review',
  }));
  const root = {
    version: 4,
    migratedAt: new Date(now - 8 * DAY).toISOString(),
    source: 'v3',
    library: { decks: [], folders: [], gameRecords: {}, cards: { key: 'memory:cards:all', count: 0, deckIds: [] } },
    learning: {
      version: 1,
      scenario: 'live',
      prefs: {
        level: 'A2',
        dailyNewGoal: 20,
        dailyReviewLimit: 200,
        voice: 'en-US',
        speechRate: 0.9,
        autoPronounce: false,
        sound: true,
        haptics: true,
        reducedMotion: false,
        offlineCache: true,
        onboardingComplete: true,
      },
      memory: Object.fromEntries(memory),
      reviews,
      mistakes: [],
      bookmarks: [],
      lessons: {},
      practice: [],
      session: null,
      newByDay: Object.fromEntries(
        Array.from({ length: 60 }, (_, index) => [new Date(now - (index + 1) * DAY).toISOString().slice(0, 10), 8])
      ),
      simulatedOffline: false,
      studyLog: Array.from({ length: 200 }, (_, index) => ({
        at: new Date(now - (index + 1) * DAY).toISOString(),
        kind: 'review',
        ms: 180_000,
        items: 12,
      })),
      lastResult: null,
      createdAt: new Date(now - 300 * DAY).toISOString(),
    },
    legacy: { reviewLog: [], streakSkips: [] },
    settings: { offlineCacheEnabled: true },
    starterPacks: null,
    initialized: true,
    revision: 9,
    writerId: 'seed',
    updatedAt: new Date(now).toISOString(),
  };
  const json = JSON.stringify(root);
  return {
    entries: [
      [KEY, json],
      ['memory:settings', JSON.stringify({ offlineCacheEnabled: true })],
    ],
    stats: { words: memory.length, reviews: reviews.length, bytes: Buffer.byteLength(json) },
  };
}

/* ---------------------------------------------------------- page instrumentation */

/**
 * Installed before any bundle byte runs: paint timings, fonts timing, a save
 * stopwatch around `localStorage.setItem`, React commit counts through the
 * devtools hook when the build reports to it, and long-task totals.
 */
const INIT = () => {
  const perf = (window.__perf = {
    paints: {},
    fontsMs: null,
    saves: [],
    commits: 0,
    longTasks: [],
    mutations: 0,
    errors: [],
    stringify: [],
  });
  // D-4.1 is about serialising the stored root, so the harness times the real
  // JSON.stringify calls the app makes and keeps the large ones (a root or a
  // chunk, never a lease or a settings blob).
  const realStringify = JSON.stringify;
  JSON.stringify = function timedStringify(value, replacer, space) {
    const started = performance.now();
    const out = realStringify(value, replacer, space);
    const ms = performance.now() - started;
    if (typeof out === 'string' && out.length > 20_000) {
      perf.stringify.push({ ms: Math.round(ms * 10) / 10, bytes: out.length });
    }
    return out;
  };
  new PerformanceObserver((list) => {
    for (const entry of list.getEntries()) perf.paints[entry.name] = Math.round(entry.startTime);
  }).observe({ type: 'paint', buffered: true });
  try {
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) perf.longTasks.push(Math.round(entry.duration));
    }).observe({ type: 'longtask', buffered: true });
  } catch {
    // Long-task timing is not everywhere; the other samples still stand.
  }
  if (document.fonts) {
    document.fonts.ready.then(() => {
      perf.fontsMs = Math.round(performance.now());
    });
  }
  const hook = (window.__REACT_DEVTOOLS_GLOBAL_HOOK__ = window.__REACT_DEVTOOLS_GLOBAL_HOOK__ || {});
  hook.supportsFiber = true;
  hook.inject = () => {};
  hook.onCommitFiberRoot = () => {
    perf.commits += 1;
  };
  hook.onCommitFiberUnmount = () => {};
  new MutationObserver((records) => {
    perf.mutations += records.length;
  }).observe(document, { subtree: true, childList: true, attributes: true, characterData: true });
  const original = Storage.prototype.setItem;
  Storage.prototype.setItem = function patched(key, value) {
    const started = performance.now();
    try {
      return original.call(this, key, value);
    } finally {
      perf.saves.push({
        key: String(key),
        ms: Math.round((performance.now() - started) * 10) / 10,
        bytes: typeof value === 'string' ? value.length : 0,
      });
    }
  };
  window.addEventListener('error', (event) => {
    perf.errors.push(String(event.message));
  });
  window.addEventListener('unhandledrejection', (event) => {
    perf.errors.push(String(event.reason));
  });
};

async function install(context, entries) {
  await context.addInitScript(INIT);
  await context.addInitScript(
    ({ pairs }) => {
      if (sessionStorage.getItem('__seeded')) return;
      for (const [key, value] of pairs) localStorage.setItem(key, value);
      sessionStorage.setItem('__seeded', '1');
    },
    { pairs: entries }
  );
}

function now(page) {
  return page.evaluate(() => performance.now());
}

/** Any route: the screen body has content and the launch layers are gone. */
async function waitForBody(page, timeout = 60_000) {
  await page.waitForFunction(
    () =>
      Array.from(document.querySelectorAll('[data-testid="screen-body"]')).some(
        (element) => (element.textContent ?? '').trim().length > 0
      ),
    null,
    { timeout }
  );
  await page.waitForFunction(
    () => !document.querySelector('#boot-splash') && !document.querySelector('[aria-label="Loading Memora"]'),
    null,
    { timeout }
  );
}

async function waitForLaunch(page, timeout = 60_000) {
  await page.waitForFunction(
    () =>
      Array.from(document.querySelectorAll('[data-testid="screen-body"]')).some(
        (element) => (element.textContent ?? '').trim().length > 0
      ),
    null,
    { timeout }
  );
  await page.waitForFunction(
    () => !document.querySelector('#boot-splash') && !document.querySelector('[aria-label="Loading Memora"]'),
    null,
    { timeout }
  );
  await page.getByRole('tab', { name: 'Home' }).waitFor({ state: 'visible', timeout: 20_000 });
  await page.waitForTimeout(250);
}

async function clickControl(locator) {
  await locator.evaluate((element) => element.click());
}

async function counters(page) {
  const session = await page.context().newCDPSession(page);
  try {
    const dom = await session.send('Memory.getDOMCounters');
    const heap = await page.evaluate(() => {
      const memory = performance.memory;
      return memory ? { used: memory.usedJSHeapSize, total: memory.totalJSHeapSize } : null;
    });
    const perf = await page.evaluate(() => ({
      commits: window.__perf.commits,
      mutations: window.__perf.mutations,
      saves: window.__perf.saves.length,
      longTasks: window.__perf.longTasks.length,
    }));
    return { nodes: dom.nodes, listeners: dom.jsEventListeners, heap, perf };
  } finally {
    await session.detach().catch(() => {});
  }
}

function quantile(values, q) {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const index = Math.min(sorted.length - 1, Math.max(0, Math.ceil(q * sorted.length) - 1));
  return Math.round(sorted[index]);
}
const stats = (values) => ({ p50: quantile(values, 0.5), p95: quantile(values, 0.95), min: Math.min(...values), max: Math.max(...values), n: values.length });
const round = (value) => Math.round(value * 10) / 10;

/* ------------------------------------------------------------------- sections */

async function sectionCold(browser, base, seed) {
  const cold = [];
  const warmWorker = [];
  for (let run = 0; run < RUNS; run += 1) {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
    await install(context, seed.entries);
    const page = await context.newPage();
    page.on('pageerror', (error) => console.error('pageerror', String(error).slice(0, 300)));
    page.on('console', (message) => {
      if (message.type() === 'error') console.error('console', message.text().slice(0, 200));
    });
    console.log(`cold run ${run + 1}: navigating`);
    await page.goto(`${base}/home`, { waitUntil: 'commit' });
    await waitForLaunch(page);
    console.log(`cold run ${run + 1}: usable`);
    const perf = await page.evaluate(() => ({
      paints: window.__perf.paints,
      fontsMs: window.__perf.fontsMs,
      usable: Math.round(performance.now()),
    }));
    cold.push({ paint: perf.paints['first-paint'] ?? null, contentful: perf.paints['first-contentful-paint'] ?? null, usable: perf.usable, fonts: perf.fontsMs });

    // Install the worker on this origin, then measure the next navigation with a
    // controller already in place and the shell in the cache.
    await page.evaluate(async () => {
      if (!('serviceWorker' in navigator)) return;
      await Promise.race([
        navigator.serviceWorker.ready.catch(() => {}),
        new Promise((done) => setTimeout(done, 8000)),
      ]);
      await new Promise((done) => setTimeout(done, 800));
    });
    const controlled = await page.evaluate(() => Boolean(navigator.serviceWorker?.controller));
    const second = await context.newPage();
    await second.goto(`${base}/home`, { waitUntil: 'commit' });
    await waitForLaunch(second);
    const warm = await second.evaluate(() => ({
      paints: window.__perf.paints,
      usable: Math.round(performance.now()),
    }));
    warmWorker.push({ paint: warm.paints['first-paint'] ?? null, usable: warm.usable, controlled });
    await context.close();
  }
  return {
    cold: { paint: stats(cold.map((s) => s.paint ?? 0)), contentful: stats(cold.map((s) => s.contentful ?? 0)), usable: stats(cold.map((s) => s.usable)), fonts: stats(cold.map((s) => s.fonts ?? 0)), samples: cold },
    worker: { paint: stats(warmWorker.map((s) => s.paint ?? 0)), usable: stats(warmWorker.map((s) => s.usable)), controlled: warmWorker.every((s) => s.controlled), samples: warmWorker },
  };
}

async function sectionThrottle(browser, base, seed) {
  const slow = [];
  for (let run = 0; run < Math.min(3, RUNS); run += 1) {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
    await install(context, seed.entries);
    const page = await context.newPage();
    const session = await context.newCDPSession(page);
    await session.send('Network.enable');
    await session.send('Network.emulateNetworkConditions', {
      offline: false,
      latency: 150,
      downloadThroughput: (400 * 1024) / 8,
      uploadThroughput: (400 * 1024) / 8,
    });
    await page.goto(`${base}/home`, { waitUntil: 'commit' });
    await waitForLaunch(page, 120_000);
    const measured = await page.evaluate(() => ({
      usable: Math.round(performance.now()),
      fontsMs: window.__perf.fontsMs,
      paints: window.__perf.paints,
    }));
    slow.push(measured);
    await context.close();
  }

  // Dropped connection mid-load: the document and the first chunk arrive, then
  // the network goes away. What the learner sees is the measurement.
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  await install(context, seed.entries);
  const page = await context.newPage();
  const session = await context.newCDPSession(page);
  await session.send('Network.enable');
  const navigation = page.goto(`${base}/home`, { waitUntil: 'commit' }).catch(() => null);
  await page.waitForTimeout(220);
  await session.send('Network.emulateNetworkConditions', { offline: true, latency: 0, downloadThroughput: 0, uploadThroughput: 0 });
  await navigation;
  let recovered = true;
  let usableWhileOffline = null;
  try {
    await waitForLaunch(page, 25_000);
    usableWhileOffline = await page.evaluate(() => Math.round(performance.now()));
  } catch {
    recovered = false;
  }
  const body = (await page.locator('body').innerText().catch(() => '')).slice(0, 200);
  await session.send('Network.emulateNetworkConditions', { offline: false, latency: 0, downloadThroughput: -1, uploadThroughput: -1 });
  await context.close();

  // The offline path with a worker already in place: reload while offline.
  const offlineContext = await browser.newContext({ viewport: { width: 390, height: 844 } });
  await install(offlineContext, seed.entries);
  const warm = await offlineContext.newPage();
  await warm.goto(`${base}/home`, { waitUntil: 'commit' });
  await waitForLaunch(warm);
  await warm.evaluate(async () => {
    if (!('serviceWorker' in navigator)) return;
    await Promise.race([
      navigator.serviceWorker.ready.catch(() => {}),
      new Promise((done) => setTimeout(done, 8000)),
    ]);
    await new Promise((done) => setTimeout(done, 800));
  });
  const controlled = await warm.evaluate(() => Boolean(navigator.serviceWorker?.controller));
  const cachedShell = await warm.evaluate(async () => (
    typeof caches === 'undefined' ? [] : (await caches.keys()).filter((name) => name.startsWith('memora-v4'))
  ));
  const cdp = await offlineContext.newCDPSession(warm);
  await cdp.send('Network.enable');
  await cdp.send('Network.emulateNetworkConditions', { offline: true, latency: 0, downloadThroughput: 0, uploadThroughput: 0 });
  let offlineUsable = null;
  let offlineBody = '';
  try {
    await warm.reload({ waitUntil: 'commit' });
    await waitForLaunch(warm, 30_000);
    offlineUsable = await warm.evaluate(() => Math.round(performance.now()));
  } catch {
    offlineUsable = null;
  }
  offlineBody = (await warm.locator('body').innerText().catch(() => '')).slice(0, 200);
  await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 0, downloadThroughput: -1, uploadThroughput: -1 });
  await offlineContext.close();
  return {
    slow3g: { usable: stats(slow.map((s) => s.usable)), fonts: stats(slow.map((s) => s.fontsMs ?? 0)), samples: slow },
    dropped: { recovered, usableWhileOffline, body },
    offlineReload: { controlled, cachedShell, usable: offlineUsable, body: offlineBody },
  };
}

async function openReview(page) {
  await page.getByRole('tab', { name: 'Review' }).click();
  const start = page.getByRole('button', { name: /^Review \d+ words?$/ });
  await start.waitFor({ state: 'visible', timeout: 30_000 });
  const from = await now(page);
  await clickControl(start);
  await page.getByRole('button', { name: 'Show answer' }).waitFor({ state: 'visible', timeout: 30_000 });
  return round((await now(page)) - from);
}

async function answerOnce(page) {
  const from = await now(page);
  await clickControl(page.getByRole('button', { name: 'Show answer' }));
  const good = page.getByRole('button', { name: /^Good/ });
  await good.waitFor({ state: 'visible', timeout: 30_000 });
  await clickControl(good);
  await page.getByRole('button', { name: 'Show answer' }).waitFor({ state: 'visible', timeout: 30_000 });
  return round((await now(page)) - from);
}

async function rootSaveStats(page) {
  const saves = await page.evaluate(() => window.__perf.saves.filter((save) => save.key.startsWith('memory:v4:root')));
  return { count: saves.length, bytes: saves.at(-1)?.bytes ?? 0, ms: saves.map((save) => save.ms) };
}

async function sectionLarge(browser, base, large) {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  await install(context, large.entries);
  const page = await context.newPage();
  page.on('pageerror', (error) => console.error('large pageerror', String(error).slice(0, 300)));
  await page.goto(`${base}/home`, { waitUntil: 'commit' });
  const bootFrom = Date.now();
  try {
    await waitForLaunch(page, 120_000);
  } catch (error) {
    console.error('large boot failed; body:', (await page.locator('body').innerText().catch(() => '')).slice(0, 300));
    throw error;
  }
  const boot = await page.evaluate(() => Math.round(performance.now()));
  const bootWall = Date.now() - bootFrom;
  const afterBoot = await counters(page);

  const start = await openReview(page);
  const answers = [];
  const saves = [];
  const serialisation = [];
  for (let index = 0; index < 3; index += 1) {
    const mark = await page.evaluate(() => window.__perf.stringify.length);
    answers.push(await answerOnce(page));
    const measured = await rootSaveStats(page);
    saves.push({ bytes: measured.bytes, ms: measured.ms });
    const calls = await page.evaluate(
      (from) => window.__perf.stringify.slice(from),
      mark
    );
    const state = await page.evaluate(() => {
      const raw = localStorage.getItem('memory:v4:root');
      let revision = null;
      try {
        revision = raw ? JSON.parse(raw).revision : null;
      } catch {
        revision = null;
      }
      let bytes = 0;
      for (let index = 0; index < localStorage.length; index += 1) {
        const key = localStorage.key(index) ?? '';
        bytes += key.length + (localStorage.getItem(key)?.length ?? 0);
      }
      return { revision, bytes, errors: window.__perf.errors.slice(-3), saves: window.__perf.saves.length };
    });
    serialisation.push({
      calls: calls.length,
      bytes: calls.reduce((sum, call) => sum + call.bytes, 0),
      ms: round(calls.reduce((sum, call) => sum + call.ms, 0)),
      largest: calls.map((call) => call.bytes).filter((size) => size > 1_000_000),
      rootRevision: state.revision,
      localStorageBytes: state.bytes,
      errors: state.errors,
    });
  }

  // Settings save: toggling a switch is the shortest write path the learner has.
  await page.goto(`${base}/settings`, { waitUntil: 'commit' });
  await waitForBody(page, 120_000);
  const toggle = page.getByRole('switch', { name: 'Sound effects' });
  await toggle.waitFor({ state: 'visible', timeout: 30_000 });
  const before = await page.evaluate(() => window.__perf.saves.length);
  const settingsFrom = await now(page);
  await clickControl(toggle);
  await page.waitForFunction(
    (count) => window.__perf.saves.length > count,
    before,
    { timeout: 30_000 }
  );
  const settingsSave = round((await now(page)) - settingsFrom);
  const settingsSaves = await rootSaveStats(page);

  const result = {
    fixture: large.stats,
    boot,
    bootWall,
    afterBoot,
    sessionStart: start,
    answer: stats(answers),
    answerSerialisation: serialisation,
    answerSaves: saves.map((entry) => ({ bytes: entry.bytes, ms: entry.ms })),
    settingsSave,
    settingsRootBytes: settingsSaves.bytes,
  };
  await context.close();
  return result;
}

/** The answer save on a committed monolith root: D-4.1 isolated. */
async function sectionMedium(browser, base, medium) {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  await install(context, medium.entries);
  const page = await context.newPage();
  await page.goto(`${base}/home`, { waitUntil: 'commit' });
  await waitForLaunch(page, 120_000);
  await openReview(page);
  const answers = [];
  const serialisation = [];
  for (let index = 0; index < 5; index += 1) {
    const mark = await page.evaluate(() => window.__perf.stringify.length);
    answers.push(await answerOnce(page));
    const calls = await page.evaluate((from) => window.__perf.stringify.slice(from), mark);
    const root = await page.evaluate(() => {
      const raw = localStorage.getItem('memory:v4:root');
      return raw ? { revision: JSON.parse(raw).revision, bytes: raw.length } : null;
    });
    serialisation.push({
      calls: calls.length,
      bytes: calls.reduce((sum, call) => sum + call.bytes, 0),
      ms: round(calls.reduce((sum, call) => sum + call.ms, 0)),
      sizes: calls.map((call) => call.bytes),
      root,
    });
  }
  await context.close();
  return { fixture: medium.stats, answer: stats(answers), serialisation };
}

async function sectionNav(browser, base, seed) {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  await install(context, seed.entries);
  const page = await context.newPage();
  await page.goto(`${base}/home`, { waitUntil: 'commit' });
  await waitForLaunch(page);
  const tabs = ['Learn', 'Review', 'Practice', 'Profile', 'Home'];
  const cycles = [];
  const landmarks = [];
  for (let cycle = 0; cycle < 10; cycle += 1) {
    const times = [];
    for (const tab of tabs) {
      const from = await now(page);
      await page.getByRole('tab', { name: tab }).click();
      await page.waitForTimeout(60);
      const heading =
        tab === 'Home'
          ? page.getByRole('tab', { name: 'Home' })
          : page.getByRole('heading', { level: 1 }).first();
      await heading.waitFor({ state: 'visible', timeout: 20_000 });
      times.push({ tab, ms: round((await now(page)) - from) });
    }
    cycles.push(times);
    landmarks.push(await counters(page));
  }
  await page.goto(`${base}/statistics`, { waitUntil: 'commit' });
  await waitForBody(page);
  const statistics = await counters(page);
  await context.close();
  return { cycles, perCycle: cycles.map((cycle) => round(cycle.reduce((sum, entry) => sum + entry.ms, 0))), landmarks: landmarks.map((entry) => ({ nodes: entry.nodes, listeners: entry.listeners, heap: entry.heap?.used ?? null })), statistics };
}

async function sectionSession(browser, base, seed) {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  await install(context, seed.entries);
  const page = await context.newPage();
  await page.goto(`${base}/home`, { waitUntil: 'commit' });
  await waitForLaunch(page);
  await openReview(page);
  const heap = [];
  const listeners = [];
  const commits = [];
  const saves = [];
  const mutations = [];
  for (let index = 0; index < 100; index += 1) {
    await answerOnce(page);
    if ((index + 1) % 10 === 0) {
      const snapshot = await counters(page);
      const saveStats = await rootSaveStats(page);
      heap.push({ answers: index + 1, used: snapshot.heap?.used ?? null });
      listeners.push({ answers: index + 1, listeners: snapshot.listeners, nodes: snapshot.nodes });
      commits.push({ answers: index + 1, commits: snapshot.perf.commits });
      mutations.push({ answers: index + 1, mutations: snapshot.perf.mutations });
      saves.push({ answers: index + 1, ms: saveStats.ms.slice(-10) });
    }
  }
  const result = { heap, listeners, commits, mutations, saves };
  await context.close();
  return result;
}

async function sectionMemory(base, seed) {
  // A 64 MB old-space cap stands in for a low-memory phone. The browser keeps
  // its normal heap for the page; what changes is how soon GC has to work.
  const browser = await chromium.launch({ args: ['--js-flags=--max-old-space-size=64'] });
  const result = { answers: [], crashed: false, errors: [] };
  try {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
    await install(context, seed.entries);
    const page = await context.newPage();
    page.on('crash', () => {
      result.crashed = true;
    });
    await page.goto(`${base}/home`, { waitUntil: 'commit' });
    await waitForLaunch(page);
    await openReview(page);
    for (let index = 0; index < 40; index += 1) {
      await answerOnce(page);
      if ((index + 1) % 10 === 0) {
        const snapshot = await counters(page);
        result.answers.push({ answers: index + 1, used: snapshot?.heap?.used ?? null });
      }
    }
    result.errors = await page.evaluate(() => window.__perf.errors.slice(0, 10));
    await context.close();
  } catch (error) {
    result.crashed = true;
    result.errors.push(String(error).slice(0, 300));
  } finally {
    await browser.close();
  }

  // Eviction mid-session: drop the worker caches while a session is open, then
  // reload offline. Recorded as what happened, not what should happen.
  const context = await chromium.launch().then((instance) => instance.newContext({ viewport: { width: 390, height: 844 } }));
  await install(context, seed.entries);
  const page = await context.newPage();
  await page.goto(`${base}/home`, { waitUntil: 'commit' });
  await waitForLaunch(page);
  await page.evaluate(async () => {
    if (!('serviceWorker' in navigator)) return;
    await Promise.race([
      navigator.serviceWorker.ready.catch(() => {}),
      new Promise((done) => setTimeout(done, 8000)),
    ]);
    await new Promise((done) => setTimeout(done, 800));
  });
  await openReview(page);
  const evicted = await page.evaluate(async () => {
    const names = await caches.keys();
    for (const name of names) await caches.delete(name);
    return names;
  });
  await page.reload({ waitUntil: 'commit' });
  await waitForBody(page, 30_000).catch(() => {});
  const resumed = await page.evaluate(() => ({
    url: location.pathname,
    session: document.body.innerText.includes('Show answer'),
  }));
  await context.close();
  return { ...result, eviction: { deletedCaches: evicted, resumed } };
}

/* ---------------------------------------------------------------------- main */

const service = await serve();
const browser = await chromium.launch();
const seed = buildSmallSeed();
const large = buildLargeState();
// 140 introduced and due words, so a 100-answer session exists and the review
// allowance never truncates it.
const longSeed = buildSmallSeed({ introduced: 140, due: 140, dailyReviewLimit: 200 });
const mediumSeed = buildMediumSeed();
const results = {
  startedAt: new Date().toISOString(),
  base: service.base,
  runs: RUNS,
  fixture: { small: seed.stats, long: longSeed.stats, medium: mediumSeed.stats, large: large.stats },
};
const wanted = (name) => ONLY === '' || ONLY === name;
const run = async (name, task) => {
  if (!wanted(name)) return;
  try {
    results[name] = await task();
  } catch (error) {
    // One broken section must not throw away the samples the others produced.
    results[name] = { error: String(error).slice(0, 500) };
    console.error(`${name} failed:`, String(error).slice(0, 300));
  }
};

try {
  await run('cold', () => sectionCold(browser, service.base, seed));
  await run('throttle', () => sectionThrottle(browser, service.base, seed));
  await run('large', () => sectionLarge(browser, service.base, large));
  await run('nav', () => sectionNav(browser, service.base, seed));
  await run('medium', () => sectionMedium(browser, service.base, mediumSeed));
  await run('session', () => sectionSession(browser, service.base, longSeed));
  await run('memory', () => sectionMemory(service.base, longSeed));
} finally {
  await browser.close();
  service.server.close();
}

mkdirSync(dirname(OUT), { recursive: true });
writeFileSync(OUT, `${JSON.stringify(results, null, 2)}\n`);
console.log(JSON.stringify(results, null, 2).slice(0, 4000));
console.log(`\nwritten ${OUT}`);
// Keep-alive sockets from the sample pages would otherwise hold the event loop.
service.server.closeAllConnections?.();
service.server.close();
process.exit(0);
