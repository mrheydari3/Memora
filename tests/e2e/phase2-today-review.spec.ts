import { expect, test, type Page } from '@playwright/test';

import { V4_KEY, buildV4Root, openV4, seedV4, waitForLaunch } from './v4';
import { settle } from './session-fixtures';

/**
 * Phase 2 acceptance — Today and the review door (docs/ui-redesign-5.0.md §
 * "Phase 2 — Today and the review door", measured rows only).
 *
 * Each test measures one row of that table. The A/B research row is not here: it
 * needs participants on real phones and a local log, neither of which a browser
 * test can supply (§2.4).
 */

/** Every leaf text node that states the number, with its nearest test id. */
async function numberPrints(page: Page, value: number): Promise<{ text: string; id: string | null }[]> {
  return page.evaluate((wanted) => {
    const matches: { text: string; id: string | null }[] = [];
    const pattern = new RegExp(`(^|\\D)${wanted}(\\D|$)`);
    for (const element of Array.from(document.body.querySelectorAll('*'))) {
      if (element.children.length > 0) continue;
      const text = (element.textContent ?? '').trim();
      if (!pattern.test(text)) continue;
      matches.push({
        text,
        id: element.closest('[data-testid]')?.getAttribute('data-testid') ?? null,
      });
    }
    return matches;
  }, value);
}

test.use({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });

test('one number: Today, /review and You each print the due count once', async ({ page }) => {
  await seedV4(page, { introduced: 12, due: 3, overdue: 0, reviews: 12 });
  await openV4(page, '/home');
  await settle(page);

  // The hero figure is the count; the pill repeats it as its own action label.
  // No other node on the page states it: not the quiet row, not the goal, not a
  // tag (plan §1.3 B2).
  await expect(page.getByTestId('today-review-figure')).toHaveText('3');
  await expect(page.getByTestId('today-review-pill')).toHaveAccessibleName('Review 3 due words');
  const onToday = await numberPrints(page, 3);
  const allowed = new Set(['today-review-figure', 'today-review-pill']);
  expect(onToday.filter((node) => !allowed.has(node.id ?? ''))).toEqual([]);

  await openV4(page, '/review');
  await settle(page);
  const onReview = await numberPrints(page, 3);
  expect(onReview.map((node) => node.text)).toEqual(['Review 3 words']);

  await openV4(page, '/profile');
  await settle(page);
  // 5.0 took the due count off You (plan B19, Phase 5): the page carries three
  // figures, and a due number on the tab with no review action was a dead end.
  const onYou = await numberPrints(page, 3);
  expect(onYou).toHaveLength(0);
  await expect(page.getByText('Ready to review', { exact: true })).toHaveCount(0);
});

test('one tap: Today starts the review, and the pill opens the review page', async ({ page }) => {
  await seedV4(page, { introduced: 12, due: 3, overdue: 0, reviews: 12 });
  await openV4(page, '/home');
  await settle(page);

  await page.getByTestId('today-review-pill').click();
  await expect(page).toHaveURL(/\/review$/);
  await expect(page.getByRole('heading', { name: 'Words to review' })).toBeVisible();

  await page.getByRole('button', { name: 'Go back' }).click();
  await expect(page).toHaveURL(/\/home$/);

  const hero = page.getByRole('button', { name: 'Start review' });
  await hero.click();
  await expect(page).toHaveURL(/\/session$/);
});

test('two taps or fewer from Learn, Practice and You', async ({ browser }) => {
  for (const [tab, path] of [
    ['Learn', '/learn'],
    ['Practice', '/practice'],
    ['You', '/profile'],
  ] as const) {
    // A fresh context per tab: the previous round leaves a resumable session
    // behind, and the dock's Today would then show Resume instead of the plan.
    const context = await browser.newContext({
      viewport: { width: 390, height: 844 },
      reducedMotion: 'reduce',
    });
    const page = await context.newPage();
    await seedV4(page, { introduced: 12, due: 3, overdue: 0, reviews: 12 });
    await openV4(page, path);
    await settle(page);

    // From any other tab: the dock's Today, then its one action.
    let taps = 1;
    await page.getByRole('tab', { name: 'Today', exact: true }).click();
    await settle(page);
    taps += 1;
    await page.getByRole('button', { name: 'Start review' }).first().click();

    await expect(page).toHaveURL(/\/session$/, { timeout: 15_000 });
    expect(taps, `${tab} reaches a live review in ${taps} taps`).toBeLessThanOrEqual(2);
    await context.close();
  }
});

test('above the fold: the pill is whole at 320 × 700 with 200 % text', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 700 });
  await seedV4(page, { introduced: 12, due: 3, overdue: 0, reviews: 12 });
  await openV4(page, '/home');
  await settle(page);

  await page.evaluate(() => {
    document.documentElement.style.fontSize = '200%';
    window.dispatchEvent(new Event('resize'));
  });
  await settle(page);

  const pill = page.getByTestId('today-review-pill');
  await expect(pill).toBeVisible();
  const box = (await pill.boundingBox())!;
  expect(box.y).toBeGreaterThanOrEqual(0);
  expect(box.y + box.height).toBeLessThanOrEqual(700);
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(321);

  const onTop = await page.evaluate(() => {
    const element = document.querySelector('[data-testid="today-review-pill"]')!;
    const rect = element.getBoundingClientRect();
    const hit = document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2);
    return Boolean(hit && (hit === element || element.contains(hit)));
  });
  expect(onTop).toBe(true);
  expect(
    await page.getByTestId('screen-scroll').evaluate((node) => node.scrollTop)
  ).toBe(0);
  expect(
    await page.evaluate(
      () => Math.max(document.documentElement.scrollWidth, document.body.scrollWidth) - window.innerWidth
    )
  ).toBeLessThanOrEqual(1);
});

test('first run: "Your first lesson" and "Start Lesson 1", with no "Continue" and no "20 new words"', async ({
  page,
}) => {
  // A store that has never held a word: no memory, no lessons, no reviews.
  const root = JSON.parse(buildV4Root({ introduced: 0, due: 0, reviews: 0 })) as {
    learning: Record<string, unknown>;
  };
  root.learning.memory = {};
  root.learning.lessons = {};
  root.learning.reviews = [];
  root.learning.bookmarks = [];
  root.learning.practice = [];
  root.learning.newByDay = {};
  await page.addInitScript(
    ({ key, value }) => {
      if (!localStorage.getItem(key)) localStorage.setItem(key, value);
    },
    { key: V4_KEY, value: JSON.stringify(root) }
  );

  await openV4(page, '/home');
  await settle(page);

  await expect(page.getByRole('heading', { name: 'Your first lesson' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Start Lesson 1' })).toBeVisible();
  await expect(page.getByText('A1 · Lesson 1 · 12 words · about 4 min')).toBeVisible();

  const body = (await page.evaluate(() => document.body.innerText)).toLowerCase();
  expect(body).not.toContain('continue');
  expect(body).not.toContain('20 new words');
});

test('honest scroll: the hero button is fully visible at 390 × 844 without scrolling', async ({
  page,
}) => {
  await seedV4(page, { introduced: 12, due: 3, overdue: 0, reviews: 12 });
  await openV4(page, '/home');
  await settle(page);

  const button = page.getByRole('button', { name: 'Start review' });
  await expect(button).toBeVisible();
  const box = (await button.boundingBox())!;
  expect(box.y + box.height).toBeLessThanOrEqual(844);

  const scroll = await page.getByTestId('screen-scroll').evaluate((node) => node.scrollTop);
  expect(scroll).toBe(0);

  const onTop = await page.evaluate(() => {
    const element = document.querySelector('[aria-label="Start review"]')!;
    const rect = element.getBoundingClientRect();
    const hit = document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2);
    return Boolean(hit && (hit === element || element.contains(hit)));
  });
  expect(onTop).toBe(true);
});

test('back from /review returns to Today, and a refreshed /review has a working back control', async ({
  page,
}) => {
  await seedV4(page, { introduced: 12, due: 3, overdue: 0, reviews: 12 });
  await openV4(page, '/home');
  await page.getByTestId('today-review-pill').click();
  await expect(page).toHaveURL(/\/review$/);

  await page.getByRole('button', { name: 'Go back' }).click();
  await expect(page).toHaveURL(/\/home$/);

  // A refreshed stack page has no history: its own control must still work.
  await page.goto('/review');
  await waitForLaunch(page);
  await page.reload();
  await waitForLaunch(page);
  await page.getByRole('button', { name: 'Go back' }).click();
  await expect(page).toHaveURL(/\/home$/);
});

test('offline is one quiet line under the hero, not a second banner', async ({ page }) => {
  await seedV4(page, { due: 4, overdue: 0, offline: true });
  await openV4(page, '/home');
  await settle(page);

  const line = page.getByTestId('today-offline');
  await expect(line).toBeVisible();
  await expect(line).toContainText(
    'Offline. Your curriculum, queue and progress are stored on this device.'
  );
  // It is a line in the flow, not an alert: nothing on Today announces a banner.
  await expect(page.getByRole('alert')).toHaveCount(0);
});
