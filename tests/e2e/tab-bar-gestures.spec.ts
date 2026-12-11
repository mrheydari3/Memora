import { test, expect, type Page } from '@playwright/test';
import { waitForLaunch } from './v4';

test.use({
  hasTouch: true,
  reducedMotion: 'reduce',
  viewport: { width: 390, height: 844 },
});

async function openHome(page: Page) {
  await page.goto('/');
  await waitForLaunch(page);
  await page.waitForTimeout(900);
}

async function lensX(page: Page) {
  const transform = await page
    .getByTestId('tab-lens')
    .evaluate((node) => getComputedStyle(node).transform);
  const match = transform.match(/matrix\(([^)]+)\)/);
  return match ? Number(match[1].split(',')[4]) : 0;
}

async function lensTargetX(page: Page, index: number) {
  const tab = page.getByRole('tab').nth(index);
  const rowX = await tab.evaluate((node) => {
    const row = node.parentElement;
    return row ? row.getBoundingClientRect().x : 0;
  });
  const tabX = (await tab.boundingBox())!.x;
  return tabX - rowX + 3;
}

/**
 * The lens must sit on the destination tab. Narrower cells leave fractional
 * edges, so the parked transform can differ from the measured box by up to a
 * pixel; the assertion keeps that sub-pixel tolerance and still fails if the
 * lens lands on a neighbouring tab.
 */
async function expectLensParked(page: Page, index: number) {
  expect(Math.abs((await lensX(page)) - (await lensTargetX(page, index)))).toBeLessThanOrEqual(1);
}

/**
 * Drive one horizontal drag across the dock, and return the driver and the
 * page x the finger ended on.
 *
 * These specs used to send their touch points through the Chrome DevTools
 * Protocol. Chromium implements that protocol and WebKit does not, so the five
 * WebKit runs never reached the app: `page.context().newCDPSession(page)` threw
 * "CDP session is only available in Chromium" before a pointer was sent. A
 * synthetic `TouchEvent` is not a way out either — WebKit has no `Touch`
 * constructor (`new Touch()` throws "Illegal constructor") and its TouchEvent
 * init dict refuses plain objects, so an untrusted event there cannot carry
 * `touches` at all.
 *
 * The dock's PanResponder does not read the transport. React Native Web's
 * responder system listens for `mousedown`/`mousemove`/`mouseup` as the
 * single-pointer gesture on every engine and hands PanResponder the same `dx`,
 * so the drag is driven with Playwright's mouse, which is native in both
 * browsers. The assertions are unchanged.
 */
async function startTabDrag(page: Page, startIndex = 0, targetIndex = 3) {
  const tabs = page.getByRole('tab');
  const start = await tabs.nth(startIndex).boundingBox();
  const target = await tabs.nth(targetIndex).boundingBox();
  expect(start).not.toBeNull();
  expect(target).not.toBeNull();

  const x = start!.x + start!.width / 2;
  const y = start!.y + start!.height / 2;
  const targetX = target!.x + target!.width / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  for (let step = 1; step <= 10; step += 1) {
    await page.mouse.move(x + ((targetX - x) * step) / 10, y);
    await page.waitForTimeout(16);
  }
  await page.waitForTimeout(100);
  return { page, x: targetX };
}

/**
 * Cancel the drag the way the browser does on a touch screen. React Native
 * Web's responder system treats `touchcancel` as a termination, and it does not
 * read the event's touch list to do it, so a plain bubbling event is enough and
 * works in both engines. The result is `onPanResponderTerminate`.
 */
async function cancelDrag(drag: Awaited<ReturnType<typeof startTabDrag>>) {
  await drag.page.evaluate(() => {
    const dock = document.querySelector('[aria-label="Destination"]') ?? document.body;
    dock.dispatchEvent(new Event('touchcancel', { bubbles: true, cancelable: true }));
  });
}

test('touch cancel restores the selected tab and lens offset', async ({ page }) => {
  await openHome(page);
  const tabs = page.getByRole('tab');
  const before = await lensX(page);
  const drag = await startTabDrag(page);

  await expect(tabs.nth(3)).toHaveAttribute('aria-selected', 'true');
  expect(await lensX(page)).toBeGreaterThan(before + 40);

  await cancelDrag(drag);
  await page.waitForTimeout(200);

  await expect(tabs.nth(0)).toHaveAttribute('aria-selected', 'true');
  expect(await lensX(page)).toBeCloseTo(before, 0);
  await expect(page).toHaveURL(/\/$|\/home$/);
});

test('release outside the dock commits the tab and parks the lens there', async ({ page }) => {
  await openHome(page);
  const tabs = page.getByRole('tab');
  const drag = await startTabDrag(page);

  await expect(tabs.nth(3)).toHaveAttribute('aria-selected', 'true');
  await page.mouse.move(drag.x, 300);
  await page.mouse.up();

  await expect(page).toHaveURL(/\/profile$/);
  await expect(tabs.nth(3)).toHaveAttribute('aria-selected', 'true');

  await expectLensParked(page, 3);
});

test('canceling a drag from an inactive tab restores the selected tab', async ({ page }) => {
  await openHome(page);
  const tabs = page.getByRole('tab');
  const before = await lensX(page);
  const drag = await startTabDrag(page, 1, 3);

  await expect(tabs.nth(3)).toHaveAttribute('aria-selected', 'true');
  await cancelDrag(drag);
  await page.waitForTimeout(200);

  await expect(tabs.nth(0)).toHaveAttribute('aria-selected', 'true');
  expect(await lensX(page)).toBeCloseTo(before, 0);
  await expect(page).toHaveURL(/\/$|\/home$/);
});

test('drag beginning on an inactive tab uses that tab as its origin in RTL', async ({ page }) => {
  await openHome(page);
  await page.evaluate(() => {
    document.documentElement.dir = 'rtl';
  });
  await page.waitForTimeout(300);

  expect(await page.evaluate(() => getComputedStyle(document.documentElement).direction)).toBe(
    'rtl'
  );
  const tabs = page.getByRole('tab');
  const home = await tabs.nth(0).boundingBox();
  // Four destinations: You is the trailing tab, and the RTL order mirrors.
  const you = await tabs.nth(3).boundingBox();
  expect(home).not.toBeNull();
  expect(you).not.toBeNull();
  expect(home!.x).toBeGreaterThan(you!.x);

  await expect(tabs.nth(0)).toHaveAttribute('aria-selected', 'true');
  const drag = await startTabDrag(page, 1, 3);
  await expect(tabs.nth(3)).toHaveAttribute('aria-selected', 'true');
  await page.mouse.up();

  await expect(page).toHaveURL(/\/profile$/);
  await expect(tabs.nth(3)).toHaveAttribute('aria-selected', 'true');
  await expectLensParked(page, 3);
});

test('drag beginning on an inactive tab uses that tab as its origin', async ({ page }) => {
  await openHome(page);
  const tabs = page.getByRole('tab');
  await expect(tabs.nth(0)).toHaveAttribute('aria-selected', 'true');

  const drag = await startTabDrag(page, 1, 3);
  await expect(tabs.nth(3)).toHaveAttribute('aria-selected', 'true');
  await page.mouse.up();

  await expect(page).toHaveURL(/\/profile$/);
  await expect(tabs.nth(3)).toHaveAttribute('aria-selected', 'true');

  await expectLensParked(page, 3);
});
