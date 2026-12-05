import { expect, test, type Page } from '@playwright/test';
import { BUILD_HINT, DIST_EXISTS, startDistServer, stopDistServer } from './distServer';

/**
 * Install state is what the current display mode says, not a remembered
 * `pwaInstalled` flag. Safari's Share-sheet guidance appears only on iOS
 * Safari, can be dismissed, and stays dismissed after reload.
 */

const PORT = Number(process.env.INSTALL_PORT ?? '3110');
const IPHONE_UA =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1';

test.skip(!DIST_EXISTS, BUILD_HINT);
test.use({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });

let base = '';

test.beforeAll(async () => {
  base = await startDistServer(PORT);
});

test.afterAll(() => {
  stopDistServer();
});

async function waitForLaunch(page: Page): Promise<void> {
  await page.waitForFunction(
    () =>
      Array.from(document.querySelectorAll('[data-testid="screen-body"]')).some(
        (element) => (element.textContent ?? '').trim().length > 0
      ),
    null,
    { timeout: 30_000 }
  );
  await page.waitForFunction(
    () =>
      !document.querySelector('#boot-splash') &&
      !document.querySelector('[aria-label="Loading Memora"]'),
    null,
    { timeout: 30_000 }
  );
}

async function blockNativeInstallPrompt(page: Page): Promise<void> {
  await page.addInitScript(() => {
    window.addEventListener(
      'beforeinstallprompt',
      (event) => event.stopImmediatePropagation(),
      true
    );
  });
}

test('a stale installed flag is not shown as Installed in a browser tab', async ({ page }) => {
  await blockNativeInstallPrompt(page);
  await page.addInitScript(() => {
    localStorage.setItem(
      'memory:settings',
      JSON.stringify({ pwaInstalled: true, offlineCacheEnabled: false })
    );
  });

  await page.goto(`${base}/settings/offline`, { waitUntil: 'domcontentloaded' });
  await waitForLaunch(page);

  await expect(page.getByText('Installed', { exact: true })).toHaveCount(0);
  await expect(
    page.getByText('Memora is open in a tab. This browser has not offered an install prompt.')
  ).toBeVisible();
  await expect(page.getByText('Add to Home Screen', { exact: true })).toHaveCount(0);
});

test('desktop Chrome never receives Safari Add to Home Screen guidance', async ({ page }) => {
  await blockNativeInstallPrompt(page);
  await page.goto(`${base}/settings/offline`, { waitUntil: 'domcontentloaded' });
  await waitForLaunch(page);

  await expect(page.getByText('Add to Home Screen', { exact: true })).toHaveCount(0);
  await expect(page.getByText('Safari tab', { exact: true })).toHaveCount(0);
});

test('standalone display mode is reported as Installed', async ({ page }) => {
  await blockNativeInstallPrompt(page);
  await page.addInitScript(() => {
    const original = window.matchMedia.bind(window);
    window.matchMedia = (query: string) => {
      if (query === '(display-mode: standalone)') {
        return {
          matches: true,
          media: query,
          onchange: null,
          addListener: () => undefined,
          removeListener: () => undefined,
          addEventListener: () => undefined,
          removeEventListener: () => undefined,
          dispatchEvent: () => false,
        } as MediaQueryList;
      }
      return original(query);
    };
  });

  await page.goto(`${base}/settings/offline`, { waitUntil: 'domcontentloaded' });
  await waitForLaunch(page);

  await expect(page.getByText('Installed', { exact: true }).first()).toBeVisible();
  await expect(page.getByText('Add to Home Screen', { exact: true })).toHaveCount(0);
});

test('iOS Safari guidance is dismissible and stays dismissed', async ({ browser }) => {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    userAgent: IPHONE_UA,
    hasTouch: true,
    isMobile: true,
  });
  const page = await context.newPage();
  await blockNativeInstallPrompt(page);
  try {
    await page.goto(`${base}/settings/offline`, { waitUntil: 'domcontentloaded' });
    await waitForLaunch(page);

    await expect(page.getByText('Add to Home Screen', { exact: true })).toBeVisible();
    await expect(
      page.getByText('In Safari, tap Share, then choose “Add to Home Screen”.')
    ).toBeVisible();
    await page.getByText('Add to Home Screen', { exact: true }).scrollIntoViewIfNeeded();
    await page.screenshot({ path: 'screenshots/phase7-ios-install-guidance.png' });

    await page.getByRole('button', { name: 'Dismiss Add to Home Screen guidance' }).click();
    await expect(page.getByText('Add to Home Screen', { exact: true })).toHaveCount(0);
    await expect(page.getByText('Safari tab', { exact: true })).toBeVisible();

    await page.reload({ waitUntil: 'domcontentloaded' });
    await waitForLaunch(page);
    await expect(page.getByText('Add to Home Screen', { exact: true })).toHaveCount(0);
    await expect(page.getByText('Safari tab', { exact: true })).toBeVisible();
  } finally {
    await context.close();
  }
});
