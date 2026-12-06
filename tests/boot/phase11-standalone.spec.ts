import { chromium, expect, test, type BrowserContext, type Page } from '@playwright/test';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { BUILD_HINT, DIST_EXISTS, startDistServer, stopDistServer } from './distServer';
import { seedV4, waitForLaunch } from '../e2e/v4';

/**
 * The installed web app, not a browser tab.
 *
 * Hadi's iPhone runs Memora from the home screen, where the app reports
 * `display-mode: standalone` and the browser chrome is gone. Two defects only
 * existed there: the app bar drew its band with nothing in it, and the last row
 * of every tab could only be read through the floating dock.
 *
 * A real standalone window is only available headful (`--app=<url>`; the page
 * then reports the standalone media query). A headless CI runner cannot open
 * one, so there the same signal is delivered through the media query the app
 * reads (`services/install.ts`) and `real` records which path ran. What neither
 * path can supply is iOS itself: the notch and home-indicator insets, WebKit's
 * compositing, and the status-bar overlay. See the report for that limit.
 */

const PORT = Number(process.env.STANDALONE_PORT ?? '3113');
const PHONE = { width: 390, height: 844 };

test.skip(!DIST_EXISTS, BUILD_HINT);
test.use({ viewport: PHONE, reducedMotion: 'reduce' });

type StandaloneWindow = {
  context: BrowserContext;
  page: Page;
  /** The window is a real Chromium app window, not an emulated signal. */
  real: boolean;
  dir: string;
};

/**
 * Keep the `(display-mode: standalone)` matchMedia answer the app reads at
 * launch. This is the signal `services/install.ts` uses, not a visual mock.
 */
function stubStandalone(): void {
  const original = window.matchMedia.bind(window);
  const matches = (query: string) => {
    if (query !== '(display-mode: standalone)') return original(query);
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
  };
  window.matchMedia = matches as typeof window.matchMedia;
}

async function openStandalone(base: string): Promise<StandaloneWindow> {
  if (!process.env.CI) {
    try {
      const dir = mkdtempSync(join(tmpdir(), 'memora-standalone-'));
      const context = await chromium.launchPersistentContext(dir, {
        headless: false,
        viewport: PHONE,
        args: [`--app=${base}/home`],
      });
      const page = context.pages()[0] ?? (await context.newPage());
      await page.waitForTimeout(1000);
      const standalone = await page
        .evaluate(() => window.matchMedia('(display-mode: standalone)').matches)
        .catch(() => false);
      if (standalone) return { context, page, real: true, dir };
      await context.close();
      rmSync(dir, { recursive: true, force: true });
    } catch {
      // No display available: use the signal below.
    }
  }

  const dir = mkdtempSync(join(tmpdir(), 'memora-standalone-'));
  const context = await chromium.launchPersistentContext(dir, {
    headless: true,
    viewport: PHONE,
  });
  await context.addInitScript(stubStandalone);
  const page = context.pages()[0] ?? (await context.newPage());
  await page.goto(`${base}/home`, { waitUntil: 'domcontentloaded' });
  return { context, page, real: false, dir };
}

async function closeStandalone(app: StandaloneWindow): Promise<void> {
  await app.context.close();
  rmSync(app.dir, { recursive: true, force: true });
}

/** Run one route and leave its scroll body at the true maximum. */
async function openAndScrollToEnd(page: Page, base: string, path: string): Promise<void> {
  await page.goto(`${base}${path}`, { waitUntil: 'domcontentloaded' });
  await waitForLaunch(page);
  // A list that fills in after hydration can grow after the first scroll, so
  // the end is re-requested until the offset stops moving.
  await page.waitForFunction(
    () => {
      const scroller = document.querySelector('[data-testid="screen-scroll"]');
      if (!scroller) return false;
      if (scroller.scrollTop === 0 && scroller.scrollHeight > scroller.clientHeight) {
        scroller.scrollTop = scroller.scrollHeight;
        return false;
      }
      return scroller.scrollTop + scroller.clientHeight >= scroller.scrollHeight - 1;
    },
    null,
    { timeout: 15_000 }
  );
}

test.describe('a standalone app window', () => {
  let base = '';
  let app: StandaloneWindow;

  test.beforeAll(async () => {
    base = await startDistServer(PORT);
    app = await openStandalone(base);
    // Recorded so a passing run cannot be mistaken for iOS coverage.
    console.log(`standalone window: ${app.real ? 'real Chromium app window' : 'emulated media query'}`);
  });

  test.afterAll(async () => {
    if (app) await closeStandalone(app);
    stopDistServer();
  });

  test('the app bar draws its mark and both actions', async () => {
    // A real app window already loaded /home on launch; the emulated path has
    // to navigate to it.
    if (!app.real) await app.page.goto(`${base}/home`, { waitUntil: 'domcontentloaded' });
    await waitForLaunch(app.page);

    const standalone = await app.page.evaluate(
      () => window.matchMedia('(display-mode: standalone)').matches
    );
    expect(standalone, 'the window must report the standalone display mode').toBe(true);

    const bar = app.page.locator('[data-testid="page-header-bar"]');
    await expect(bar).toBeVisible();
    const barBox = await bar.boundingBox();
    expect(barBox?.height ?? 0).toBeGreaterThanOrEqual(64);

    const mark = app.page.locator('[data-testid="brand-mark"]');
    await expect(mark).toBeVisible();
    const markBox = await mark.boundingBox();
    expect(markBox?.width ?? 0).toBeGreaterThan(0);
    expect(markBox?.height ?? 0).toBeGreaterThan(0);
    // Inside the bar's band, not above or below it.
    expect(markBox!.y).toBeGreaterThanOrEqual(barBox!.y - 1);
    expect(markBox!.y + markBox!.height).toBeLessThanOrEqual(barBox!.y + barBox!.height + 1);

    for (const name of ['Open dictionary', 'Open statistics']) {
      const action = app.page.getByRole('button', { name });
      await expect(action, `${name} must be drawn in the standalone app bar`).toBeVisible();
      const box = await action.boundingBox();
      expect(box?.width ?? 0).toBeGreaterThan(0);
      expect(box?.height ?? 0).toBeGreaterThan(0);
      expect(box!.y).toBeGreaterThanOrEqual(barBox!.y - 1);
      expect(box!.y + box!.height).toBeLessThanOrEqual(barBox!.y + barBox!.height + 1);
    }
  });

  test('every tab ends above the floating dock', async () => {
    for (const path of ['/home', '/learn', '/review', '/practice', '/profile']) {
      await openAndScrollToEnd(app.page, base, path);
      const measured = await app.page.evaluate(() => {
        const scroller = document.querySelector('[data-testid="screen-scroll"]');
        const column = scroller?.firstElementChild;
        const children = column ? [...column.children] : [];
        const last = children[children.length - 1] as HTMLElement | undefined;
        const dock = document.querySelector('[role="tablist"]');
        if (!last || !dock) return null;
        const lastBox = last.getBoundingClientRect();
        const dockBox = dock.getBoundingClientRect();
        return {
          gap: Math.round(dockBox.top - lastBox.bottom),
          dockTop: Math.round(dockBox.top),
          lastBottom: Math.round(lastBox.bottom),
          padding: column ? getComputedStyle(column).paddingBottom : null,
        };
      });
      expect(measured, `${path} must render a scroll body and a dock`).not.toBeNull();
      expect(
        measured!.gap,
        `${path}: the last row ends ${-measured!.gap}px under the dock (padding ${measured!.padding})`
      ).toBeGreaterThanOrEqual(8);
    }
  });
});

test('the greeting names the lesson level, not the stored preference', async () => {
  const base = await startDistServer(Number(PORT) + 1);
  const dir = mkdtempSync(join(tmpdir(), 'memora-greeting-'));
  const context = await chromium.launchPersistentContext(dir, { headless: true, viewport: PHONE });
  try {
    const page = context.pages()[0] ?? (await context.newPage());
    // C1 chosen in Settings, with A1 progress and an A1 lesson still to finish.
    await seedV4(page, { level: 'C1', introduced: 20, due: 0 });
    await page.goto(`${base}/home`, { waitUntil: 'domcontentloaded' });
    await waitForLaunch(page);

    const greeting = page.locator('[data-testid="screen-body"]').getByText(/Good (morning|afternoon|evening)/).first();
    await expect(greeting).toContainText('A1 Beginner');
    await expect(greeting).not.toContainText('C1');

    // The card's own lesson follows the stored preference by design; the
    // greeting's only job is to not claim a level the learner never reached.
    await expect(greeting).toContainText('A1');
  } finally {
    await context.close();
    rmSync(dir, { recursive: true, force: true });
    stopDistServer();
  }
});
