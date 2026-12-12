import { expect, test, type Page } from '@playwright/test';
import { BUILD_HINT, DIST_EXISTS, startDistServer, stopDistServer } from './distServer';

/**
 * The frosted band under the app bar, pinned to the dock's material.
 *
 * The bar used to end at a hard edge: content scrolling beneath it was cut by
 * the band. The fix is the tab bar's own material, laid under the bar —
 * `glass.blurHeader` (40) of `dark` refraction, the 20% `glass.appBar` wash on
 * the bar itself, and the 1px `rims.soft` hairline the dock wears.
 *
 * What this can see in Chromium: the layer exists, it is the dock's filter
 * character for character, it is the bar's own size and curve, it sits above the
 * body and below the header, it adds no target or name, and the body's padding —
 * the thing a layout shift would move — is exactly what it was.
 *
 * What it cannot see: an iOS render. `tests/boot/phase11-appbar.spec.ts` keeps
 * the filter out of the bar (the construct that failed on WebKit), and this spec
 * keeps the layer that replaces it honest; only a phone proves the compositor.
 */

const PORT = Number(process.env.HEADER_GLASS_PORT ?? '3117');
const PHONE = { width: 390, height: 844 };
const ROUTES = ['/home', '/learn', '/review', '/practice', '/profile', '/settings'];

test.skip(!DIST_EXISTS, BUILD_HINT);
test.use({ viewport: PHONE, reducedMotion: 'reduce', colorScheme: 'dark' });

let base = '';

/**
 * The dock's own material, read once on /home and then required of every route.
 * A stack route can hide the dock; the contract does not move with it.
 */
const expected: { filter: string; wash: string } = { filter: 'none', wash: 'rgba(0, 0, 0, 0)' };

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
      !document.querySelector('#boot-splash') && !document.querySelector('[aria-label="Loading Memora"]'),
    null,
    { timeout: 30_000 }
  );
}

test('the dock is the reference: one filter and one wash', async ({ page }) => {
  await page.goto(`${base}/home`, { waitUntil: 'domcontentloaded' });
  await waitForLaunch(page);

  const dock = await page.evaluate(() => {
    const list = document.querySelector('[role="tablist"]');
    if (!list) return null;
    // The refraction is expo-blur's own layer; the wash is its sibling inside
    // the dock's clip, not the tint expo-blur paints inside itself.
    const blurred = [...list.querySelectorAll('*')].find((element) => {
      const style = getComputedStyle(element);
      return Boolean(style.backdropFilter && style.backdropFilter !== 'none');
    });
    if (!blurred || !blurred.parentElement) return null;
    let wash = 'rgba(0, 0, 0, 0)';
    for (const sibling of blurred.parentElement.children) {
      if (sibling === blurred) continue;
      const background = getComputedStyle(sibling).backgroundColor;
      if (background && background !== 'rgba(0, 0, 0, 0)') {
        wash = background;
        break;
      }
    }
    return { filter: getComputedStyle(blurred).backdropFilter, wash };
  });

  // The reference exists: if the dock ever loses its material, the comparison
  // below would be a comparison against nothing.
  expect(dock, 'the dock must render its material').not.toBeNull();
  expect(dock!.filter, 'the dock has no backdrop filter to match').toMatch(/blur\(/);
  expect(dock!.wash, 'the dock has no ink wash to match').toMatch(/rgba?\(/);
  expected.filter = dock!.filter;
  expected.wash = dock!.wash;
});

test('the header carries the dock filter and the dock wash on every route', async ({ page }) => {
  const filters: string[] = [];

  for (const route of ROUTES) {
    await page.goto(`${base}${route}`, { waitUntil: 'domcontentloaded' });
    await waitForLaunch(page);

    const state = await page.evaluate(() => {
      const read = (root: Element | null) => {
        let filter: string | null = null;
        let wash: string | null = null;
        if (!root) return { filter, wash };
        for (const element of root.querySelectorAll('*')) {
          const style = getComputedStyle(element);
          if (filter === null && style.backdropFilter && style.backdropFilter !== 'none') {
            filter = style.backdropFilter;
          }
          if (wash === null && style.backgroundColor && style.backgroundColor !== 'rgba(0, 0, 0, 0)') {
            wash = style.backgroundColor;
          }
        }
        return { filter, wash };
      };

      const glass = document.querySelector('[data-testid="page-header-glass"]');
      const bar = document.querySelector('[data-testid="page-header-bar"]');
      const dock = document.querySelector('[role="tablist"]');
      if (!glass || !bar) return null;

      const glassStyle = getComputedStyle(glass);
      const glassBox = glass.getBoundingClientRect();
      const barBox = bar.getBoundingClientRect();
      // The bar is wrapped by its own surface view; the shell's stacking level
      // is the nearest ancestor that declares one.
      const levelOf = (element: Element | null) => {
        let node = element ? element.parentElement : null;
        while (node) {
          const z = getComputedStyle(node).zIndex;
          // react-native-web writes `z-index: 0` on plain views; only a real
          // level above the band counts as the header's stacking level.
          if (z && z !== 'auto' && Number(z) > 0) return Number(z);
          node = node.parentElement;
        }
        return Number.NaN;
      };
      const scroller = document.querySelector('[data-testid="screen-scroll"]');
      const column = scroller ? (scroller.firstElementChild as HTMLElement | null) : null;
      const firstRow = column ? (column.children[0] as HTMLElement | undefined) : undefined;

      // The dock's material, when this route draws one: its refraction is the
      // filtered layer, its wash the sibling inside the same clip.
      const dockMaterial = (() => {
        if (!dock) return null;
        const blurred = [...dock.querySelectorAll('*')].find((element) => {
          const style = getComputedStyle(element);
          return Boolean(style.backdropFilter && style.backdropFilter !== 'none');
        });
        if (!blurred || !blurred.parentElement) return null;
        let wash = 'rgba(0, 0, 0, 0)';
        for (const sibling of blurred.parentElement.children) {
          if (sibling === blurred) continue;
          const background = getComputedStyle(sibling).backgroundColor;
          if (background && background !== 'rgba(0, 0, 0, 0)') {
            wash = background;
            break;
          }
        }
        return { filter: getComputedStyle(blurred).backdropFilter, wash };
      })();

      return {
        dock: dockMaterial,
        // The bar's own paint, not a descendant's: a header action has a tile
        // fill of its own and would answer this question wrongly.
        bar: { filter: read(bar).filter, wash: getComputedStyle(bar).backgroundColor },
        glass: read(glass),
        glassBox: {
          top: Math.round(glassBox.top),
          height: Math.round(glassBox.height),
          width: Math.round(glassBox.width),
          radius: parseFloat(glassStyle.borderBottomLeftRadius),
          zIndex: Number(glassStyle.zIndex),
          pointerEvents: glassStyle.pointerEvents,
          ariaHidden: glass.getAttribute('aria-hidden'),
          opacity: glassStyle.opacity,
          transition: glassStyle.transitionDuration,
        },
        barBox: {
          top: Math.round(barBox.top),
          height: Math.round(barBox.height),
          width: Math.round(barBox.width),
          zIndex: levelOf(bar),
        },
        body: scroller
          ? {
              paddingTop: parseFloat(column ? getComputedStyle(column).paddingTop : '0'),
              scrollTop: Math.round((scroller as HTMLElement).scrollTop),
              firstRowTop: firstRow ? Math.round(firstRow.getBoundingClientRect().top) : null,
            }
          : null,
      };
    });

    expect(state, `${route} must render the app bar and its glass`).not.toBeNull();
    const { dock, bar, glass, glassBox, barBox, body } = state!;

    // The material is the dock's, not a second recipe.
    expect(glass.filter, `${route}: the header glass has no refraction`).toMatch(/blur\(/);
    expect(glass.filter, `${route}: the header blur differs from the dock's`).toBe(
      dock?.filter ?? expected.filter
    );
    expect(bar.wash, `${route}: the bar wash differs from the dock's`).toBe(
      dock?.wash ?? expected.wash
    );

    // Same geometry: the band ends where the bar does, with the bar's curve.
    expect(glassBox.top, `${route}: the glass does not start at the bar`).toBe(barBox.top);
    expect(glassBox.height, `${route}: the glass is not the bar's height`).toBe(barBox.height);
    expect(glassBox.width, `${route}: the glass is not the bar's width`).toBe(barBox.width);
    expect(glassBox.radius, `${route}: the glass lost the bar's bottom curve`).toBe(20);

    // Above the body, below the header: the order that keeps the mark visible.
    expect(barBox.zIndex, `${route}: the header has no stacking level`).toBeGreaterThan(glassBox.zIndex);
    expect(glassBox.zIndex, `${route}: the glass has no stacking level`).toBe(19);

    // Decoration only: no target, no name, no entrance of its own.
    expect(glassBox.pointerEvents, `${route}: the glass can swallow a tap`).toBe('none');
    expect(glassBox.ariaHidden, `${route}: the glass is in the accessible tree`).toBe('true');
    expect(glassBox.opacity, `${route}: the glass fades, which would suspend the filter`).toBe('1');
    // react-native-web ships a 1e-06s no-op duration; anything human-scale is a
    // real transition, and a transition would restart the filter per frame.
    expect(
      parseFloat(glassBox.transition),
      `${route}: the glass animates (${glassBox.transition})`
    ).toBeLessThan(0.1);

    // No layout shift: the body still starts below the band, padded by the bar
    // plus the page gutter, exactly as before this layer existed.
    expect(body, `${route}: no scroll body to measure`).not.toBeNull();
    expect(body!.scrollTop, `${route}: unexpected initial scroll`).toBe(0);
    // The layout contract nobody is allowed to move: 64px of bar plus the 20px
    // page gutter. It is measured, not assumed, so a band that stole a pixel of
    // padding (or gave one back) fails here.
    expect(
      Math.round(body!.paddingTop),
      `${route}: the band changed the body's top padding (bar ${barBox.height}px)`
    ).toBe(84);
    expect(body!.firstRowTop, `${route}: the first row is missing`).not.toBeNull();
    expect(body!.firstRowTop!, `${route}: the first row starts inside the band`).toBeGreaterThanOrEqual(
      barBox.top + barBox.height - 1
    );

    filters.push(glass.filter ?? 'none');
  }

  // Every route names the same material, so no screen can drift.
  expect(new Set(filters).size, `routes disagree about the header blur: ${filters.join(' | ')}`).toBe(1);
});

test('content scrolling under the band is frosted, not cut off', async ({ page }) => {
  // Learn, not Today: since Phase 2 a fresh Today fits one screen, so the page
  // that must scroll here is the longest one on the same shell.
  await page.goto(`${base}/learn`, { waitUntil: 'domcontentloaded' });
  await waitForLaunch(page);

  const state = await page.evaluate(async () => {
    const scroller = document.querySelector('[data-testid="screen-scroll"]') as HTMLElement | null;
    const bar = document.querySelector('[data-testid="page-header-bar"]');
    const glass = document.querySelector('[data-testid="page-header-glass"]');
    if (!scroller || !bar || !glass) return null;

    scroller.scrollTop = Math.round((scroller.scrollHeight - scroller.clientHeight) / 2);
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));

    const column = scroller.firstElementChild as HTMLElement | null;
    const rows = column ? [...column.children] : [];
    const band = bar.getBoundingClientRect();
    // A row that straddles the band's lower edge: that is the content the old
    // bar hard-cut, and the content the glass now frosts.
    const straddling = rows.some((row) => {
      const box = row.getBoundingClientRect();
      return box.top < band.bottom && box.bottom > band.top + 8;
    });

    return {
      scrolled: Math.round(scroller.scrollTop),
      straddling,
      glassCoversBand: Math.round(glass.getBoundingClientRect().bottom) === Math.round(band.bottom),
      // The filter lives on the BlurView inside this layer, not on the layer.
      filter: (() => {
        for (const element of glass.querySelectorAll('*')) {
          const value = getComputedStyle(element).backdropFilter;
          if (value && value !== 'none') return value;
        }
        return 'none';
      })(),
    };
  });

  expect(state, 'learn must render a scroll body, the bar and its glass').not.toBeNull();
  expect(state!.scrolled, 'the body did not scroll').toBeGreaterThan(0);
  expect(state!.straddling, 'no content passed under the band, so nothing was frosted').toBe(true);
  expect(state!.glassCoversBand, 'the glass does not cover the whole band').toBe(true);
  expect(state!.filter, 'the glass stopped filtering while scrolled').toMatch(/blur\(/);
});
