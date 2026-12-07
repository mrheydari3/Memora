/**
 * Motion cost harness — production build, real input, both engines.
 *
 *   npm run build:web
 *   node --import ./scripts/ts-resolve.mjs scripts/motion-cost.mjs --label=after
 *   node --import ./scripts/ts-resolve.mjs scripts/motion-cost.mjs --label=before --dist=/tmp/dist-before
 *
 * It serves one export (`--dist`, default `dist/`), seeds the same v4 root the
 * e2e suite uses, and walks the four paths a person actually walks:
 *
 *   dock      Home -> Learn -> Review -> Practice -> Profile, four lens moves
 *   screen    Home -> "Open statistics" -> back, a screen mount and its exit
 *   session   Review -> start -> Show answer -> Good -> next card
 *   settings  Profile -> Settings -> haptic row twice, the Settings rows
 *
 * Per sample it records, in a 900 ms window after the action starts:
 *
 *   frames      requestAnimationFrame callbacks (one per painted frame)
 *   longFrames  gaps over 25 ms — the frames a real phone drops
 *   maxGapMs    the longest gap between two painted frames
 *
 * and, in Chromium, the CDP `Performance` deltas for that window:
 *
 *   layoutCount / layoutMs        layout passes the action forced
 *   recalcStyleCount / styleMs    style recalcs the action forced
 *   scriptMs                      main-thread script time
 *
 * Five cold runs per scenario, fresh context each time, median reported. The
 * script makes no pass/fail claim: it produces the two columns the report in
 * `docs/stability/motion-cost.md` is written from. Evidence is written to
 * `audit/motion-cost-<label>.json` (gitignored).
 */
import { chromium, webkit } from '@playwright/test';
import { createReadStream, existsSync, mkdirSync, statSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join, resolve } from 'node:path';
import { buildV4Root, V4_KEY } from '../tests/e2e/v4.ts';

process.env.PLAYWRIGHT_BROWSERS_PATH ??= '0';

const args = process.argv.slice(2);
const arg = (name, fallback) =>
  args.find((entry) => entry.startsWith(`--${name}=`))?.split('=').slice(1).join('=') ?? fallback;
const LABEL = arg('label', 'run');
const ROOT = resolve(arg('dist', 'dist'));
const RUNS = Math.max(1, Number(arg('runs', '5')) || 5);
const PORT = Number(arg('port', '3271'));
const OUT = arg('out', `audit/motion-cost-${LABEL}.json`);
const ENGINE = arg('engine', 'chromium');
const SEED = { introduced: 40, due: 4, reviews: 28, dailyReviewLimit: 80 };

if (!existsSync(join(ROOT, 'index.html'))) {
  console.error(`${ROOT}/index.html is missing; build the export first.`);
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
  return new Promise((resolveServer) => {
    server.listen(PORT, '127.0.0.1', () =>
      resolveServer({ server, base: `http://127.0.0.1:${PORT}` })
    );
  });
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
  await page.getByRole('tab', { name: 'Home' }).waitFor({ state: 'visible', timeout: 15_000 });
  await page.waitForTimeout(400);
}

const STEPS = {
  async dock(page) {
    for (const name of ['Learn', 'Review', 'Practice', 'Profile']) {
      await page.getByRole('tab', { name }).click();
      await page.waitForTimeout(320);
    }
  },
  async screen(page) {
    await page.getByRole('button', { name: 'Open statistics' }).click({ force: true });
    await page.waitForTimeout(420);
    await page.goBack();
    await page.waitForTimeout(320);
  },
  async session(page) {
    const step = (name) => {
      if (process.env.DEBUG_STEPS) console.error(`  step: ${name}`);
    };
    await page.getByRole('tab', { name: 'Review' }).click();
    step('tab');
    const start = page.getByRole('button', { name: /^Review \d+ words?$/ });
    await start.waitFor({ state: 'visible', timeout: 20_000 });
    step('start visible');
    // The tab's entrance is still fading: a press sent now can land on a screen
    // that is not accepting input yet, which is a harness flake, not a finding.
    await page.waitForTimeout(420);
    await start.click();
    step('start clicked');
    const reveal = page.getByRole('button', { name: 'Show answer' });
    await reveal.waitFor({ state: 'visible', timeout: 20_000 });
    step('show answer visible');
    await page.waitForTimeout(300);
    await reveal.click();
    step('revealed');
    const good = page.getByRole('button', { name: /^Good/ });
    await good.waitFor({ state: 'visible', timeout: 20_000 });
    step('good visible');
    await page.waitForTimeout(200);
    await good.click();
    step('rated');
    await page
      .getByRole('button', { name: /Show answer|Show meaning|Continue/ })
      .first()
      .waitFor({ state: 'visible', timeout: 20_000 });
    step('next card');
  },
  async settings(page) {
    await page.getByRole('tab', { name: 'Profile' }).click();
    const open = page.getByRole('button', { name: 'Open Settings' });
    await open.waitFor({ state: 'visible', timeout: 20_000 });
    await open.click({ force: true });
    await page.getByText('Haptic Feedback').first().waitFor({ state: 'visible', timeout: 20_000 });
    await page.waitForTimeout(320);
    const row = page.getByText('Haptic Feedback').first();
    await row.click({ force: true });
    await page.waitForTimeout(220);
    await row.click({ force: true });
  },
};

const SCENARIOS = [
  { id: 'dock', label: 'Dock: Home → Learn → Review → Practice → Profile' },
  { id: 'screen', label: 'Screen: Home → Statistics → back' },
  { id: 'session', label: 'Session: start → Show answer → Good' },
  { id: 'settings', label: 'Settings: open → haptic row twice' },
];

const METRIC_KEYS = [
  'LayoutCount',
  'RecalcStyleCount',
  'LayoutDuration',
  'RecalcStyleDuration',
  'ScriptDuration',
];
/** CDP reports these in seconds; the report speaks milliseconds. */
const SECONDS = new Set(['LayoutDuration', 'RecalcStyleDuration', 'ScriptDuration']);

async function readMetrics(cdp) {
  const { metrics } = await cdp.send('Performance.getMetrics');
  return Object.fromEntries(metrics.map((entry) => [entry.name, entry.value]));
}

function delta(before, after) {
  return Object.fromEntries(
    METRIC_KEYS.map((key) => {
      const value = (after[key] ?? 0) - (before[key] ?? 0);
      return [key, SECONDS.has(key) ? Math.round(value * 100_000) / 100 : value];
    })
  );
}

async function startProbe(page) {
  await page.evaluate(() => {
    const probe = { frames: [], stop: false };
    window.__motionProbe = probe;
    const loop = (time) => {
      if (probe.stop) return;
      probe.frames.push(time);
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
  });
}

async function stopProbe(page) {
  return page.evaluate(() => {
    const probe = window.__motionProbe;
    probe.stop = true;
    const frames = probe.frames;
    const gaps = frames.slice(1).map((time, index) => time - frames[index]);
    return {
      frames: frames.length,
      spanMs: frames.length > 1 ? Math.round(frames[frames.length - 1] - frames[0]) : 0,
      longFrames: gaps.filter((gap) => gap > 25).length,
      maxGapMs: gaps.length ? Math.round(Math.max(...gaps)) : 0,
    };
  });
}

async function sample(browser, base, scenario) {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 3,
    isMobile: ENGINE === 'chromium',
    hasTouch: true,
  });
  const page = await context.newPage();
  await page.addInitScript(
    ({ key, value }) => {
      if (!localStorage.getItem(key)) localStorage.setItem(key, value);
    },
    { key: V4_KEY, value: buildV4Root(SEED) }
  );
  await page.goto(`${base}/home`, { waitUntil: 'commit' });
  await waitForLaunch(page);

  let cdp = null;
  if (ENGINE === 'chromium') {
    cdp = await context.newCDPSession(page);
    await cdp.send('Performance.enable');
  }
  const before = cdp ? await readMetrics(cdp) : null;
  await startProbe(page);
  try {
    await STEPS[scenario.id](page);
  } catch (error) {
    const text = await page.evaluate(() => document.body.innerText.slice(0, 1200));
    writeFileSync(`${OUT.replace(/\.json$/, '')}-${scenario.id}.txt`, text);
    await context.close();
    throw error;
  }
  await page.waitForTimeout(700);
  const after = cdp ? await readMetrics(cdp) : null;
  const probe = await stopProbe(page);
  await context.close();
  return { ...probe, ...(before && after ? delta(before, after) : {}) };
}

const median = (values) => {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)];
};

function summarise(samples) {
  const keys = new Set(samples.flatMap((entry) => Object.keys(entry)));
  return Object.fromEntries(
    [...keys].map((key) => [key, Math.round(median(samples.map((entry) => entry[key] ?? 0)) * 10) / 10])
  );
}

const browserType = ENGINE === 'webkit' ? webkit : chromium;
const { server, base } = await serve();
const browser = await browserType.launch();
const report = { label: LABEL, dist: ROOT, engine: ENGINE, runs: RUNS, seed: SEED, scenarios: {} };

for (const scenario of SCENARIOS) {
  const samples = [];
  for (let run = 0; run < RUNS; run += 1) {
    try {
      samples.push(await sample(browser, base, scenario));
    } catch (error) {
      console.error(`${scenario.id} run ${run + 1} failed: ${error.message.split('\n')[0]}`);
    }
  }
  if (samples.length === 0) {
    report.scenarios[scenario.id] = { error: 'no successful sample' };
    continue;
  }
  report.scenarios[scenario.id] = {
    label: scenario.label,
    samples: samples.length,
    median: summarise(samples),
  };
  const { median: m } = report.scenarios[scenario.id];
  const cell = (value, width) =>
    String(value === undefined ? '-' : value).padStart(width);
  console.log(
    `${scenario.id.padEnd(9)} frames ${cell(m.frames, 4)}  long ${cell(
      m.longFrames,
      3
    )}  maxGap ${cell(m.maxGapMs, 4)}ms  layouts ${cell(m.LayoutCount, 4)}/${cell(
      m.LayoutDuration,
      6
    )}ms  styles ${cell(m.RecalcStyleCount, 4)}/${cell(m.RecalcStyleDuration, 6)}ms  script ${cell(
      m.ScriptDuration,
      6
    )}ms`
  );
}

await browser.close();
server.close();
mkdirSync(resolve(OUT, '..'), { recursive: true });
writeFileSync(OUT, `${JSON.stringify(report, null, 2)}\n`);
console.log(`\n${LABEL}: ${OUT}`);
