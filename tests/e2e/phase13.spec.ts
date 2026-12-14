import { test, expect, type Page } from '@playwright/test';
import { openV4, reviewResult, seedV4, waitForLaunch } from './v4';

/**
 * Phase 13 web checks.
 *
 * These are the release checks that need no device:
 *   - Home → review → Results → Home with only Tab and Enter, and a visible
 *     focus ring on every stop.
 *   - 200% text on Home, Learn, session, Results, Dictionary and Profile at
 *     390px: no clipped text, no controls outside the column and no overlap.
 *   - 320 / 390 / 768 / 1024 / 1440: no horizontal overflow, clipping or
 *     controls outside the viewport.
 *
 * The floating tab dock is intentionally layered over scrolling content, so
 * it is excluded from control-overlap detection; it is still included in the
 * out-of-viewport check.
 */

test.use({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });

const ROUTES = ['/home', '/learn', '/dictionary', '/profile', '/results'];

type FocusStop = {
  tag: string;
  role: string | null;
  name: string;
  outlineWidth: number;
  outlineStyle: string;
  width: number;
  height: number;
};

async function focused(page: Page): Promise<FocusStop | null> {
  return page.evaluate(() => {
    const element = document.activeElement as HTMLElement | null;
    if (!element || element === document.body) return null;
    const style = getComputedStyle(element);
    const rect = element.getBoundingClientRect();
    return {
      tag: element.tagName,
      role: element.getAttribute('role'),
      name: (element.getAttribute('aria-label') ?? element.textContent ?? '')
        .trim()
        .replace(/\s+/g, ' ')
        .slice(0, 90),
      outlineWidth: parseFloat(style.outlineWidth) || 0,
      outlineStyle: style.outlineStyle,
      width: Math.round(rect.width),
      height: Math.round(rect.height),
    };
  });
}

async function tabTo(page: Page, name: RegExp, seen: FocusStop[]): Promise<FocusStop> {
  for (let step = 0; step < 45; step += 1) {
    await page.keyboard.press('Tab');
    const stop = await focused(page);
    if (!stop) continue;
    seen.push(stop);
    expect(
      stop.outlineWidth > 0 && stop.outlineStyle !== 'none',
      `focus ring missing on ${stop.tag} “${stop.name}”`
    ).toBe(true);
    if (name.test(stop.name)) return stop;
  }
  throw new Error(`Keyboard never reached ${name}`);
}

test('keyboard-only Home → review → Results → Home keeps a ring on every stop', async ({
  page,
}) => {
  await seedV4(page, { due: 4, overdue: 4 });
  await openV4(page, '/home');

  const seen: FocusStop[] = [];
  await tabTo(page, /Start review/, seen);
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/\/session$/);

  for (let round = 0; round < 4; round += 1) {
    await tabTo(page, /^Show answer$/, seen);
    await page.keyboard.press('Enter');
    await tabTo(page, /^Good,/, seen);
    await page.keyboard.press('Enter');
  }

  await expect(page).toHaveURL(/\/results$/);
  await expect(page.getByText('Review complete', { exact: true })).toBeVisible();
  await tabTo(page, /^Back to Today$/, seen);
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/\/home$/);
  await expect(page.getByRole('tab', { name: 'Today', exact: true })).toHaveAttribute(
    'aria-selected',
    'true'
  );

  expect(seen.length).toBeGreaterThan(8);
});

type LayoutIssue = {
  kind: 'overflow' | 'clipped' | 'outside' | 'overlap';
  detail: string;
};

async function layoutIssues(page: Page): Promise<LayoutIssue[]> {
  await page.waitForTimeout(500);
  await page.evaluate(() => document.fonts.ready);
  return page.evaluate(() => {
    const issues: LayoutIssue[] = [];
    const overflow =
      Math.max(document.documentElement.scrollWidth, document.body.scrollWidth) - window.innerWidth;
    if (overflow > 1) issues.push({ kind: 'overflow', detail: `${overflow}px` });

    const visible = (element: Element) => {
      const rect = element.getBoundingClientRect();
      const style = getComputedStyle(element);
      return (
        rect.width > 0 &&
        rect.height > 0 &&
        style.visibility !== 'hidden' &&
        style.display !== 'none'
      );
    };

    const main = document.querySelector('[role="main"]');
    const leaves = main
      ? [...main.querySelectorAll('*')].filter(
          (element) =>
            element.children.length === 0 &&
            (element.textContent ?? '').trim().length > 1 &&
            !element.closest('[aria-hidden="true"]') &&
            visible(element)
        )
      : [];
    for (const element of leaves) {
      const style = getComputedStyle(element);
      const clips = style.overflow.includes('hidden') || style.overflow.includes('clip');
      if (
        clips &&
        (element.scrollWidth > element.clientWidth + 2 ||
          element.scrollHeight > element.clientHeight + 2)
      ) {
        issues.push({
          kind: 'clipped',
          detail: `${(element.textContent ?? '').trim().replace(/\s+/g, ' ').slice(0, 45)} (${element.clientWidth}x${element.clientHeight} < ${element.scrollWidth}x${element.scrollHeight})`,
        });
      }
    }

    const controls = [
      ...document.querySelectorAll<HTMLElement>(
        'button, a[href], [role="button"], [role="tab"], [role="switch"], input'
      ),
    ].filter(visible);

    for (const control of controls) {
      const rect = control.getBoundingClientRect();
      if (rect.left < -1 || rect.right > window.innerWidth + 1) {
        issues.push({
          kind: 'outside',
          detail: `${(control.getAttribute('aria-label') ?? control.textContent ?? '').trim().slice(0, 45)} at ${Math.round(rect.left)}…${Math.round(rect.right)}`,
        });
      }
    }

    const layered = controls.filter(
      (control) => !control.closest('nav, [role="navigation"], [role="tablist"]')
    );
    for (let first = 0; first < layered.length; first += 1) {
      for (let second = first + 1; second < layered.length; second += 1) {
        const a = layered[first];
        const b = layered[second];
        if (a.contains(b) || b.contains(a)) continue;
        const ra = a.getBoundingClientRect();
        const rb = b.getBoundingClientRect();
        const width = Math.min(ra.right, rb.right) - Math.max(ra.left, rb.left);
        const height = Math.min(ra.bottom, rb.bottom) - Math.max(ra.top, rb.top);
        if (width > 4 && height > 4) {
          issues.push({
            kind: 'overlap',
            detail: `${(a.getAttribute('aria-label') ?? a.textContent ?? '').trim().slice(0, 30)} / ${(b.getAttribute('aria-label') ?? b.textContent ?? '').trim().slice(0, 30)} (${Math.round(width)}x${Math.round(height)})`,
          });
        }
      }
    }
    return issues;
  });
}

test('200% text at 390 keeps all six surfaces readable', async ({ page }) => {
  await seedV4(page, { due: 4, overdue: 4, lastResult: reviewResult() });

  for (const route of ROUTES) {
    await page.goto(route);
    await waitForLaunch(page);
    await page.evaluate(() => {
      document.documentElement.style.fontSize = '200%';
    });
    await page.waitForTimeout(400);
    expect(await layoutIssues(page), `${route} at 200% text`).toEqual([]);
  }

  await page.goto('/home');
  await waitForLaunch(page);
  await page.getByRole('button', { name: 'Start review' }).click();
  await expect(page).toHaveURL(/\/session$/);
  await page.evaluate(() => {
    document.documentElement.style.fontSize = '200%';
  });
  await page.waitForTimeout(400);
  // The session header changes shape when the app learns the new text size.
  // WebKit learns it on its own one-second witness (see `useTextScale`), and
  // commits the row's wrap a moment after that, so the page is asked until it
  // has settled rather than at one instant. The assertion is unchanged: the
  // settled page must report no issue at all.
  await expect
    .poll(async () => layoutIssues(page), {
      timeout: 10_000,
      message: '/session at 200% text',
    })
    .toEqual([]);
});

const WIDTHS = [320, 390, 768, 1024, 1440];

// One test per width, the way the phase 8 sweeps below the phone breakpoint are
// written. Each width loads all five routes on the dev server, so the whole
// sweep was 25 navigations inside one 90 s test budget: 1.1m on a cold local
// server, and past 90 s on CI, which reported it as "page.goto ... Test timeout
// of 90000ms exceeded" mid-navigation with no assertion failing. One width is
// five loads, and the budget below leaves room for a slow first compile.
for (const width of WIDTHS) {
  test(`${width}px has no responsive breaks`, async ({ page }) => {
    test.setTimeout(120_000);
    await seedV4(page, { due: 4, overdue: 4, lastResult: reviewResult() });
    await page.setViewportSize({ width, height: 900 });

    for (const route of ROUTES) {
      await page.goto(route);
      await waitForLaunch(page);
      expect(await layoutIssues(page), `${route} at ${width}px`).toEqual([]);
    }
  });
}
