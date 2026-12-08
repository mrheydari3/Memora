import { expect, test, type Page } from '@playwright/test';
import { openV4, seedV4, waitForLaunch } from './v4';

/**
 * The haptics preference on an iPhone.
 *
 * Every other Settings test runs with the desktop user agent, where the native
 * switch layer is not mounted at all — so the one state a phone can be in had no
 * coverage. That gap let a shipped bundle reach a device with the switch locked
 * (`disabled`) and forced to read "off": tapping it did nothing, in Safari and
 * from the installed icon alike, and nothing on the screen said why.
 *
 * These two tests are the regression guard. They run with an iPhone user agent
 * and touch, so the switch island is mounted, and they assert the two things
 * that were false on that bundle: the control is enabled, and flipping it in
 * either direction survives a reload and a fresh page (a cold open of the same
 * origin).
 */

const IPHONE_UA =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 27_2 like Mac OS X) AppleWebKit/621.1.15 (KHTML, like Gecko) Version/27.2 Mobile/15E148 Safari/604.1';

test.use({
  userAgent: IPHONE_UA,
  hasTouch: true,
  viewport: { width: 393, height: 852 },
  reducedMotion: 'reduce',
});

/** A stored settings document, as an earlier build would have left it. */
async function seedSettings(page: Page, settings: Record<string, unknown>) {
  await page.addInitScript(
    ({ key, value }) => {
      if (!localStorage.getItem(key)) localStorage.setItem(key, value);
    },
    { key: 'memory:settings', value: JSON.stringify(settings) }
  );
}

const switchOn = (page: Page) => page.getByRole('switch', { name: 'Haptic feedback' });

/**
 * Wait until the queued settings write has landed in storage.
 *
 * The switch paints its new position from the optimistic store, and the write
 * itself is queued behind a serial queue. On a loaded CI machine the reload
 * below can therefore run while the write is still in flight and read the old
 * document — measured once in the full export suite, never rerunning the file
 * alone. Waiting for the stored value makes the reload assert durability rather
 * than a timing window, so the test still fails if the write never happens.
 */
async function expectStored(page: Page, needle: string) {
  await expect
    .poll(async () => page.evaluate(() => localStorage.getItem('memory:settings')), {
      timeout: 5000,
      message: 'the queued settings write landed',
    })
    .toContain(needle);
}

test('a stored "off" preference can be turned on, and it stays on', async ({ page }) => {
  await seedSettings(page, { hapticsEnabled: false });
  await seedV4(page);
  await openV4(page, '/settings');

  const haptics = switchOn(page);
  // Enabled first: a locked control is what the report describes, and every
  // assertion after it would be meaningless.
  await expect(haptics).toBeEnabled();
  await expect(haptics).not.toHaveAttribute('aria-disabled', 'true');
  await expect(
    page.getByText('Tactile feedback for navigation, actions and learning interactions.')
  ).toBeVisible();

  await expect(haptics).not.toBeChecked();
  // A tap, not a touch tap: these projects are desktop Chromium, and a
  // synthetic touch can be dropped while the settings pane's entrance transform
  // is still settling — a pre-existing flake measured at 2/8 on `a82aa8f`.
  await haptics.click();
  await expect(haptics).toBeChecked();
  await expectStored(page, '"hapticsEnabled":true');

  await page.reload();
  await waitForLaunch(page);
  await expect(switchOn(page)).toBeEnabled();
  await expect(switchOn(page)).toBeChecked();

  // Cold open: a new document on the same origin reads what was written.
  const reopened = await page.context().newPage();
  await reopened.goto('/settings');
  await waitForLaunch(reopened);
  await expect(switchOn(reopened)).toBeChecked();
  await reopened.close();
});

test('the default-on preference turns off, and the off state persists', async ({ page }) => {
  await seedV4(page);
  await openV4(page, '/settings');

  const haptics = switchOn(page);
  await expect(haptics).toBeEnabled();
  await expect(haptics).toBeChecked();

  // A tap, not a touch tap: these projects are desktop Chromium, and a
  // synthetic touch can be dropped while the settings pane's entrance transform
  // is still settling — a pre-existing flake measured at 2/8 on `a82aa8f`.
  await haptics.click();
  await expect(haptics).not.toBeChecked();
  await expectStored(page, '"hapticsEnabled":false');

  await page.reload();
  await waitForLaunch(page);
  await expect(switchOn(page)).toBeEnabled();
  await expect(switchOn(page)).not.toBeChecked();
});
