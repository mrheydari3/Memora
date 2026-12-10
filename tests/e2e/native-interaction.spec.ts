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
 *      browser menu inside an input is the feature people use.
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
