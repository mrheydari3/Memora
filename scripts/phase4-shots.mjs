import { chromium } from '@playwright/test';
import { mkdir } from 'node:fs/promises';

const BASE = process.env.BASE_URL ?? 'http://127.0.0.1:8082';
const ROOT = new URL('../', import.meta.url).pathname;

function seedRoot() {
  const now = Date.now();
  const day = 86400000;
  const pad = (n) => String(n).padStart(4, '0');
  const ids = [
    ...Array.from({ length: 80 }, (_, i) => `en-a1-${pad(i + 1)}`),
    ...Array.from({ length: 40 }, (_, i) => `en-a2-${pad(i + 1)}`),
    ...Array.from({ length: 20 }, (_, i) => `en-b1-${pad(i + 1)}`),
  ];
  const memory = {};
  ids.forEach((id, i) => {
    const overdue = i < 4;
    const dueToday = i >= 4 && i < 32;
    memory[id] = {
      due: new Date(overdue ? now - (i + 1) * day : dueToday ? now + 3600000 : now + (i - 30) * day + 4 * 3600000).toISOString(),
      stability: 12 + (i % 17),
      difficulty: 4 + (i % 4),
      elapsedDays: 3,
      scheduledDays: 5,
      reps: 3 + (i % 4),
      lapses: i % 11 === 0 ? 1 : 0,
      state: i % 9 === 0 ? 'Learning' : 'Review',
      lastReview: new Date(now - ((i % 7) + 1) * day).toISOString(),
      learningSteps: 0,
      exposures: 6,
      correct: 5 + (i % 5),
      wrong: i % 4,
      introducedAt: new Date(now - (7 + (i % 14)) * day).toISOString(),
      lastRating: i % 7 === 0 ? 2 : 3,
    };
  });
  const reviews = Array.from({ length: 168 }, (_, i) => ({
    id: `seed-review-${i}`,
    wordId: ids[i % ids.length],
    at: new Date(now - (6 - Math.floor(i / 28)) * day + (i % 12) * 3600000).toISOString(),
    rating: i % 9 === 0 ? 1 : 3,
    correct: i % 9 !== 0,
    source: i % 5 === 0 ? 'lesson' : 'review',
  }));
  const mistakes = Array.from({ length: 7 }, (_, i) => ({
    id: `seed-mistake-${i}`,
    wordId: ids[i * 9],
    at: new Date(now - (i + 1) * day).toISOString(),
    exercise: 'choice',
    chosen: 'wrong',
    expected: 'right',
  }));
  const lessons = {};
  for (let l = 1; l <= 8; l += 1) {
    const lessonId = `l-a1-${String(l).padStart(2, '0')}`;
    lessons[lessonId] = {
      lessonId,
      startedAt: new Date(now - (10 - l) * day).toISOString(),
      completedAt: new Date(now - (8 - l) * day).toISOString(),
      introduced: ids.slice((l - 1) * 12, l * 12),
    };
  }
  const practice = ['quick', 'spelling', 'matching', 'mixed'].map((mode, i) => ({
    id: `seed-practice-${i}`,
    mode,
    at: new Date(now - (i + 1) * day).toISOString(),
    total: 12,
    correct: 9 + (i % 3),
    durationMs: 180000 + i * 30000,
  }));
  const lastResult = {
    kind: 'lesson',
    label: 'A1 · Lesson 8',
    lessonId: 'l-a1-08',
    total: 24,
    correct: 21,
    durationMs: 315000,
    newWords: 12,
    words: ids.slice(84, 96).map((wordId, i) => ({ wordId, correct: i % 5 !== 0 })),
    finishedAt: new Date(now - 1800000).toISOString(),
  };
  return JSON.stringify({
    version: 4,
    migratedAt: new Date(now - day).toISOString(),
    source: 'v3',
    library: { decks: [], folders: [], gameRecords: {}, cards: { key: 'memory:cards:all', count: 0, deckIds: [] } },
    learning: {
      version: 1,
      scenario: 'live',
      prefs: {
        level: 'A1',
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
      memory,
      reviews,
      mistakes,
      bookmarks: ids.slice(0, 9),
      lessons,
      practice,
      session: null,
      newByDay: { [new Date(now).toISOString().slice(0, 10)]: 12 },
      simulatedOffline: false,
      studyLog: Array.from({ length: 9 }, (_, i) => ({
        at: new Date(now - (i % 7) * day).toISOString(),
        kind: i % 3 === 0 ? 'lesson' : 'review',
        ms: 240000 + i * 10000,
        items: 12,
      })),
      lastResult,
      createdAt: new Date(now - 30 * day).toISOString(),
    },
    legacy: { reviewLog: [], streakSkips: [] },
    settings: null,
    starterPacks: null,
    initialized: true,
  });
}

const ROUTES = [
  ['home', '/home', true],
  ['learn', '/learn', true],
  ['level-a1', '/level/A1', true],
  ['unit-a1-1', '/unit/u-a1-1', true],
  ['lesson-a1-1', '/lesson/l-a1-01', true],
  ['practice', '/practice', true],
  ['dictionary', '/dictionary', true],
  ['word', '/word/en-a1-0001', false],
  ['saved', '/saved', false],
  ['difficult', '/difficult', false],
  ['profile', '/profile', true],
  ['statistics', '/statistics', true],
  ['achievements', '/achievements', false],
  ['results', '/results', false],
];

const browser = await chromium.launch();
const seed = seedRoot();

for (const width of [390, 768, 1440]) {
  const height = width === 390 ? 844 : 900;
  const dir = `${ROOT}screenshots/phase4/${width}`;
  await mkdir(dir, { recursive: true });
  const context = await browser.newContext({ viewport: { width, height }, colorScheme: 'dark' });
  await context.addInitScript((value) => {
    localStorage.setItem('memory:v4:root', value);
  }, seed);
  const page = await context.newPage();
  for (const [name, route, full] of ROUTES) {
    await page.goto(`${BASE}${route}`, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('[role="main"]', { timeout: 30000 });
    await page.waitForTimeout(700);
    const path = `${dir}/${name}.png`;
    await page.screenshot({ path, fullPage: full });
    console.log(width, name, await page.evaluate(() => location.pathname));
  }

  // Session: start a scheduled review, reveal, then capture the rating state.
  await page.goto(`${BASE}/home`, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('[role="main"]');
  await page.waitForTimeout(500);
  await page.getByRole('button', { name: 'Review 4 words' }).click();
  await page.waitForURL('**/session');
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${dir}/session-review.png` });
  await page.getByRole('button', { name: 'Show answer' }).click();
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${dir}/session-revealed.png` });

  // Lesson intro, and the same word revealed.
  await page.goto(`${BASE}/lesson/l-a1-01`, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('[role="main"]');
  await page.waitForTimeout(400);
  await page
    .getByRole('button', { name: /Start lesson|Practise this lesson again|Resume session/ })
    .first()
    .click();
  await page.waitForURL('**/session');
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${dir}/session-intro.png` });
  await page.getByRole('button', { name: 'Show meaning' }).click();
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${dir}/session-intro-revealed.png` });

  await context.close();
}

await browser.close();
console.log('done');
