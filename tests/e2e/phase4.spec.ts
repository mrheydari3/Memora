import { expect, test } from '@playwright/test';
import { openV4, seedV4 } from './v4';

/**
 * BUG-08: the review limit is a day-level allowance. The Review screen count,
 * the built session and the served steps must all say 8 after 12 reviews today.
 */
test('review offers only the remaining daily allowance, then explains zero', async ({ page }) => {
  await seedV4(page, {
    introduced: 28,
    due: 24,
    overdue: 24,
    reviews: 0,
    todayReviews: 12,
    dailyReviewLimit: 20,
  });
  await openV4(page, '/review');

  await expect(page.getByRole('heading', { name: '8', exact: true })).toBeVisible();
  await expect(page.getByText(/12 of 20 scheduled reviews done today/)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Review 8 words', exact: true })).toBeVisible();

  await page.getByRole('button', { name: 'Review 8 words', exact: true }).click();
  await expect(page).toHaveURL(/\/session$/);
  await expect(page.getByText('0 of 8', { exact: true })).toBeVisible();

  for (let index = 0; index < 8; index += 1) {
    await page.getByRole('button', { name: 'Show answer', exact: true }).click();
    await page.getByRole('button', { name: /^Good/ }).click();
  }
  await expect(page).toHaveURL(/\/results$/, { timeout: 10_000 });

  await openV4(page, '/review');
  await expect(page.getByText("Today's review limit is reached", { exact: true })).toBeVisible();
  await expect(page.getByText(/20 of 20 scheduled reviews done today/)).toBeVisible();
  await expect(page.getByText(/16 words are still due/)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Practise instead', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: /^Review \d+ words?$/ })).toHaveCount(0);
});
