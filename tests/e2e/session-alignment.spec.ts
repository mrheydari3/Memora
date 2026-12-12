import { expect, test, type Page } from '@playwright/test';
import type { ActiveSession, Step } from '../../services/engines/types';
import { introSession, rateSession, seedSession } from './session-fixtures';
import { openV4 } from './v4';

/**
 * The session's two layout promises (5.0.7).
 *
 * Hadi's iPhone screenshot marked two places on the review screen. Above the
 * meter, the kind, the Resumed marker and the counter were three boxes of three
 * heights, so nothing in that row lined up. Under the card, a revealed rating
 * card kept an empty note slot in the dock, which read as a hole between the
 * card and the rating bar.
 *
 * The row is now three caption lines on one centre line, and the empty slot
 * collapses, so the card reaches the rating bar with the block gap while the
 * bar keeps its place. Both are measured here rather than eyeballed: the
 * baseline is the glyph box of each text, and the gap is taken from the card's
 * own edge to the rating tile's edge.
 */

const BLOCK_GAP = 12;

/** A resumed review: two cards in, so the Resumed marker is on the row. */
function resumedReview(wordId = 'en-a1-0355'): ActiveSession {
  const base = rateSession(wordId);
  const steps: Step[] = [
    { kind: 'rate', wordId: 'en-a1-0360' },
    { kind: 'rate', wordId },
  ];
  return { ...base, steps, index: 1, done: 1, total: 34 };
}

/** The three items, measured by their text: box, glyphs and type. */
async function headline(page: Page) {
  return page.evaluate(() => {
    const read = (selector: string) => {
      const host = document.querySelector<HTMLElement>(selector);
      if (!host) throw new Error(`${selector} is not mounted`);
      // The marker is a wash around its text; the text is what is compared.
      const element = host.childElementCount ? (host.firstElementChild as HTMLElement) : host;
      const box = element.getBoundingClientRect();
      const node = [...element.childNodes].find((child) => child.nodeType === Node.TEXT_NODE);
      const range = document.createRange();
      if (node) range.selectNodeContents(node);
      else range.selectNodeContents(element);
      const glyph = range.getBoundingClientRect();
      const style = getComputedStyle(element);
      return {
        top: box.top,
        height: box.height,
        glyphTop: glyph.top,
        glyphBottom: glyph.bottom,
        fontSize: style.fontSize,
        lineHeight: style.lineHeight,
        text: (element.textContent ?? '').trim(),
        truncated: element.scrollWidth > element.clientWidth + 1,
      };
    };
    const row = document.querySelector<HTMLElement>('[data-testid="session-headline"]');
    return {
      kind: read('[data-testid="session-kind"]'),
      scope: read('[data-testid="session-scope"]'),
      marker: read('[data-testid="session-resumed"]'),
      count: read('[data-testid="session-count"]'),
      rowHeight: row?.getBoundingClientRect().height ?? 0,
      overflow:
        Math.max(document.documentElement.scrollWidth, document.body.scrollWidth) - window.innerWidth,
    };
  });
}

for (const width of [320, 393]) {
  test(`the header row is one line, one baseline, one height at ${width} px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 852 });
    await seedSession(page, resumedReview());
    await openV4(page, '/session');
    await expect(page.getByTestId('vocab-card')).toBeVisible();
    // Fonts settle after the body paints; the boxes are read once they have.
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(300);

    const measured = await headline(page);

    // All three are on the row, with the words they have always had.
    expect(measured.kind.text).toBe('Scheduled review');
    expect(measured.marker.text).toBe('Resumed');
    expect(measured.count.text).toBe('1 of 34');

    // One baseline and one height: the glyph boxes and the element boxes agree
    // to within a pixel, and so does the type that produced them.
    for (const item of [measured.marker, measured.count]) {
      expect(Math.abs(item.glyphTop - measured.kind.glyphTop)).toBeLessThanOrEqual(1);
      expect(Math.abs(item.glyphBottom - measured.kind.glyphBottom)).toBeLessThanOrEqual(1);
      expect(Math.abs(item.top - measured.kind.top)).toBeLessThanOrEqual(1);
      expect(Math.abs(item.height - measured.kind.height)).toBeLessThanOrEqual(1);
      expect(item.fontSize).toBe(measured.kind.fontSize);
      expect(item.lineHeight).toBe(measured.kind.lineHeight);
    }

    // One line, never two: the row is no taller than a caption's line box.
    const lineHeight = Number.parseFloat(measured.kind.lineHeight);
    expect(measured.rowHeight).toBeLessThanOrEqual(lineHeight + 2);
    expect(measured.overflow).toBeLessThanOrEqual(1);

    // The counter keeps its width, and the scope is the run of words that gives
    // way: whole at 393, ellipsised at 320, never cut off the row.
    expect(measured.count.truncated).toBe(false);
    expect(measured.scope.truncated).toBe(width === 320);
  });
}

/** The card's edges, the rating bar's edges, the dock's frame and the scroll box. */
async function frame(page: Page) {
  return page.evaluate(() => {
    const box = (selector: string) => {
      const element = document.querySelector(selector);
      if (!element) throw new Error(`${selector} is not mounted`);
      return element.getBoundingClientRect();
    };
    const card = box('[data-testid="vocab-card"]');
    const tile = box('[data-testid="rating-buttons-3"]');
    const dock = box('[data-testid="session-footer"]');
    const note = document.querySelector<HTMLElement>('[data-testid="session-note"]');
    const scroll = document.querySelector<HTMLElement>('[data-testid="vocab-card-scroll"]');
    return {
      cardTop: card.top,
      cardBottom: card.bottom,
      tileTop: tile.top,
      tileBottom: tile.bottom,
      dockTop: dock.top,
      viewportHeight: window.innerHeight,
      noteHeight: note ? note.getBoundingClientRect().height : 0,
      scroll: scroll
        ? { height: scroll.clientHeight, content: scroll.scrollHeight }
        : { height: 0, content: 0 },
    };
  });
}

async function revealReview(page: Page, wordId: string, height = 852) {
  await page.setViewportSize({ width: 393, height });
  await seedSession(page, resumedReview(wordId));
  await openV4(page, '/session');
  await expect(page.getByTestId('vocab-card')).toBeVisible();
  await page.getByRole('button', { name: 'Show answer' }).click();
  await expect(page.getByTestId('rating-buttons-3')).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(300);
}

test('a revealed review card reaches the rating bar with the block gap', async ({ page }) => {
  // "bye" carries one example: the shortest revealed card the review can show.
  await revealReview(page, 'en-a1-0002');

  const measured = await frame(page);
  const gap = measured.tileTop - measured.cardBottom;
  expect(gap).toBeGreaterThanOrEqual(BLOCK_GAP - 2);
  expect(gap).toBeLessThanOrEqual(BLOCK_GAP + 2);

  // The slot the dock used to keep for an empty note is gone, and the bar keeps
  // its place at the bottom of the screen, above the safe area.
  expect(measured.noteHeight).toBe(0);
  expect(measured.tileBottom).toBeLessThanOrEqual(measured.viewportHeight);
  expect(measured.viewportHeight - measured.tileBottom).toBeGreaterThanOrEqual(8);

  // A short card fits: its content is not taller than the card.
  expect(measured.scroll.content).toBeLessThanOrEqual(measured.scroll.height + 1);
});

test('a long revealed card keeps the gap on a short screen and still scrolls', async ({ page }) => {
  // "hello" carries two examples, and a 640 px screen cannot show them all.
  await revealReview(page, 'en-a1-0355', 640);

  const measured = await frame(page);
  const gap = measured.tileTop - measured.cardBottom;
  expect(gap).toBeGreaterThanOrEqual(BLOCK_GAP - 2);
  expect(gap).toBeLessThanOrEqual(BLOCK_GAP + 2);

  // The card is its own scroll region: the last line is reachable, and nothing
  // spills past the card's edge.
  expect(measured.scroll.content).toBeGreaterThan(measured.scroll.height);
  expect(measured.cardBottom).toBeLessThanOrEqual(measured.tileTop);
  expect(measured.noteHeight).toBe(0);
});

test('a level session keeps its card one block gap above the dock', async ({ page }) => {
  await page.setViewportSize({ width: 393, height: 852 });
  await seedSession(page, introSession('en-a1-0355'));
  await openV4(page, '/session');
  await expect(page.getByTestId('vocab-card')).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(300);

  const before = await page.evaluate(() => {
    const card = document.querySelector('[data-testid="vocab-card"]');
    const dock = document.querySelector('[data-testid="session-footer"]');
    const scroll = document.querySelector<HTMLElement>('[data-testid="vocab-card-scroll"]');
    if (!card || !dock) throw new Error('the session is not mounted');
    return {
      cardBottom: card.getBoundingClientRect().bottom,
      dockTop: dock.getBoundingClientRect().top,
      content: scroll?.scrollHeight ?? 0,
      height: scroll?.clientHeight ?? 0,
    };
  });

  // The introduction has guidance to show, so its dock keeps the full frame and
  // the card stops a block gap above it.
  const gap = before.dockTop - before.cardBottom;
  expect(gap).toBeGreaterThanOrEqual(BLOCK_GAP - 2);
  expect(gap).toBeLessThanOrEqual(BLOCK_GAP + 2);
  expect(before.content).toBeLessThanOrEqual(before.height + 1);

  // The reveal adds the meaning and the examples; the card must still be whole
  // inside its frame, with nothing spilling sideways.
  await page.getByRole('button', { name: 'Show meaning' }).click();
  await page.waitForTimeout(300);
  const after = await page.evaluate(() => {
    const card = document.querySelector('[data-testid="vocab-card"]');
    const dock = document.querySelector('[data-testid="session-footer"]');
    if (!card || !dock) throw new Error('the session is not mounted');
    return {
      cardBottom: card.getBoundingClientRect().bottom,
      dockTop: dock.getBoundingClientRect().top,
      overflow:
        Math.max(document.documentElement.scrollWidth, document.body.scrollWidth) - window.innerWidth,
    };
  });
  expect(after.cardBottom).toBeLessThanOrEqual(after.dockTop + 0.5);
  expect(after.overflow).toBeLessThanOrEqual(1);
});
