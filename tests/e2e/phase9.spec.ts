import { expect, test } from '@playwright/test';
import { readRoot, seedV4, waitForLaunch } from './v4';

/**
 * A realistic large history, not a synthetic benchmark: 1,000 introduced words
 * (the first 1,000 real curriculum ids) and 2,000 scheduled review events.
 * The Phase 9 harness measures this same seed; this test keeps it honest and
 * confirms the production surfaces still read it without losing records.
 */
test('a 1,000-word / 2,000-review history renders without rewriting it', async ({ page }) => {
  await seedV4(page, {
    introduced: 1_000,
    due: 80,
    reviews: 2_000,
    reviewDaysAgo: 1,
    dailyReviewLimit: 80,
  });

  await page.goto('/statistics');
  await waitForLaunch(page);
  await expect(page.getByText('Your record')).toBeVisible();
  // Statistics opens on the last seven days; this history reaches back further,
  // so the all-time total is the figure the test means.
  await page.getByRole('button', { name: /Show the All time range/ }).click();
  await expect(page.getByText('2,000', { exact: true })).toBeVisible();

  const root = await readRoot<{
    learning: { memory: Record<string, unknown>; reviews: unknown[] };
  }>(page);
  expect(Object.keys(root.learning.memory)).toHaveLength(1_000);
  expect((root.learning.reviews ?? [])).toHaveLength(2_000);

  await page.goto('/review');
  await waitForLaunch(page);
  await expect(page.getByRole('button', { name: 'Review 80 words' })).toBeVisible();
});
