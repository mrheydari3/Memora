import { test, expect, type Page } from '@playwright/test';
import { buildFixture, fixtureInitScript } from '../ui/fixtures';

/**
 * The shared menu contract.
 *
 * On the tablet layout a menu is anchored to its trigger, portal-rendered above
 * the page, keyboard driven and closed by Escape/outside press. Below 640px the
 * same content becomes a compact sheet. These tests exercise those two
 * presentations against real screens rather than mounting the primitives alone.
 */

const DECK = 'English A1 · Beginner';
const DECK_ID = 'deck-en-a1';
/** The F3 fixture's main deck, which only the fixture-backed sheet test opens. */
const FIXTURE_DECK = 'Schritt Plus Neu A2/B1';

const settle = async (page: Page) => {
  await page.waitForSelector('[role="main"]', { timeout: 30_000 });
  await page.waitForTimeout(700);
};

const insideViewport = (box: { x: number; y: number; width: number; height: number }, width: number, height: number) => {
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.y).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(width + 0.5);
  expect(box.y + box.height).toBeLessThanOrEqual(height + 0.5);
};

test.describe('anchored menus', () => {
  test.use({ viewport: { width: 1280, height: 900 }, reducedMotion: 'reduce' });

  test('sort anchors below its trigger and supports arrow-key selection', async ({ page }) => {
    await page.goto(`/deck/${DECK_ID}`);
    await settle(page);

    const trigger = page.getByRole('button', { name: /^Sort:/ });
    await trigger.click();
    const menu = page.getByRole('menu', { name: 'Sort cards' });
    await expect(menu).toBeVisible();

    const triggerBox = await trigger.boundingBox();
    const menuBox = await menu.boundingBox();
    expect(triggerBox).not.toBeNull();
    expect(menuBox).not.toBeNull();
    if (triggerBox && menuBox) {
      expect(menuBox.y).toBeGreaterThanOrEqual(triggerBox.y + triggerBox.height);
      insideViewport(menuBox, 1280, 900);
    }

    const options = menu.getByRole('menuitemradio');
    await expect(options).toHaveCount(3);
    await expect(options.first()).toBeFocused();

    await page.keyboard.press('ArrowDown');
    await expect(options.nth(1)).toBeFocused();
    await page.keyboard.press('Enter');

    await expect(menu).toBeHidden();
    await expect(trigger).toHaveAttribute('aria-label', 'Sort: A–Z');
    await expect(trigger).toBeFocused();
  });

  test('a submenu stays inside the viewport and Escape steps back one level', async ({ page }) => {
    await page.goto(`/deck/${DECK_ID}`);
    await settle(page);

    const trigger = page.getByRole('button', { name: 'More options', exact: true });
    await trigger.click();
    const root = page.getByRole('menu', { name: 'Deck options' });
    await expect(root).toBeVisible();

    const parent = root.getByRole('menuitem', { name: 'Move to folder' });
    await parent.click();
    const submenu = page.getByRole('menu', { name: 'Move to folder' });
    await expect(submenu).toBeVisible();
    await expect(root).toBeVisible();

    const box = await submenu.boundingBox();
    expect(box).not.toBeNull();
    if (box) {
      insideViewport(box, 1280, 900);
      expect(box.width).toBeLessThanOrEqual(340);
    }

    await page.keyboard.press('Escape');
    await expect(submenu).toBeHidden();
    await expect(root).toBeVisible();
    await expect(parent).toBeFocused();

    await page.keyboard.press('Escape');
    await expect(root).toBeHidden();
    await expect(trigger).toBeFocused();
  });

  test('right-click opens the same actions at the pointer', async ({ page }) => {
    await page.goto(`/deck/${DECK_ID}`);
    await settle(page);

    await page.getByTestId('deck-card-row').first().click({ button: 'right' });
    const menu = page.getByRole('menu', { name: /^Actions for / });
    await expect(menu).toBeVisible();

    const box = await menu.boundingBox();
    expect(box).not.toBeNull();
    if (box) insideViewport(box, 1280, 900);

    await page.keyboard.press('Escape');
    await expect(menu).toBeHidden();
  });

  test('repeatable deck actions keep the menu open', async ({ page }) => {
    await page.goto('/home');
    await settle(page);

    // The shipped course files its decks in the English folder; the desktop
    // shelf keeps that folder collapsed until it is opened.
    await page.getByTestId('folder-card').filter({ hasText: 'English' }).first().click();

    const trigger = page.getByRole('button', { name: `Options for deck ${DECK}`, exact: true });
    await trigger.click();
    const menu = page.getByRole('menu', { name: `Options for deck ${DECK}` });
    await expect(menu).toBeVisible();

    await menu.getByRole('menuitem', { name: /^(Pin deck|Unpin deck)/ }).click();
    await expect(menu).toBeVisible();
    await menu.getByRole('menuitem', { name: 'Move down' }).click();
    await expect(menu).toBeVisible();

    await page.keyboard.press('Escape');
    await expect(menu).toBeHidden();
    await expect(trigger).toBeFocused();
  });
});

test.describe('compact sheet fallback', () => {
  test.use({ viewport: { width: 320, height: 740 }, reducedMotion: 'reduce' });

  test('a sort menu fits the viewport and closes on Escape', async ({ page }) => {
    await page.goto(`/deck/${DECK_ID}`);
    await settle(page);

    const trigger = page.getByRole('button', { name: /^Sort:/ });
    await trigger.click();
    const dialog = page.getByRole('dialog', { name: 'Sort cards' });
    await expect(dialog).toBeVisible();

    const box = await dialog.boundingBox();
    expect(box).not.toBeNull();
    if (box) insideViewport(box, 320, 740);

    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(
      true
    );

    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
    await expect(trigger).toBeFocused();
  });

  test('Escape leaves a nested picker one level before closing the sheet', async ({ page }) => {
    await page.goto(`/deck/${DECK_ID}`);
    await settle(page);

    const trigger = page.getByRole('button', { name: 'More options', exact: true });
    await trigger.click();
    let dialog = page.getByRole('dialog', { name: DECK });
    await expect(dialog).toBeVisible();

    await dialog.getByRole('button', { name: 'Move to folder' }).click();
    dialog = page.getByRole('dialog', { name: 'Move to folder' });
    await expect(dialog).toBeVisible();

    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog', { name: DECK })).toBeVisible();
    await expect(page.getByRole('dialog', { name: 'Move to folder' })).toBeHidden();

    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog', { name: DECK })).toBeHidden();
    await expect(trigger).toBeFocused();
  });
});

const COMPACT_FIXTURE = buildFixture('F3', new Date('2026-11-07T12:00:00Z').getTime());

test.describe('compact deck options sheet', () => {
  // A phone width gets the sheet fallback; the tall viewport keeps every shelf
  // row mounted, so the test is about the row reordering, not about scrolling.
  test.use({ viewport: { width: 390, height: 1400 }, reducedMotion: 'reduce' });

  test('repeatable deck actions keep the sheet open while the row moves', async ({ page }) => {
    // The saved browser state holds a single deck, so pinning cannot move it.
    // Seed the library fixture: its two unfiled decks give the row somewhere
    // to go when it is pinned.
    await page.addInitScript({ content: fixtureInitScript(COMPACT_FIXTURE) });
    await page.goto('/home');
    await settle(page);

    // An unfiled deck is its own list row at one column, so pinning it changes
    // which row holds it — the case that used to unmount the open sheet.
    const trigger = page.getByRole('button', { name: 'Options for deck Empty deck', exact: true });
    await trigger.click();
    const sheet = page.getByRole('dialog', { name: 'Empty deck' });
    await expect(sheet).toBeVisible();

    await sheet.getByRole('button', { name: /^(Pin deck|Unpin deck)/ }).click();
    await expect(sheet).toBeVisible();

    await sheet.getByRole('button', { name: 'Move down', exact: true }).click();
    await expect(sheet).toBeVisible();

    await page.keyboard.press('Escape');
    await expect(sheet).toBeHidden();
  });

  test('pinning a deck inside a folder keeps its sheet open', async ({ page }) => {
    // A folder deck is a different row shape from an unfiled one, and its
    // options sheet is hosted by the same Home-level menu. Folders are flat on
    // the shelf, so German's decks are mounted at the root without opening a
    // parent folder first.
    await page.addInitScript({ content: fixtureInitScript(COMPACT_FIXTURE) });
    await page.goto('/home');
    await settle(page);

    const trigger = page.getByRole('button', {
      name: `Options for deck ${FIXTURE_DECK}`,
      exact: true,
    });
    await trigger.click();
    const sheet = page.getByRole('dialog', { name: FIXTURE_DECK });
    await expect(sheet).toBeVisible();

    await sheet.getByRole('button', { name: /^Pin deck/ }).click();
    await expect(sheet).toBeVisible();
    // The reopen-free guarantee includes the action label reflecting the store.
    await expect(sheet.getByRole('button', { name: /^Unpin deck/ })).toBeVisible();

    await sheet.getByRole('button', { name: 'Move down', exact: true }).click();
    await expect(sheet).toBeVisible();

    await page.keyboard.press('Escape');
    await expect(sheet).toBeHidden();
  });
});
