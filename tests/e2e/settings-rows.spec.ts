import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';

/**
 * A settings row's description is prose, not a label, so it must reach its last
 * word at every phone width. 5.0.1 clamped it to three lines, held it in a row
 * that also carried a right-aligned state, and let the row wrap. On an iPhone
 * the tile climbed above the title, the state dropped under it, and the clamp
 * cut the sentence mid-line with no ellipsis. Chromium measured the sentence
 * short enough to hide the defect; WebKit, whose line is a little wider, did
 * not.
 *
 * The spec runs in whatever engine the config supplies, so the cross-browser
 * gate (`playwright.cross-browser.config.ts`, Chromium and WebKit) covers the
 * engine that failed and the main suite keeps covering Chromium. Both widths
 * are here because 320 px is where the text column is smallest and 393 px is
 * the phone in the report.
 */

const WIDTHS = [320, 393];

/**
 * The tail of a page that draws no floating dock: the safe-area inset plus one
 * gutter step, so the last card keeps the breathing space the page uses inside
 * itself instead of touching the edge.
 *
 * The step is `spacing.screen` (20px) from the app's own scale. One equality
 * guards both ends of the defect: 5.0.4 ended such a page on the inset alone, so
 * the last card was glued to the edge, and 5.0.3 ended it with a 136px block. A
 * gap of 0 fails this rule, and so does a gap of 136.
 */
const TAIL_GAP = 20;

type PageEnd = {
  gap: number;
  safeArea: number;
  cardBottomInView: number;
  viewportBottom: number;
};

/** Scroll a page to its end and measure the space under its last block. */
async function measurePageEnd(page: Page): Promise<PageEnd | null> {
  // Scroll to the end, and keep doing it while the page still grows: the
  // entrance reveal runs, and /settings/tts draws a "no voice installed" row
  // once the voice catalogue answers. The gap below is measured inside the
  // scroll content, so it does not depend on where the page is scrolled; only
  // the "last card is in view" check on Settings does, and that page settles
  // at once.
  let lastSignature = '';
  for (let pass = 0; pass < 10; pass += 1) {
    const signature = await page.evaluate(() => {
      const scroller = document.querySelector<HTMLElement>('[data-testid="screen-scroll"]');
      if (!scroller) return 'missing';
      scroller.scrollTop = scroller.scrollHeight;
      return `${scroller.scrollHeight}:${scroller.clientHeight}`;
    });
    if (signature === lastSignature) break;
    lastSignature = signature;
    await page.waitForTimeout(250);
  }
  return page.evaluate(() => {
    const scroller = document.querySelector<HTMLElement>('[data-testid="screen-scroll"]');
    if (!scroller) return null;
    // The last block of the content, not the last settings row: a dev build
    // draws one more chapter after About, and the page must end after it too.
    const lastCard = scroller.firstElementChild?.lastElementChild as HTMLElement | null;
    if (!lastCard) return null;
    const scrollRect = scroller.getBoundingClientRect();
    // The platform's own inset, read from CSS rather than assumed: 0 in a
    // browser tab, 34px on a phone with a home indicator.
    const probe = document.createElement('div');
    probe.style.paddingBottom = 'env(safe-area-inset-bottom)';
    document.body.appendChild(probe);
    const safeArea = Number.parseFloat(getComputedStyle(probe).paddingBottom) || 0;
    probe.remove();
    return {
      gap: Math.round(
        scroller.scrollHeight - (lastCard.getBoundingClientRect().bottom - scrollRect.top + scroller.scrollTop)
      ),
      safeArea,
      cardBottomInView: Math.round(lastCard.getBoundingClientRect().bottom),
      viewportBottom: Math.round(scrollRect.bottom),
    };
  });
}

/** The one rule every page without the dock must meet. */
function expectTail(end: PageEnd | null, where: string) {
  expect(end, `${where}: the scrolling body was not found`).not.toBeNull();
  if (!end) return;
  const expected = end.safeArea + TAIL_GAP;
  expect(
    Math.abs(end.gap - expected),
    `${where}: the page ends ${end.gap}px after its last card; the safe-area inset (${end.safeArea}px) plus one ${TAIL_GAP}px gap is ${expected}px`
  ).toBeLessThanOrEqual(2);
}

type RowFinding = {
  row: string;
  description: string;
  clientWidth: number;
  scrollWidth: number;
  clientHeight: number;
  scrollHeight: number;
  clamp: string;
  textOverflow: string;
};

for (const width of WIDTHS) {
  test(`every settings description and the About heading are whole at ${width}px`, async ({
    page,
  }, testInfo) => {
    await page.setViewportSize({ width, height: 852 });
    await page.goto('/settings');
    // The storage card is lazy: wait for its own row before measuring, so a
    // description that has not mounted yet cannot pass for a visible one.
    await expect(page.getByText('Space used', { exact: true })).toBeVisible({ timeout: 30_000 });
    await expect(page.getByTestId('settings-row').first()).toBeVisible();

    const findings = await page.evaluate(() => {
      const clipped: RowFinding[] = [];
      const rowsBelowMinimum: string[] = [];
      const rows = Array.from(document.querySelectorAll<HTMLElement>('[data-testid="settings-row"]'));
      for (const row of rows) {
        if (row.getBoundingClientRect().height < 55.5) {
          rowsBelowMinimum.push(row.textContent?.slice(0, 30) ?? '');
        }
        const description = row.querySelector<HTMLElement>('[data-testid="settings-row-description"]');
        if (!description) continue;
        const style = getComputedStyle(description);
        if (
          description.scrollWidth > description.clientWidth + 1 ||
          description.scrollHeight > description.clientHeight + 1 ||
          style.webkitLineClamp !== 'none' ||
          style.textOverflow === 'ellipsis'
        ) {
          clipped.push({
            row: row.textContent?.slice(0, 40) ?? '',
            description: description.textContent ?? '',
            clientWidth: description.clientWidth,
            scrollWidth: description.scrollWidth,
            clientHeight: description.clientHeight,
            scrollHeight: description.scrollHeight,
            clamp: style.webkitLineClamp,
            textOverflow: style.textOverflow,
          });
        }
      }
      // The row must not hide its own overflow either: a taller row inside a
      // clipped card cuts the same sentence one level up.
      for (const row of rows) {
        if (row.scrollHeight > row.clientHeight + 1) {
          clipped.push({
            row: row.textContent?.slice(0, 40) ?? '',
            description: '',
            clientWidth: row.clientWidth,
            scrollWidth: row.scrollWidth,
            clientHeight: row.clientHeight,
            scrollHeight: row.scrollHeight,
            clamp: getComputedStyle(row).webkitLineClamp,
            textOverflow: getComputedStyle(row).textOverflow,
          });
        }
      }
      return { clipped, rowsBelowMinimum };
    });

    // Every heading keeps its full height and a gap under the card above it.
    const about = page.getByRole('heading', { name: 'About', exact: true });
    await about.scrollIntoViewIfNeeded();
    const headingBox = await about.evaluate((element) => {
      const box = element.getBoundingClientRect();
      const previous = element.parentElement?.previousElementSibling?.getBoundingClientRect();
      const style = getComputedStyle(element);
      return {
        height: box.height,
        gapAbove: previous ? box.top - previous.bottom : Number.POSITIVE_INFINITY,
        fontSize: Number.parseFloat(style.fontSize) || 0,
      };
    });

    // 5.0.3 removed the way back to the previous scheduler. The string must not
    // reach the rendered page at any of these widths or engines, in a row, a
    // heading or a confirmation card.
    await expect(page.getByText('Return to the previous scheduler')).toHaveCount(0);
    const bodyText = await page.locator('body').innerText();
    expect(bodyText).not.toContain('Return to the previous scheduler');
    // 5.1.0 has one engine, so the chapter names it in the Engine row and
    // nothing else: the 5.0.3 "New scheduler" status row left with the switch.
    expect(bodyText).toContain('FSRS-7 · version 7.0.0');

    // The page ends after its last card, the safe-area inset and one gutter
    // step — and nothing else. 5.0.2 left 136px of blank page there: Settings
    // asked Screen for the floating dock's band (112px) although no dock floats
    // over this route, and the page added its own 24px tail.
    const where = `${testInfo.project.name} at ${width}px`;
    const end = await measurePageEnd(page);
    expectTail(end, `${where} on /settings`);
    if (end) {
      expect(
        end.cardBottomInView,
        `${where}: the last card must not sit under the tab bar or past the viewport`
      ).toBeLessThanOrEqual(end.viewportBottom - end.safeArea + 2);
    }
    expect(findings.clipped, `${where}: ${JSON.stringify(findings.clipped, null, 2)}`).toEqual([]);
    expect(findings.rowsBelowMinimum, `${where}: a settings row lost its 56px minimum`).toEqual([]);
    expect(headingBox.gapAbove, `${where}: the card above covers the About heading`).toBeGreaterThanOrEqual(0);
    expect(headingBox.height, `${where}: the About heading lost its height`).toBeGreaterThanOrEqual(
      headingBox.fontSize
    );
  });
}

/**
 * The other routes that draw no dock. They share the shell's one tail rule, so
 * none of them may end with more space than Settings: a page that adds a pad of
 * its own shows up here as a bigger gap.
 */
const NO_DOCK_ROUTES: { path: string; ready: string }[] = [
  { path: '/settings/offline', ready: 'How it works' },
  { path: '/settings/tts', ready: 'Sound check' },
  { path: '/level/A1', ready: 'bundled pack' },
];

for (const width of WIDTHS) {
  test(`every page without the dock ends on its inset plus one gap at ${width}px`, async ({
    page,
  }, testInfo) => {
    await page.setViewportSize({ width, height: 852 });
    const where = `${testInfo.project.name} at ${width}px`;
    for (const route of NO_DOCK_ROUTES) {
      await page.goto(route.path);
      await expect(
        page.getByText(route.ready, { exact: false }).first(),
        `${where}: ${route.path} did not draw its content`
      ).toBeVisible({ timeout: 30_000 });
      const end = await measurePageEnd(page);
      expectTail(end, `${where} on ${route.path}`);
    }
  });
}
