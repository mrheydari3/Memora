import { test, expect } from '@playwright/test';
import { finishReview, openV4, readRoot, seedV4 } from './v4';

/**
 * Phase 4 core learning flows.
 *
 * These replace the v3 deck/quiz suite: Home recommends one action, the
 * unified /session runner owns review, lesson and practice, and Results is a
 * route. Only bundled curriculum words are seeded.
 */

test.use({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });

test('review: rate, resume after reload with the same denominator, then Results', async ({
  page,
}) => {
  await seedV4(page);
  await openV4(page, '/home');

  await expect(page.getByRole('heading', { name: '4' })).toBeVisible();
  await expect(page.getByText('words due', { exact: true })).toBeVisible();
  await expect(page.getByText('4 overdue', { exact: false }).first()).toBeVisible();
  await page.getByRole('button', { name: 'Review 4 words' }).click();
  await expect(page).toHaveURL(/\/session$/);
  await expect(
    page.getByRole('progressbar', { name: 'Session progress: 0 of 4 steps' })
  ).toBeVisible();

  await page.getByRole('button', { name: 'Show answer' }).click();
  await page.getByRole('button', { name: /^Good/ }).click();
  await expect(
    page.getByRole('progressbar', { name: 'Session progress: 1 of 4 steps' })
  ).toBeVisible();

  // The write must settle before the reload; then the runner must resume at
  // the next card, not restart or grow the four-card denominator.
  await page.waitForTimeout(800);
  await page.reload();
  await page.waitForSelector('[role="main"]');
  await expect(
    page.getByRole('progressbar', { name: 'Session progress: 1 of 4 steps' })
  ).toBeVisible();
  await expect(page.getByText('Resumed', { exact: true })).toBeVisible();

  for (let index = 0; index < 3; index += 1) {
    await page.getByRole('button', { name: 'Show answer' }).click();
    await page.getByRole('button', { name: /^Good/ }).click();
  }

  await expect(page).toHaveURL(/\/results$/);
  await expect(page.getByText('Review complete', { exact: true })).toBeVisible();
  await expect(page.getByText('of 4', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Back to Home' }).click();
  await expect(page).toHaveURL(/\/home$/);
  await expect(page.getByRole('tab', { name: 'Home', exact: true })).toHaveAttribute(
    'aria-selected',
    'true'
  );

  const root = await readRoot<{
    learning: {
      reviews: unknown[];
      session: unknown;
      lastResult: { kind: string; total: number; correct: number } | null;
    };
  }>(page);
  expect(root.learning.reviews).toHaveLength(32);
  expect(root.learning.session).toBeNull();
  expect(root.learning.lastResult).toMatchObject({ kind: 'review', total: 4, correct: 4 });
});

test('a quota failure leaves the session usable and shows the quiet save notice', async ({
  page,
}) => {
  await seedV4(page, { due: 4, overdue: 4 });
  // Let the fixture seed first, then make every v4 root write fail the way iOS
  // Safari does when the origin is full or storage is effectively unavailable.
  await page.addInitScript(() => {
    const original = Storage.prototype.setItem;
    Storage.prototype.setItem = function setItem(key: string, value: string) {
      if (String(key).startsWith('memory:v4:')) {
        throw new DOMException('The quota has been exceeded.', 'QuotaExceededError');
      }
      return original.call(this, key, value);
    };
  });

  await openV4(page, '/home');
  await page.getByRole('button', { name: 'Review 4 words' }).click();
  await expect(page).toHaveURL(/\/session$/);

  const notice = page.getByTestId('storage-save-notice');
  await expect(notice).toBeVisible();
  await expect(notice).toContainText(/Storage is full\. Progress isn’t being saved/);

  // The write failed, but the session keeps its in-memory state and completes.
  await finishReview(page);
  await expect(page.getByText('Review complete', { exact: true })).toBeVisible();
  await expect(notice).toBeVisible();

  const root = await readRoot<{ learning: { reviews: unknown[]; session: unknown } }>(page);
  expect(root.learning.reviews).toHaveLength(28);
  expect(root.learning.session).toBeNull();
});

test('lesson: introduction advances, recall keeps the fixed 12-recall denominator', async ({
  page,
}) => {
  await seedV4(page);
  await openV4(page, '/lesson/l-a1-09');

  await page.getByRole('button', { name: 'Start lesson' }).click();
  await expect(page).toHaveURL(/\/session$/);
  await expect(
    page.getByRole('progressbar', { name: 'Session progress: 0 of 12 steps' })
  ).toBeVisible();

  await page.getByRole('button', { name: 'Show meaning' }).click();
  await expect(page.getByText('استخر شنا', { exact: true }).last()).toBeVisible();
  await page.getByRole('button', { name: 'Continue' }).click();
  await page.getByRole('radio').first().click();
  await expect(page.getByText(/Correct|Not quite/).first()).toBeVisible();
  await expect(
    page.getByRole('progressbar', { name: 'Session progress: 1 of 12 steps' })
  ).toBeVisible();

  await page.waitForTimeout(800);
  await page.reload();
  await page.waitForSelector('[role="main"]');
  await expect(
    page.getByRole('progressbar', { name: 'Session progress: 1 of 12 steps' })
  ).toBeVisible();
  await expect(page.getByText('Resumed', { exact: true })).toBeVisible();

  await page.getByRole('button', { name: 'Close session' }).click();
  await expect(page).toHaveURL(/\/home$/);
  await page.getByRole('button', { name: 'Resume session' }).click();
  await expect(page).toHaveURL(/\/session$/);
  await expect(
    page.getByRole('progressbar', { name: 'Session progress: 1 of 12 steps' })
  ).toBeVisible();
});

test('navigation: v4 tabs, deep links and the legacy /library redirect', async ({ page }) => {
  await seedV4(page);
  await openV4(page, '/learn');

  await expect(page.getByRole('heading', { name: 'Learn', exact: true })).toBeVisible();
  for (const [path, label] of [
    ['/home', 'Home'],
    ['/learn', 'Learn'],
    ['/review', 'Review'],
    ['/practice', 'Practice'],
    ['/profile', 'Profile'],
  ]) {
    await page.getByRole('tab', { name: label, exact: true }).click();
    await expect(page).toHaveURL(new RegExp(`${path}$`));
    await expect(page.getByRole('tab', { name: label, exact: true })).toHaveAttribute(
      'aria-selected',
      'true'
    );
  }

  await openV4(page, '/level/A1');
  await expect(page.getByRole('heading', { name: /A1 · Beginner/ })).toBeVisible();
  await openV4(page, '/lesson/l-a1-01');
  await expect(page.getByRole('heading', { name: /A1 · Lesson 1/ })).toBeVisible();
  await expect(page.getByText('Words 1–12')).toBeVisible();
  await openV4(page, '/word/en-a1-0001');
  await expect(page.getByRole('heading', { name: 'hi' })).toBeVisible();
  await expect(page.getByText('سلام', { exact: true }).first()).toBeVisible();

  await openV4(page, '/library');
  await expect(page).toHaveURL(/\/home$/);
  await expect(page.getByRole('tab', { name: 'Home', exact: true })).toHaveAttribute(
    'aria-selected',
    'true'
  );
});

test('practice: a mode starts a real session and pausing returns Home with Resume', async ({
  page,
}) => {
  await seedV4(page);
  await openV4(page, '/practice');

  await page.getByRole('button', { name: /^Quick Recall/ }).click();
  await expect(page).toHaveURL(/\/session$/);
  await expect(page.getByText('Practice session', { exact: true })).toBeVisible();
  await expect(page.getByText('Practice never changes your review schedule.', { exact: true })).toBeVisible();

  await page.getByRole('button', { name: 'Close session' }).click();
  await expect(page).toHaveURL(/\/home$/);
  await expect(page.getByRole('button', { name: 'Resume session' })).toBeVisible();
  await page.getByRole('button', { name: 'Resume session' }).click();
  await expect(page).toHaveURL(/\/session$/);

  const root = await readRoot<{ learning: { session: { kind: string; mode: string } | null } }>(
    page
  );
  expect(root.learning.session).toMatchObject({ kind: 'practice', mode: 'quick' });
});

test('dictionary: search, open a word, save it, and keep the bookmark after reload', async ({
  page,
}) => {
  await seedV4(page);
  await openV4(page, '/dictionary');

  const search = page.getByRole('textbox', { name: 'Search the dictionary' });
  await search.fill('goodbye');
  await expect(page.getByText('goodbye', { exact: true }).first()).toBeVisible();
  await page.getByRole('button', { name: /^goodbye/ }).first().click();
  await expect(page).toHaveURL(/\/word\/en-a1-\d+$/);

  const save = page.getByRole('button', { name: /Save word|Remove from saved/ }).first();
  const wasSaved = (await save.getAttribute('aria-label'))?.includes('Remove');
  await save.click();
  await page.waitForTimeout(600);
  await page.reload();
  await page.waitForSelector('[role="main"]');
  const after = page.getByRole('button', { name: /Save word|Remove from saved/ }).first();
  if (wasSaved) await expect(after).toHaveAccessibleName(/Save word/);
  else await expect(after).toHaveAccessibleName(/Remove from saved/);
});
