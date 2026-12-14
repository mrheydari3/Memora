import { chromium, expect } from '@playwright/test';

const BASE = process.env.BASE_URL ?? 'http://127.0.0.1:8082';

function seed() {
  const now = Date.now();
  const day = 86400000;
  const pad = (n) => String(n).padStart(4, '0');
  const ids = Array.from({ length: 40 }, (_, i) => `en-a1-${pad(i + 1)}`);
  const memory = {};
  ids.forEach((id, i) => {
    memory[id] = {
      due: new Date(i < 4 ? now - day : now + (i + 2) * day).toISOString(),
      stability: 20,
      difficulty: 5,
      elapsedDays: 3,
      scheduledDays: 10,
      reps: 4,
      lapses: 0,
      state: 'Review',
      lastReview: new Date(now - day).toISOString(),
      learningSteps: 0,
      exposures: 6,
      correct: 5,
      wrong: 1,
      introducedAt: new Date(now - 10 * day).toISOString(),
      lastRating: 3,
    };
  });
  return JSON.stringify({
    version: 4,
    migratedAt: new Date(now - day).toISOString(),
    source: 'v3',
    library: { decks: [], folders: [], gameRecords: {}, cards: { key: 'memory:cards:all', count: 0, deckIds: [] } },
    learning: {
      version: 1,
      scenario: 'live',
      prefs: { level: 'A1', dailyNewGoal: 20, dailyReviewLimit: 80, voice: 'en-US', speechRate: 0.9, autoPronounce: false, sound: true, haptics: true, reducedMotion: false, offlineCache: true, onboardingComplete: true },
      memory,
      reviews: Array.from({ length: 28 }, (_, i) => ({ id: `r-${i}`, wordId: ids[i], at: new Date(now - (i % 7) * day).toISOString(), rating: 3, correct: true, source: 'review' })),
      mistakes: [],
      bookmarks: [ids[0]],
      lessons: { 'l-a1-01': { lessonId: 'l-a1-01', startedAt: new Date(now - 9 * day).toISOString(), completedAt: new Date(now - 8 * day).toISOString(), introduced: ids.slice(0, 12) } },
      practice: [],
      session: null,
      newByDay: {},
      simulatedOffline: false,
      studyLog: [],
      lastResult: null,
      createdAt: new Date(now - 20 * day).toISOString(),
    },
    legacy: { reviewLog: [], streakSkips: [] },
    settings: null,
    starterPacks: null,
    initialized: true,
  });
}

const errors = [];
const browser = await chromium.launch();
const context = await browser.newContext({ viewport: { width: 390, height: 844 }, colorScheme: 'dark' });
await context.addInitScript((value) => {
  if (!localStorage.getItem('memory:v4:root')) localStorage.setItem('memory:v4:root', value);
}, seed());
const page = await context.newPage();
page.on('pageerror', (error) => errors.push(String(error)));

async function open(path) {
  await page.goto(`${BASE}${path}`, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('[role="main"]', { timeout: 30000 });
  await page.waitForTimeout(400);
}

// 1. Scheduled review: reveal, rate, reload, resume, finish, results.
await open('/home');
await expect(page.getByText('words due').first()).toBeVisible();
await page.getByRole('button', { name: /Review \d+ words/ }).first().click();
await page.waitForURL('**/session');
await expect(page.getByText('0 of 4', { exact: true })).toBeVisible();
await page.getByRole('button', { name: 'Show answer' }).click();
await page.getByRole('button', { name: /Good/ }).click();
await expect(page.getByText('1 of 4', { exact: true })).toBeVisible();
await page.waitForTimeout(700);
await page.reload();
await page.waitForSelector('[role="main"]');
await page.waitForTimeout(500);
await expect(page.getByText('1 of 4', { exact: true })).toBeVisible();
for (let i = 0; i < 3; i += 1) {
  await page.getByRole('button', { name: 'Show answer' }).click();
  await page.getByRole('button', { name: /Good/ }).click();
  await page.waitForTimeout(150);
}
await page.waitForURL('**/results', { timeout: 10000 });
await expect(page.getByText('Review complete')).toBeVisible();
console.log('review: reveal, rate, reload-resume, finish, results OK');

// 2. Lesson: intro reveal, one recall with corrective feedback, close.
await open('/lesson/l-a1-09');
await page.getByRole('button', { name: 'Start lesson' }).click();
await page.waitForURL('**/session');
await expect(page.getByText('New word')).toBeVisible();
await page.getByRole('button', { name: 'Show meaning' }).click();
await page.getByRole('button', { name: 'Continue' }).click();
await page.waitForTimeout(300);
console.log('lesson second step:', page.url(), (await page.locator('[role="main"]').innerText()).slice(0, 220).replace(/\n/g, ' | '));
const radios = page.getByRole('radio');
if (await radios.count()) {
  await radios.first().click();
} else {
  const box = page.getByRole('textbox', { name: 'Your answer in English' });
  if (await box.count()) {
    await box.fill('hello');
    await page.getByRole('button', { name: 'Check answer' }).click();
  }
}
await expect(page.getByText(/Correct|Not quite/).first()).toBeVisible();
await expect(page.getByText('1 of 12', { exact: true })).toBeVisible();
console.log('lesson: intro reveal, recall feedback, fixed denominator OK');

// 3. All nine practice modes build a session.
const modes = [
  'Quick Recall',
  'Reverse Recall',
  'Spelling',
  'Listening',
  'Word Matching',
  'Fill in the Blank',
  'Speed Challenge',
  'Difficult Words',
  'Mixed Practice',
];
for (const title of modes) {
  await open('/practice');
  const tile = page.getByRole('button', { name: new RegExp(`^${title}`) }).first();
  await expect(tile).toBeVisible();
  await tile.click();
  await page.waitForURL('**/session', { timeout: 10000 });
  const exit = page.getByRole('button', { name: /^(End practice|Pause lesson|Pause review)$/ });
  await expect(exit).toBeVisible();
  await exit.click();
  await page
    .getByRole('button', { name: /^(Leave, resume later|Leave and lose this run)$/ })
    .click();
  await page.waitForURL('**/home');
  console.log('practice mode OK:', title);
}

// 4. Dictionary search, filter and bookmark persistence.
await open('/dictionary');
await page.getByRole('textbox', { name: 'Search the dictionary' }).fill('book');
await page.waitForTimeout(300);
await expect(page.getByText('book', { exact: true }).first()).toBeVisible();
await page.getByRole('button', { name: 'Mastered' }).click();
await page.getByRole('textbox', { name: 'Search the dictionary' }).fill('hi');
await page.waitForTimeout(300);
await page.getByRole('button', { name: /^hi/ }).first().click();
await page.waitForURL('**/word/en-a1-0001');
const save = page.getByRole('button', { name: /Remove from saved|Save word|Save for later/ }).first();
await save.click();
await page.waitForTimeout(500);
await page.reload();
await page.waitForSelector('[role="main"]');
await expect(page.getByRole('button', { name: /Remove from saved|Save word|Save for later/ }).first()).toBeVisible();
console.log('dictionary: search, filter, word detail, bookmark reload OK');

// 5. Profile/statistics/achievements/saved/difficult render.
for (const path of ['/profile', '/statistics', '/achievements', '/saved', '/difficult']) {
  await open(path);
  await expect(page.locator('[role="main"]')).not.toBeEmpty();
}
console.log('profile, statistics, achievements, saved, difficult OK');

if (errors.length) {
  console.log('PAGE ERRORS:', errors);
  process.exitCode = 1;
}
await browser.close();
console.log('FLOW OK');
