import { test, expect } from '@playwright/test';
import { openV4, seedV4, waitForLaunch } from './v4';
import { ROUTE_MANIFEST } from '../ui/route-manifest';

/**
 * Phase 0 · deep links — every one of the 24 route patterns in §2.3.
 *
 * Each URL is opened cold (a fresh context, a seeded library) and must show the
 * heading the manifest records, or land on the redirect target when the route
 * is a redirect. A refreshed page has no history, so this is also the check
 * that each stack page renders without a Back entry behind it.
 */
test.use({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });

for (const route of ROUTE_MANIFEST) {
  test(`${route.pattern} → ${route.redirect ? `redirect ${route.redirect}` : route.heading}`, async ({
    page,
  }) => {
    await seedV4(page, { introduced: 40, due: 4, overdue: 4 });
    await page.goto(route.url);
    await waitForLaunch(page);

    let expectedHeading = route.heading;

    if (route.redirect) {
      if (route.kind === 'dev') {
        // §2.3: a development tool is addressable in a dev build and redirects
        // in production. Accept either state, and name the one that happened.
        const heading = page.getByRole('heading', { level: 1, name: route.heading, exact: true });
        const devBuild = await heading
          .first()
          .isVisible({ timeout: 2_000 })
          .catch(() => false);
        if (!devBuild) {
          await expect(page).toHaveURL(new RegExp(`${route.redirect}$`));
          expectedHeading = route.redirectHeading ?? expectedHeading;
        }
      } else {
        await expect(page).toHaveURL(new RegExp(`${route.redirect}$`));
        expectedHeading = route.redirectHeading ?? expectedHeading;
      }
    }

    // The redirect lands on /home, whose h1 is the wordmark on a phone width.
    await expect(
      page.getByRole('heading', { level: 1, name: expectedHeading, exact: true }).first()
    ).toBeVisible({ timeout: 15_000 });
  });
}

test('/session with no stored session returns to Today', async ({ page }) => {
  await seedV4(page, { introduced: 40, due: 4, overdue: 4, lastResult: null });
  await page.goto('/session');
  await waitForLaunch(page);
  await expect(page).toHaveURL(/\/home$/);
});

test('a stack page opened cold still has a working Back control', async ({ page }) => {
  await seedV4(page, { introduced: 40 });
  await openV4(page, '/settings/tts');
  await expect(page.getByRole('heading', { level: 1, name: 'Speech', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Go back' }).click();
  await expect(page).toHaveURL(/\/settings$/);
});
