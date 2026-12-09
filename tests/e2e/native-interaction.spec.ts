import { expect, test, type Page } from '@playwright/test';

/**
 * The browser's native-feel contract, on the real app.
 *
 * The shell is a page, so the browser offers it document behaviour: a stray
 * touch selects a label, a right click opens the browser menu over the app, and
 * an image can be dragged out. A phone app does none of those.
 *
 * The contract:
 *
 *   1. nothing in the shell can be text-selected or dragged, and the native
 *      context menu never appears over the app's own content;
 *   2. a text field keeps selection, the caret and its paste menu, because a
 *      browser menu inside an input is the feature people use;
 *   3. a held row opens the row's own quick actions after 500 ms, and the
 *      release it belongs to never also opens the word;
 *   4. an early release is an ordinary tap, and a scroll during the hold
 *      cancels both the hold and the tap;
 *   5. reduce motion removes the hold's settle and keeps the action.
 */

async function open(page: Page, path: string): Promise<void> {
  await page.goto(path);
  await page.waitForFunction(() => document.documentElement.dataset.memoraReady === 'true', null, {
    timeout: 90_000,
  });
}

async function openDictionary(page: Page): Promise<void> {
  await open(page, '/dictionary');
  await expect(page.getByTestId('word-row').first()).toBeVisible();
}

/** The row's centre, kept clear of the floating app bar. */
async function holdPoint(page: Page, index: number): Promise<{ x: number; y: number }> {
  const row = page.getByTestId('word-row').nth(index);
  await row.scrollIntoViewIfNeeded();
  const box = await row.boundingBox();
  if (!box) throw new Error('the word row has no box');
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

/** The hold wrapper's own scale: the row's painted settle, not the tap's. */
async function holdScale(page: Page, index: number): Promise<number> {
  return page.getByTestId('word-row').nth(index).evaluate((element) => {
    // The row's press feedback and its hold settle are two nested animated
    // nodes. The inner one is the hold, and it stays at 1 unless the hold is
    // actually charging.
    const wrapper = element.parentElement;
    if (!wrapper) return 1;
    const transform = getComputedStyle(wrapper).transform;
    if (!transform || transform === 'none') return 1;
    const matrix = transform.match(/matrix\(([^)]+)\)/);
    if (!matrix) return 1;
    const scale = Number.parseFloat(matrix[1]!.split(',')[0]!.trim());
    return Number.isFinite(scale) ? scale : 1;
  });
}

test('the shell does not select text, and a field still does', async ({ page }) => {
  await openDictionary(page);

  const body = await page.evaluate(() => getComputedStyle(document.body).getPropertyValue('user-select'));
  expect(body.trim()).toBe('none');

  // The callout is a WebKit property, so its rule is asserted where it is
  // written; Chromium reports no value for it at all.
  const rules = await page.evaluate(
    () => document.getElementById('memora-native-interaction')?.textContent ?? ''
  );
  expect(rules).toContain('-webkit-touch-callout: none');

  const field = await page.evaluate(() => {
    const input = document.querySelector('input');
    return input ? getComputedStyle(input).getPropertyValue('user-select').trim() : null;
  });
  expect(field).toBe('text');
});

test('the browser menu and drag are refused over the app, and allowed in a field', async ({
  page,
}) => {
  await openDictionary(page);

  const shell = await page.evaluate(() => {
    const row = document.querySelector('[data-testid="word-row"]');
    if (!row) return null;
    const context = new MouseEvent('contextmenu', { bubbles: true, cancelable: true });
    const drag = new Event('dragstart', { bubbles: true, cancelable: true });
    const select = new Event('selectstart', { bubbles: true, cancelable: true });
    return {
      context: row.dispatchEvent(context),
      drag: row.dispatchEvent(drag),
      select: row.dispatchEvent(select),
    };
  });

  expect(shell).not.toBeNull();
  expect(shell!.context, 'the app suppresses the browser context menu').toBe(false);
  expect(shell!.drag, 'the app suppresses a drag').toBe(false);
  expect(shell!.select, 'the app suppresses a selection').toBe(false);

  const editable = await page.evaluate(() => {
    const input = document.querySelector('input');
    if (!input) return null;
    const context = new MouseEvent('contextmenu', { bubbles: true, cancelable: true });
    return input.dispatchEvent(context);
  });
  expect(editable, 'a field keeps its paste menu').toBe(true);
});

test('a hold opens the row actions after 500 ms and does not open the word', async ({ page }) => {
  await openDictionary(page);
  const point = await holdPoint(page, 3);

  await page.mouse.move(point.x, point.y);
  await page.mouse.down();
  // The hold is visibly building: its own settle has already left rest.
  await page.waitForTimeout(120);
  expect(await holdScale(page, 3), 'the hold settles while it builds').toBeLessThan(0.999);

  await page.waitForTimeout(480);
  await page.mouse.up();

  await expect(page.getByText('Save word', { exact: true })).toBeVisible();
  expect(new URL(page.url()).pathname, 'the release must not navigate').toBe('/dictionary');
});

test('an early release is still an ordinary tap', async ({ page }) => {
  await openDictionary(page);
  const point = await holdPoint(page, 2);

  await page.mouse.move(point.x, point.y);
  await page.mouse.down();
  await page.waitForTimeout(120);
  await page.mouse.up();

  await expect(page).toHaveURL(/\/word\//);
  await expect(page.getByText('Save word', { exact: true })).toHaveCount(0);
});

test('a scroll during the hold cancels the hold and the tap', async ({ page }) => {
  await openDictionary(page);
  const point = await holdPoint(page, 5);

  await page.mouse.move(point.x, point.y);
  await page.mouse.down();
  await page.waitForTimeout(150);
  await page.mouse.wheel(0, 400);
  await page.waitForTimeout(450);
  await page.mouse.up();

  await expect(page.getByText('Save word', { exact: true })).toHaveCount(0);
  expect(new URL(page.url()).pathname, 'a scroll must not become a tap').toBe('/dictionary');
});

test.describe('reduce motion', () => {
  test.use({ reducedMotion: 'reduce' });

  test('the hold shows no settle but still opens the actions', async ({ page }) => {
    await openDictionary(page);
    const point = await holdPoint(page, 4);

    await page.mouse.move(point.x, point.y);
    await page.mouse.down();
    // Nothing charges: the hold's own node never leaves rest.
    await page.waitForTimeout(120);
    expect(await holdScale(page, 4), 'no settle under reduce motion').toBe(1);

    await page.waitForTimeout(480);
    await page.mouse.up();
    await expect(page.getByText('Save word', { exact: true })).toBeVisible();
  });
});
