import { expect, test } from '@playwright/test';
import { finishReview, openV4, seedV4, waitForLaunch } from './v4';

/**
 * Statistics reads the v4 learning root.
 *
 * The old visual spec loaded the v3 deck library through `/dev` and compared
 * dashboard screenshots. Phase 4 records reviews in `learning.reviews`, so
 * these tests assert the numbers and sections that ship: all-time totals,
 * this-week activity, the due forecast, level coverage, and the update after a
 * real review session.
 */

test.use({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });

test('populated totals and the seven-day chart come from stored reviews', async ({ page }) => {
  await seedV4(page, { reviews: 28, due: 4, overdue: 0 });
  await openV4(page, '/statistics');

  await expect(page.getByText('Last 7 days · on this device', { exact: true })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Your record' })).toBeVisible();
  await expect(page.getByText('Reviews done', { exact: true }).locator('..')).toContainText('28');
  await expect(page.getByText('This week', { exact: true })).toBeVisible();
  await expect(page.getByText('28 reviews', { exact: true })).toBeVisible();
  await expect(page.getByText('Forecast', { exact: true })).toBeVisible();
  await expect(page.getByText('Next 7 days', { exact: true })).toBeVisible();
  await expect(page.getByText('Your words by level', { exact: true })).toBeVisible();
  await expect(page.getByText('Words to work on', { exact: true })).toBeVisible();

  // Today's forecast is the four words due, while activity is the review log.
  await expect(page.getByText('Today', { exact: true }).first().locator('..')).toContainText('4');
});

test('a finished review session raises the totals and activity', async ({ page }) => {
  await seedV4(page, { reviews: 28, due: 4, overdue: 4 });
  await openV4(page, '/home');
  await page.getByRole('button', { name: 'Start review' }).click();
  await finishReview(page);

  await openV4(page, '/statistics');
  await expect(page.getByText('Reviews done', { exact: true }).locator('..')).toContainText('32');
  await expect(page.getByText('32 reviews', { exact: true })).toBeVisible();
  await expect(page.getByText('Recalled', { exact: true }).locator('..')).toContainText('%');
});

test('an empty learning root explains what will fill Statistics', async ({ page }) => {
  await seedV4(page, { introduced: 0, due: 0, reviews: 0, reviewDaysAgo: 5 });
  await openV4(page, '/statistics');

  await expect(page.getByText('No activity in this range yet', { exact: true })).toBeVisible();
  await expect(
    page.getByText(
      'Statistics fill from real reviews, lessons and practice. Finish one session and this page starts measuring.'
    )
  ).toBeVisible();
  await page.getByRole('button', { name: 'Go to Today' }).click();
  await expect(page).toHaveURL(/\/home$/);
});

test('the dashboard stays inside the viewport at phone and desktop widths', async ({ page }) => {
  await seedV4(page, { reviews: 28, due: 4, overdue: 0 });
  await openV4(page, '/statistics');

  for (const [width, height] of [
    [390, 844],
    [1280, 900],
  ]) {
    await page.setViewportSize({ width, height });
    await page.reload();
    await waitForLaunch(page);
    await expect(page.getByRole('heading', { name: 'Your record' })).toBeVisible();
    await expect(page.getByText('Forecast', { exact: true })).toBeVisible();
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth
      )
    ).toBeLessThanOrEqual(1);
  }
});
