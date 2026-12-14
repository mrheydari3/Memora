import { test, expect } from '@playwright/test';
import { finishReview, openV4, readRoot, seedV4, waitForLaunch } from './v4';
import { STORE_KEY_PREFIX } from '../../services/storage/storeKeys';
import { exitSession } from './session-exit';
import { getLesson, getWord } from '../../services/engines/curriculum';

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
  await expect(page.getByText('words ready', { exact: true })).toBeVisible();
  await expect(page.getByText('Overdue · start with the oldest')).toBeVisible();
  await page.getByRole('button', { name: 'Start review' }).click();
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
  await waitForLaunch(page);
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
  await page.getByRole('button', { name: 'Back to Today' }).click();
  await expect(page).toHaveURL(/\/home$/);
  await expect(page.getByRole('tab', { name: 'Today', exact: true })).toHaveAttribute(
    'aria-selected',
    'true'
  );

  const root = await readRoot<{
    learning: {
      reviews: unknown[];
      ledger?: { kind: string }[];
      session: unknown;
      lastResult: { kind: string; total: number; correct: number } | null;
    };
  }>(page);
  // The count is the answer rows the ledger holds: the 28 the seed wrote and the
  // 4 this run answered. The review rows stay the 28 the seed wrote, because a
  // 5.1.0 run writes none.
  expect((root.learning.ledger ?? []).filter((row) => row.kind === 'answer')).toHaveLength(32);
  expect((root.learning.reviews ?? [])).toHaveLength(28);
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
      if (String(key).startsWith(`${STORE_KEY_PREFIX}:`)) {
        throw new DOMException('The quota has been exceeded.', 'QuotaExceededError');
      }
      return original.call(this, key, value);
    };
  });

  await openV4(page, '/home');
  await page.getByRole('button', { name: 'Start review' }).click();
  await expect(page).toHaveURL(/\/session$/);

  const notice = page.getByTestId('storage-save-notice');
  await expect(notice).toBeVisible();
  // The notice names what the learner sees, not the cause: a full store and a
  // refused write read the same, and both mean this session is not being saved.
  // 5.0.12 put Try again inside the status node, so the row reads as its
  // sentence plus the control. Same words, same place; the button is new.
  await expect(notice).toContainText(
    'Progress isn’t being saved in this browser. This session will continue.'
  );
  await expect(page.getByTestId('storage-notice-retry')).toBeVisible();

  // The write failed, but the session keeps its in-memory state and completes.
  await finishReview(page);
  await expect(page.getByText('Review complete', { exact: true })).toBeVisible();
  await expect(notice).toBeVisible();

  const root = await readRoot<{ learning: { reviews: unknown[]; session: unknown } }>(page);
  expect((root.learning.reviews ?? [])).toHaveLength(28);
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

  // The gloss of the lesson's first word, read from the course itself: which
  // word opens a lesson is the course's business, not this test's.
  const opener = getWord(getLesson('l-a1-09')?.wordIds[0] ?? '');
  expect(opener, 'the lesson has an opener').toBeTruthy();
  await page.getByRole('button', { name: 'Show meaning' }).click();
  await expect(page.getByText(opener!.fa, { exact: true }).last()).toBeVisible();
  await page.getByRole('button', { name: 'Continue' }).click();
  await page.getByRole('radio').first().click();
  await expect(page.getByText(/Correct|Not quite/).first()).toBeVisible();
  await expect(
    page.getByRole('progressbar', { name: 'Session progress: 1 of 12 steps' })
  ).toBeVisible();

  await page.waitForTimeout(800);
  await page.reload();
  await waitForLaunch(page);
  await expect(
    page.getByRole('progressbar', { name: 'Session progress: 1 of 12 steps' })
  ).toBeVisible();
  await expect(page.getByText('Resumed', { exact: true })).toBeVisible();

  await exitSession(page);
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
    ['/home', 'Today'],
    ['/learn', 'Learn'],
    ['/practice', 'Practice'],
    ['/profile', 'You'],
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
  await openV4(page, '/word/en-a1-0360');
  await expect(page.getByRole('heading', { name: 'hi' })).toBeVisible();
  await expect(page.getByText('سلام', { exact: true }).first()).toBeVisible();

  await openV4(page, '/library');
  await expect(page).toHaveURL(/\/home$/);
  await expect(page.getByRole('tab', { name: 'Today', exact: true })).toHaveAttribute(
    'aria-selected',
    'true'
  );
});

test('practice: a mode starts a real session and the X ends it without leaving it active', async ({
  page,
}) => {
  await seedV4(page);
  await openV4(page, '/practice');

  await page.getByRole('button', { name: /^Quick Recall/ }).click();
  await expect(page).toHaveURL(/\/session$/);
  await expect(page.getByText('Practice session', { exact: true })).toBeVisible();
  await expect(page.getByText('Practice never changes your review schedule.', { exact: true })).toBeVisible();

  // A closed practice run is not left behind as an active session: it owns no
  // progress, and keeping it alive is what made Review look dead.
  await exitSession(page);
  await expect(page).toHaveURL(/\/home$/);
  await expect(page.getByRole('button', { name: 'Resume session' })).toHaveCount(0);

  const root = await readRoot<{ learning: { session: { kind: string; mode: string } | null } }>(
    page
  );
  expect(root.learning.session).toBeNull();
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
  await waitForLaunch(page);
  const after = page.getByRole('button', { name: /Save word|Remove from saved/ }).first();
  if (wasSaved) await expect(after).toHaveAccessibleName(/Save word/);
  else await expect(after).toHaveAccessibleName(/Remove from saved/);
});
