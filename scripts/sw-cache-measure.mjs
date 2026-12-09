/**
 * Cache accounting for the shipped service worker.
 *
 *   node scripts/sw-cache-measure.mjs --base=http://127.0.0.1:3111 --label=before
 *
 * Installs the worker through the product path (Settings → Offline cache), then
 * visits the same routes and reports, per cache: entries and body bytes, plus
 * how many bytes are stored under more than one cache name. That last number is
 * the duplication the audit found.
 *
 * A temporary tool: it serves the export through scripts/serve-dist.mjs, which
 * the caller starts.
 */
import { chromium, webkit } from '@playwright/test';

const args = process.argv.slice(2);
const arg = (name, fallback) =>
  args.find((entry) => entry.startsWith(`--${name}=`))?.split('=').slice(1).join('=') ?? fallback;

const BASE = arg('base', 'http://127.0.0.1:3111');
const LABEL = arg('label', 'run');
const ENGINE = arg('engine', 'chromium');
const ROUTES = ['/home', '/review', '/practice', '/settings', '/profile', '/statistics'];

async function waitForLaunch(page) {
  await page.waitForFunction(
    () =>
      Array.from(document.querySelectorAll('[data-testid="screen-body"]')).some(
        (element) => (element.textContent ?? '').trim().length > 0
      ),
    null,
    { timeout: 30_000 }
  );
}

async function main() {
  const browser = await { chromium, webkit }[ENGINE].launch();
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const page = await context.newPage();

  await page.goto(`${BASE}/settings/offline`, { waitUntil: 'domcontentloaded' });
  await waitForLaunch(page);
  const toggle = page.getByRole('switch', { name: 'Offline cache' });
  await toggle.click();
  await page
    .getByText('Cached on this device', { exact: true })
    .waitFor({ timeout: 30_000 });
  await page.reload({ waitUntil: 'domcontentloaded' });
  await waitForLaunch(page);
  await page
    .getByText('Cached on this device', { exact: true })
    .waitFor({ timeout: 30_000 });

  for (const route of ROUTES) {
    await page.goto(`${BASE}${route}`, { waitUntil: 'domcontentloaded' });
    await waitForLaunch(page);
  }

  const report = await page.evaluate(async () => {
    const names = await caches.keys();
    const cachesReport = [];
    const seen = new Map();
    for (const name of names) {
      const cache = await caches.open(name);
      const keys = await cache.keys();
      let bytes = 0;
      for (const key of keys) {
        const hit = await cache.match(key);
        if (!hit) continue;
        const body = await hit.clone().arrayBuffer();
        bytes += body.byteLength;
        const entry = seen.get(key.url) ?? { copies: 0, bytes: 0 };
        entry.copies += 1;
        entry.bytes = body.byteLength;
        seen.set(key.url, entry);
      }
      cachesReport.push({ name, entries: keys.length, bytes });
    }
    let duplicated = 0;
    let duplicatedUrls = 0;
    for (const entry of seen.values()) {
      if (entry.copies < 2) continue;
      duplicated += entry.bytes * (entry.copies - 1);
      duplicatedUrls += 1;
    }
    return {
      caches: cachesReport,
      totalEntries: cachesReport.reduce((sum, entry) => sum + entry.entries, 0),
      totalBytes: cachesReport.reduce((sum, entry) => sum + entry.bytes, 0),
      duplicatedUrls,
      duplicatedBytes: duplicated,
    };
  });

  console.log(JSON.stringify({ label: LABEL, engine: ENGINE, routes: ROUTES, ...report }, null, 2));
  await browser.close();
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
