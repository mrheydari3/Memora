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
 * path can supply is iOS itself: WebKit's compositing, the status-bar paint and
 * the home indicator. The insets those paint over are supplied separately, by
 * `stubStandaloneInsets`, which is the same value the platform gives the app.
 * See the report for that limit.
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

/**
 * The two numbers an installed iOS window supplies and a browser tab does not.
 *
 * Playwright cannot put a page into iOS's `display-mode: standalone` and it
 * cannot paint iOS's status-bar overlay. What it can do is supply the only
 * value the display mode changes for this app: the platform's
 * `env(safe-area-inset-*)`. `react-native-safe-area-context` reads those from a
 * fixed probe element it appends to the body, so overriding that element's
 * computed padding is the same input the OS hands it on a 15 Pro in a
 * home-screen window (top 59, bottom 34). This proves geometry, not pixels: the
 * overlay itself, and WebKit's compositing, still need the device.
 */
const STANDALONE_INSETS = { top: 59, bottom: 34 };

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

type InsetGeometry = {
  /** How many `env(safe-area-inset-*)` probes the app mounted. */
  probes: number;
  barTop: number | null;
  markTop: number | null;
  /** Distance from the dock's bottom edge to the bottom of the window. */
  dockGap: number | null;
  /** The body's bottom clearance, the pad the last row scrolls above. */
  paddingBottom: string | null;
};

function measureInsetGeometry(): InsetGeometry {
  const round = (element: Element | null | undefined, edge: 'top' | 'bottom') => {
    if (!element) return null;
    const rect = element.getBoundingClientRect();
    return Math.round(edge === 'top' ? rect.top : window.innerHeight - rect.bottom);
  };
  const bar = document.querySelector('[data-testid="page-header-bar"]');
  const mark = document.querySelector('[data-testid="brand-mark"]');
  const dock = document.querySelector('[role="tablist"]');
  const column = document.querySelector('[data-testid="screen-scroll"]')?.firstElementChild ?? null;
  return {
    probes: document.querySelectorAll('body > div[style*="z-index: -1"]').length,
    barTop: round(bar, 'top'),
    markTop: round(mark, 'top'),
    dockGap: round(dock, 'bottom'),
    paddingBottom: column ? getComputedStyle(column).paddingBottom : null,
  };
}

/** One fresh window, with the platform insets this test wants it to report. */
async function openWithInsets(
  base: string,
  insets: { top: number; bottom: number } | null
): Promise<{ context: BrowserContext; page: Page; dir: string }> {
  const dir = mkdtempSync(join(tmpdir(), 'memora-insets-'));
  const context = await chromium.launchPersistentContext(dir, {
    headless: true,
    viewport: PHONE,
  });
  if (insets) await context.addInitScript(stubStandaloneInsets, insets);
  const page = context.pages()[0] ?? (await context.newPage());
  await page.goto(`${base}/home`, { waitUntil: 'domcontentloaded' });
  await waitForLaunch(page);
  return { context, page, dir };
}

/**
 * A window shaped like the installed one Hadi's screenshot measures: the layout
 * viewport stops short of the physical screen, and the platform reports no
 * `env()` insets at all.
 *
 * Playwright can shape the viewport/screen pair, which is exactly the input
 * WebKit's installed-window bugs supply. 301994 reports a zero top inset while
 * an opaque status bar covers the page's first band; 313800 reserves a
 * status-bar-sized band at the bottom that no page pixel can reach. The
 * screenshot measured both — a 793pt page in an 852pt screen, zero insets — and
 * this is that box.
 */
async function openShapedWindow(
  base: string,
  shape: {
    viewportHeight: number;
    screenHeight: number;
    insets: { top: number; bottom: number } | null;
  }
): Promise<{ context: BrowserContext; page: Page; dir: string }> {
  const dir = mkdtempSync(join(tmpdir(), 'memora-band-'));
  const context = await chromium.launchPersistentContext(dir, {
    headless: true,
    viewport: { width: PHONE.width, height: shape.viewportHeight },
    screen: { width: PHONE.width, height: shape.screenHeight },
  });
  await context.addInitScript(stubStandalone);
  if (shape.insets) await context.addInitScript(stubStandaloneInsets, shape.insets);
  const page = context.pages()[0] ?? (await context.newPage());
  await page.goto(`${base}/home`, { waitUntil: 'domcontentloaded' });
  await waitForLaunch(page);
  return { context, page, dir };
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
    // The four destinations (4.4). `/review` is a stack page now, so it has no
    // dock and is checked by its own clearance contract in the e2e suite.
    for (const path of ['/home', '/learn', '/practice', '/profile']) {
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

  /**
   * The installed window runs under the status bar and the home indicator; a
   * Safari tab does not. Both bugs Hadi reported from the home-screen copy — a
   * header he could not see and a dock that read short — are one missing number:
   * expo-router's web provider hands the shell ZERO_INSETS, so `Screen`'s top
   * padding, the dock's bottom offset and the clearance under the last row were
   * all zero, and the 64px band was painted behind the clock, the Dynamic
   * Island and the battery.
   */
  test('the app bar and dock follow the inset a standalone window supplies', async () => {
    const installed = await openWithInsets(base, STANDALONE_INSETS);
    try {
      // The provider measures in an effect, one frame after mount.
      await expect
        .poll(async () => (await installed.page.evaluate(measureInsetGeometry)).barTop, {
          timeout: 15_000,
        })
        .toBe(STANDALONE_INSETS.top);
      const measured = await installed.page.evaluate(measureInsetGeometry);

      expect(
        measured.probes,
        'the shell mounted no env(safe-area-inset-*) probe: it is reading constant zero insets, so the bar sits under the status bar'
      ).toBeGreaterThan(0);
      expect(measured.barTop, 'the bar must start below the status-bar inset').toBe(
        STANDALONE_INSETS.top
      );
      expect(
        measured.markTop,
        'the brand mark must clear the status-bar inset, not sit behind the clock'
      ).toBeGreaterThanOrEqual(STANDALONE_INSETS.top);
      expect(measured.dockGap, 'the dock must float the home-indicator inset off the edge').toBe(
        STANDALONE_INSETS.bottom
      );
      // 68px dock + 34px inset + 20px screen pad, the shell's own clearance.
      expect(measured.paddingBottom).toBe('122px');
    } finally {
      await installed.context.close();
      rmSync(installed.dir, { recursive: true, force: true });
    }
  });

  /**
   * The band the screenshot measured: the page is 54pt shorter than the screen
   * and every inset reads 0. Nothing may invent a top inset from that band, and
   * the dock must float its own gap above the edge the page actually has.
   */
  test('a reserved band is not paid twice: the dock sits on the page’s own edge', async () => {
    const shaped = await openShapedWindow(base, {
      viewportHeight: 790,
      screenHeight: 844,
      insets: null,
    });
    try {
      const box = await shaped.page.evaluate(() => ({
        layout: window.innerHeight,
        screen: window.screen.height,
        root: document.documentElement.clientHeight,
        rootBox: Math.round(
          (document.querySelector('#root') as HTMLElement | null)?.getBoundingClientRect().height ??
            -1
        ),
      }));
      expect(box.screen - box.layout, 'the window must reserve a band').toBe(54);
      // One sizing mechanism: the root box is the layout viewport itself, which
      // only `height: 100%` gives. `vh`/`dvh`/`-webkit-fill-available` all have
      // to resolve to that same box, and per 254868 the last two subtract the
      // inset instead, which is a second, worse answer to the same question.
      expect(box.root, 'the document root must be the layout viewport').toBe(box.layout);
      expect(box.rootBox, 'the app root must fill the layout viewport').toBe(box.layout);

      const measured = await shaped.page.evaluate(measureInsetGeometry);
      expect(measured.barTop, 'a zero top inset keeps the bar at y=0').toBe(0);
      expect(
        measured.dockGap,
        'the dock floats the design gap off the page’s own edge, not off the unreachable band'
      ).toBe(12);
      expect(measured.paddingBottom).toBe('112px');
    } finally {
      await shaped.context.close();
      rmSync(shaped.dir, { recursive: true, force: true });
    }
  });

  /**
   * The same window, but reporting its insets too. The reserved band already
   * covers the home indicator, so the dock must not float both.
   */
  test('a reported inset the viewport already excluded is not added again', async () => {
    const shaped = await openShapedWindow(base, {
      viewportHeight: 790,
      screenHeight: 844,
      insets: { top: 59, bottom: 34 },
    });
    try {
      await expect
        .poll(async () => (await shaped.page.evaluate(measureInsetGeometry)).barTop, {
          timeout: 15_000,
        })
        .toBe(59);
      const measured = await shaped.page.evaluate(measureInsetGeometry);
      expect(
        measured.dockGap,
        'the 54px band already covers the 34px home indicator, so the dock keeps its 12px float'
      ).toBe(12);
      expect(measured.paddingBottom).toBe('112px');
    } finally {
      await shaped.context.close();
      rmSync(shaped.dir, { recursive: true, force: true });
    }
  });

  /**
   * The window the 19:42 screenshot measures, now that the status bar is the
   * platform's own region: 793pt of page on an 852pt screen, with 59 reported
   * at the top and nothing at the bottom. The band is exactly the top inset the
   * same window honours, so the two numbers are one measurement, not two
   * defects: the bar starts at 59 and the dock keeps its 12px float off the
   * page's edge instead of paying that 59 again. No element can end lower —
   * the document root is the layout viewport — so this is the whole of what the
   * shell controls in this shape.
   */
  test('the installed window’s own box keeps the bar under the status bar and the dock on the page edge', async () => {
    const shaped = await openShapedWindow(base, {
      viewportHeight: 793,
      screenHeight: 852,
      insets: { top: 59, bottom: 0 },
    });
    try {
      await expect
        .poll(async () => (await shaped.page.evaluate(measureInsetGeometry)).barTop, {
          timeout: 15_000,
        })
        .toBe(59);
      const box = await shaped.page.evaluate(() => ({
        layout: window.innerHeight,
        screen: window.screen.height,
        root: document.documentElement.clientHeight,
      }));
      expect(box.screen - box.layout, 'the band is the status bar’s own height').toBe(59);
      expect(box.root, 'the document root is the short layout viewport').toBe(box.layout);

      const measured = await shaped.page.evaluate(measureInsetGeometry);
      expect(
        measured.dockGap,
        'the band already holds the dock off the screen edge, so only the design float is paid'
      ).toBe(12);
      expect(measured.paddingBottom).toBe('112px');
    } finally {
      await shaped.context.close();
      rmSync(shaped.dir, { recursive: true, force: true });
    }
  });

  test('a browser tab keeps the approved geometry at zero insets', async () => {
    const tab = await openWithInsets(base, null);
    try {
      const measured = await tab.page.evaluate(measureInsetGeometry);
      expect(measured.barTop, 'a tab has no status-bar inset, so the bar is welded to y=0').toBe(0);
      expect(measured.dockGap, 'a tab floats the dock its usual 12px').toBe(12);
      expect(measured.paddingBottom).toBe('112px');
    } finally {
      await tab.context.close();
      rmSync(tab.dir, { recursive: true, force: true });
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

    // Before 05:00 the app says "Still up?" instead of a part of the day, so a
    // location that only knows the three daytime greetings fails the whole
    // suite for anyone running it after midnight. This is about the level name
    // that follows the greeting, not about the hour.
    const greeting = page
      .locator('[data-testid="screen-body"]')
      .getByText(/Good (morning|afternoon|evening)|Still up\?/)
      .first();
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
