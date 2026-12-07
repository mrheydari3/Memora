/**
 * The navigation regression this branch exists to prevent.
 *
 * Before the unified engine, `HapticPressable` mounted the iOS switch overlay from
 * "the layer is available and the control is not disabled". It never read the
 * intent, so a control that declared `haptic={null}` — "act, do not feedback" —
 * still mounted a switch. The dock did exactly that for the tab you are already on:
 * pressing the selected tab produced a navigation tick for a navigation that never
 * happened.
 *
 * Now the overlay is mounted from the resolved haptic owner of the intent. A silent
 * intent resolves to owner `none`, so there is no switch to mount. This spec asserts
 * that on the real dock, with the real user agent path.
 */
import { test, expect } from '@playwright/test';

const IPHONE_UA =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 27_2 like Mac OS X) AppleWebKit/621.1.15 (KHTML, like Gecko) Version/27.2 Mobile/15E148 Safari/604.1';

const ISLAND = 'input[data-memora-haptic="switch"]';

async function ready(page: import('@playwright/test').Page, path = '/home') {
  await page.goto(path);
  await page.waitForFunction(() => document.documentElement.dataset.memoraReady === 'true', null, {
    timeout: 90_000,
  });
}

test.describe('iOS web dock', () => {
  test.use({ userAgent: IPHONE_UA, hasTouch: true, viewport: { width: 390, height: 844 } });

  test('the selected tab mounts no switch, and its neighbours do', async ({ page }) => {
    await ready(page);

    const tabs = page.getByRole('tab');
    const count = await tabs.count();
    expect(count).toBeGreaterThanOrEqual(5);

    let selected = 0;
    for (let index = 0; index < count; index += 1) {
      const tab = tabs.nth(index);
      const isSelected = (await tab.getAttribute('aria-selected')) === 'true';
      const islands = await tab.locator(ISLAND).count();

      if (isSelected) {
        selected += 1;
        // The regression: a tick for a navigation that cannot happen.
        expect(islands, `selected tab ${index} must mount no switch`).toBe(0);
      } else {
        expect(islands, `unselected tab ${index} should carry the tactile layer`).toBeGreaterThan(0);
      }
    }
    expect(selected).toBe(1);
  });

  test('after navigating, silence moves with the selection', async ({ page }) => {
    await ready(page);

    const tabs = page.getByRole('tab');
    const target = tabs.nth(1);
    const label = await target.getAttribute('aria-label');
    expect(label).toBeTruthy();

    await target.click();
    await page.waitForURL(
      (url) => new URL(url).pathname !== '/home',
      { timeout: 30_000 }
    );

    // The destination now holds the selection, so it must be the silent one.
    const nowSelected = page.getByRole('tab', { name: label ?? '' });
    await expect(nowSelected).toHaveAttribute('aria-selected', 'true');
    expect(await nowSelected.locator(ISLAND).count()).toBe(0);

    // And the tab we came from has become an ordinary tactile target again.
    const previous = page.getByRole('tab', { name: 'Home' });
    expect(await previous.locator(ISLAND).count()).toBeGreaterThan(0);
  });
});
