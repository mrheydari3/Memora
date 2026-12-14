import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { waitForLaunch } from './v4';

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
  // The full route census (24), so axe runs on the same denominator the surface
  // manifest uses rather than a subset of 18.
  { label: 'home', path: '/home' },
  { label: 'splash', path: '/' },
  { label: 'learn', path: '/learn' },
  { label: 'review', path: '/review' },
  { label: 'practice', path: '/practice' },
  { label: 'dictionary', path: '/dictionary' },
  { label: 'level', path: '/level/A1' },
  { label: 'unit', path: '/unit/u-a1-1' },
  { label: 'lesson', path: '/lesson/l-a1-01' },
  { label: 'word', path: '/word/en-a1-0360' },
  { label: 'settings', path: '/settings' },
  { label: 'tts', path: '/settings/tts' },
  { label: 'offline', path: '/settings/offline' },
  { label: 'profile', path: '/profile' },
  { label: 'statistics', path: '/statistics' },
  { label: 'achievements', path: '/achievements' },
  { label: 'saved', path: '/saved' },
  { label: 'difficult', path: '/difficult' },
  { label: 'session', path: '/session' },
  { label: 'results', path: '/results' },
  { label: 'library-redirect', path: '/library' },
  { label: 'haptics-lab', path: '/haptics-lab' },
  { label: 'interaction-lab', path: '/interaction-lab' },
  { label: 'not-found', path: '/this-route-does-not-exist' },
];

/**
 * A launched page that has also stopped moving.
 *
 * axe reads *computed* colours, so it has to read them from a page that is
 * still. Under a loaded run it was reading while a fade and a font swap were in
 * flight: the theme's text colour was still travelling from its start value, so
 * the measured pair was one the learner never sees. This does not wait longer
 * for the same page; it waits for the two things that move — the fonts and the
 * animations — to finish, then gives layout its 900 ms as before.
 */
const settle = async (page: import('@playwright/test').Page) => {
  await waitForLaunch(page);
  // Fonts first: a fallback face changes metrics and, with them, which colour a
  // node inherits from a child. Bounded, because a font that never loads must
  // not hang the run; the axe result then says what a learner would see.
  await page
    .waitForFunction(() => document.fonts.status === 'loaded', undefined, { timeout: 10_000 })
    .catch(() => undefined);
  // Then motion: a transition in flight is a colour between two tokens.
  await page
    .waitForFunction(
      () => document.getAnimations().every((animation) => animation.playState !== 'running'),
      undefined,
      { timeout: 10_000 }
    )
    .catch(() => undefined);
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
  // Deliberate navigation spec change for 4.4: four destinations (Today, Learn,
  // Practice, You), and Settings is a You drill-down, not a destination.
  await expect(tabs).toHaveCount(4);
  for (const name of ['Today', 'Learn', 'Practice', 'You']) {
    await expect(page.getByRole('tab', { name, exact: true })).toBeVisible();
  }
  await expect(page.getByRole('tab', { name: 'You', exact: true })).toHaveAttribute(
    'aria-selected',
    'true'
  );
  await expect(page.getByRole('tab', { name: 'Settings', exact: true })).toHaveCount(0);
  await expect(page.getByRole('button', { name: /Open Settings/ })).toBeVisible();

  const statistics = page.getByRole('button', { name: /^Statistics/ });
  await expect(statistics).toHaveAccessibleName(/Statistics.*Reviews, recall/);
  // 5.0 moved the achievement preview off You: the row carries the count, and
  // the list itself is one press away on its own page.
  await expect(page.getByRole('button', { name: /^Achievements/ })).toHaveAccessibleName(
    /Achievements.*earned/
  );

  await statistics.click();
  await settle(page);
  await expect(page.getByRole('button', { name: 'Go back' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Statistics' })).toBeVisible();
  await expect(page.getByRole('tab', { name: 'Statistics' })).toHaveCount(0);
});

// One test per route, like the axe block above: this sweep loaded all 18 routes
// inside one 90 s test budget, and CI measured it at 1.4m — one slower runner
// from a red build with every assertion still passing.
for (const route of ROUTES) {
  test(`${route.label} keeps 44x44 CSS px targets`, async ({ page }) => {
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
  });
}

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

// Same shape for the same reason (CI: 1.4m for 18 routes). The viewport is set
// per test because each route now owns its page.
for (const route of ROUTES) {
  test(`${route.label} has no horizontal overflow at 320px`, async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 780 });
    await page.goto(route.path);
    await settle(page);
    const overflow = await page.evaluate(
      () =>
        Math.max(document.documentElement.scrollWidth, document.body.scrollWidth) -
        window.innerWidth
    );
    expect(overflow, `${route.label} overflows by ${overflow}px`).toBeLessThanOrEqual(1);
  });
}
