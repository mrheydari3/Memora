import { chromium } from '@playwright/test';
import { buildV4Root } from '../tests/e2e/v4.ts';

const BASE = process.env.BASE_URL ?? 'http://127.0.0.1:3188';

function seed() {
  const root = JSON.parse(buildV4Root({ introduced: 40, due: 4, reviews: 28 }));
  const now = new Date();
  root.learning.session = {
    id: `probe-${now.getTime()}`,
    steps: [
      {
        kind: 'choice',
        wordId: 'en-a1-0001',
        direction: 'en-fa',
        prompt: 'hello',
        options: [
          { id: 'en-a1-0001', text: 'سلام و درود، وقتی کسی را می‌بینید یا با او آشنا می‌شوید می‌گویید', correct: true },
          { id: 'en-a1-0002', text: 'خداحافظ، برای وقتی که از جایی می‌روید', correct: false },
          { id: 'en-a1-0003', text: 'صبح بخیر', correct: false },
          { id: 'en-a1-0004', text: 'شب بخیر', correct: false },
        ],
      },
    ],
    index: 0,
    answers: [],
    total: 1,
    startedAt: now.toISOString(),
    activeMs: 0,
    activeSince: now.toISOString(),
    activeIntervals: [],
    revealed: false,
    feedback: null,
    done: 0,
    finished: false,
    undo: [],
    newlyIntroduced: 0,
    kind: 'lesson',
    mode: undefined,
    label: 'A1 · Greetings',
  };
  return JSON.stringify(root);
}

const browser = await chromium.launch();
const context = await browser.newContext({ viewport: { width: 320, height: 568 }, deviceScaleFactor: 2, colorScheme: 'dark', hasTouch: true });
const page = await context.newPage();
await page.addInitScript((value) => {
  localStorage.clear();
  localStorage.setItem('memory:v4:root', value);
}, seed());
await page.goto(`${BASE}/session`, { waitUntil: 'load' });
await page.waitForFunction(() => !document.querySelector('#boot-splash'), null, { timeout: 30000 });
await page.waitForTimeout(800);

const report = await page.evaluate(() => {
  const tiles = Array.from(document.querySelectorAll('[data-testid^="answer-tile-"]'));
  const scrollables = Array.from(document.querySelectorAll('*'))
    .filter((el) => el.scrollHeight > el.clientHeight + 4 && getComputedStyle(el).overflowY !== 'visible')
    .map((el) => ({
      tag: el.tagName,
      testid: el.getAttribute('data-testid'),
      scrollHeight: el.scrollHeight,
      clientHeight: el.clientHeight,
      overflowY: getComputedStyle(el).overflowY,
    }));
  const rects = tiles.map((tile) => {
    const r = tile.getBoundingClientRect();
    return { id: tile.getAttribute('data-testid'), top: Math.round(r.top), bottom: Math.round(r.bottom) };
  });
  return { tiles: rects, scrollables, viewport: window.innerHeight };
});
console.log(JSON.stringify(report, null, 2));

// Can the last tile be reached?
const last = page.getByTestId('answer-tile-4');
await last.scrollIntoViewIfNeeded().catch(() => {});
await page.waitForTimeout(300);
const after = await page.evaluate(() => {
  const tile = document.querySelector('[data-testid="answer-tile-4"]');
  const r = tile?.getBoundingClientRect();
  return { top: r ? Math.round(r.top) : null, bottom: r ? Math.round(r.bottom) : null, viewport: window.innerHeight };
});
console.log('after scrollIntoView', JSON.stringify(after));
await browser.close();
