/**
 * Phase 6 — the service worker's three jobs, through the product path.
 *
 * This spec needs the **built export**: a service worker, an offline reload and
 * a second deploy only exist in a stamped build. It starts its own `dist`
 * servers and skips when no export is present, the same guard the boot suite
 * and the Phase 5 prefetch spec use.
 *
 * What it proves, in Chromium and in WebKit:
 *
 *   1. **Two deploys.** Build A installs, then build B serves on the same
 *      origin. The app ends up on B's shell and B's content generation, and no
 *      content cache holds bodies from both.
 *   2. **Offline deep links.** `/session` and `/settings` reload with the
 *      network off on the installed build.
 *   3. **A cold start with no network** teaches A1 from the precached pack while
 *      the bundle carries no card text at all, and the learning state is
 *      byte-identical across the reload.
 *   4. **A missing content file** answers a failure and is never cached.
 */

import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cpSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test, type Page } from '@playwright/test';

import { BUILD_HINT, DIST_EXISTS } from '../boot/distServer';
import type { EngineRecord } from '../../services/memory/model/types';
import { STORE_KEY_PREFIX } from '../../services/storage/storeKeys';
import { readRoot, seedV4, waitForLaunch } from './v4';

const ROOT = process.cwd();
const MANIFEST_PATH = '/content/v2/manifest.json';
const MANIFEST_CACHE = 'memora-v4-manifest';
const CONTENT_PREFIX = 'memora-v4-content-';
const OWNER_MARKER = '/__memora-cache-owner__';

test.skip(!DIST_EXISTS, BUILD_HINT);
test.use({ viewport: { width: 390, height: 844 }, colorScheme: 'dark' });

type Resource = { path: string; from: number; to: number; cards: number; bytes: number; sha256: string };
type Level = { code: string; cards: number; resources: Resource[]; pack: Resource };
type Manifest = { schema: number; cardSize: number; pack: string; levels: Level[] };
type Running = { base: string; stop: () => void };

function readJson<T>(path: string): T {
  return JSON.parse(readFileSync(path, 'utf8')) as T;
}

function readManifest(root: string): Manifest {
  return readJson<Manifest>(join(root, 'content/v2/manifest.json'));
}

function entriesOf(manifest: Manifest): Resource[] {
  const all: Resource[] = [];
  for (const level of manifest.levels) all.push(...level.resources, level.pack);
  return all;
}

async function serve(port: number, root: string): Promise<Running> {
  const server = spawn(
    process.execPath,
    ['scripts/serve-dist.mjs', `--port=${port}`, `--root=${root}`],
    { stdio: 'ignore' }
  );
  const base = `http://127.0.0.1:${port}`;
  const stopNow = () => server.kill();
  for (let attempt = 0; attempt < 120; attempt += 1) {
    try {
      const response = await fetch(`${base}/home`);
      if (response.ok) return { base, stop: stopNow };
    } catch {
      // not listening yet
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  stopNow();
  throw new Error(`${root} did not start on ${base}`);
}

/** The SAME origin, now serving a different build. */
async function swap(running: Running, port: number, root: string): Promise<Running> {
  running.stop();
  await new Promise((resolve) => setTimeout(resolve, 300));
  return serve(port, root);
}

async function cacheShell(page: Page, base: string): Promise<void> {
  await page.goto(`${base}/settings/offline`, { waitUntil: 'domcontentloaded' });
  await waitForLaunch(page);
  const toggle = page.getByRole('switch', { name: 'Offline cache' });
  await expect(toggle).toBeEnabled();
  if (!(await toggle.isChecked())) await toggle.click();
  await expect(page.getByText('Cached on this device', { exact: true })).toBeVisible({
    timeout: 30_000,
  });
  await page.reload({ waitUntil: 'domcontentloaded' });
  await waitForLaunch(page);
}

type WorkerStatus = {
  version: string;
  shellCache: string;
  runtimeCache: string;
  contentCache: string;
  contentEntries: number;
  generation: string;
  ready: boolean;
};

async function workerStatus(page: Page): Promise<WorkerStatus | null> {
  return page.evaluate(async () => {
    const registration = await navigator.serviceWorker.ready;
    const worker = registration.active;
    if (!worker) return null;
    return (await new Promise<unknown>((resolve) => {
      const channel = new MessageChannel();
      channel.port1.onmessage = (event) => resolve(event.data);
      worker.postMessage({ type: 'MEMORA_STATUS' }, [channel.port2]);
      window.setTimeout(() => resolve(null), 5_000);
    })) as never;
  });
}

type CacheReport = {
  pack: string;
  names: string[];
  eras: { name: string; era: string[] }[];
  mismatches: string[];
};

/**
 * Read every content cache back and place each body in a generation. "A" and
 * "B" are the two manifests' own path+hash lists: an unknown body is a
 * mismatch, and a cache holding both eras is a mixed state.
 */
async function readContentCaches(page: Page, eraA: Resource[], eraB: Resource[]): Promise<CacheReport> {
  return page.evaluate(
    async ({ eraA, eraB, prefix, manifestCacheName, manifestPath, marker }) => {
      const hex = (buffer: ArrayBuffer) =>
        [...new Uint8Array(buffer)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
      const names = (await caches.keys()).filter((name) => name.startsWith(prefix));
      const held = await (await caches.open(manifestCacheName)).match(manifestPath);
      const pack = held ? (JSON.parse(await held.text()) as { pack: string }).pack : '';
      const eras: { name: string; era: string[] }[] = [];
      const mismatches: string[] = [];
      for (const name of names) {
        const cache = await caches.open(name);
        const seen = new Set<string>();
        for (const key of await cache.keys()) {
          const path = new URL(key.url).pathname;
          if (path === marker) continue;
          const body = await (await cache.match(key))!.arrayBuffer();
          const sha = hex(await crypto.subtle.digest('SHA-256', body));
          if (eraA.some((entry) => entry.path === path && entry.sha256 === sha)) seen.add('A');
          else if (eraB.some((entry) => entry.path === path && entry.sha256 === sha)) seen.add('B');
          else mismatches.push(`${name}:${path}`);
        }
        eras.push({ name, era: [...seen].sort() });
      }
      return { pack, names, eras, mismatches };
    },
    {
      eraA,
      eraB,
      prefix: CONTENT_PREFIX,
      manifestCacheName: MANIFEST_CACHE,
      manifestPath: MANIFEST_PATH,
      marker: OWNER_MARKER,
    }
  );
}

/** Build B: a changed document, a changed A1 card in the resource and the pack. */
function buildSecondDeploy(root: string): { manifest: Manifest; marker: string; version: string } {
  const index = join(root, 'index.html');
  writeFileSync(
    index,
    readFileSync(index, 'utf8').replace('</head>', '<meta name="memora-deploy" content="second" /></head>')
  );

  const manifest = readManifest(root);
  const level = manifest.levels[0];
  const marker = ` · deploy-b-${Date.now().toString(36)}`;

  const rewrite = (resource: Resource): Resource => {
    const file = join(root, resource.path);
    const body = readJson<{ cards: { fa: string }[] }>(file);
    body.cards[0].fa = `${body.cards[0].fa}${marker}`;
    const text = JSON.stringify(body);
    const sha256 = createHash('sha256').update(text).digest('hex');
    const name = resource.path.slice(resource.path.lastIndexOf('/') + 1);
    const nextPath = resource.path.replace(
      name,
      name.replace(/[0-9a-f]{8,}\.json$/, `${sha256.slice(0, 16)}.json`)
    );
    writeFileSync(join(root, nextPath), text);
    rmSync(file);
    return { ...resource, path: nextPath, sha256, bytes: Buffer.byteLength(text) };
  };

  Object.assign(level.resources[0], rewrite(level.resources[0]));
  Object.assign(level.pack, rewrite(level.pack));
  manifest.pack = createHash('sha256').update(JSON.stringify({ ...manifest, pack: '' })).digest('hex');
  writeFileSync(join(root, 'content/v2/manifest.json'), JSON.stringify(manifest));

  const code = [
    `import { stampServiceWorker } from ${JSON.stringify(join(ROOT, 'scripts/service-worker-build.mjs'))};`,
    `stampServiceWorker({ distDirectory: ${JSON.stringify(root)}, templatePath: ${JSON.stringify(join(ROOT, 'public/sw.js'))} });`,
  ].join('\n');
  const stamped = spawnSync(process.execPath, ['--input-type=module', '-e', code], { encoding: 'utf8' });
  if (stamped.status !== 0) throw new Error(`stamping build B failed: ${stamped.stderr}`);
  return { manifest, marker, version: readJson<{ version: string }>(join(root, 'sw-meta.json')).version };
}

test('a second deploy moves the shell and the content together, with no mixed cache', async ({
  page,
}) => {
  const port = Number(process.env.SW_DEPLOY_PORT ?? '3131');
  const work = join(tmpdir(), `memora-deploy-${process.pid}-${Date.now()}`);
  const buildA = join(work, 'a');
  const buildB = join(work, 'b');
  cpSync(join(ROOT, 'dist'), buildA, { recursive: true });
  cpSync(join(ROOT, 'dist'), buildB, { recursive: true });
  const second = buildSecondDeploy(buildB);
  const manifestA = readManifest(buildA);
  const manifestB = second.manifest;
  const versionA = readJson<{ version: string }>(join(buildA, 'sw-meta.json')).version;
  let running = await serve(port, buildA);

  try {
    await cacheShell(page, running.base);
    const onA = await workerStatus(page);
    expect(onA?.version, 'the installed build is A').toBe(versionA);
    expect(onA?.ready).toBe(true);

    const cold = await readContentCaches(page, entriesOf(manifestA), entriesOf(manifestB));
    expect(cold.pack, 'the stored manifest is A').toBe(manifestA.pack);
    expect(cold.names).toContain(`${CONTENT_PREFIX}${manifestA.pack.slice(0, 12)}`);

    running = await swap(running, port, buildB);

    let current = await workerStatus(page);
    for (let attempt = 0; attempt < 8 && current?.version !== second.version; attempt += 1) {
      await page.reload({ waitUntil: 'domcontentloaded' });
      await waitForLaunch(page);
      await page.waitForTimeout(1_500);
      current = await workerStatus(page);
    }
    expect(current?.version, 'the app runs build B').toBe(second.version);
    expect(current?.shellCache).toBe(`memora-v4-shell-${second.version}`);
    expect(current?.generation, 'the worker reads B content').toBe(manifestB.pack);
    expect(current?.contentCache).toBe(`${CONTENT_PREFIX}${manifestB.pack.slice(0, 12)}`);

    const after = await readContentCaches(page, entriesOf(manifestA), entriesOf(manifestB));
    expect(after.pack, 'the served manifest is B').toBe(manifestB.pack);
    expect(after.mismatches, 'every stored body is a body one manifest names').toEqual([]);
    for (const cache of after.eras) {
      expect(cache.era.length, `${cache.name} holds one generation only`).toBe(1);
    }
    expect(after.names).toContain(`${CONTENT_PREFIX}${manifestB.pack.slice(0, 12)}`);

    // What the app itself reads after the deploy is B's card, byte for byte.
    const served = await page.evaluate(async (path) => {
      const response = await fetch(path);
      return { status: response.status, body: await response.text() };
    }, manifestB.levels[0].resources[0].path);
    expect(served.status).toBe(200);
    expect(served.body).toContain(second.marker);
  } finally {
    running.stop();
    rmSync(work, { recursive: true, force: true });
  }
});

test('offline deep links reload on the installed build', async ({ page, context }) => {
  const running = await serve(Number(process.env.SW_DEEPLINK_PORT ?? '3132'), join(ROOT, 'dist'));
  try {
    await seedV4(page, { introduced: 40, due: 2, overdue: 2 });
    await cacheShell(page, running.base);
    // A real session, so /session is a session and not a redirect to Home.
    await page.goto(`${running.base}/review`, { waitUntil: 'domcontentloaded' });
    await waitForLaunch(page);
    await page.getByRole('button', { name: /^Review 2 words$/ }).click();
    await expect(page).toHaveURL(/\/session$/);
    await page.goto(`${running.base}/settings`, { waitUntil: 'domcontentloaded' });
    await waitForLaunch(page);

    await context.setOffline(true);
    try {
      for (const path of ['/session', '/settings']) {
        const response = await page.goto(`${running.base}${path}`, { waitUntil: 'domcontentloaded' });
        expect(response?.status(), `${path} opens offline`).toBe(200);
        await waitForLaunch(page);
        expect(page.url()).toContain(path);
        await expect(
          page.getByText('This page isn’t available offline.', { exact: true })
        ).toHaveCount(0);
      }
    } finally {
      await context.setOffline(false);
    }
  } finally {
    running.stop();
  }
});

test('a cold offline start teaches A1 from the precached pack and keeps the records', async ({
  page,
  context,
}) => {
  const running = await serve(Number(process.env.SW_COLD_PORT ?? '3133'), join(ROOT, 'dist'));
  const manifest = readManifest('dist');
  const a1 = manifest.levels.find((level) => level.code === 'a1') ?? manifest.levels[0];
  const pack = readJson<{ cards: { id: string; en: string; fa: string }[] }>(
    join('dist', a1.pack.path)
  );

  // The bundle carries no card text: the pack on the device is the only source.
  const bundleDir = join('dist', '_expo/static/js/web');
  for (const file of readdirSync(bundleDir).filter((name) => name.endsWith('.js'))) {
    const source = readFileSync(join(bundleDir, file), 'utf8');
    expect(source.includes(pack.cards[0].fa), `${file} carries no card text`).toBe(false);
  }

  try {
    await seedV4(page, { introduced: 40, due: 2, overdue: 2 });
    await cacheShell(page, running.base);

    await page.goto(`${running.base}/review`, { waitUntil: 'domcontentloaded' });
    await waitForLaunch(page);
    await page.getByRole('button', { name: /^Review 2 words$/ }).click();
    await expect(page).toHaveURL(/\/session$/);
    type Root = { learning: { memory: Record<string, EngineRecord> } };
    const before = await readRoot<Root>(page);

    await context.setOffline(true);
    try {
      // A worker-served body never writes to the app's storage: the stored
      // string is byte-identical before and after a content read with no network.
      const rootKey = `${STORE_KEY_PREFIX}:root`;
      const snapshot = await page.evaluate((key) => localStorage.getItem(key), rootKey);
      const served = await page.evaluate(async (path) => {
        const response = await fetch(path);
        return { status: response.status, bytes: (await response.text()).length };
      }, a1.pack.path);
      expect(served.status, 'the precached pack answers with no network').toBe(200);
      expect(served.bytes).toBeGreaterThan(0);
      expect(
        await page.evaluate((key) => localStorage.getItem(key), rootKey),
        'a content read leaves the learning state byte-identical'
      ).toBe(snapshot);

      await page.reload({ waitUntil: 'domcontentloaded' });
      await waitForLaunch(page);
      const after = await readRoot<Root>(page);
      const schedule = (root: Root) =>
        Object.fromEntries(
          Object.entries(root.learning.memory).map(([id, record]) => [
            id,
            {
              dueAt: record.dueAt,
              stability: record.stability ?? null,
              difficulty: record.difficulty ?? null,
              state: record.state ?? null,
              reps: record.reps,
              lapses: record.lapses,
              scheduledDays: record.scheduledDays ?? null,
            },
          ])
        );
      expect(schedule(after), 'no scheduling field changed across the offline start').toEqual(
        schedule(before)
      );

      // The step card comes from the precached pack: its text is on screen and
      // it is the card the session asked for.
      const active = await readRoot<{ learning: { session: { steps: { wordId: string }[] } | null } }>(
        page
      );
      const wordId = active.learning.session?.steps[0]?.wordId;
      expect(wordId, 'the session resumed offline').toBeTruthy();
      const card = pack.cards.find((entry) => entry.id === wordId);
      expect(card, `the step card is in the A1 pack: ${wordId}`).toBeTruthy();
      expect(card?.fa.length).toBeGreaterThan(0);
      await expect(page.getByRole('heading', { name: card!.en, exact: true })).toBeVisible();
    } finally {
      await context.setOffline(false);
    }
  } finally {
    running.stop();
  }
});

test('a missing content file is a failure and is never cached as a hit', async ({ page }) => {
  const running = await serve(Number(process.env.SW_404_PORT ?? '3134'), join(ROOT, 'dist'));
  const manifest = readManifest('dist');
  const packPath = (manifest.levels.find((level) => level.code === 'a1') ?? manifest.levels[0]).pack
    .path;
  try {
    await cacheShell(page, running.base);

    const result = await page.evaluate(
      async ({ missing, real }) => {
        const absent = await fetch(missing);
        const absentBody = await absent.text();
        const absentStored = Boolean(await caches.match(new URL(missing, location.origin).href));
        const present = await fetch(real);
        return {
          absentStatus: absent.status,
          absentCacheControl: absent.headers.get('cache-control'),
          absentStored,
          absentLooksLikeShell: absentBody.includes('<!doctype html'),
          presentStatus: present.status,
          presentStored: Boolean(await caches.match(new URL(real, location.origin).href)),
        };
      },
      {
        missing: `/content/v2/a1/0001-0024-${'0'.repeat(16)}.json`,
        real: packPath,
      }
    );

    expect(result.absentStatus, 'a missing file answers a failure').toBe(404);
    expect(result.absentLooksLikeShell, 'a missing file is not the app shell').toBe(false);
    expect(result.absentCacheControl).toBe('no-store');
    expect(result.absentStored, 'nothing is stored for the missing file').toBe(false);
    expect(result.presentStatus, 'the real file still serves').toBe(200);
    expect(result.presentStored, 'the real file is kept').toBe(true);
  } finally {
    running.stop();
  }
});
