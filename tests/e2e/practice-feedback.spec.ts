import { expect, test, type Page } from '@playwright/test';

import { STORE_KEY_PREFIX } from '../../services/storage/storeKeys';
import { openV4, seedV4 } from './v4';

/**
 * Bug 1 regression — Practice / Reverse Recall feedback.
 *
 * The old build drew the "Correct …" panel in the fixed session footer. The
 * footer grew by ~100 px after an answer and the fourth option slid underneath
 * it: unreadable and untappable on a phone. Hadi's words: "we dont need this".
 *
 * The contract this file locks:
 *
 *   1. the outcome is written inside the option row it belongs to: the correct
 *      row carries "Correct", the chosen-but-wrong row keeps "Not quite";
 *   2. no row is covered by the footer, at 390x844 and with the safe-area
 *      insets an installed PWA supplies (top 59, bottom 34 on a 15 Pro);
 *   3. the answers are still tapped the same way — nothing about how the card
 *      is answered changed.
 */

type Box = { top: number; bottom: number; left: number; right: number; width: number; height: number };

type Layout = {
  footer: Box;
  list: Box;
  radios: Box[];
  scrollHeight: number;
  scrollClientHeight: number;
  overflow: number;
};

async function layout(page: Page): Promise<Layout> {
  return page.evaluate(() => {
    const box = (element: Element) => {
      const rect = element.getBoundingClientRect();
      return {
        top: rect.top,
        bottom: rect.bottom,
        left: rect.left,
        right: rect.right,
        width: rect.width,
        height: rect.height,
      };
    };
    const list = document.querySelector<HTMLElement>('[data-testid="choice-options"]');
    const footer = document.querySelector<HTMLElement>('[data-testid="session-footer"]');
    const scroll = document.querySelector<HTMLElement>('[data-testid="screen-scroll"]');
    if (!list || !footer || !scroll) throw new Error('choice layout is not mounted');
    return {
      list: box(list),
      footer: box(footer),
      radios: [...document.querySelectorAll<HTMLElement>('[role="radio"]')].map(box),
      scrollHeight: scroll.scrollHeight,
      scrollClientHeight: scroll.clientHeight,
      overflow:
        Math.max(document.documentElement.scrollWidth, document.body.scrollWidth) - window.innerWidth,
    };
  });
}

/**
 * The card, settled and on screen.
 *
 * Three things move after the card first paints. `react-native-safe-area-context`
 * applies the insets it read from the probe a frame or two in; the Inter faces
 * swap in later and re-wrap a line; and the prompt is a word drawn at random, so
 * on an installed PWA's 602px body a long one ("good morning") makes the card
 * taller than the body, and the grid starts below the fold. None of that is a
 * layout defect — the body above the fixed footer scrolls — but a measurement
 * taken at scroll 0 of a long prompt read as an overlap in CI (option 4 at 686
 * against a footer at 661) while the same card scrolled into view sat nine
 * pixels clear. This waits for the fonts, frames until the geometry stops
 * moving, and measures the list where a learner would have it: on screen.
 */
async function settledLayout(page: Page): Promise<Layout> {
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
  await page.getByTestId('choice-options').scrollIntoViewIfNeeded();

  const nextFrame = () =>
    page.evaluate(
      () => new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())))
    );

  let previous = JSON.stringify(await layout(page));
  for (let attempt = 0; attempt < 40; attempt += 1) {
    await nextFrame();
    const current = JSON.stringify(await layout(page));
    if (current === previous) return JSON.parse(current) as Layout;
    previous = current;
  }
  throw new Error('the practice card never settled');
}

/** The four options must be fully drawn above the fixed footer. */
function assertNothingCoversTheOptions(measured: Layout, label: string): void {
  expect(measured.radios, `${label}: four options are drawn`).toHaveLength(4);
  measured.radios.forEach((radio, index) => {
    expect(radio.height, `${label}: option ${index + 1} keeps a 44px target`).toBeGreaterThanOrEqual(44);
    expect(
      radio.bottom,
      `${label}: option ${index + 1} ends (${Math.round(radio.bottom)}) above the footer (${Math.round(
        measured.footer.top
      )})`
    ).toBeLessThanOrEqual(measured.footer.top + 1);
    expect(radio.top, `${label}: option ${index + 1} starts below the list top`).toBeGreaterThanOrEqual(
      measured.list.top - 1
    );
    expect(radio.right, `${label}: option ${index + 1} stays inside the gutter`).toBeLessThanOrEqual(
      measured.list.right + 1
    );
  });
  // The list itself also stays clear of the footer: nothing of the option grid
  // is drawn underneath the fixed action bar, even when the body scrolls.
  expect(
    measured.list.bottom,
    `${label}: the option grid ends (${Math.round(measured.list.bottom)}) above the footer (${Math.round(
      measured.footer.top
    )})`
  ).toBeLessThanOrEqual(measured.footer.top + 1);
  expect(measured.overflow, `${label}: no horizontal overflow`).toBeLessThanOrEqual(1);
}

/**
 * The two numbers an installed iOS window supplies and a browser tab does not.
 *
 * Playwright cannot paint iOS's status bar, but it can supply the value the
 * display mode changes: `env(safe-area-inset-*)`, which
 * `react-native-safe-area-context` reads from a fixed probe element. Overriding
 * that probe's computed padding is the same input the OS hands the app on a
 * 15 Pro in a home-screen window.
 */
function stubStandaloneInsets(insets: { top: number; bottom: number }): void {
  const original = window.getComputedStyle.bind(window);
  window.getComputedStyle = function (element: Element, pseudo?: string | null) {
    const computed = original(element, pseudo);
    if (
      element instanceof HTMLElement &&
      element.style.position === 'fixed' &&
      element.style.zIndex === '-1'
    ) {
      return new Proxy(computed, {
        get(target, property: string | symbol) {
          if (property === 'paddingTop') return `${insets.top}px`;
          if (property === 'paddingBottom') return `${insets.bottom}px`;
          if (property === 'paddingLeft' || property === 'paddingRight') return '0px';
          const value = Reflect.get(target, property);
          return typeof value === 'function' ? value.bind(target) : value;
        },
      }) as CSSStyleDeclaration;
    }
    return computed;
  };
}

async function startReverse(page: Page): Promise<void> {
  await seedV4(page, { introduced: 40 });
  await openV4(page, '/practice');
  await page.getByRole('button', { name: /Reverse Recall/ }).click();
  await expect(page).toHaveURL(/\/session$/);
  await expect(page.getByText('Practice session', { exact: true })).toBeVisible();
}


/** The card on screen, read from the root the app actually wrote. */
async function currentStepOffsets(page: Page): Promise<{ correct: number; wrong: number }> {
  // The key is passed in: a page function runs in the browser, where the
  // module constant does not exist.
  const rootKey = `${STORE_KEY_PREFIX}:root`;
  const session = await page.evaluate((key) => {
    const stored = localStorage.getItem(key);
    return stored ? JSON.parse(stored).learning?.session ?? null : null;
  }, rootKey);
  const options = session.steps[session.index].options as { correct: boolean }[];
  return {
    correct: options.findIndex((option) => option.correct),
    wrong: options.findIndex((option) => !option.correct),
  };
}

test('the outcome is written in the option row and never covers an option', async ({ page }) => {
  await startReverse(page);

  // The un-answered card: four numbered options, nothing floating over them.
  assertNothingCoversTheOptions(await settledLayout(page), 'unanswered');
  await expect(page.getByText('Correct', { exact: true })).toHaveCount(0);
  await expect(page.getByText('Not quite', { exact: true })).toHaveCount(0);

  // Answer correctly through the real option row.
  const { correct } = await currentStepOffsets(page);
  expect(correct).toBeGreaterThanOrEqual(0);
  await page.getByRole('radio').nth(correct).click();

  // The row itself carries the verdict: the correct option is the marked one.
  const marked = page.getByRole('radio', { name: /— Correct$/ });
  await expect(marked).toHaveCount(1);
  await expect(marked).toContainText('Correct');
  await expect(page.getByText('Not quite', { exact: true })).toHaveCount(0);
  // Nothing repeats the answer above the options any more.
  await expect(page.locator('[data-testid="session-footer"]')).not.toContainText('Correct');

  assertNothingCoversTheOptions(await settledLayout(page), 'answered');

  // An installed PWA supplies safe-area insets; the same card is re-measured
  // with them, because they are exactly what used to squeeze the list.
  await page.addInitScript(stubStandaloneInsets, { top: 59, bottom: 34 });
  await page.reload();
  await expect(page.getByText('Practice session', { exact: true })).toBeVisible();
  await expect(page.getByRole('radio', { name: /— Correct$/ })).toHaveCount(1);
  assertNothingCoversTheOptions(await settledLayout(page), 'installed PWA insets');
});

test('a wrong answer keeps its own state and names the correct row', async ({ page }) => {
  await startReverse(page);

  const { wrong: wrongIndex } = await currentStepOffsets(page);
  expect(wrongIndex).toBeGreaterThanOrEqual(0);

  await page.getByRole('radio').nth(wrongIndex).click();

  const wrong = page.getByRole('radio', { name: /— Not quite$/ });
  await expect(wrong).toHaveCount(1);
  await expect(wrong).toContainText('Not quite');
  await expect(page.getByRole('radio', { name: /— Correct$/ })).toHaveCount(1);
  await expect(page.getByRole('radio', { name: /— Correct$/ })).toContainText('Correct');

  assertNothingCoversTheOptions(await settledLayout(page), 'wrong answer');
});
