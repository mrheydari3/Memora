/**
 * Phase 8 route × width × text-scale audit.
 *
 *   node --import ./scripts/ts-resolve.mjs scripts/phase8-audit.mjs \
 *     --base=http://127.0.0.1:3107 --mode=measure
 *
 * The measurement is deliberately independent of the dev suite: it runs
 * against the exported production build, seeds the real v4 root before the
 * bundle runs, and sets the browser's text scale before first paint. Results
 * are JSONL so a failed matrix can be inspected without re-running it.
 */
import { chromium } from '@playwright/test';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { buildV4Root, reviewResult, V4_KEY } from '../tests/e2e/v4.ts';
import { buildReviewSession } from '../services/engines/session.ts';

const args = process.argv.slice(2);
const arg = (name, fallback) =>
  args.find((entry) => entry.startsWith(`--${name}=`))?.split('=').slice(1).join('=') ?? fallback;
const BASE = arg('base', 'http://127.0.0.1:3107').replace(/\/$/, '');
const MODE = arg('mode', 'measure');
const ONLY = arg('routes') ? new Set(arg('routes').split(',')) : null;
const WORKERS = Math.max(1, Number(arg('workers', '4')) || 4);
const WIDTHS = [320, 375, 390, 430, 768, 1024, 1440, 1920];
const SCALES = [1, 1.5, 2];
const HEIGHTS = {
  320: 700,
  375: 812,
  390: 844,
  430: 932,
  768: 1024,
  1024: 900,
  1440: 900,
  1920: 1080,
};
const OUT = 'audit/phase8';
const SHOTS = 'screenshots/phase8';

const ROUTES = [
  { label: 'redirect root', path: '/' },
  { label: 'home', path: '/home' },
  { label: 'learn', path: '/learn' },
  { label: 'review', path: '/review' },
  { label: 'practice', path: '/practice' },
  { label: 'profile', path: '/profile' },
  { label: 'dictionary', path: '/dictionary' },
  { label: 'saved', path: '/saved' },
  { label: 'difficult', path: '/difficult' },
  { label: 'achievements', path: '/achievements' },
  { label: 'statistics', path: '/statistics' },
  { label: 'settings', path: '/settings' },
  { label: 'tts', path: '/settings/tts' },
  { label: 'offline', path: '/settings/offline' },
  { label: 'level', path: '/level/A1' },
  { label: 'unit', path: '/unit/u-a1-1' },
  { label: 'lesson', path: '/lesson/l-a1-01' },
  { label: 'word', path: '/word/en-a1-0001' },
  { label: 'session', path: '/session' },
  { label: 'results', path: '/results' },
  { label: 'library redirect', path: '/library' },
  { label: 'not found', path: '/this-route-does-not-exist' },
];

if (process.env.PLAYWRIGHT_LIBS_DIR) {
  process.env.LD_LIBRARY_PATH = `${process.env.PLAYWRIGHT_LIBS_DIR}:${process.env.LD_LIBRARY_PATH ?? ''}`;
}
process.env.PLAYWRIGHT_BROWSERS_PATH ??= '0';
mkdirSync(OUT, { recursive: true });
mkdirSync(SHOTS, { recursive: true });

function seededRoot(scale) {
  const now = Date.now();
  const root = JSON.parse(buildV4Root({ due: 4, overdue: 4, lastResult: reviewResult() }, now));
  root.learning.prefs.offlineCache = false;
  root.learning.session = buildReviewSession(root.learning, new Date(now));
  return JSON.stringify(root);
}

async function waitReady(page) {
  await page.waitForFunction(
    () =>
      Array.from(document.querySelectorAll('[data-testid="screen-body"]')).some(
        (element) => (element.textContent ?? '').trim().length > 0
      ),
    null,
    { timeout: 30_000 }
  );
  await page.waitForFunction(
    () =>
      !document.querySelector('#boot-splash') &&
      !document.querySelector('[aria-label="Loading Memora"]'),
    null,
    { timeout: 30_000 }
  );
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(300);
}

/** Runs in the page; must be self-contained. */
function scanLayout() {
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const doc = document.documentElement;
  const clean = (value) => String(value ?? '').replace(/\s+/g, ' ').trim();
  const name = (element) =>
    clean(
      element.getAttribute('aria-label') ||
        element.textContent ||
        element.getAttribute('placeholder') ||
        element.tagName
    ).slice(0, 80);
  const visible = (element) => {
    const style = getComputedStyle(element);
    const rect = element.getBoundingClientRect();
    if (style.display === 'none' || style.visibility === 'hidden' || style.opacity === '0') {
      return false;
    }
    if (rect.width < 2 || rect.height < 2) return false;
    return element.getClientRects().length > 0;
  };
  const hidden = (element) => Boolean(element.closest('[aria-hidden="true"], [inert]'));
  const horizontalScroller = (element) => {
    for (let parent = element.parentElement; parent && parent !== doc.body; parent = parent.parentElement) {
      const style = getComputedStyle(parent);
      if (/(auto|scroll)/.test(style.overflowX) && parent.scrollWidth > parent.clientWidth + 1) {
        return true;
      }
    }
    return false;
  };
  const leafText = (element) =>
    [...element.childNodes].some((node) => node.nodeType === 3 && (node.textContent ?? '').trim());

  const outside = [];
  const clipped = [];
  const fixedClip = [];
  const ellipsized = [];
  const undersized = [];
  const controls = [];

  for (const element of document.querySelectorAll('body *')) {
    if (!visible(element) || hidden(element)) continue;
    const style = getComputedStyle(element);
    const rect = element.getBoundingClientRect();
    const tag = element.tagName.toLowerCase();
    if (['script', 'style', 'link', 'meta', 'svg', 'path'].includes(tag)) continue;

    if ((rect.left < -1 || rect.right > vw + 1) && !horizontalScroller(element)) {
      outside.push({
        tag,
        name: name(element),
        left: Math.round(rect.left),
        right: Math.round(rect.right),
      });
    }

    if (leafText(element) && !['input', 'textarea', 'select'].includes(tag)) {
      const clipsX = style.overflowX === 'hidden' && element.scrollWidth > element.clientWidth + 2;
      const clipsY = style.overflowY === 'hidden' && element.scrollHeight > element.clientHeight + 2;
      if (clipsX || clipsY) {
        const record = {
          tag,
          name: name(element),
          axis: clipsX ? 'x' : 'y',
          client: clipsX
            ? `${element.clientWidth}x${element.clientHeight}`
            : `${element.clientHeight}`,
          scroll: clipsX
            ? `${element.scrollWidth}x${element.scrollHeight}`
            : `${element.scrollHeight}`,
        };
        if (clipsX && style.textOverflow === 'ellipsis') ellipsized.push(record);
        else clipped.push(record);
      }
    }

    const fixedHeight =
      style.height !== 'auto' &&
      Number.parseFloat(style.height) > 0 &&
      /(hidden|clip)/.test(style.overflowY);
    if (fixedHeight && element.scrollHeight > element.clientHeight + 2 && !leafText(element)) {
      const hasTextOrControls = Boolean(
        element.querySelector('button, a[href], input, [role="button"], [role="tab"], [role="switch"]') ||
          clean(element.textContent).length > 2
      );
      const hasScrollableDescendant = [...element.querySelectorAll('*')].some((child) => {
        const childStyle = getComputedStyle(child);
        return (
          /(auto|scroll)/.test(childStyle.overflowY) &&
          child.scrollHeight > child.clientHeight + 2
        );
      });
      if (hasTextOrControls && !hasScrollableDescendant) {
        fixedClip.push({
          tag,
          name: name(element),
          height: Math.round(rect.height),
          scrollHeight: element.scrollHeight,
        });
      }
    }

    if (
      element.matches(
        'a[href], button, input, select, textarea, [role="button"], [role="link"], [role="tab"], [role="switch"], [role="checkbox"], [role="radio"], [role="menuitem"]'
      )
    ) {
      const record = {
        element,
        tag,
        name: name(element),
        left: rect.left,
        right: rect.right,
        top: rect.top,
        bottom: rect.bottom,
      };
      controls.push(record);
      if (rect.width < 44 || rect.height < 44) {
        undersized.push({
          tag,
          name: name(element),
          width: Math.round(rect.width),
          height: Math.round(rect.height),
        });
      }
    }
  }

  const overlap = [];
  for (let first = 0; first < controls.length; first += 1) {
    for (let second = first + 1; second < controls.length; second += 1) {
      const a = controls[first];
      const b = controls[second];
      if (a.element?.contains?.(b.element) || b.element?.contains?.(a.element)) continue;
      if (
        a.element?.closest?.('nav, [role="navigation"], [role="tablist"]') ||
        b.element?.closest?.('nav, [role="navigation"], [role="tablist"]')
      ) {
        continue;
      }
      const width = Math.min(a.right, b.right) - Math.max(a.left, b.left);
      const height = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
      if (width > 4 && height > 4) {
        overlap.push({ a: a.name, b: b.name, width: Math.round(width), height: Math.round(height) });
      }
    }
  }

  const main = document.querySelector('[role="main"]') ?? document.body;
  const mainRails = [];
  for (const element of [main, ...main.querySelectorAll('*')]) {
    if (!visible(element) || hidden(element)) continue;
    const style = getComputedStyle(element);
    if (!/(auto|scroll)/.test(style.overflowX)) continue;
    if (element.scrollWidth <= element.clientWidth + 1) continue;
    const vertical = /(auto|scroll)/.test(style.overflowY) && element.scrollHeight > element.clientHeight + 1;
    if (vertical) {
      mainRails.push({
        tag: element.tagName.toLowerCase(),
        name: name(element),
        scroll: element.scrollWidth,
        client: element.clientWidth,
      });
    }
  }

  return {
    vw,
    vh,
    rootFontSize: Number.parseFloat(getComputedStyle(doc).fontSize),
    docOverflow: Math.max(0, doc.scrollWidth - doc.clientWidth),
    bodyOverflow: Math.max(0, document.body.scrollWidth - vw),
    outside: outside.slice(0, 15),
    outsideCount: outside.length,
    clipped: clipped.slice(0, 15),
    clippedCount: clipped.length,
    fixedClip: fixedClip.slice(0, 15),
    fixedClipCount: fixedClip.length,
    ellipsized: ellipsized.slice(0, 15),
    ellipsizedCount: ellipsized.length,
    undersized: undersized.slice(0, 20),
    undersizedCount: undersized.length,
    overlap: overlap.slice(0, 15),
    overlapCount: overlap.length,
    mainRails: mainRails.slice(0, 6),
    mainRailCount: mainRails.length,
  };
}

function failed(metrics) {
  return (
    metrics.rootFontSize < 15 ||
    metrics.docOverflow > 1 ||
    metrics.outsideCount > 0 ||
    metrics.clippedCount > 0 ||
    metrics.fixedClipCount > 0 ||
    metrics.undersizedCount > 0 ||
    metrics.overlapCount > 0 ||
    metrics.mainRailCount > 0
  );
}

async function measure(browser, width, scale, route) {
  const context = await browser.newContext({
    viewport: { width, height: HEIGHTS[width] },
    colorScheme: 'dark',
    reducedMotion: 'reduce',
    locale: 'en-US',
    timezoneId: 'UTC',
    serviceWorkers: 'allow',
  });
  const init = `localStorage.setItem(${JSON.stringify(V4_KEY)}, ${JSON.stringify(seededRoot(scale))});` +
    `(() => {
      const apply = () => {
        if (!document.documentElement) return false;
        document.documentElement.style.fontSize = ${JSON.stringify(`${scale * 100}%`)};
        return true;
      };
      if (apply()) return;
      const observer = new MutationObserver(() => {
        if (apply()) observer.disconnect();
      });
      observer.observe(document, { childList: true, subtree: true });
    })();`;
  await context.addInitScript({ content: init });
  const page = await context.newPage();
  const consoleErrors = [];
  page.on('console', (message) => {
    if (message.type() === 'error') consoleErrors.push(message.text());
  });
  try {
    const response = await page.goto(BASE + route.path, {
      waitUntil: 'domcontentloaded',
      timeout: 60_000,
    });
    await waitReady(page);
    const metrics = await page.evaluate(scanLayout);
    return {
      width,
      scale,
      route: route.label,
      path: route.path,
      status: response?.status() ?? 0,
      url: page.url().replace(BASE, ''),
      consoleErrors,
      ...metrics,
      expectedFontSize: 16 * scale,
      failed: failed(metrics) || Math.abs(metrics.rootFontSize - 16 * scale) > 1,
    };
  } finally {
    await context.close();
  }
}

async function main() {
  if (MODE !== 'measure') throw new Error(`unknown mode: ${MODE}`);
  const tasks = [];
  for (const width of WIDTHS) {
    for (const scale of SCALES) {
      for (const route of ROUTES) {
        if (ONLY && !ONLY.has(route.label)) continue;
        tasks.push({ width, scale, route });
      }
    }
  }

  const browser = await chromium.launch({ headless: true });
  const rows = [];
  let cursor = 0;
  const worker = async () => {
    while (cursor < tasks.length) {
      const task = tasks[cursor++];
      const { width, scale, route } = task;
      try {
        const row = await measure(browser, width, scale, route);
        rows.push(row);
        console.log(
          `${width} ${Math.round(scale * 100)}% ${route.path} ` +
            (row.failed
              ? `FAIL (${row.outsideCount} out, ${row.clippedCount} clip, ${row.fixedClipCount} fixed, ${row.undersizedCount} target, ${row.overlapCount} overlap)`
              : 'ok')
        );
      } catch (error) {
        const row = {
          width,
          scale,
          route: route.label,
          path: route.path,
          failed: true,
          error: error instanceof Error ? error.message : String(error),
        };
        rows.push(row);
        console.log(`${width} ${Math.round(scale * 100)}% ${route.path} ERROR ${row.error}`);
      }
    }
  };
  try {
    await Promise.all(Array.from({ length: Math.min(WORKERS, tasks.length) }, worker));
  } finally {
    await browser.close();
  }

  const order = new Map(ROUTES.map((route, index) => [route.label, index]));
  rows.sort(
    (a, b) =>
      WIDTHS.indexOf(a.width) - WIDTHS.indexOf(b.width) ||
      SCALES.indexOf(a.scale) - SCALES.indexOf(b.scale) ||
      (order.get(a.route) ?? 0) - (order.get(b.route) ?? 0)
  );
  const failures = rows.filter((row) => row.failed);
  const report = {
    base: BASE,
    generatedAt: new Date().toISOString(),
    widths: WIDTHS,
    scales: SCALES,
    routeCount: ROUTES.length,
    measurements: rows.length,
    failures: failures.length,
    byRoute: ROUTES.map((route) => ({
      route: route.label,
      path: route.path,
      failures: failures.filter((row) => row.route === route.label).length,
    })),
    rows,
  };
  writeFileSync(join(OUT, 'matrix.json'), `${JSON.stringify(report, null, 2)}\n`);
  writeFileSync(
    join(OUT, 'failures.json'),
    `${JSON.stringify(failures, null, 2)}\n`
  );
  console.log(`\n${rows.length} measurements, ${failures.length} failed. ${join(OUT, 'matrix.json')}`);
  if (failures.length > 0) process.exitCode = 1;
}

await main();
