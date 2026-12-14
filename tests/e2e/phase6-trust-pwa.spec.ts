import { expect, test, type Page } from '@playwright/test';
import { openV4, seedV4, waitForLaunch } from './v4';
import { STORE_KEY_PREFIX } from '../../services/storage/storeKeys';

/**
 * Phase 6 — trust surfaces and PWA (docs/ui-redesign-5.0.md §6).
 *
 * One test per acceptance row: the 404, the redirect skeleton, the lab tag, the
 * backup states, the restore receipt, the install row, the update bar and the
 * refused-write row. Every test drives the real route.
 */

test.use({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });

/**
 * A production export has no labs (C10) and never reads the test hook below, so
 * these two rows are proven on the development server. Every other row runs on
 * both.
 */
const DEV_SERVER = !process.env.BASE_URL;

/** The three completed sessions the install row waits for. */
const THREE_SESSIONS = [
  { daysAgo: 3, ms: 90_000 },
  { daysAgo: 2, ms: 90_000 },
  { daysAgo: 1, ms: 90_000 },
];

/** Ask the page for the browser's install offer. */
async function offerInstall(page: Page): Promise<void> {
  await page.evaluate(() => {
    window.dispatchEvent(new Event('beforeinstallprompt', { cancelable: true }));
  });
}

test('the 404 says what happened, names no decks, and offers Today and Search', async ({ page }) => {
  await page.goto('/this-page-is-gone');
  await waitForLaunch(page);

  await expect(page.getByText("We can't find that page")).toBeVisible();
  const text = await page.locator('body').innerText();
  expect(text).not.toMatch(/decks/i);
  expect(text).toContain('Your progress is unchanged');

  const today = page.getByRole('button', { name: 'Go to Today' });
  const search = page.getByRole('button', { name: 'Search words' });
  await expect(today).toBeVisible();
  await expect(search).toBeVisible();

  await search.click();
  await expect(page).toHaveURL(/\/dictionary/);
});

test('an old /library link keeps a one-line skeleton while it resolves', async ({ page }) => {
  // The launch layer covers the first paint, so the reserved layout is measured
  // as a fact about the document: was the skeleton ever mounted before the
  // router replaced the address? A MutationObserver records it, and the router's
  // own replace is held for a beat so the frame is not one-off.
  await page.addInitScript(() => {
    const target = window as unknown as { __sawRedirectSkeleton?: boolean };
    target.__sawRedirectSkeleton = false;
    new MutationObserver(() => {
      if (document.querySelector('[data-testid="redirect-skeleton"]')) {
        target.__sawRedirectSkeleton = true;
      }
    }).observe(document, { childList: true, subtree: true });
    const replace = history.replaceState.bind(history);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (history as any).replaceState = (...args: any[]) => {
      window.setTimeout(() => replace(...(args as [unknown, string, string])), 500);
    };
  });

  await page.goto('/library');
  await expect(page).toHaveURL(/\/home$/, { timeout: 20_000 });

  expect(
    await page.evaluate(
      () => (window as unknown as { __sawRedirectSkeleton?: boolean }).__sawRedirectSkeleton
    )
  ).toBe(true);
});

test('the labs carry the Developer build tag and one way back, and normal pages do not', async ({
  page,
}) => {
  test.skip(!DEV_SERVER, 'a production export has no lab routes');
  await page.goto('/haptics-lab');
  await waitForLaunch(page);
  await expect(page.getByTestId('lab-tag')).toHaveText('Developer build');

  await page.getByTestId('lab-back-to-today').click();
  await expect(page).toHaveURL(/\/home$/);
  await expect(page.getByTestId('lab-tag')).toHaveCount(0);

  await page.goto('/interaction-lab');
  await waitForLaunch(page);
  await expect(page.getByTestId('lab-tag')).toHaveText('Developer build');
  await expect(page.getByTestId('lab-back-to-today')).toBeVisible();
});

test('an export reports the file name it wrote, with no modal', async ({ page }) => {
  await seedV4(page, { introduced: 24 });
  await openV4(page, '/settings');

  const download = page.waitForEvent('download');
  await page.getByText('Export backup', { exact: true }).click();
  const file = await download;
  expect(file.suggestedFilename()).toBe('Memora backup.json');

  await expect(page.getByText(/Backup exported\. Memora backup\.json/)).toBeVisible();
  await expect(page.getByRole('dialog')).toHaveCount(0);
});

test('a refused export reports the storage message, with no modal', async ({ page }) => {
  await seedV4(page, { introduced: 24 });
  // The download is the one step the app cannot retry from inside the page.
  await page.addInitScript(() => {
    URL.createObjectURL = () => {
      throw new Error('The browser refused the download.');
    };
  });
  await openV4(page, '/settings');

  await page.getByText('Export backup', { exact: true }).click();
  await expect(page.getByText('The browser refused the download.')).toBeVisible();
  await expect(page.getByRole('dialog')).toHaveCount(0);
});

test('the restore receipt prints words, reviews and the backup date, and Open Statistics clears the marker', async ({
  page,
}) => {
  await seedV4(page, { introduced: 12 });
  await page.goto('/settings?restored=backup&words=120&reviews=310&at=2026-12-02T12:40:00.000Z');
  await waitForLaunch(page);

  await expect(page.getByTestId('restore-receipt-counts')).toHaveText('120 words · 310 reviews');
  await expect(page.getByTestId('restore-receipt-date')).toContainText('2 Dec 2026');

  await page.getByText('Open Statistics', { exact: true }).click();
  await expect(page).toHaveURL(/\/statistics$/);
  expect(page.url()).not.toMatch(/restored=/);
});

test('two sessions keep the install row away', async ({ page }) => {
  await seedV4(page, { introduced: 12, study: THREE_SESSIONS.slice(0, 2) });
  await openV4(page, '/home');
  await offerInstall(page);
  await expect(page.getByTestId('today-install-row')).toHaveCount(0);
});

test('the third session shows the install row, both answers are 44 px, and Not now hides it', async ({
  page,
}) => {
  await seedV4(page, { introduced: 12, study: THREE_SESSIONS });
  await openV4(page, '/home');
  await offerInstall(page);

  const row = page.getByTestId('today-install-row');
  await expect(row).toBeVisible();

  for (const name of ['Install', 'Not now']) {
    const box = await page.getByRole('button', { name, exact: true }).boundingBox();
    expect(box, `${name} is on screen`).not.toBeNull();
    expect(box!.height, `${name} is at least 44 px`).toBeGreaterThanOrEqual(44);
  }

  await page.getByRole('button', { name: 'Not now', exact: true }).click();
  await expect(row).toHaveCount(0);
});

test('a session in progress keeps the install row away', async ({ page }) => {
  await seedV4(page, { introduced: 12, due: 0, study: THREE_SESSIONS });
  await openV4(page, '/home');
  await offerInstall(page);
  await expect(page.getByTestId('today-install-row')).toBeVisible();

  // Start the day's session, then come back to Today: the row is still away
  // while the unfinished session exists (plan §3.9.6).
  await page.getByRole('button', { name: /Start|Continue|Resume/ }).first().click();
  await expect(page).toHaveURL(/\/session/);
  await page.goto('/home');
  await waitForLaunch(page);
  await expect(page.getByTestId('today-install-row')).toHaveCount(0);
});

test('a waiting worker draws one bar and the Offline row, and nothing reloads on its own', async ({
  page,
}) => {
  // The state comes from a waiting worker, which a dev server cannot produce and
  // the test hook is development-only.
  test.skip(!DEV_SERVER, 'a waiting worker needs the development hook');
  await seedV4(page, { introduced: 12 });
  await page.addInitScript(() => {
    sessionStorage.setItem('memora:test:update-waiting', '1');
  });
  await openV4(page, '/home');

  const bar = page.getByTestId('update-bar');
  await expect(bar).toBeVisible();
  await expect(bar).toContainText('A new version is ready');
  await expect(bar).toHaveCount(1);

  // Nothing reloads while the bar waits: this document keeps its identity.
  await page.evaluate(() => {
    (window as unknown as { __sameDocument: number }).__sameDocument = 1;
  });
  await page.waitForTimeout(1500);
  expect(
    await page.evaluate(() => (window as unknown as { __sameDocument?: number }).__sameDocument ?? null)
  ).toBe(1);
  await expect(bar).toBeVisible();

  await page.getByTestId('update-bar-later').click();
  await expect(bar).toHaveCount(0);

  // The row in Offline & install is the same fact in its own place.
  await page.goto('/settings/offline');
  await waitForLaunch(page);
  await expect(page.getByText('Update available', { exact: true })).toBeVisible();
});

test('a refused write shows its own row with Try again and covers no primary action', async ({
  page,
}) => {
  await seedV4(page, { introduced: 12, due: 4, overdue: 4 });
  // Let the fixture seed first, then make every root write fail the way iOS
  // Safari answers when the origin is full.
  await page.addInitScript(() => {
    const setItem = Storage.prototype.setItem;
    Storage.prototype.setItem = function set(key: string, value: string) {
      if (String(key).startsWith(`${STORE_KEY_PREFIX}:`)) {
        throw new DOMException('The quota has been exceeded.', 'QuotaExceededError');
      }
      return setItem.call(this, key, value);
    };
  });
  await openV4(page, '/home');
  await page.getByRole('button', { name: 'Start review' }).click();
  await expect(page).toHaveURL(/\/session$/);

  const notice = page.getByTestId('storage-save-notice');
  await expect(notice).toBeVisible({ timeout: 20_000 });
  const retry = page.getByTestId('storage-notice-retry');
  await expect(retry).toBeVisible();
  const box = await retry.boundingBox();
  expect(box!.height).toBeGreaterThanOrEqual(44);

  // The row stays inside the viewport: it never rides over the dock.
  const noticeBox = await notice.boundingBox();
  const viewport = page.viewportSize()!;
  expect(noticeBox!.y + noticeBox!.height).toBeLessThanOrEqual(viewport.height);
});
