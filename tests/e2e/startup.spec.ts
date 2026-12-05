import { expect, test } from '@playwright/test';
import { seedV4, waitForLaunch } from './v4';

/**
 * The real startup gate must hold the route until both Settings and Learning
 * have hydrated. The development hydrate delay gives the test a window to see
 * that the route body has not been mounted against the default store.
 */
test.use({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });

test('the route stays unmounted until both stores finish hydrating', async ({ page }) => {
  await page.addInitScript(() => {
    sessionStorage.setItem('memora:test:hydrate-delay', '1600');
  });
  await page.goto('/practice');

  await expect(page.locator('[data-testid="screen-body"]')).toHaveCount(0);
  await expect(page.getByRole('progressbar', { name: 'Loading Memora' })).toBeVisible({
    timeout: 3_000,
  });

  await waitForLaunch(page);
  await expect(page.getByRole('heading', { name: 'Practice' })).toBeVisible();
  await expect(page.getByText('Choose an exercise', { exact: true })).toBeVisible();
});

test('every progress route waits for learning hydration before painting', async ({ page }) => {
  await seedV4(page, { introduced: 40, level: 'B2' });
  await page.addInitScript(() => {
    sessionStorage.setItem('memora:test:hydrate-delay', '1200');
  });

  for (const [path, title, body] of [
    ['/practice', 'Practice', 'Choose an exercise'],
    ['/review', 'Review', 'Scheduled by FSRS'],
    ['/profile', 'Profile', 'Your level'],
    ['/saved', 'Saved words', 'saved for later'],
    ['/achievements', 'Achievements', 'Measured milestones'],
  ] as const) {
    await page.goto(path);
    await expect(page.locator('[data-testid="screen-body"]')).toHaveCount(0);
    await expect(page.getByRole('progressbar', { name: 'Loading Memora' })).toBeVisible({
      timeout: 3_000,
    });
    await waitForLaunch(page);
    await expect(page.getByRole('heading', { name: title, exact: true }).first()).toBeVisible();
    await expect(page.getByText(body, { exact: false }).first()).toBeVisible();
  }
});
