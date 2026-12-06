import { expect, test } from '@playwright/test';
import { openV4, seedV4 } from './v4';

/**
 * BUG-32: the actionable due figure includes overdue work. Home, Review and
 * the Today forecast must all report the same 24 words.
 */
test('overdue work is included in Home, Review and the Today forecast', async ({ page }) => {
  await seedV4(page, {
    introduced: 24,
    due: 24,
    overdue: 16,
    reviews: 0,
    newToday: 0,
  });
  await openV4(page, '/home');

  await expect(page.getByRole('heading', { name: '24' })).toBeVisible();
  await expect(page.getByText('words ready', { exact: true })).toBeVisible();
  await expect(page.getByText('16 overdue · start with the oldest')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Review 24 words' })).toBeVisible();

  await openV4(page, '/review');
  await expect(page.getByRole('heading', { name: '24' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Review 24 words' })).toBeVisible();

  await openV4(page, '/statistics');
  await expect(page.getByText('Today', { exact: true }).first().locator('..')).toContainText('24');
});

/**
 * BUG-31: lesson answers keep the streak alive but never become scheduled
 * reviews, review recall, or review achievements.
 */
test('lesson answers do not become scheduled review figures', async ({ page }) => {
  await seedV4(page, {
    introduced: 12,
    due: 0,
    reviews: 0,
    lessonReviews: 1,
    newToday: 12,
  });
  await openV4(page, '/statistics');

  await expect(page.getByText('Scheduled reviews', { exact: true }).locator('..')).toContainText('0');
  await expect(page.getByText('Review recall', { exact: true }).locator('..')).toContainText('—');
  await expect(page.getByText('0 scheduled reviews', { exact: true })).toBeVisible();

  await openV4(page, '/achievements');
  await expect(page.getByText('Scheduled reviews', { exact: true }).locator('..')).toContainText('0');
});
