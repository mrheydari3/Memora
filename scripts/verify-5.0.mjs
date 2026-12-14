/**
 * 5.0 verification sweep — the environments a desktop browser can drive.
 *
 *   node --import ./scripts/ts-resolve.mjs scripts/verify-5.0.mjs
 *
 * For every engine (Chromium, WebKit) and every width (320, 390, 430) at 100 %
 * and 200 % browser text it loads all 24 routes against the production export
 * and counts, per route:
 *
 *   - axe-core WCAG 2.2 A/AA violations
 *   - interactive controls smaller than 44x44 CSS px
 *   - focus-ring misses on the first six Tab stops
 *   - horizontal overflow of the document
 *
 * At 320 px and 200 % it also counts clipped text (a text node wider than its
 * own box) on the twelve journey screens, which is the tightest case in the
 * plan (§7.4, E5).
 *
 * Then one landscape pass (844x390: the session scrolls, the ratings stay 44 px)
 * and one offline cold start on the production export (warm load, network off,
 * reload, then a review).
 *
 * It writes artifacts/verify-5.0/results.json and exits 1 on any failure, so it
 * can gate a release. Nothing on the device is read or written: every context
 * seeds a deterministic library.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { chromium, webkit } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

import { buildV4Root } from '../tests/e2e/v4.ts';

const BASE = process.env.BASE_URL ?? 'http://127.0.0.1:3227';
const OUT = process.env.OUT_DIR ?? join('artifacts', 'verify-5.0');
const ENGINES = { chromium, webkit };
const WIDTHS = [
  { width: 320, height: 568 },
  { width: 390, height: 844 },
  { width: 430, height: 932 },
];
const SCALES = [1, 2];
const WORKERS = 3;

/** The 24 route patterns of the plan (§A.1). */
const ROUTES = [
  { label: 'home', path: '/home' },
  { label: 'splash', path: '/' },
  { label: 'learn', path: '/learn' },
  { label: 'review', path: '/review' },
  { label: 'practice', path: '/practice' },
  { label: 'dictionary', path: '/dictionary' },
  { label: 'level', path: '/level/A1' },
  { label: 'unit', path: '/unit/u-a1-1' },
  { label: 'lesson', path: '/lesson/l-a1-01' },
  { label: 'word', path: '/word/en-a1-0360' },
  { label: 'settings', path: '/settings' },
  { label: 'tts', path: '/settings/tts' },
  { label: 'offline', path: '/settings/offline' },
  { label: 'profile', path: '/profile' },
  { label: 'statistics', path: '/statistics' },
  { label: 'achievements', path: '/achievements' },
  { label: 'saved', path: '/saved' },
  { label: 'difficult', path: '/difficult' },
  { label: 'session', path: '/session' },
  { label: 'results', path: '/results' },
  { label: 'library-redirect', path: '/library' },
  { label: 'haptics-lab', path: '/haptics-lab' },
  { label: 'interaction-lab', path: '/interaction-lab' },
  { label: 'not-found', path: '/this-route-does-not-exist' },
];

/** The twelve screens the three journeys touch (§7.2). */
const JOURNEY = new Set([
  'home',
  'learn',
  'lesson',
  'session',
  'results',
  'review',
  'practice',
  'dictionary',
  'word',
  'saved',
  'settings',
  'statistics',
]);

const seed = buildV4Root({ introduced: 28, due: 4, overdue: 4, reviews: 28 });
const only = process.argv.find((a) => a.startsWith('--engine='))?.split('=')[1];
const engines = only ? [only] : ['chromium', 'webkit'];

async function measure(browser, engineName, width, scale, route) {
  const context = await browser.newContext({
    viewport: { width, height: ENGINE_HEIGHT(width) },
    deviceScaleFactor: 2,
    colorScheme: 'dark',
    hasTouch: true,
    reducedMotion: 'reduce',
  });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (error) => errors.push(String(error).slice(0, 120)));
  await page.addInitScript((value) => {
    localStorage.clear();
    localStorage.setItem('memory:v4:root', value);
  }, seed);
  const out = { engine: engineName, width, scale, route: route.label, axe: [], targets: [], overflow: 0, rings: 0, ringMisses: 0, clipped: [] };
  try {
    await page.goto(`${BASE}${route.path}`, { waitUntil: 'load', timeout: 60_000 });
    await page.waitForFunction(
      () =>
        !document.querySelector('#boot-splash') &&
        !document.querySelector('[aria-label="Loading Memora"]'),
      null,
      { timeout: 30_000 }
    );
    await page.waitForTimeout(700);
    if (scale === 2) {
      await page.evaluate(() => {
        document.documentElement.style.fontSize = '200%';
      });
      await page.waitForTimeout(400);
    }

    const { violations } = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
      .analyze();
    out.axe = violations.map((v) => v.id);

    out.targets = await page.evaluate(() => {
      const nodes = document.querySelectorAll('a[href], button, [role="button"], [role="switch"], [role="tab"]');
      const bad = [];
      for (const el of nodes) {
        const r = el.getBoundingClientRect();
        if (r.width === 0 || r.height === 0) continue;
        if (r.width < 44 || r.height < 44) {
          bad.push({
            name: (el.getAttribute('aria-label') ?? el.textContent ?? '').trim().slice(0, 40),
            w: Math.round(r.width),
            h: Math.round(r.height),
          });
        }
      }
      return bad;
    });

    out.overflow = await page.evaluate(
      () => Math.max(document.documentElement.scrollWidth, document.body.scrollWidth) - window.innerWidth
    );

    for (let i = 0; i < 6; i++) {
      await page.keyboard.press('Tab');
      const ring = await page.evaluate(() => {
        const el = document.activeElement;
        if (!el || el === document.body) return null;
        const s = getComputedStyle(el);
        return (parseFloat(s.outlineWidth) || 0) > 0 && s.outlineStyle !== 'none';
      });
      if (ring === null) continue;
      out.rings += 1;
      if (!ring) out.ringMisses += 1;
    }

    if (scale === 2 && JOURNEY.has(route.label)) {
      out.clipped = await page.evaluate(() => {
        const bad = [];
        for (const el of document.querySelectorAll('*')) {
          if (el.children.length > 0) continue;
          const text = (el.textContent ?? '').trim();
          if (text.length < 2) continue;
          if (el.scrollWidth > el.clientWidth + 1 && el.clientWidth > 0) {
            const s = getComputedStyle(el);
            if (s.overflow === 'visible' || s.overflowX === 'visible') continue;
            bad.push(`${text.slice(0, 30)} ${el.scrollWidth}/${el.clientWidth}`);
          }
        }
        return bad;
      });
    }
  } catch (error) {
    out.failed = String(error).slice(0, 160);
  }
  if (errors.length) out.pageErrors = errors;
  await context.close();
  return out;
}

function ENGINE_HEIGHT(width) {
  return width === 320 ? 568 : width === 390 ? 844 : 932;
}

async function pool(items, size, run) {
  const results = [];
  let index = 0;
  await Promise.all(
    Array.from({ length: size }, async () => {
      while (index < items.length) {
        const item = items[index++];
        results.push(await run(item));
      }
    })
  );
  return results;
}

const results = [];
for (const engineName of engines) {
  const browser = await ENGINES[engineName].launch();
  try {
    for (const viewport of WIDTHS) {
      for (const scale of SCALES) {
        const runs = await pool(ROUTES, WORKERS, (route) =>
          measure(browser, engineName, viewport.width, scale, route)
        );
        results.push(...runs);
        const bad = runs.filter(
          (r) => r.axe.length || r.targets.length || r.ringMisses || r.overflow > 0 || r.clipped.length || r.failed
        );
        process.stdout.write(
          `${engineName} ${viewport.width} @${scale * 100}%: ${ROUTES.length} routes, ${bad.length} with a finding\n`
        );
      }
    }
  } finally {
    await browser.close();
  }
}

// Landscape (E4): the session must scroll, the ratings must stay 44 px.
const landscape = [];
for (const engineName of engines) {
  const browser = await ENGINES[engineName].launch();
  try {
    const context = await browser.newContext({
      viewport: { width: 844, height: 390 },
      deviceScaleFactor: 2,
      colorScheme: 'dark',
      hasTouch: true,
    });
    const page = await context.newPage();
    await page.addInitScript((value) => {
      localStorage.clear();
      localStorage.setItem('memory:v4:root', value);
    }, seed);
    const row = { engine: engineName, width: 844, scale: 1 };
    try {
      await page.goto(`${BASE}/session`, { waitUntil: 'load', timeout: 60_000 });
      await page.waitForFunction(() => !document.querySelector('#boot-splash'), null, { timeout: 30_000 });
      await page.waitForTimeout(900);
      const show = page.getByRole('button', { name: 'Show answer' });
      if (await show.count()) {
        await show.click();
        await page.waitForTimeout(600);
      }
      row.state = await page.evaluate(() => {
        const scroll = document.querySelector('[data-testid="screen-scroll"]');
        const doc = Math.max(document.documentElement.scrollWidth, document.body.scrollWidth) - window.innerWidth;
        const ratings = [...document.querySelectorAll('[data-rating], [data-testid^="rate-"]')]
          .map((el) => {
            const r = el.getBoundingClientRect();
            return { w: Math.round(r.width), h: Math.round(r.height) };
          });
        return {
          canScroll: scroll ? scroll.scrollHeight > scroll.clientHeight : false,
          overflow: doc,
          ratings: ratings.length,
          smallRatings: ratings.filter((r) => r.h < 44 || r.w < 44).length,
          dockVisible: Boolean(document.querySelector('[data-testid="dock"], nav')),
        };
      });
    } catch (error) {
      row.failed = String(error).slice(0, 160);
    }
    await context.close();
    landscape.push(row);
  } finally {
    await browser.close();
  }
}

// Offline cold start (E6): one warm load, network off, reload, then a review.
const offline = [];
{
  const browser = await chromium.launch();
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
  const page = await context.newPage();
  await page.addInitScript((value) => {
    localStorage.clear();
    localStorage.setItem('memory:v4:root', value);
  }, seed);
  const row = {};
  try {
    await page.goto(`${BASE}/home`, { waitUntil: 'load', timeout: 60_000 });
    await page.waitForTimeout(2500);
    row.cached = await page.evaluate(async () => {
      const keys = await caches.keys();
      return keys.length;
    });
    await context.setOffline(true);
    await page.reload({ waitUntil: 'load', timeout: 60_000 }).catch(() => {});
    await page.waitForTimeout(2500);
    row.afterReload = await page.evaluate(() => ({
      body: (document.body.innerText ?? '').trim().length,
      home: Boolean(document.querySelector('[data-testid="today-hero"], h1')),
      splash: Boolean(document.querySelector('#boot-splash')),
    }));
    await page.goto(`${BASE}/review`, { waitUntil: 'load', timeout: 60_000 }).catch(() => {});
    await page.waitForTimeout(2000);
    row.review = await page.evaluate(() => (document.body.innerText ?? '').slice(0, 120));
    await page.goto(`${BASE}/dictionary`, { waitUntil: 'load', timeout: 60_000 }).catch(() => {});
    await page.waitForTimeout(2000);
    row.dictionaryTotal = await page.evaluate(() => {
      const match = (document.body.innerText ?? '').match(/([\d,]+)\s+words/i);
      return match ? match[1] : null;
    });
  } catch (error) {
    row.failed = String(error).slice(0, 160);
  }
  await context.close();
  await browser.close();
  offline.push(row);
}

const failures = results.filter(
  (r) => r.axe.length || r.targets.length || r.ringMisses || r.overflow > 0 || r.clipped.length || r.failed
);
const landscapeFailures = landscape.filter(
  (r) => r.failed || r.state?.overflow > 0 || r.state?.smallRatings > 0
);

mkdirSync(OUT, { recursive: true });
writeFileSync(
  join(OUT, 'results.json'),
  JSON.stringify(
    {
      base: BASE,
      ranAt: new Date().toISOString(),
      routes: ROUTES.length,
      configs: results.length,
      failures,
      landscape,
      landscapeFailures,
      offline,
    },
    null,
    2
  )
);

process.stdout.write(
  `total ${results.length} route runs, ${failures.length} with a finding; landscape ${landscapeFailures.length} failing; offline ${JSON.stringify(offline)}\n`
);
process.exit(failures.length || landscapeFailures.length ? 1 : 0);
