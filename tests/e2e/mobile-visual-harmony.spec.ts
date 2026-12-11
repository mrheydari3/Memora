import { expect, test, type Page } from '@playwright/test';

import { choiceSession, seedSession, settle } from './session-fixtures';
import { openV4, seedV4 } from './v4';

/**
 * Mobile Visual Harmony — the 4.4.2 regression guards.
 *
 * Each test pins one defect fixed in this release, at the phone width where it
 * showed. They measure the layout the way the audit did (boxes and text runs),
 * so a future change that brings the defect back fails here rather than in a
 * screenshot review nobody runs.
 */

const OPTIONS = [
  { id: 'en-a1-0001', text: 'سلام و درود، وقتی کسی را می‌بینید یا با او آشنا می‌شوید می‌گویید', correct: true },
  { id: 'en-a1-0002', text: 'خداحافظ، برای وقتی که از کسی جدا می‌شوید', correct: false },
  { id: 'en-a1-0003', text: 'بله', correct: false },
  { id: 'en-a1-0004', text: 'نه، ممنون', correct: false },
];

/** Text that is clipped by its own box prints an ellipsis or loses its end. */
async function clippedText(page: Page, testId: string): Promise<string[]> {
  return page.evaluate((id) => {
    const out: string[] = [];
    for (const node of document.querySelectorAll<HTMLElement>(`[data-testid="${id}"] *`)) {
      const style = getComputedStyle(node);
      if (!style.textOverflow.includes('ellipsis') && style.overflow !== 'hidden') continue;
      if (node.scrollWidth > node.clientWidth + 1) out.push((node.textContent ?? '').trim());
    }
    return out;
  }, testId);
}

test('a settings hero label is never clipped at 320', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await seedV4(page);
  await openV4(page, '/settings');
  await settle(page);

  // The three ledger cells share 240px. Each label must draw in full: the old
  // single-line clamp printed "Words s…", "Lessons…" and "Ready t…".
  const labels = await page.evaluate(() => {
    const hero = document.querySelector('[data-testid="settings-hero"]');
    if (!hero) throw new Error('the settings hero is not mounted');
    const texts = [...hero.querySelectorAll('*')].filter(
      (node) => node.children.length === 0 && (node.textContent ?? '').trim().length > 0
    );
    return texts.map((node) => {
      const element = node as HTMLElement;
      const style = getComputedStyle(element);
      return {
        text: (element.textContent ?? '').trim(),
        clipped:
          (style.textOverflow.includes('ellipsis') || style.overflow === 'hidden') &&
          element.scrollWidth > element.clientWidth + 1,
      };
    });
  });
  expect(labels.map((label) => label.text)).toEqual(
    expect.arrayContaining(['Words started', 'Lessons done', 'Ready to review'])
  );
  expect(labels.filter((label) => label.clipped)).toEqual([]);
});

test('a settings chapter title is the page headline, not a v3 uppercase label', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await seedV4(page);
  await openV4(page, '/settings');
  await settle(page);

  const size = await page.evaluate(() => {
    const heading = [...document.querySelectorAll('[role="heading"]')].find(
      (node) => (node.textContent ?? '').trim() === 'Study'
    );
    if (!heading) throw new Error('the Study chapter is not mounted');
    const style = getComputedStyle(heading);
    return {
      pixels: parseFloat(style.fontSize),
      transform: style.textTransform,
    };
  });
  // 4.4.2 drew the chapter as a 20px sentence-case headline, like every other
  // section title; it used to be a 12px uppercase label in the v3 language.
  expect(size.pixels).toBeGreaterThanOrEqual(18);
  expect(size.transform).toBe('none');
});

test('three statistics share one row at 320 instead of leaving an orphan', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await seedV4(page);
  await openV4(page, '/profile');
  await settle(page);

  const tops = await page.evaluate(() => {
    const labels = ['Words started', 'Mastered', 'Ready to review'];
    const found = labels.map((label) => {
      const node = [...document.querySelectorAll('*')].find(
        (candidate) =>
          candidate.children.length === 0 && (candidate.textContent ?? '').trim() === label
      );
      if (!node) throw new Error(`${label} is not mounted`);
      return Math.round(node.getBoundingClientRect().top);
    });
    return found;
  });
  expect(new Set(tops).size, 'the three figures sit on one line').toBe(1);
});

test('the four answer tiles fill the column under them', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await seedSession(page, choiceSession('en-a1-0001', OPTIONS, 'hello'));
  await openV4(page, '/session');
  await expect(page.getByTestId('choice-options')).toBeVisible();
  await settle(page);

  const geometry = await page.evaluate(() => {
    const list = document.querySelector<HTMLElement>('[data-testid="choice-options"]');
    if (!list) throw new Error('the answer grid is not mounted');
    const tiles = [...list.querySelectorAll<HTMLElement>('[role="radio"]')];
    const last = tiles[tiles.length - 1];
    return {
      tiles: tiles.length,
      // Spare height under the last tile used to sit empty while the grid
      // itself reserved the space.
      gapUnderLast: Math.round(list.getBoundingClientRect().bottom - last.getBoundingClientRect().bottom),
    };
  });
  expect(geometry.tiles).toBe(4);
  expect(geometry.gapUnderLast).toBeLessThanOrEqual(8);
});

test('every mobile route carries one h1', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await seedV4(page);
  for (const path of ['/home', '/learn', '/practice', '/profile', '/review', '/results', '/word/en-a1-0001', '/unit/u-a1-1', '/lesson/l-a1-01']) {
    await openV4(page, path);
    await settle(page);
    const levels = await page.evaluate(() =>
      [...document.querySelectorAll('[role="heading"][aria-level="1"]')].map(
        (node) => (node.textContent ?? '').trim()
      )
    );
    expect(levels, `${path} has one h1`).toHaveLength(1);
  }
});

test('a unit lesson row keeps its count on one line at 320', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await seedV4(page);
  await openV4(page, '/unit/u-a1-1');
  await settle(page);

  // The row used to put a wide labelled button beside the name, so the count
  // wrapped and four rows read as one block. Each row is now its own control:
  // 56px tall, its meta in one run, and a name that says what the press does.
  const rows = await page.evaluate(() => {
    // The rows name themselves from their text, like Learn's rows.
    const buttons = [...document.querySelectorAll<HTMLElement>('[role="button"]')].filter((node) =>
      /^✓?\s*Lesson \d/.test((node.textContent ?? '').trim())
    );
    return buttons.map((row) => {
      const meta = [...row.querySelectorAll('*')].find((node) =>
        /^Words \d+–\d+ · \d+\/\d+ started$/.test((node.textContent ?? '').trim())
      ) as HTMLElement | undefined;
      return {
        label: (row.textContent ?? '').trim(),
        height: Math.round(row.getBoundingClientRect().height),
        metaLines: meta ? Math.round(meta.getBoundingClientRect().height / 17) : 0,
        metaClipped: meta ? meta.scrollWidth > meta.clientWidth + 1 : true,
      };
    });
  });

  expect(rows.length).toBeGreaterThanOrEqual(4);
  for (const row of rows) {
    expect(row.height, row.label).toBeGreaterThanOrEqual(56);
    expect(row.metaLines, row.label).toBe(1);
    expect(row.metaClipped, row.label).toBe(false);
  }
});

test('a storage notice takes its own room in the page at 320', async ({ page }) => {
  // 40 words, 28 answers: the library cannot move onto FSRS-7 in one piece, so
  // the scheduler says why. The row used to float above the dock; at 320 its
  // seven lines covered the very page it was about.
  await page.setViewportSize({ width: 320, height: 568 });
  await seedV4(page, { introduced: 40, due: 4, reviews: 28 });
  await openV4(page, '/settings');
  await settle(page);

  const notice = page.getByTestId('engine-setup-notice');
  await expect(notice).toBeVisible({ timeout: 30_000 });

  const geometry = await page.evaluate(() => {
    const row = document.querySelector('[data-testid="engine-setup-notice"]') as HTMLElement | null;
    const scroll = document.querySelector('[data-testid="screen-scroll"]') as HTMLElement | null;
    const hero = document.querySelector('[data-testid="settings-hero"]') as HTMLElement | null;
    if (!row || !scroll || !hero) throw new Error('the notice, the body or the hero is missing');
    const r = row.getBoundingClientRect();
    const h = hero.getBoundingClientRect();
    const overlaps =
      r.top < h.bottom && h.top < r.bottom && r.left < h.right && h.left < r.right;
    return {
      insideBody: scroll.contains(row),
      overlaps,
      aboveFold: r.top < 0 || r.bottom > window.innerHeight,
      height: Math.round(r.height),
      parentOverflowY: getComputedStyle(scroll).overflowY,
    };
  });

  // In the page, not over it: the row is a child of the scrolling body, it does
  // not touch the hero, and the body scrolls instead of clipping it.
  expect(geometry.insideBody, 'the notice is a child of the page body').toBe(true);
  expect(geometry.overlaps, 'the notice covers the Settings hero').toBe(false);
  expect(geometry.parentOverflowY).toBe('auto');
  expect(geometry.height).toBeGreaterThanOrEqual(44);
  expect(geometry.aboveFold, 'the notice is clipped by the viewport').toBe(false);
});

test('the dictionary keeps its filters to two rails at 320', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await seedV4(page);
  await openV4(page, '/dictionary');
  await settle(page);

  const rails = page.locator('[aria-label="Filter words by state"], [aria-label="Filter words by level"]');
  await expect(rails).toHaveCount(2);

  const geometry = await page.evaluate(() => {
    const out: { label: string; height: number; chips: number; short: number }[] = [];
    for (const label of ['Filter words by state', 'Filter words by level']) {
      const rail = document.querySelector(`[aria-label="${label}"]`) as HTMLElement | null;
      if (!rail) continue;
      const chips = [...rail.querySelectorAll('button')];
      out.push({
        label,
        height: Math.round(rail.getBoundingClientRect().height),
        chips: chips.length,
        short: chips.filter((chip) => chip.getBoundingClientRect().height < 44).length,
      });
    }
    return out;
  });

  // Every group is one sideways rail: one chip tall, never a stack of rows.
  expect(geometry.map((rail) => rail.label)).toEqual([
    'Filter words by state',
    'Filter words by level',
  ]);
  expect(geometry.map((rail) => rail.chips)).toEqual([4, 6]);
  for (const rail of geometry) {
    expect(rail.height, `${rail.label} is one row`).toBeLessThan(64);
    expect(rail.short, `${rail.label} keeps 44px targets`).toBe(0);
  }
});

test('a unit lesson row names the action and the lesson at 320', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await seedV4(page);
  await openV4(page, '/unit/u-a1-1');
  await settle(page);

  const rows = await page.evaluate(() =>
    [...document.querySelectorAll<HTMLElement>('[role="button"]')]
      .map((node) => node.getAttribute('aria-label') ?? '')
      .filter((name) => /lesson · Lesson \d/.test(name))
  );

  // The action comes first, and both visible runs are still in the name, which
  // is what WCAG 2.5.3 asks for (label in name).
  expect(rows.length).toBeGreaterThanOrEqual(4);
  for (const name of rows) {
    expect(name).toMatch(
      /^(Start|Resume|Practise) this lesson · Lesson \d Words \d+–\d+ · \d+\/\d+ started$/
    );
  }
});
