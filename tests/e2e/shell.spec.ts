import { test, expect } from '@playwright/test';
import { waitForLaunch } from './v4';

/**
 * Phase 3 shell contract.
 *
 * Deliberate navigation spec change: the app has five destinations (Home,
 * Learn, Review, Practice, Profile) and Settings lives inside Profile at
 * `/settings`. These tests address navigation by role/name and by route, so a
 * future reorder cannot make them pass against the wrong tab.
 */

test.use({ viewport: { width: 390, height: 844 } });

async function open(page: import('@playwright/test').Page, path: string) {
  await page.goto(path);
  await waitForLaunch(page);
}

test('five destinations, in order, with Settings absent', async ({ page }) => {
  await open(page, '/home');

  const tabs = page.getByRole('tab');
  await expect(tabs).toHaveCount(5);
  expect(
    await tabs.evaluateAll((nodes) => nodes.map((node) => node.getAttribute('aria-label')))
  ).toEqual(['Home', 'Learn', 'Review', 'Practice', 'Profile']);

  for (const [path, name] of [
    ['/home', 'Home'],
    ['/learn', 'Learn'],
    ['/review', 'Review'],
    ['/practice', 'Practice'],
    ['/profile', 'Profile'],
  ]) {
    await page.getByRole('tab', { name, exact: true }).click();
    await expect(page).toHaveURL(new RegExp(`${path}$`));
    await expect(page.getByRole('tab', { name, exact: true })).toHaveAttribute(
      'aria-selected',
      'true'
    );
  }
});

test('the drawn tab icons keep the five destinations, roles and accessible names', async ({
  page,
}) => {
  await open(page, '/home');

  const tabs = page.getByRole('tab');
  await expect(tabs).toHaveCount(5);

  // The swap itself: each destination draws one stroked 24-unit icon rather
  // than an icon-font glyph, and the tint arrives through currentColor.
  for (const [index, name] of ['Home', 'Learn', 'Review', 'Practice', 'Profile'].entries()) {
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

test('Settings is reached from Profile and survives back and refresh', async ({ page }) => {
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
  await expect(page.getByRole('tab', { name: 'Profile', exact: true })).toHaveAttribute(
    'aria-selected',
    'true'
  );
});

test('dictionary is reachable from Home and Learn', async ({ page }) => {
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
  await expect(page.getByText('49 lessons')).toBeVisible();

  await open(page, '/lesson/l-a1-01');
  await expect(page.getByRole('heading', { name: /A1 · Lesson 1/ })).toBeVisible();
  await expect(page.getByText('Words 1–12')).toBeVisible();

  await open(page, '/word/en-a1-0001');
  await expect(page.getByText('hi', { exact: true })).toBeVisible();
  await expect(page.getByText('سلام', { exact: true })).toBeVisible();
  await expect(page.getByText('A1 · en-a1-0001')).toBeVisible();
});

test('each destination and deep link survives refresh', async ({ page }) => {
  for (const path of ['/learn', '/practice', '/dictionary', '/level/A1', '/word/en-a1-0001']) {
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

test('at 1440 the dock becomes the rail with the same five destinations', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await open(page, '/home');

  const rail = page.getByRole('navigation', { name: 'Primary' });
  await expect(rail).toBeVisible();
  await expect(page.getByRole('tab')).toHaveCount(0);
  for (const name of ['Home', 'Learn', 'Review', 'Practice', 'Profile']) {
    await expect(rail.getByRole('link', { name, exact: true })).toBeVisible();
  }

  await rail.getByRole('link', { name: 'Profile', exact: true }).click();
  await expect(page).toHaveURL(/\/profile$/);
});
