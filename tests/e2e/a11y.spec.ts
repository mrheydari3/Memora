import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

/**
 * Accessibility regression suite.
 *
 * Every assertion here corresponds to a defect the audit reproduced in the real
 * browser, so a regression fails the build instead of being rediscovered later:
 *
 *   - axe (WCAG 2.2 A/AA): missing aria-checked on the toggles, label/name
 *     mismatches, contrast on tertiary captions, content outside a landmark.
 *   - 44px targets: icon buttons, chips, segments, toggles and inline links.
 *   - keyboard focus: at least one focused control must draw a ring.
 *   - text zoom: the type scale must be rem-based, so 200% actually grows it.
 */

const ROUTES = [
  { label: 'home', path: '/' },
  { label: 'learn', path: '/learn' },
  { label: 'review', path: '/review' },
  { label: 'practice', path: '/practice' },
  { label: 'dictionary', path: '/dictionary' },
  { label: 'level', path: '/level/A1' },
  { label: 'lesson', path: '/lesson/l-a1-01' },
  { label: 'word', path: '/word/en-a1-0001' },
  { label: 'settings', path: '/settings' },
  { label: 'tts', path: '/settings/tts' },
  { label: 'offline', path: '/settings/offline' },
  { label: 'profile', path: '/profile' },
  { label: 'statistics', path: '/statistics' },
  { label: 'achievements', path: '/achievements' },
  { label: 'saved', path: '/saved' },
  { label: 'difficult', path: '/difficult' },
  { label: 'library-redirect', path: '/library' },
  { label: 'not-found', path: '/this-route-does-not-exist' },
];

const settle = async (page: import('@playwright/test').Page) => {
  await page.waitForSelector('[role="main"]', { timeout: 30_000 });
  await page.waitForTimeout(900);
};

test.describe('axe — WCAG 2.2 AA', () => {
  for (const route of ROUTES) {
    test(`${route.label} has no WCAG 2.2 AA violations`, async ({ page }) => {
      await page.goto(route.path);
      await settle(page);

      const { violations } = await new AxeBuilder({ page })
        .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
        .analyze();

      const summary = violations.map((v) => ({
        id: v.id,
        impact: v.impact,
        nodes: v.nodes.map((n) => n.target.join(' ')),
      }));
      expect(summary).toEqual([]);
    });
  }
});

test('page shell is dark, English and landmarked', async ({ page }) => {
  await page.goto('/');
  await settle(page);

  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  const shell = await page.evaluate(() => ({
    scheme: getComputedStyle(document.documentElement).colorScheme,
    main: document.querySelectorAll('[role="main"]').length,
    headings: document.querySelectorAll('h1,h2,h3,[role="heading"]').length,
  }));
  expect(shell.scheme).toBe('dark');
  expect(shell.main).toBeGreaterThan(0);
  expect(shell.headings).toBeGreaterThan(0);
});

test('five-destination navigation and Profile drill-down are named', async ({ page }) => {
  await page.goto('/profile');
  await settle(page);

  const tabs = page.getByRole('tab');
  // Deliberate navigation spec change: Settings is no longer a destination.
  await expect(tabs).toHaveCount(5);
  for (const name of ['Home', 'Learn', 'Review', 'Practice', 'Profile']) {
    await expect(page.getByRole('tab', { name, exact: true })).toBeVisible();
  }
  await expect(page.getByRole('tab', { name: 'Profile', exact: true })).toHaveAttribute(
    'aria-selected',
    'true'
  );
  await expect(page.getByRole('tab', { name: 'Settings', exact: true })).toHaveCount(0);
  await expect(page.getByRole('button', { name: /Open Settings/ })).toBeVisible();

  await expect(page.getByTestId('profile-statistics-cta')).toHaveAccessibleName(
    'View detailed statistics'
  );
  const achievement = page.getByTestId('achievement-first-review');
  await expect(achievement).toBeVisible();
  await expect(achievement).toContainText('First Review');
  await expect(achievement).toContainText('Locked');

  await page.getByTestId('profile-statistics-cta').click();
  await settle(page);
  await expect(page.getByRole('button', { name: 'Go back' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Share statistics' })).toBeVisible();
  await expect(page.getByRole('tab', { name: 'Statistics' })).toHaveCount(0);
});

test('every interactive control is at least 44x44 CSS px', async ({ page }) => {
  for (const route of ROUTES) {
    await page.goto(route.path);
    await settle(page);

    const undersized = await page.evaluate(() => {
      const nodes = document.querySelectorAll(
        'a[href], button, [role="button"], [role="switch"], [role="tab"]'
      );
      const out: { name: string; w: number; h: number }[] = [];
      for (const el of nodes) {
        const r = el.getBoundingClientRect();
        if (r.width === 0 || r.height === 0) continue;
        if (r.width < 44 || r.height < 44) {
          out.push({
            name: (el.getAttribute('aria-label') ?? el.textContent ?? '').trim().slice(0, 50),
            w: Math.round(r.width),
            h: Math.round(r.height),
          });
        }
      }
      return out;
    });

    expect(undersized, `${route.label}: ${JSON.stringify(undersized)}`).toEqual([]);
  }
});

test('keyboard focus draws a ring, including the search field', async ({ page }) => {
  await page.goto('/review');
  await settle(page);

  const rings: boolean[] = [];
  for (let i = 0; i < 8; i++) {
    await page.keyboard.press('Tab');
    const ring = await page.evaluate(() => {
      const el = document.activeElement as HTMLElement | null;
      if (!el || el === document.body) return null;
      const s = getComputedStyle(el);
      return (parseFloat(s.outlineWidth) || 0) > 0 && s.outlineStyle !== 'none';
    });
    if (ring !== null) rings.push(ring);
  }

  expect(rings.length).toBeGreaterThan(0);
  expect(rings.filter((r) => !r)).toEqual([]);
});

test('200% text zoom doubles the type scale', async ({ page }) => {
  await page.goto('/review');
  await settle(page);

  const growth = await page.evaluate(() => {
    const sizes = () =>
      [...document.querySelectorAll('div')]
        .filter((el) => (el.textContent ?? '').trim().length > 3 && el.children.length === 0)
        .map((el) => parseFloat(getComputedStyle(el).fontSize));
    const before = Math.max(...sizes());
    document.documentElement.style.fontSize = '200%';
    const after = Math.max(...sizes());
    return { before, after };
  });

  expect(growth.after).toBeGreaterThanOrEqual(growth.before * 1.9);
});

test('no horizontal overflow at 320px', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 780 });
  for (const route of ROUTES) {
    await page.goto(route.path);
    await settle(page);
    const overflow = await page.evaluate(
      () =>
        Math.max(document.documentElement.scrollWidth, document.body.scrollWidth) -
        window.innerWidth
    );
    expect(overflow, `${route.label} overflows by ${overflow}px`).toBeLessThanOrEqual(1);
  }
});
