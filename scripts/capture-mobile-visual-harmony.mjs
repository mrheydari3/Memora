/**
 * Mobile Visual Harmony capture — 4.4.2 before/after evidence.
 *
 *   node --import ./scripts/ts-resolve.mjs scripts/capture-mobile-visual-harmony.mjs before
 *
 * It builds nothing and changes nothing on the device: every shot comes from an
 * isolated browser context whose storage is a deterministic fixture, so no real
 * learning record is read or written. Chromium and WebKit only — the two engines
 * this project ships to.
 *
 * `BASE_URL` points at the deployed app (the audit baseline) or at the local
 * production export (`http://127.0.0.1:8080`, the after pass).
 *
 * Output: artifacts/mobile-visual-harmony/<label>/<engine>/<viewport>/<route>.png
 */

import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { chromium, webkit } from '@playwright/test';

import { buildV4Root } from '../tests/e2e/v4.ts';
import { LEVELS } from '../services/engines/curriculum.ts';

const label = process.argv[2] ?? 'before';
const BASE_URL = process.env.BASE_URL ?? 'https://memora-hazel-nine.vercel.app';
const outRoot = process.env.OUT_DIR ?? join('artifacts', 'mobile-visual-harmony', label);
const ONLY = process.env.ONLY ? process.env.ONLY.split(',') : null;
const ENGINE_ONLY = process.env.ENGINE ? process.env.ENGINE.split(',') : null;
const VIEW_ONLY = process.env.VIEW ? process.env.VIEW.split(',').map(Number) : null;

const ENGINES = { chromium, webkit };

const VIEWPORTS = [
  { width: 320, height: 568 },
  // 360×640 is the common Android width and the breakpoint the brief names.
  { width: 360, height: 640 },
  { width: 375, height: 667 },
  { width: 390, height: 844 },
  { width: 393, height: 852 },
  { width: 430, height: 932 },
];

const a1 = LEVELS[0];
const firstUnit = a1.units[0];
const firstLesson = firstUnit.lessons[0];

/**
 * One route, one storage fixture, one optional interaction. `seed` is a named
 * state so before and after are measured on the same device:
 *
 *   full    — 40 words introduced, 4 due, a week of reviews, bookmarks
 *   fresh   — nothing introduced (empty states and the first-run Today)
 *   result  — a finished review, so /results has a report to draw
 *   long    — the long-Persian-discractor session (the documented defect)
 */
const ROUTES = [
  { name: 'launch', path: '/', seed: 'full', settle: 2500 },
  { name: 'today', path: '/home', seed: 'full' },
  { name: 'today-fresh', path: '/home', seed: 'fresh' },
  { name: 'learn', path: '/learn', seed: 'full' },
  { name: 'practice', path: '/practice', seed: 'full' },
  { name: 'you', path: '/profile', seed: 'full' },
  { name: 'review', path: '/review', seed: 'full' },
  { name: 'dictionary', path: '/dictionary', seed: 'full' },
  {
    name: 'dictionary-search',
    path: '/dictionary',
    seed: 'full',
    after: async (page) => {
      const field = page.getByPlaceholder('Search English or Persian');
      await field.fill('hel');
      await page.waitForTimeout(500);
    },
  },
  { name: 'library', path: '/library', seed: 'full' },
  { name: 'level', path: `/level/${a1.code}`, seed: 'full' },
  { name: 'unit', path: `/unit/${firstUnit.id}`, seed: 'full' },
  { name: 'lesson', path: `/lesson/${firstLesson.id}`, seed: 'full' },
  { name: 'word', path: `/word/${a1.words[0].id}`, seed: 'full' },
  { name: 'results', path: '/results', seed: 'result' },
  { name: 'statistics', path: '/statistics', seed: 'full' },
  { name: 'achievements', path: '/achievements', seed: 'full' },
  { name: 'saved', path: '/saved', seed: 'full' },
  { name: 'saved-empty', path: '/saved', seed: 'fresh' },
  { name: 'difficult', path: '/difficult', seed: 'full' },
  { name: 'settings', path: '/settings', seed: 'full' },
  { name: 'settings-offline', path: '/settings/offline', seed: 'full' },
  { name: 'settings-tts', path: '/settings/tts', seed: 'full' },
  { name: 'not-found', path: '/no-such-route', seed: 'full' },
  { name: 'session-intro', path: '/session', seed: 'intro' },
  { name: 'session-choice', path: '/session', seed: 'long' },
  {
    name: 'session-choice-answered',
    path: '/session',
    seed: 'long',
    after: async (page) => {
      await page.getByTestId('answer-tile-1').click();
      await page.waitForTimeout(400);
    },
  },
  { name: 'session-reveal', path: '/session', seed: 'rate', after: async (page) => {
    await page.getByRole('button', { name: 'Show answer' }).click();
    await page.waitForTimeout(400);
  } },
  { name: 'session-spell', path: '/session', seed: 'spell' },
  { name: 'session-match', path: '/session', seed: 'match' },
  { name: 'session-cloze', path: '/session', seed: 'cloze' },
];

const SESSION_FIXTURES = {
  intro: (now) => ({
    steps: [{ kind: 'intro', wordId: 'en-a1-0001' }],
    kind: 'lesson',
    mode: undefined,
    label: 'A1 · Greetings',
    revealed: false,
  }),
  rate: (now) => ({
    steps: [{ kind: 'rate', wordId: 'en-a1-0001' }],
    kind: 'review',
    mode: undefined,
    label: 'Scheduled review',
    revealed: false,
  }),
  /**
   * The documented long-Persian answer defect. Four options, one of them the
   * longest gloss in A1 and two more that wrap, so the tile has to grow or
   * clip instead of staying on one line.
   */
  long: () => ({
    steps: [
      {
        kind: 'choice',
        wordId: 'en-a1-0001',
        direction: 'en-fa',
        prompt: 'hello',
        options: [
          {
            id: 'en-a1-0001',
            text: 'سلام و درود، وقتی کسی را می‌بینید یا با او آشنا می‌شوید می‌گویید',
            correct: true,
          },
          { id: 'en-a1-0002', text: 'خداحافظ، برای وقتی که از کسی جدا می‌شوید', correct: false },
          { id: 'en-a1-0003', text: 'بله', correct: false },
          { id: 'en-a1-0004', text: 'نه، ممنون', correct: false },
        ],
      },
    ],
    kind: 'practice',
    mode: 'quick',
    label: 'Quick Recall',
    revealed: false,
  }),
  spell: () => ({
    steps: [{ kind: 'spell', wordId: 'en-a1-0001', prompt: 'سلام', hint: 'h _ _ _ o' }],
    kind: 'practice',
    mode: 'spelling',
    label: 'Spelling',
    revealed: false,
  }),
  match: () => ({
    steps: [
      {
        kind: 'match',
        wordId: 'en-a1-0001',
        pairs: [
          { id: 'en-a1-0001', en: 'hello', fa: 'سلام' },
          { id: 'en-a1-0002', en: 'goodbye', fa: 'خداحافظ' },
          { id: 'en-a1-0003', en: 'yes', fa: 'بله' },
          { id: 'en-a1-0004', en: 'no', fa: 'نه' },
        ],
      },
    ],
    kind: 'practice',
    mode: 'matching',
    label: 'Word Matching',
    revealed: false,
  }),
  cloze: () => ({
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
    kind: 'practice',
    mode: 'cloze',
    label: 'Fill in the Blank',
    revealed: false,
  }),
};

function seedValue(seed) {
  // 28 introduced words with 28 matching review rows: every word can be rebuilt
  // from its answer, so the engine's "cannot be rebuilt" notice stays out of the
  // shots and the screen under measurement is not covered by it.
  const options = { introduced: 28, due: 4, overdue: 4, reviews: 28 };
  const root = JSON.parse(
    buildV4Root(
      seed === 'fresh'
        ? { introduced: 0, due: 0, overdue: 0, reviews: 0 }
        : seed === 'result'
          ? {
              lastResult: {
                kind: 'review',
                label: 'Scheduled review',
                total: 4,
                correct: 3,
                durationMs: 241_000,
                newWords: 0,
                words: [
                  { wordId: 'en-a1-0001', correct: true },
                  { wordId: 'en-a1-0002', correct: true },
                  { wordId: 'en-a1-0003', correct: false },
                  { wordId: 'en-a1-0004', correct: true },
                ],
                finishedAt: new Date(Date.now() - 3_600_000).toISOString(),
              },
            }
          : options
    )
  );
  if (SESSION_FIXTURES[seed]) {
    const now = new Date();
    const fixture = SESSION_FIXTURES[seed](now);
    root.learning.session = {
      id: `seed-${seed}-${now.getTime()}`,
      steps: fixture.steps,
      index: 0,
      answers: [],
      total: fixture.steps.length,
      startedAt: now.toISOString(),
      activeMs: 0,
      activeSince: now.toISOString(),
      activeIntervals: [],
      revealed: fixture.revealed,
      feedback: null,
      done: 0,
      finished: false,
      undo: [],
      newlyIntroduced: 0,
      kind: fixture.kind,
      mode: fixture.mode,
      label: fixture.label,
    };
  }
  return JSON.stringify(root);
}

/** The long pages, whose lower half only exists after a scroll. */
const BOTTOM_ROUTES = new Set([
  'today',
  'learn',
  'practice',
  'you',
  'settings',
  'settings-offline',
  'statistics',
  'dictionary',
  'achievements',
  'results',
  'level',
  'unit',
  'word',
]);
const BOTTOM = process.env.BOTTOM === '1';

const engines = (ENGINE_ONLY ?? ['chromium', 'webkit']).filter((name) => ENGINES[name]);
// The wide pass covers every route: the release promises the desktop look did
// not move, and a promise is only worth the routes it was checked on.
const viewports = (process.env.WIDE === '1' ? [{ width: 1280, height: 900 }] : viewportsBase()).filter(
  (viewport) => !VIEW_ONLY || VIEW_ONLY.includes(viewport.width)
);

function viewportsBase() {
  return VIEWPORTS;
}
const routes = (ONLY ? ROUTES.filter((route) => ONLY.includes(route.name)) : ROUTES).filter(
  (route) => !BOTTOM || BOTTOM_ROUTES.has(route.name)
);


/** Every file this run wrote, relative to the labelled folder. */
const manifest = [];

for (const engineName of engines) {
  const browser = await ENGINES[engineName].launch();
  try {
    for (const viewport of viewports) {
      const dir = join(outRoot, engineName, `${viewport.width}x${viewport.height}`);
      mkdirSync(dir, { recursive: true });
      for (const route of routes) {
        const context = await browser.newContext({
          viewport,
          deviceScaleFactor: 2,
          colorScheme: 'dark',
          hasTouch: true,
          isMobile: engineName === 'chromium' ? false : undefined,
        });
        const page = await context.newPage();
        await page.addInitScript((value) => {
          localStorage.clear();
          localStorage.setItem('memory:v4:root', value);
        }, seedValue(route.seed));
        try {
          await page.goto(`${BASE_URL}${route.path}`, { waitUntil: 'load', timeout: 60_000 });
        } catch (error) {
          process.stdout.write(
            `${engineName} ${viewport.width} ${route.name}: could not open (${String(error).slice(0, 80)})\n`
          );
          await context.close();
          continue;
        }
        try {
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
        } catch {
          process.stdout.write(`${engineName} ${viewport.width} ${route.name}: not settled\n`);
        }
        if (route.after) await route.after(page);
        await page.waitForTimeout(route.settle ?? 700);
        if (BOTTOM) {
          // The page body is an inner scroll view, so a full-page shot cannot
          // reach the footer: scroll it to its end first.
          await page.evaluate(() => {
            for (const node of document.querySelectorAll<HTMLElement>('[data-testid="screen-scroll"]')) {
              node.scrollTop = node.scrollHeight;
            }
          });
          await page.waitForTimeout(400);
        }
        const fileName = `${route.name}${BOTTOM ? '-bottom' : ''}.png`;
        await page.screenshot({ path: join(dir, fileName), fullPage: true });
        manifest.push(`${engineName}/${viewport.width}x${viewport.height}/${fileName}`);
        await context.close();
        process.stdout.write(`${engineName} ${viewport.width} ${route.name}\n`);
      }
    }
  } finally {
    await browser.close();
  }
}
writeFileSync(join(outRoot, `${label === 'after' ? 'after' : 'before'}-manifest.txt`), manifest.join('\n'));
process.stdout.write(`\ncaptured ${label} into ${outRoot} (${manifest.length} images)\n`);
