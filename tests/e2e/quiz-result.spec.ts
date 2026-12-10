import { expect, test } from '@playwright/test';
import { finishReview, openV4, reviewResult, seedV4, waitForLaunch } from './v4';

/**
 * Results is a route in v4, not a quiz dialog.
 *
 * The old spec owned focus trapping and inert-shell cleanup for the round
 * result overlay. That overlay is gone: finishing any session stores
 * `lastResult` and navigates to `/results`. These tests cover the replacement
 * contract — the summary is accurate, survives a direct visit and reload, has
 * no stale dialog shell, and offers a route back Home.
 */

test.use({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });

test('a direct Results visit reads the stored summary and survives reload', async ({ page }) => {
  await seedV4(page, { lastResult: reviewResult() });
  await openV4(page, '/results');

  await expect(page.getByText('Review complete', { exact: true })).toBeVisible();
  await expect(page.getByText('Scheduled review', { exact: true })).toBeVisible();
  await expect(page.getByText('75%', { exact: true }).first()).toBeVisible();
  await expect(page.getByText('of 4', { exact: true })).toBeVisible();
  await expect(page.getByText('This session', { exact: true })).toBeVisible();
  await expect(page.getByText('Missed', { exact: true })).toBeVisible();

  // No result modal or inert shell survives from v3.
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.locator('[inert]')).toHaveCount(0);

  await page.reload();
  await waitForLaunch(page);
  await expect(page.getByText('Review complete', { exact: true })).toBeVisible();
  await expect(page.getByText('of 4', { exact: true })).toBeVisible();
});

test('finishing a review lands on Results and Back to Today leaves the route', async ({
  page,
}) => {
  await seedV4(page);
  await openV4(page, '/home');
  await page.getByRole('button', { name: 'Review 4 words' }).click();
  await expect(page).toHaveURL(/\/session$/);
  await finishReview(page);

  await expect(page.getByText('Review complete', { exact: true })).toBeVisible();
  await expect(page.getByText('of 4', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Back to Today' })).toBeVisible();

  await page.getByRole('button', { name: 'Back to Today' }).click();
  await expect(page).toHaveURL(/\/home$/);
  await expect(page.getByRole('tab', { name: 'Today', exact: true })).toHaveAttribute(
    'aria-selected',
    'true'
  );
});

test('with no stored result Results explains how to get one', async ({ page }) => {
  await seedV4(page, { lastResult: null });
  await openV4(page, '/results');

  await expect(page.getByText('No result to show', { exact: true })).toBeVisible();
  await expect(
    page.getByText(
      'Finish a lesson, review or practice session and its summary appears here.'
    )
  ).toBeVisible();
  await page.getByRole('button', { name: 'Go to Today' }).click();
  await expect(page).toHaveURL(/\/home$/);
});
