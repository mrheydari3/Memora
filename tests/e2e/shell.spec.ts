import { test, expect } from '@playwright/test';
import { waitForLaunch } from './v4';

/**
 * Phase 3 shell contract.
 *
 * Deliberate navigation spec change for 4.4: the app has four destinations
 * (Today, Learn, Practice, You) and Settings lives inside You at `/settings`.
 * Review is no longer a destination — it is the "Words to review" page, reached
 * from Today's quiet row — so the count and the names changed, and the strict
 * per-destination assertions did not get weaker: role, exact name, URL and
 * `aria-selected` are still checked for every one.
 */

test.use({ viewport: { width: 390, height: 844 } });

async function open(page: import('@playwright/test').Page, path: string) {
  await page.goto(path);
  await waitForLaunch(page);
}

test('four destinations, in order, with Settings absent', async ({ page }) => {
  await open(page, '/home');

  const tabs = page.getByRole('tab');
  await expect(tabs).toHaveCount(4);
  expect(
    await tabs.evaluateAll((nodes) => nodes.map((node) => node.getAttribute('aria-label')))
  ).toEqual(['Today', 'Learn', 'Practice', 'You']);

  for (const [path, name] of [
    ['/home', 'Today'],
    ['/learn', 'Learn'],
    ['/practice', 'Practice'],
    ['/profile', 'You'],
  ]) {
    await page.getByRole('tab', { name, exact: true }).click();
    await expect(page).toHaveURL(new RegExp(`${path}$`));
    await expect(page.getByRole('tab', { name, exact: true })).toHaveAttribute(
      'aria-selected',
      'true'
    );
  }
});

test('the drawn tab icons keep the four destinations, roles and accessible names', async ({
  page,
}) => {
  await open(page, '/home');

  const tabs = page.getByRole('tab');
  await expect(tabs).toHaveCount(4);

  // The swap itself: each destination draws one stroked 24-unit icon rather
  // than an icon-font glyph, and the tint arrives through currentColor.
  for (const [index, name] of ['Today', 'Learn', 'Practice', 'You'].entries()) {
    const tab = page.getByRole('tab', { name, exact: true });
    await expect(tab).toHaveAttribute('aria-selected', index === 0 ? 'true' : 'false');
    const icon = tab.locator('svg');
    await expect(icon).toHaveCount(1);
    await expect(icon).toHaveAttribute('viewBox', '0 0 24 24');
    await expect(icon).toHaveAttribute('fill', 'none');
  }

  // The icon stays decorative: the accessible name is the destination alone,
  // so a screen reader still announces "Practice, tab".
  await expect(page.getByRole('tab', { name: 'Practice', exact: true })).toHaveCount(1);

  // Navigation is unchanged: a non-home destination still activates and selects.
  await page.getByRole('tab', { name: 'Practice', exact: true }).click();
  await expect(page).toHaveURL(/\/practice$/);
  await expect(page.getByRole('tab', { name: 'Practice', exact: true })).toHaveAttribute(
    'aria-selected',
    'true'
  );
});

test('the phone dock floats inside its gutter, keeps a width ceiling and its height', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page, '/practice');

  const dock = page.getByRole('tablist');
  const box = await dock.boundingBox();
  expect(box).not.toBeNull();

  // Narrower than the viewport minus a gutter on each side: a floating pill.
  expect(box!.width).toBeLessThanOrEqual(390 - 28 * 2 + 0.5);
  expect(box!.x).toBeGreaterThanOrEqual(28 - 0.5);
  expect(390 - (box!.x + box!.width)).toBeGreaterThanOrEqual(28 - 0.5);
  // The width change must not move the approved height (68 token + 2px rim).
  expect(Math.round(box!.height)).toBe(70);

  // Four destinations still hold four targets of at least 44x44 — wider than
  // they were at five, which is the point of the cut.
  const tabs = page.getByRole('tab');
  await expect(tabs).toHaveCount(4);
  for (const tab of await tabs.all()) {
    const target = await tab.boundingBox();
    expect(target!.width).toBeGreaterThanOrEqual(44);
    expect(target!.height).toBeGreaterThanOrEqual(44);
  }

  // On the widest phone the ceiling stops the dock growing.
  await page.setViewportSize({ width: 430, height: 844 });
  await page.waitForTimeout(200);
  const capped = await dock.boundingBox();
  expect(Math.round(capped!.width)).toBe(340);

  // On the tightest phone every caption must still be whole.
  await page.setViewportSize({ width: 320, height: 844 });
  await page.waitForTimeout(200);
  const tight = await dock.boundingBox();
  expect(Math.round(tight!.width)).toBe(264);
  const clipped = await page.evaluate(() =>
    Array.from(document.querySelectorAll('[role="tab"]')).map((tab) =>
      Array.from(tab.querySelectorAll('div, span')).some(
        (node) =>
          node.children.length === 0 &&
          (node.textContent ?? '').trim().length > 0 &&
          node.scrollWidth > Math.ceil(node.getBoundingClientRect().width) + 1
      )
    )
  );
  expect(clipped).toEqual([false, false, false, false]);
});

test('Settings is reached from You and survives back and refresh', async ({ page }) => {
  await open(page, '/profile');
  await expect(page.getByRole('tab', { name: 'Settings', exact: true })).toHaveCount(0);

  await page.getByRole('button', { name: /Open Settings/ }).click();
  await expect(page).toHaveURL(/\/settings$/);
  await expect(page.getByRole('heading', { name: 'Settings' })).toBeVisible();

  await page.reload();
  await waitForLaunch(page);
  await expect(page.getByRole('heading', { name: 'Settings' })).toBeVisible();

  await page.getByRole('button', { name: 'Go back' }).click();
  await expect(page).toHaveURL(/\/profile$/);
  await expect(page.getByRole('tab', { name: 'You', exact: true })).toHaveAttribute(
    'aria-selected',
    'true'
  );
});

/**
 * Review lost its tab, not its page. The drop must leave the page one press
 * from Today, with the count in the link's name, and it must not appear as a
 * fifth destination.
 */
test('words to review is one press from Today and is not a destination', async ({ page }) => {
  await open(page, '/home');
  await expect(page.getByRole('tab', { name: 'Review', exact: true })).toHaveCount(0);

  const link = page.getByTestId('today-review-link');
  await expect(link).toBeVisible();
  await link.click();
  await expect(page).toHaveURL(/\/review$/);
  await expect(page.getByRole('heading', { name: 'Words to review' })).toBeVisible();

  await page.getByRole('button', { name: 'Go back' }).click();
  await expect(page).toHaveURL(/\/home$/);
});

test('dictionary is reachable from Today and Learn', async ({ page }) => {
  await open(page, '/home');
  await page.getByRole('button', { name: 'Open dictionary' }).first().click();
  await expect(page).toHaveURL(/\/dictionary$/);
  await expect(page.getByRole('heading', { name: 'Dictionary' })).toBeVisible();

  await open(page, '/learn');
  await page.getByRole('button', { name: 'Open dictionary' }).click();
  await expect(page).toHaveURL(/\/dictionary$/);
});

test('level, lesson and word are addressable deep links', async ({ page }) => {
  await open(page, '/level/A1');
  await expect(page.getByRole('heading', { name: /A1 · Beginner/ })).toBeVisible();
  await expect(page.getByText('78 lessons')).toBeVisible();

  await open(page, '/lesson/l-a1-01');
  await expect(page.getByRole('heading', { name: /A1 · Lesson 1/ })).toBeVisible();
  await expect(page.getByText('Words 1–12')).toBeVisible();

  await open(page, '/word/en-a1-0360');
  await expect(page.getByText('hi', { exact: true })).toBeVisible();
  await expect(page.getByText('سلام', { exact: true })).toBeVisible();
  await expect(page.getByText('A1 · en-a1-0360')).toBeVisible();
});

test('each destination and deep link survives refresh', async ({ page }) => {
  for (const path of ['/learn', '/practice', '/dictionary', '/level/A1', '/word/en-a1-0360']) {
    await open(page, path);
    await page.reload();
    await waitForLaunch(page);
    await expect(page).toHaveURL(new RegExp(`${path.replace(/[/]/g, '\\/')}$`));
    await expect(page.locator('[role="main"]')).not.toBeEmpty();
  }
});

test('browser back returns from a deep link to the hub', async ({ page }) => {
  await open(page, '/learn');
  await page.getByRole('button', { name: /A1.*Beginner/ }).click();
  await expect(page).toHaveURL(/\/level\/A1$/);
  await page.goBack();
  await expect(page).toHaveURL(/\/learn$/);
});

test('at 1440 the dock becomes the rail with the same four destinations', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await open(page, '/home');

  const rail = page.getByRole('navigation', { name: 'Primary' });
  await expect(rail).toBeVisible();
  await expect(page.getByRole('tab')).toHaveCount(0);
  for (const name of ['Today', 'Learn', 'Practice', 'You']) {
    await expect(rail.getByRole('link', { name, exact: true })).toBeVisible();
  }
  await expect(rail.getByRole('link', { name: 'Review', exact: true })).toHaveCount(0);

  await rail.getByRole('link', { name: 'You', exact: true }).click();
  await expect(page).toHaveURL(/\/profile$/);
});
