import { expect, test, type Page } from '@playwright/test';
import { BUILD_HINT, DIST_EXISTS, startDistServer, stopDistServer } from './distServer';

/**
 * The app bar's construction, pinned.
 *
 * On iOS WebKit the bar's old material — a BlurView plus an ink wash, both
 * absolutely filling the bar underneath the content row — painted over its
 * siblings. The band drew, the mark and the two actions did not, in Safari and
 * in the installed app, and a z-index on the row did not move it. The fix was to
 * remove the construct: the bar now carries its own gradient and its content row
 * is its only child.
 *
 * What this can see: the DOM and the computed styles of the exported build in
 * Chromium — a filtered layer, an absolutely positioned element inside the bar,
 * or a second child fails it. What it cannot see: an iOS render. A bar that
 * passes here can still be wrong on the phone; this only guarantees the
 * construct that failed cannot come back quietly.
 */

const PORT = Number(process.env.APPBAR_PORT ?? '3115');
const PHONE = { width: 390, height: 844 };
const ROUTES = ['/home', '/learn', '/review', '/practice', '/profile'];

test.skip(!DIST_EXISTS, BUILD_HINT);
test.use({ viewport: PHONE, reducedMotion: 'reduce', colorScheme: 'dark' });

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

test('no tab draws a filtered or out-of-flow element inside the app bar', async ({ page }) => {
  for (const route of ROUTES) {
    await page.goto(`${base}${route}`, { waitUntil: 'domcontentloaded' });
    await waitForLaunch(page);

    const state = await page.evaluate(() => {
      const bar = document.querySelector('[data-testid="page-header-bar"]');
      if (!bar) return null;
      const filters: string[] = [];
      const positioned: string[] = [];
      const barArea = bar.getBoundingClientRect();
      for (const element of bar.querySelectorAll('*')) {
        const style = getComputedStyle(element);
        if (style.backdropFilter && style.backdropFilter !== 'none') {
          filters.push(`${element.tagName.toLowerCase()} ${style.backdropFilter}`);
        }
        if (style.position === 'absolute' || style.position === 'fixed') {
          // The failure construct is a full-bleed layer: it covers the bar and
          // paints where the content row should be. A positioned element that
          // stays inside its own small box (react-native-web's image inside the
          // 42px mark) is not that, and cannot cover a sibling.
          const box = element.getBoundingClientRect();
          const coverage = (box.width * box.height) / (barArea.width * barArea.height);
          if (coverage > 0.1) {
            positioned.push(
              `${element.tagName.toLowerCase()} ${style.position} covering ${Math.round(coverage * 100)}% of the bar`
            );
          }
        }
      }
      const style = getComputedStyle(bar);
      return {
        filters,
        positioned,
        material: style.backgroundImage !== 'none' ? style.backgroundImage : style.backgroundColor,
        children: bar.children.length,
        height: Math.round(bar.getBoundingClientRect().height),
      };
    });

    expect(state, `${route} must render the app bar`).not.toBeNull();
    expect(
      state!.filters,
      `${route}: the app bar contains a backdrop filter again (${state!.filters.join(', ')})`
    ).toEqual([]);
    expect(
      state!.positioned,
      `${route}: a layer inside the app bar is out of flow and covers it (${state!.positioned.join(', ')}); ` +
        'the bar must be one container with one in-flow content row'
    ).toEqual([]);
    expect(
      state!.material,
      `${route}: the bar has no tint of its own, so its material is coming from a child again`
    ).toMatch(/linear-gradient|rgba?\(/);
    expect(state!.children, `${route}: the bar must have exactly one child, its content row`).toBe(1);
    expect(state!.height).toBeGreaterThanOrEqual(64);
  }
});

test('Home draws the mark and both actions inside the band', async ({ page }) => {
  await page.goto(`${base}/home`, { waitUntil: 'domcontentloaded' });
  await waitForLaunch(page);

  const boxes = await page.evaluate(() => {
    const round = (value: number) => Math.round(value);
    const pack = (rect: DOMRect) => ({
      top: round(rect.top),
      bottom: round(rect.bottom),
      width: round(rect.width),
    });
    const bar = document.querySelector('[data-testid="page-header-bar"]');
    if (!bar) return null;
    const mark = document.querySelector('[data-testid="brand-mark"]');
    const actions = [...document.querySelectorAll('[role="button"]')].filter((element) =>
      ['Open dictionary', 'Open statistics'].includes(element.getAttribute('aria-label') ?? '')
    );
    return {
      bar: pack(bar.getBoundingClientRect()),
      mark: mark ? pack(mark.getBoundingClientRect()) : null,
      actions: actions.map((element) => pack(element.getBoundingClientRect())),
    };
  });

  expect(boxes, 'Home must render the app bar').not.toBeNull();
  const { bar, mark, actions } = boxes!;
  expect(mark, 'the brand mark must be in the DOM').not.toBeNull();
  expect(mark!.width).toBeGreaterThan(0);
  expect(mark!.top).toBeGreaterThanOrEqual(bar.top - 1);
  expect(mark!.bottom).toBeLessThanOrEqual(bar.bottom + 1);
  expect(actions.length, 'both header actions must be present').toBe(2);
  for (const action of actions) {
    expect(action.width).toBeGreaterThanOrEqual(44);
    expect(action.top).toBeGreaterThanOrEqual(bar.top - 1);
    expect(action.bottom).toBeLessThanOrEqual(bar.bottom + 1);
  }
});
