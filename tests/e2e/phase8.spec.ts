import { test, expect, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { V4_KEY, openV4, reviewResult, seedV4, waitForLaunch } from './v4';

/**
 * Phase 8 — route, navigation, focus, RTL, motion and state verification.
 *
 * The exhaustive 528-cell matrix lives in `scripts/phase8-audit.mjs` because it
 * is too slow for the normal suite. These tests keep the failures that matrix
 * found from coming back: the 320px Today goal badge, every route's axe and
 * 44px guarantees at the two audit widths, real sheet focus management, cold
 * deep links, browser history, RTL isolation and reduced motion.
 */

const WIDTHS = [390, 1440] as const;

type Phase8Route = { label: string; path: string; session?: boolean };

const ROUTES: readonly Phase8Route[] = [
  { label: 'root', path: '/' },
  { label: 'home', path: '/home' },
  { label: 'learn', path: '/learn' },
  { label: 'review', path: '/review' },
  { label: 'practice', path: '/practice' },
  { label: 'profile', path: '/profile' },
  { label: 'dictionary', path: '/dictionary' },
  { label: 'saved', path: '/saved' },
  { label: 'difficult', path: '/difficult' },
  { label: 'achievements', path: '/achievements' },
  { label: 'statistics', path: '/statistics' },
  { label: 'settings', path: '/settings' },
  { label: 'tts', path: '/settings/tts' },
  { label: 'offline', path: '/settings/offline' },
  { label: 'level', path: '/level/A1' },
  { label: 'unit', path: '/unit/u-a1-1' },
  { label: 'lesson', path: '/lesson/l-a1-01' },
  { label: 'word', path: '/word/en-a1-0360' },
  { label: 'session', path: '/session', session: true },
  { label: 'results', path: '/results' },
  { label: 'library redirect', path: '/library' },
  { label: 'not found', path: '/this-route-does-not-exist' },
];

async function seed(page: Page) {
  await seedV4(page, { due: 4, overdue: 4, lastResult: reviewResult() });
}

async function openRoute(page: Page, route: Phase8Route) {
  if (route.session) {
    await page.goto('/review');
    await waitForLaunch(page);
    const start = page.getByRole('button', { name: /^Review \d+ words?$/ });
    if (await start.isVisible().catch(() => false)) {
      await start.click();
    } else {
      const resume = page.getByRole('button', { name: /Resume session|Start review/ });
      if (await resume.isVisible().catch(() => false)) await resume.click();
    }
    await expect(page).toHaveURL(/\/session$/);
    await waitForLaunch(page);
    return;
  }
  await page.goto(route.path);
  await waitForLaunch(page);
}

test('320px at 200% text keeps the Today goal badge inside the viewport', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 700 });
  await seed(page);
  await openV4(page, '/home');
  await page.evaluate(() => {
    document.documentElement.style.fontSize = '200%';
    window.dispatchEvent(new Event('resize'));
  });
  await page.waitForTimeout(400);

  const audit = await page.evaluate(() => {
    const goal = [...document.querySelectorAll<HTMLElement>('div')].find(
      (element) =>
        element.children.length === 0 &&
        /^\d+ to the goal$|^Goal met$/.test((element.textContent ?? '').trim())
    );
    const rect = goal?.getBoundingClientRect();
    const overdue = [...document.querySelectorAll<HTMLElement>('div')].find(
      (element) => element.children.length === 0 && /^\d+ overdue$/.test((element.textContent ?? '').trim())
    );
    const overdueRect = overdue?.getBoundingClientRect();
    const header = document.querySelector<HTMLElement>('[data-testid="page-header-bar"]');
    return {
      width: window.innerWidth,
      font: Number.parseFloat(getComputedStyle(document.documentElement).fontSize),
      overflow:
        Math.max(document.documentElement.scrollWidth, document.body.scrollWidth) - window.innerWidth,
      goal: rect ? { left: rect.left, right: rect.right, height: rect.height } : null,
      overdue: overdueRect ? { left: overdueRect.left, right: overdueRect.right } : null,
      header: header ? { client: header.clientHeight, scroll: header.scrollHeight } : null,
    };
  });

  expect(audit.font).toBe(32);
  expect(audit.overflow).toBeLessThanOrEqual(1);
  expect(audit.goal).not.toBeNull();
  expect(audit.goal!.left).toBeGreaterThanOrEqual(0);
  expect(audit.goal!.right).toBeLessThanOrEqual(audit.width + 1);
  expect(audit.goal!.height).toBeGreaterThanOrEqual(16);
  expect(audit.overdue).not.toBeNull();
  expect(audit.overdue!.left).toBeGreaterThanOrEqual(0);
  expect(audit.overdue!.right).toBeLessThanOrEqual(audit.width + 1);
  expect(audit.header).not.toBeNull();
  expect(audit.header!.scroll).toBeLessThanOrEqual(audit.header!.client + 2);
});

test('browser back and forward preserve the selected tab, and reload keeps it', async ({ page }) => {
  await seed(page);
  await openV4(page, '/home');
  const homeTab = page.getByRole('tab', { name: 'Home', exact: true });
  const learnTab = page.getByRole('tab', { name: 'Learn', exact: true });

  await learnTab.click();
  await expect(page).toHaveURL(/\/learn$/);
  await expect(learnTab).toHaveAttribute('aria-selected', 'true');

  await page.goBack();
  await expect(page).toHaveURL(/\/home$/);
  await expect(homeTab).toHaveAttribute('aria-selected', 'true');

  await page.goForward();
  await expect(page).toHaveURL(/\/learn$/);
  await expect(learnTab).toHaveAttribute('aria-selected', 'true');

  await page.goto('/practice');
  await waitForLaunch(page);
  await page.reload();
  await waitForLaunch(page);
  await expect(page.getByRole('tab', { name: 'Practice', exact: true })).toHaveAttribute(
    'aria-selected',
    'true'
  );
});

test('lesson, word and settings deep links survive a cold load and a reload', async ({ page }) => {
  await seed(page);
  const cases = [
    { path: '/lesson/l-a1-01', text: 'Lesson 1' },
    { path: '/word/en-a1-0896', text: 'شب بخیر' },
    { path: '/settings/offline', text: 'Offline cache' },
  ];

  for (const entry of cases) {
    await page.goto(entry.path);
    await waitForLaunch(page);
    await expect(page.getByText(entry.text, { exact: false }).first()).toBeVisible();
    await page.reload();
    await waitForLaunch(page);
    await expect(page).toHaveURL(new RegExp(`${entry.path.replace(/[/.]/g, '\\$&')}$`));
    await expect(page.getByText(entry.text, { exact: false }).first()).toBeVisible();
    await expect(page.getByRole('button', { name: 'Go back' })).toBeVisible();
  }
});

test('a started review survives a new browser context at its deep link', async ({
  page,
  context,
  browser,
}) => {
  await seed(page);
  await openV4(page, '/review');
  await page.getByRole('button', { name: /^Review \d+ words?$/ }).click();
  await expect(page).toHaveURL(/\/session$/);
  await waitForLaunch(page);
  await expect(page.getByRole('button', { name: 'Show answer' })).toBeVisible();

  const state = await context.storageState();
  const cold = await browser.newContext({ storageState: state, viewport: { width: 390, height: 844 } });
  const coldPage = await cold.newPage();
  await coldPage.goto('/session');
  await waitForLaunch(coldPage);
  await expect(coldPage.getByRole('button', { name: 'Show answer' })).toBeVisible();
  await cold.close();
});

test('a sheet traps focus, closes on Escape, restores its trigger and locks the page', async ({
  page,
}) => {
  await seed(page);
  await openV4(page, '/settings/tts');
  const beforeOverflow = await page.evaluate(() => getComputedStyle(document.body).overflow);
  const trigger = page.getByText('Front language', { exact: true });
  await trigger.click();

  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  await expect(dialog).toHaveAttribute('aria-label', 'Front language');
  await expect
    .poll(() => page.evaluate(() => getComputedStyle(document.body).overflow))
    .toMatch(/hidden|clip/);

  for (let step = 0; step < 16; step += 1) {
    expect(
      await page.evaluate(() =>
        Boolean(document.querySelector('[role="dialog"]')?.contains(document.activeElement))
      ),
      `focus escaped the sheet on tab ${step + 1}`
    ).toBe(true);
    await page.keyboard.press('Tab');
  }

  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect
    .poll(() => page.evaluate(() => getComputedStyle(document.body).overflow))
    .toBe(beforeOverflow);
  await expect
    .poll(() =>
      page.evaluate(() => {
        const active = document.activeElement as HTMLElement | null;
        return (active?.getAttribute('aria-label') ?? active?.textContent ?? '').trim();
      })
    )
    .toContain('Front language');
});

test('Persian text is an isolated RTL run with its punctuation intact', async ({ page }) => {
  await seed(page);
  await openV4(page, '/word/en-a1-0896');
  const persian = page.locator('[lang="fa"]').first();
  await expect(persian).toHaveAttribute('dir', 'rtl');
  await expect(persian).toContainText('شب بخیر (معمولاً قبل از خواب)');

  const style = await persian.evaluate((element) => {
    const computed = getComputedStyle(element);
    const rect = element.getBoundingClientRect();
    return {
      direction: computed.direction,
      unicodeBidi: computed.unicodeBidi,
      align: computed.textAlign,
      left: rect.left,
      right: rect.right,
    };
  });
  expect(style.direction).toBe('rtl');
  expect(style.unicodeBidi).toBe('isolate');
  // The bilingual card keeps both languages on the same left edge; the bidi
  // algorithm still orders the Persian glyphs and punctuation right-to-left.
  expect(style.align).toBe('left');
  expect(style.left).toBeGreaterThanOrEqual(0);
  expect(style.right).toBeLessThanOrEqual(390);
});

test('reduced motion leaves no running animation and content is already usable', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await seed(page);
  await openV4(page, '/learn');
  await page.waitForTimeout(500);

  const state = await page.evaluate(() => ({
    running: document
      .getAnimations()
      .filter((animation) => animation.playState === 'running').length,
    bodyText: document.querySelector('[data-testid="screen-body"]')?.textContent?.trim().length ?? 0,
    selectedTab: document.querySelector('[role="tab"][aria-selected="true"]')?.textContent?.trim(),
  }));
  expect(state.running).toBe(0);
  expect(state.bodyText).toBeGreaterThan(20);
  expect(state.selectedTab).toContain('Learn');
});

test('the exported document opts into display-cut safe areas and landscape keeps its controls', async ({
  page,
}) => {
  await seed(page);

  await page.goto('/home');
  await waitForLaunch(page);
  await expect(page.locator('meta[name="viewport"]')).toHaveAttribute('content', /viewport-fit=cover/);

  await page.setViewportSize({ width: 844, height: 390 });
  for (const path of ['/home', '/session', '/settings/offline']) {
    await page.goto(path);
    await waitForLaunch(page);
    const overflow = await page.evaluate(
      () => Math.max(document.documentElement.scrollWidth, document.body.scrollWidth) - innerWidth
    );
    expect(overflow, `${path} overflows in landscape`).toBeLessThanOrEqual(1);
    const controls = await page.evaluate(() =>
      [...document.querySelectorAll<HTMLElement>('button, a[href], [role="button"], [role="tab"]')]
        .filter((element) => {
          const rect = element.getBoundingClientRect();
          return rect.width > 0 && rect.height > 0;
        })
        .map((element) => {
          const rect = element.getBoundingClientRect();
          return {
            name: (element.getAttribute('aria-label') ?? element.textContent ?? '').trim().slice(0, 45),
            left: rect.left,
            right: rect.right,
          };
        })
        .filter((entry) => entry.left < -1 || entry.right > innerWidth + 1)
    );
    expect(controls, `${path} has controls outside the landscape viewport`).toEqual([]);
  }
});

test('a corrupt storage root is preserved and offers a retry', async ({ page }) => {
  const raw = '{"version":4,"learning":';
  await page.addInitScript((entry) => localStorage.setItem(entry.key, entry.raw), {
    key: V4_KEY,
    raw,
  });
  await page.goto('/home');

  await expect(page.getByText(/Couldn.t open your library/)).toBeVisible({ timeout: 30_000 });
  await expect(page.getByRole('button', { name: 'Try again' })).toBeVisible();
  // Recovery must never replace the unreadable bytes with a fresh library.
  expect(await page.evaluate((key) => localStorage.getItem(key), V4_KEY)).toBe(raw);
});

test('empty and invalid states always offer a way out', async ({ page }) => {
  await page.goto('/results');
  await waitForLaunch(page);
  await expect(page.getByText('No result to show', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Go to Home' })).toBeVisible();

  for (const entry of [
    { path: '/word/not-a-word', text: 'That word is not in the curriculum', action: 'Open dictionary' },
    { path: '/lesson/not-a-lesson', text: 'That lesson does not exist', action: 'Go to Learn' },
    { path: '/unit/not-a-unit', text: 'That unit does not exist', action: 'Go to Learn' },
    { path: '/level/Z9', text: 'That level does not exist', action: 'Go to Learn' },
  ]) {
    await page.goto(entry.path);
    await waitForLaunch(page);
    await expect(page.getByText(entry.text, { exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: entry.action })).toBeVisible();
  }
});

for (const width of WIDTHS) {
  test(`every route has zero axe violations at ${width}px`, async ({ page }) => {
    test.setTimeout(240_000);
    await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
    await seed(page);

    for (const route of ROUTES) {
      await openRoute(page, route);
      const result = await new AxeBuilder({ page })
        .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
        .analyze();
      const summary = result.violations.map((violation) => ({
        id: violation.id,
        impact: violation.impact,
        nodes: violation.nodes.map((node) => node.target.join(' ')),
      }));
      expect(summary, `${route.label} at ${width}: ${JSON.stringify(summary)}`).toEqual([]);
    }
  });

  test(`every route keeps 44px targets at ${width}px`, async ({ page }) => {
    test.setTimeout(180_000);
    await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
    await seed(page);

    for (const route of ROUTES) {
      await openRoute(page, route);
      const undersized = await page.evaluate(() =>
        [...document.querySelectorAll<HTMLElement>(
          'a[href], button, [role="button"], [role="switch"], [role="tab"], [role="menuitem"]'
        )]
          .filter((element) => {
            const rect = element.getBoundingClientRect();
            const style = getComputedStyle(element);
            return (
              rect.width > 0 &&
              rect.height > 0 &&
              style.visibility !== 'hidden' &&
              style.display !== 'none'
            );
          })
          .map((element) => {
            const rect = element.getBoundingClientRect();
            return {
              name: (element.getAttribute('aria-label') ?? element.textContent ?? '')
                .trim()
                .slice(0, 60),
              width: Math.round(rect.width),
              height: Math.round(rect.height),
            };
          })
          .filter((entry) => entry.width < 44 || entry.height < 44)
      );
      expect(undersized, `${route.label} at ${width}: ${JSON.stringify(undersized)}`).toEqual([]);
    }
  });
}

test('keyboard visits visible controls with a ring on every stop', async ({ page }) => {
  await seed(page);
  for (const path of ['/home', '/settings', '/settings/tts', '/dictionary', '/session']) {
    if (path === '/session') {
      await page.goto('/review');
      await waitForLaunch(page);
      await page.getByRole('button', { name: /^Review \d+ words?$/ }).click();
      await waitForLaunch(page);
    } else {
      await page.goto(path);
      await waitForLaunch(page);
    }

    const seen: { name: string; ring: boolean }[] = [];
    for (let step = 0; step < 45; step += 1) {
      await page.keyboard.press('Tab');
      const focus = await page.evaluate(() => {
        const element = document.activeElement as HTMLElement | null;
        if (!element || element === document.body) return null;
        const style = getComputedStyle(element);
        return {
          name: (element.getAttribute('aria-label') ?? element.textContent ?? '')
            .trim()
            .replace(/\s+/g, ' ')
            .slice(0, 60),
          ring:
            (parseFloat(style.outlineWidth) || 0) > 0 &&
            style.outlineStyle !== 'none' &&
            style.outlineColor !== 'transparent',
        };
      });
      if (!focus) break;
      seen.push(focus);
      expect(focus.ring, `${path}: focus ring missing on “${focus.name}”`).toBe(true);
    }
    expect(seen.length, `${path}: keyboard reached too few controls`).toBeGreaterThan(3);
  }
});
