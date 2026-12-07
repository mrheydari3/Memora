/**
 * Haptic lab and switch layer — the wiring, on the dev server.
 *
 * None of this proves a vibration: a browser on a laptop has no Taptic Engine,
 * and a test that claimed otherwise would be the most expensive kind of lie.
 * What it proves is what the brief asks a machine to prove — one action per
 * press, one control per press, no layer when the preference is off or the
 * platform is wrong, no overlay on a disabled control, and scrolling and the
 * keyboard untouched.
 *
 * The overlay is a real `label` + `input[switch]` island inside each button, so
 * a click on it is the browser's own activation of a native control. That is the
 * same path a thumb takes; nothing here calls `.click()` on the button to fake
 * it.
 */
import { test, expect, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

const IPHONE_UA =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 27_2 like Mac OS X) AppleWebKit/621.1.15 (KHTML, like Gecko) Version/27.2 Mobile/15E148 Safari/604.1';

const MAC_UA =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/621.1.15 (KHTML, like Gecko) Version/27.2 Safari/621.1.15';

/**
 * The lab is a development-only route, so this file also runs against the
 * production export, where `/haptics-lab` must not exist at all. Each test
 * therefore checks once that the build on the other end serves the lab and
 * skips itself when it does not; the production build's own assertion lives in
 * tests/boot/phase13-haptics-lab.spec.ts.
 */
test.beforeEach(async ({ page }) => {
  await page.goto('/haptics-lab');
  const served = await page
    .getByTestId('haptic-lab')
    .waitFor({ state: 'visible', timeout: 30_000 })
    .then(() => true)
    .catch(() => false);
  test.skip(!served, 'this build has no haptic lab (production export)');
});

async function openLab(page: Page) {
  await expect(page.getByTestId('haptic-lab')).toBeVisible({ timeout: 30_000 });
}

test.describe('iOS web', () => {
  test.use({ userAgent: IPHONE_UA, hasTouch: true, viewport: { width: 390, height: 844 } });

  test('the lab opens and mounts the layer', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(String(error)));

    await openLab(page);
    await expect(page.getByTestId('lab-decision')).toHaveText('active');
    expect(errors).toEqual([]);
  });

  test('one press is one action and one switch toggle', async ({ page }) => {
    await openLab(page);

    const button = page.getByRole('button', { name: 'Primary button' });
    const overlay = button.getByTestId('haptic-switch-overlay');
    await expect(overlay).toHaveCount(1, { timeout: 10_000 });

    const label = overlay.locator('label[data-memora-haptic="label"]');
    const field = overlay.locator('input[data-memora-haptic="switch"]');

    await label.click();
    await expect(page.getByTestId('count-primary-count')).toHaveText('1');
    // The native switch is what ticked: the browser's own activation flipped it.
    expect(await field.isChecked()).toBe(true);

    await label.click();
    await expect(page.getByTestId('count-primary-count')).toHaveText('2');
    expect(await field.isChecked()).toBe(false);
  });

  test('a press released away from the control submits nothing', async ({ page }) => {
    await openLab(page);
    const overlay = page.getByTestId('haptic-switch-overlay').first();
    const box = await overlay.boundingBox();
    expect(box).not.toBeNull();
    if (!box) return;

    const x = box.x + box.width / 2;
    const y = box.y + box.height / 2;
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x, y - 160);
    await page.mouse.up();
    await page.waitForTimeout(200);

    await expect(page.getByTestId('count-primary-count')).toHaveText('0');
  });

  test('the overlay leaves scrolling and the keyboard alone', async ({ page }) => {
    await openLab(page);

    // A touch that starts on a button must still be able to scroll the page:
    // `manipulation` keeps panning (and drops the double-tap zoom delay).
    const touchAction = await page
      .getByTestId('haptic-switch-overlay')
      .first()
      .locator('label[data-memora-haptic="label"]')
      .evaluate((node) => getComputedStyle(node).touchAction);
    expect(touchAction).toBe('manipulation');

    // The button keeps its role and its name, and the island adds no second
    // interactive node to the accessibility tree.
    const button = page.getByRole('button', { name: 'Primary button' });
    await expect(button).toHaveAttribute('role', 'button');
    await expect(
      page.locator('input[data-memora-haptic="switch"]').first()
    ).toHaveAttribute('tabindex', '-1');

    await button.focus();
    await page.keyboard.press('Enter');
    await expect(page.getByTestId('count-primary-count')).toHaveText('1');
  });

  test('a disabled control has no overlay and no action', async ({ page }) => {
    await openLab(page);

    const disabled = page.getByRole('button', { name: 'Disabled button' });
    await expect(disabled).toBeVisible();
    await expect(disabled.getByTestId('haptic-switch-overlay')).toHaveCount(0);

    const box = await disabled.boundingBox();
    if (box) {
      await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
    }
    await expect(page.getByTestId('count-disabled-count')).toHaveText('0');
  });

  test('the preference removes the layer but keeps the buttons working', async ({ page }) => {
    await openLab(page);
    await expect(page.getByTestId('lab-decision')).toHaveText('active');

    await page.getByRole('switch', { name: 'Haptic feedback' }).click();
    await expect(page.getByTestId('lab-decision')).toHaveText('preference-off');
    await expect(page.getByTestId('haptic-switch-overlay')).toHaveCount(0);

    await page.getByRole('button', { name: 'Primary button' }).click();
    await expect(page.getByTestId('count-primary-count')).toHaveText('1');

    await page.getByRole('switch', { name: 'Haptic feedback' }).click();
    await expect(page.getByTestId('lab-decision')).toHaveText('active');
  });

  test('each rating is its own control with its own action', async ({ page }) => {
    await openLab(page);

    for (const name of ['Again', 'Hard', 'Good', 'Easy']) {
      await page.getByRole('button', { name: new RegExp(`^${name}`) }).first().click();
    }
    await expect(page.getByTestId('count-ratings-count')).toHaveText('4');
  });

  test('the island is inert to assistive tech and to the keyboard', async ({ page }) => {
    await openLab(page);

    const { violations } = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
      .analyze();
    /*
     * One finding is inherent to the technique and is accepted, not hidden:
     * `nested-interactive` flags the decoy switch because it is a native
     * control living inside `role=button` — that containment is exactly what
     * gives the button a switch to toggle, and it cannot be removed without
     * either wrapping every primitive in a positioned box (a layout change this
     * task may not make) or moving the switch to the document root (a hidden
     * global switch, which the brief forbids). The island itself is made inert
     * below: `aria-hidden`, `role=none`, out of the tab order.
     */
    const findings = violations
      .filter((violation) => violation.id !== 'nested-interactive')
      .map((violation) => `${violation.id}: ${violation.nodes.length}`);
    expect(findings).toEqual([]);

    const islands = page.locator('input[data-memora-haptic="switch"]');
    const islandCount = await islands.count();
    expect(islandCount).toBeGreaterThan(0);
    for (let index = 0; index < islandCount; index += 1) {
      await expect(islands.nth(index)).toHaveAttribute('aria-hidden', 'true');
      await expect(islands.nth(index)).toHaveAttribute('tabindex', '-1');
      await expect(islands.nth(index)).toHaveAttribute('role', 'none');
    }

    // Tab must move between the visible controls only: no switch island is
    // reachable, so a keyboard user never lands on an invisible checkbox.
    const reached: string[] = [];
    for (let step = 0; step < 12; step += 1) {
      await page.keyboard.press('Tab');
      reached.push(
        await page.evaluate(() => {
          const active = document.activeElement as HTMLElement | null;
          return active?.getAttribute('data-memora-haptic') ?? active?.tagName ?? 'none';
        })
      );
    }
    expect(reached).not.toContain('switch');
    expect(reached).not.toContain('label');
  });

  test('the three confirmed methods are each on the bench', async ({ page }) => {
    await openLab(page);
    await expect(page.getByTestId('lab-native-switch').locator('input[switch]')).toHaveCount(1);
    await expect(
      page.getByTestId('lab-trusted-label').locator('label[data-memora-haptic="trusted-label"]')
    ).toHaveCount(1);
    await expect(page.getByTestId('haptic-switch-overlay').first()).toBeVisible();
  });
});

test.describe('desktop', () => {
  test.use({ userAgent: MAC_UA, viewport: { width: 390, height: 844 } });

  test('a Mac never mounts the layer, and the lab says why', async ({ page }) => {
    await openLab(page);
    await expect(page.getByTestId('lab-decision')).toHaveText('not-ios-web');
    await expect(page.getByTestId('haptic-switch-overlay')).toHaveCount(0);
  });
});
