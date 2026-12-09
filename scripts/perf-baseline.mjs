/**
 * Phase 10 measurement — the same protocol as the Phase 0 baseline (§6 of
 * `docs/ace/00-audit.md`), so the two tables can be read side by side.
 *
 *   node --import ./scripts/ts-resolve.mjs scripts/perf-baseline.mjs
 *
 * It builds nothing: run `npm run build:web` first and give it the `dist` that
 * build produced. It starts `scripts/serve-dist.mjs` itself, seeds the full
 * 6,080-word library through the product's own `seedV4`, and reports:
 *
 *   - cold first visit: requests, decoded bytes, app ready;
 *   - warm start: requests, worker-served, network requests, bytes, app ready;
 *   - storage after the warm start: localStorage, IndexedDB stores, Cache
 *     Storage per cache, `estimate()`, `persisted()`;
 *   - the entry chunk's gzip size, read from `dist`;
 *   - the number of vocabulary ids and the bytes of `data/englishVocab` inside
 *     the shipped JS.
 *
 * Chromium and WebKit. No Firefox. Desktop WebKit is the closest stand-in for
 * iOS Safari that this machine has, and the output says so.
 */

import { readFileSync, readdirSync, statSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { chromium, webkit } from '@playwright/test';

import { startDistServer, stopDistServer } from '../tests/boot/distServer.ts';
import { seedV4, waitForLaunch } from '../tests/e2e/v4.ts';

const PORT = Number(process.env.PERF_PORT ?? '3141');
const VIEWPORT = { width: 393, height: 852 };
const DPR = 3;

function bundleFacts() {
  const dir = join(process.cwd(), 'dist/_expo/static/js/web');
  let js = 0;
  let jsGzip = 0;
  let ids = 0;
  const chunks = [];
  for (const name of readdirSync(dir)) {
    if (!name.endsWith('.js')) continue;
    const path = join(dir, name);
    const text = readFileSync(path, 'utf8');
    const raw = statSync(path).size;
    // gzip -9 of the file, in-process (zlib), so the number is reproducible.
    const gz = gzipSync(readFileSync(path), { level: 9 }).length;
    js += raw;
    jsGzip += gz;
    ids += (text.match(/en-(a1|a2|b1|b2|c1)-\d{4}/g) ?? []).length;
    chunks.push({ name, raw, gzip: gz, ids: (text.match(/en-(a1|a2|b1|b2|c1)-\d{4}/g) ?? []).length });
  }
  chunks.sort((a, b) => b.raw - a.raw);
  return { js, jsGzip, ids, chunks };
}

async function collect(page) {
  const responses = [];
  const listener = (response) => {
    responses.push(response);
  };
  page.on('response', listener);
  return {
    responses,
    stop() {
      page.off('response', listener);
    },
  };
}

async function sizes(responses) {
  let bytes = 0;
  let worker = 0;
  for (const response of responses) {
    try {
      const body = await response.body();
      bytes += body.length;
    } catch {
      // A response with no body (a redirect) is not a byte.
    }
    if (response.fromServiceWorker()) worker += 1;
  }
  return { requests: responses.length, bytes, worker };
}

async function storage(page) {
  return page.evaluate(async () => {
    let local = 0;
    for (let i = 0; i < localStorage.length; i += 1) {
      const key = localStorage.key(i) ?? '';
      local += key.length + (localStorage.getItem(key)?.length ?? 0);
    }
    const databases = [];
    for (const info of await indexedDB.databases()) {
      if (!info.name) continue;
      const db = await new Promise((resolve, reject) => {
        const open = indexedDB.open(info.name);
        open.onsuccess = () => resolve(open.result);
        open.onerror = () => reject(open.error);
      });
      const stores = [];
      for (const name of db.objectStoreNames) {
        const count = await new Promise((resolve) => {
          const request = db.transaction(name, 'readonly').objectStore(name).count();
          request.onsuccess = () => resolve(request.result);
        });
        stores.push({ name, count });
      }
      db.close();
      databases.push({ name: info.name, stores });
    }
    const caches = [];
    for (const name of await window.caches.keys()) {
      const cache = await window.caches.open(name);
      const keys = await cache.keys();
      let bytes = 0;
      for (const request of keys) {
        const response = await cache.match(request);
        if (!response) continue;
        bytes += (await response.clone().arrayBuffer()).byteLength;
      }
      caches.push({ name, entries: keys.length, bytes });
    }
    const estimate = (await navigator.storage?.estimate?.()) ?? null;
    const persisted = (await navigator.storage?.persisted?.()) ?? null;
    return { local, databases, caches, estimate, persisted };
  });
}

async function run(engine, name) {
  const base = await startDistServer(PORT);
  const browser = await engine.launch();
  const context = await browser.newContext({
    viewport: VIEWPORT,
    deviceScaleFactor: DPR,
    colorScheme: 'dark',
  });
  const page = await context.newPage();
  await seedV4(page, { introduced: 6080, reviews: 400, todayReviews: 20 });
  const ready = async () => {
    await page.waitForFunction(() => document.documentElement.dataset.memoraReady === 'true', null, {
      timeout: 30_000,
    });
    return page.evaluate(() => performance.now());
  };

  const cold = await collect(page);
  const started = Date.now();
  await page.goto(`${base}/`, { waitUntil: 'commit' });
  const coldReady = await ready();
  const coldWall = Date.now() - started;
  await page.waitForTimeout(1_500);
  cold.stop();
  const coldSizes = await sizes(cold.responses);

  // Cache on, the same switch a learner uses, so the warm start has its worker.
  await page.goto(`${base}/settings/offline`, { waitUntil: 'domcontentloaded' });
  await waitForLaunch(page);
  const toggle = page.getByRole('switch', { name: 'Offline cache' });
  if (!(await toggle.isChecked())) await toggle.click();
  await page.getByText('Cached on this device', { exact: true }).waitFor({ timeout: 30_000 });
  await page.reload({ waitUntil: 'domcontentloaded' });
  await waitForLaunch(page);

  const warm = await collect(page);
  const warmStarted = Date.now();
  await page.goto(`${base}/review`, { waitUntil: 'commit' });
  const warmReady = await ready();
  const warmWall = Date.now() - warmStarted;
  await page.waitForTimeout(1_500);
  warm.stop();
  const warmSizes = await sizes(warm.responses);
  const after = await storage(page);

  await browser.close();
  stopDistServer();
  return {
    engine: name,
    cold: { ...coldSizes, appReady: Math.round(coldReady), wall: coldWall },
    warm: { ...warmSizes, appReady: Math.round(warmReady), wall: warmWall },
    storage: after,
  };
}

/**
 * The live site's cold transfer bytes.
 *
 * `curl` without `--compressed` reports `size_download` as what went over the
 * wire, which is the only way to compare with the Phase 0 number: a browser
 * `fetch` decodes the body before it is measured.
 */
async function live() {
  const url = 'https://memora-hazel-nine.vercel.app/';
  // A decoded document for the asset list, and curl for the transfer sizes.
  const html = await (await fetch(url)).text();
  const docBytes = Number(execFileSync('curl', ['-s', '-o', '/dev/null', '-w', '%{size_download}', url], { encoding: 'utf8' }));
  const base = new URL(url);
  const assets = [...html.matchAll(/(?:src|href)="([^"]+\.(?:js|css|ttf|woff2?|png|ico))"/g)].map(
    (match) => new URL(match[1], base).href
  );
  let total = docBytes;
  const rows = [{ asset: '/', bytes: docBytes }];
  for (const asset of new Set(assets)) {
    const bytes = Number(
      execFileSync('curl', ['-s', '-H', 'Accept-Encoding: gzip', '-o', '/dev/null', '-w', '%{size_download}', asset], {
        encoding: 'utf8',
      })
    );
    total += bytes;
    rows.push({ asset: asset.slice(base.origin.length), bytes });
  }
  return { total, rows };
}

const facts = bundleFacts();
console.log('BUNDLE', JSON.stringify({ js: facts.js, jsGzip: facts.jsGzip, vocabularyIds: facts.ids }));
console.log('CHUNKS', JSON.stringify(facts.chunks.slice(0, 6)));
for (const [engine, name] of [
  [chromium, 'chromium'],
  [webkit, 'webkit'],
]) {
  const result = await run(engine, name);
  console.log('RUN', JSON.stringify(result));
}
try {
  console.log('LIVE', JSON.stringify(await live()));
} catch (error) {
  console.log('LIVE failed', error instanceof Error ? error.message : error);
}
