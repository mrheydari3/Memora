import { expect, test } from '@playwright/test';
import { openV4, seedV4 } from './v4';

/**
 * Home recommendation states.
 *
 * The v3 Home was a deck shelf with a plan sheet. The v4 Home recommends one
 * action from the learning root, so these tests pin the states that replaced
 * the old due/empty/archive cases: overdue, due today, incomplete session,
 * offline, returning after a gap, goal complete and the learn-next state.
 */

test.use({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });

test('320px keeps the wordmark, five tabs and the hero inside the viewport', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 760 });
  await seedV4(page);
  await openV4(page, '/home');

  const heading = page.getByRole('heading', { level: 1, name: 'Memora' });
  await expect(heading).toBeVisible();
  const width = await heading.evaluate((element) => ({
    client: element.clientWidth,
    scroll: element.scrollWidth,
  }));
  expect(width.scroll).toBeLessThanOrEqual(width.client + 1);

  await expect(page.getByRole('tab')).toHaveCount(5);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth
    )
  ).toBeLessThanOrEqual(1);
});

test('overdue reviews lead the hero and start the real queue', async ({ page }) => {
  await seedV4(page, { due: 4, overdue: 4 });
  await openV4(page, '/home');

  await expect(page.getByText("Today's focus", { exact: true })).toBeVisible();
  await expect(page.getByRole('heading', { name: '4' })).toBeVisible();
  await expect(page.getByText('words ready', { exact: true })).toBeVisible();
  await expect(page.getByText('4 overdue · start with the oldest')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Review 4 words' })).toBeVisible();
});

test('one due word uses the singular CTA', async ({ page }) => {
  await seedV4(page, { due: 1, overdue: 0 });
  await openV4(page, '/home');

  await expect(page.getByRole('heading', { name: '1' })).toBeVisible();
  await expect(page.getByText('word ready', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Review 1 word' })).toBeVisible();
});

test('an unfinished session replaces the queue with Resume', async ({ page }) => {
  await seedV4(page, { due: 4, overdue: 4 });
  await openV4(page, '/home');
  await page.getByRole('button', { name: 'Review 4 words' }).click();
  await expect(page).toHaveURL(/\/session$/);
  await page.getByRole('button', { name: 'Close session' }).click();

  await expect(page).toHaveURL(/\/home$/);
  await expect(page.getByText('Unfinished session', { exact: true }).last()).toBeVisible();
  await expect(page.getByRole('button', { name: 'Resume session' })).toBeVisible();
  await expect(page.getByText(/A session is already in progress/).last()).toBeVisible();
});

test('offline keeps the same plan and states the device promise', async ({ page }) => {
  await seedV4(page, { due: 4, overdue: 0, offline: true });
  await openV4(page, '/home');

  await expect(
    page.getByText(
      'Offline. Your curriculum, queue and progress are stored on this device.'
    )
  ).toBeVisible();
  await expect(page.getByText('Offline · from cache', { exact: true })).toBeVisible();
  await expect(page.getByRole('heading', { name: '4' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Review offline' })).toBeVisible();
});

test('after a gap Home asks for one short lesson', async ({ page }) => {
  await seedV4(page, { due: 0, reviews: 1, reviewDaysAgo: 5 });
  await openV4(page, '/home');

  await expect(page.getByText('Welcome back', { exact: true })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Start small today' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Start a short lesson' })).toBeVisible();
});

test('nothing due with the goal open recommends the next lesson', async ({ page }) => {
  await seedV4(page, { due: 0, newToday: 0 });
  await openV4(page, '/home');

  await expect(page.getByText('Continue your path', { exact: true }).first()).toBeVisible();
  await expect(page.getByRole('heading', { name: '20 new words today' })).toBeVisible();
  await expect(page.getByText('A1 · Lesson 9', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Continue learning' })).toBeVisible();
});

test('a met goal stays honest and still offers more learning', async ({ page }) => {
  await seedV4(page, { due: 0, newToday: 20 });
  await openV4(page, '/home');

  // D-2.4: the daily goal is a target, not a gate. The count is reported as
  // met (never "20 of 20" plus hidden work) and the next lesson is still here.
  await expect(page.getByText(/^20 new words today ·/)).toBeVisible();
  await expect(page.getByText('Goal met', { exact: true })).toBeVisible();
  await expect(page.getByText('The goal is a target, not a limit — keep going if you have time.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Keep learning' })).toBeVisible();
  await expect(page.getByText('Done for today', { exact: true })).toHaveCount(0);
});

test('returning to Home from another tab keeps the ready recommendation mounted', async ({
  page,
}) => {
  await seedV4(page, { due: 4, overdue: 4 });
  await openV4(page, '/home');

  await page.getByRole('tab', { name: 'Review', exact: true }).click();
  await expect(page).toHaveURL(/\/review$/);
  await page.getByRole('tab', { name: 'Home', exact: true }).click();
  await expect(page).toHaveURL(/\/home$/);
  await expect(page.getByRole('heading', { name: '4' })).toBeVisible();
  await expect(page.getByText(/Reading your learning state/)).toHaveCount(0);
});

test('at 1280 Home uses the wide header, rail and available actions', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await seedV4(page, { due: 4, overdue: 4 });
  await openV4(page, '/home');

  await expect(page.getByRole('navigation', { name: 'Primary' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Home' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Open dictionary' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Open statistics' })).toBeVisible();
  await expect(page.getByRole('tab')).toHaveCount(0);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth
    )
  ).toBeLessThanOrEqual(1);
});
