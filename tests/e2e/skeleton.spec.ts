import { expect, test } from '@playwright/test';
import { openV4, seedV4 } from './v4';

/**
 * Skeleton primitive and Home loading behaviour.
 *
 * A development-only hydration delay (`memora:test:hydrate-delay`) holds the
 * v4 root read open so the placeholder can be inspected. Normal loads must not
 * flash it at all; that assertion watches the DOM from before the app mounts.
 */

test.use({ viewport: { width: 390, height: 844 } });

test('the skeleton renders after the delay, shimmers once and is busy', async ({ page }) => {
  await page.addInitScript(() => {
    sessionStorage.setItem('memora:test:hydrate-delay', '1400');
  });
  await page.goto('/home');

  const group = page.getByRole('progressbar', { name: 'Loading Home', exact: true });
  await expect(group).toBeVisible({ timeout: 3_000 });
  await expect(group).toHaveAttribute('aria-busy', 'true');
  await expect(page.getByRole('progressbar', { name: 'Loading Home', exact: true })).toBeVisible();
  await expect(page.getByTestId('skeleton-block').first()).toHaveAttribute('aria-hidden', 'true');
  await expect(page.getByTestId('skeleton-shimmer').first()).toBeVisible();

  // It disappears as soon as the root arrives.
  await expect(group).toHaveCount(0, { timeout: 5_000 });
});

test.describe('reduced motion', () => {
  test.use({ reducedMotion: 'reduce' });

  test('the blocks stay, the shimmer does not', async ({ page }) => {
    await page.addInitScript(() => {
      sessionStorage.setItem('memora:test:hydrate-delay', '1400');
    });
    await page.goto('/home');

    const group = page.getByRole('progressbar', { name: 'Loading Home', exact: true });
    await expect(group).toBeVisible({ timeout: 3_000 });
    await expect(page.getByTestId('skeleton-block').first()).toBeVisible();
    await expect(page.getByTestId('skeleton-shimmer')).toHaveCount(0);
    await expect(group).toHaveCount(0, { timeout: 5_000 });
  });
});

test('a normal Home load never flashes a skeleton', async ({ page }) => {
  await seedV4(page);
  await page.addInitScript(() => {
    (window as typeof window & { __skeletonSeen?: boolean }).__skeletonSeen = false;
    new MutationObserver(() => {
      if (document.querySelector('[data-testid="skeleton-group"]')) {
        (window as typeof window & { __skeletonSeen?: boolean }).__skeletonSeen = true;
      }
    }).observe(document.documentElement, { childList: true, subtree: true });
  });

  await openV4(page, '/home');
  await expect(page.getByRole('heading', { name: '4' })).toBeVisible();

  const seen = await page.evaluate(
    () => (window as typeof window & { __skeletonSeen?: boolean }).__skeletonSeen
  );
  expect(seen).toBe(false);
});
