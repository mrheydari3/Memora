import { expect, test } from '@playwright/test';
import { waitForLaunch } from './v4';

test.use({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });

/**
 * Metro previews must not keep a service worker alive. A worker left from an
 * earlier session can pin a stale dev bundle even though `public/sw.js` is only
 * meant for the production export.
 */
test('a development preview removes a stale worker and never registers one', async ({ page }) => {
  await page.goto('/settings/offline');
  await waitForLaunch(page);

  await expect(page.getByText('Only online in this preview', { exact: true })).toBeVisible();
  await expect(page.getByRole('switch', { name: 'Offline cache' })).toBeDisabled();

  const registered = await page.evaluate(async () => {
    if (!('serviceWorker' in navigator)) return false;
    await navigator.serviceWorker.register('/sw.js');
    await navigator.serviceWorker.ready;
    return true;
  });
  expect(registered).toBe(true);

  await page.reload();
  await waitForLaunch(page);
  await expect(page.getByText('Only online in this preview', { exact: true })).toBeVisible();

  // The preview unregisters owned workers after hydration, asynchronously. Ten
  // seconds was enough alone but not with four workers competing for one Metro
  // server; the unicorn is a slower first paint, not a live registration.
  await expect
    .poll(
      () =>
        page.evaluate(async () => {
          if (!('serviceWorker' in navigator)) return 0;
          return (await navigator.serviceWorker.getRegistrations()).length;
        }),
      { timeout: 30_000 }
    )
    .toBe(0);
  await expect
    .poll(
      () =>
        page.evaluate(async () => {
          if (typeof caches === 'undefined') return 0;
          return (await caches.keys()).filter((name) => name.startsWith('memora-v4')).length;
        }),
      { timeout: 30_000 }
    )
    .toBe(0);
});
