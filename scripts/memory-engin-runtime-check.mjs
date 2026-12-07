#!/usr/bin/env node
/**
 * Runtime check for the exported build: does the FSRS-7 path actually execute in
 * a browser?
 *
 * `npm run build:web` statically includes the diagnostics installer in the app
 * shell and leaves the scheduler itself in lazy chunks. This script serves
 * `dist/`, opens it in Chromium, waits for `window.__memoraEngine`, calls
 * `probe()` and checks the answer: engine 7.0.0, model FSRS-7, library
 * `ts-fsrs@6.0.1`, a real `stabilityFast`, four previews and a fractional-day
 * step. It also records which chunks the browser fetched, so the FSRS-7 model
 * chunk running (not just being present on disk) is evidence, not an assumption.
 *
 * It is not part of `npm test` or the boot suite: those totals are compared
 * across phases. Run it after a build, locally or in a release check.
 */

process.env.PLAYWRIGHT_BROWSERS_PATH ??= '0';

import { spawn } from 'node:child_process';
import { setTimeout as sleep } from 'node:timers/promises';

const PORT = Number(process.env.MEMORA_PROBE_PORT ?? 3121);
const BASE = `http://127.0.0.1:${PORT}`;
const STARTUP_TIMEOUT_MS = 40_000;

function fail(message, extra) {
  console.error(`memory engine runtime check: ${message}`);
  if (extra !== undefined) console.error(JSON.stringify(extra, null, 2));
  process.exitCode = 1;
}

const server = spawn(process.execPath, ['scripts/serve-dist.mjs', `--port=${PORT}`], {
  stdio: ['ignore', 'pipe', 'pipe'],
});
let serverLog = '';
server.stdout.on('data', (chunk) => {
  serverLog += String(chunk);
});
server.stderr.on('data', (chunk) => {
  serverLog += String(chunk);
});

async function waitForServer() {
  const deadline = Date.now() + STARTUP_TIMEOUT_MS;
  while (Date.now() < deadline) {
    try {
      const response = await fetch(`${BASE}/home`);
      if (response.ok) return;
    } catch {
      // not listening yet
    }
    await sleep(300);
  }
  throw new Error(`dist server did not answer on ${BASE}\n${serverLog}`);
}

let browser;
try {
  await waitForServer();
  const { chromium } = await import('@playwright/test');
  browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  const pageErrors = [];
  page.on('pageerror', (error) => pageErrors.push(String(error)));
  const scripts = new Map();
  page.on('response', (response) => {
    const url = response.url();
    if (!url.includes('/_expo/static/js/web/')) return;
    scripts.set(url.split('/').pop(), response.status());
  });

  await page.goto(`${BASE}/home`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => Boolean(window.__memoraEngine), undefined, { timeout: STARTUP_TIMEOUT_MS });

  const installed = await page.evaluate(() => {
    const diag = window.__memoraEngine;
    return { engine: diag.engine, model: diag.model, library: diag.library, status: diag.status() };
  });

  const probe = await page.evaluate(async () => window.__memoraEngine.probe());

  if (!probe.ok) {
    fail('probe returned a failure', probe.error);
  } else {
    const problems = [];
    if (probe.engine !== '7.0.0') problems.push(`engine ${probe.engine}`);
    if (probe.model !== 'FSRS-7') problems.push(`model ${probe.model}`);
    if (probe.library !== 'ts-fsrs@6.0.1') problems.push(`library ${probe.library}`);
    if (!(probe.rated.stabilityFast > 0)) problems.push(`stabilityFast ${probe.rated.stabilityFast}`);
    if (!(probe.rated.difficulty >= 1 && probe.rated.difficulty <= 10)) problems.push(`difficulty ${probe.rated.difficulty}`);
    if (!probe.rated.dueAt || Number.isNaN(new Date(probe.rated.dueAt).getTime())) problems.push('dueAt not a timestamp');
    if (probe.preview.length !== 4) problems.push(`preview ${probe.preview.length} items`);
    if (probe.fractionalDays !== true) problems.push('fractionalDays is not true');
    if (probe.validated !== probe.rated.state) problems.push(`validated ${probe.validated} vs state ${probe.rated.state}`);
    if (pageErrors.length > 0) problems.push(`page errors: ${pageErrors.join(' | ')}`);

    const modelChunk = [...scripts.keys()].find((name) => name.startsWith('fsrs-7-'));
    if (!modelChunk) problems.push('the fsrs-7 chunk was never requested');
    else if (scripts.get(modelChunk) !== 200) problems.push(`${modelChunk} answered ${scripts.get(modelChunk)}`);

    const report = {
      ok: problems.length === 0,
      installed,
      probe: {
        engine: probe.engine,
        model: probe.model,
        library: probe.library,
        policyId: probe.policyId,
        weights: probe.weights,
        fractionalDays: probe.fractionalDays,
        rated: probe.rated,
        previewCount: probe.preview.length,
        retrievability: probe.retrievability,
        validated: probe.validated,
        probeMs: probe.probeMs,
      },
      initialScripts: [...scripts.entries()].filter(([name]) => !name.startsWith('fsrs-') && !name.startsWith('bootstrap-')),
      lazyChunks: [...scripts.keys()].filter((name) => name.startsWith('fsrs-') || name.startsWith('bootstrap-')),
      problems,
    };
    if (problems.length > 0) fail('the exported build did not prove FSRS-7', report);
    else {
      console.log(JSON.stringify(report, null, 2));
      console.log('memory engine runtime check: FSRS-7 executed in the exported build');
    }
  }
} catch (error) {
  fail(String(error));
} finally {
  if (browser) await browser.close().catch(() => {});
  server.kill();
}
