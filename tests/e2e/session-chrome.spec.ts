import { expect, test, type Page } from '@playwright/test';

import { choiceSession, introSession, seedSession, settle, type Box } from './session-fixtures';
import { openV4 } from './v4';

/**
 * The choice card's chrome, as marked up on the live build.
 *
 * Four things left the session and one moved: the instruction line above the
 * prompt, the caption under the action, the dock's raised fill, and the verdict
 * copy centred under the meaning. The verdict now writes itself into the leading
 * status slot — the badge that holds the ✓/✕ — and must not be repeated
 * anywhere else in the row.
 *
 * Every assertion below is taken from rendered geometry, not from source: the
 * point of the markup was that nothing on screen moves when the answer lands,
 * so the specs measure the same boxes before and after and allow one CSS pixel.
 */

const OPTIONS = [
  { id: 'en-a1-0001', text: 'سلام', correct: true },
  { id: 'en-a1-0002', text: 'خداحافظ', correct: false },
  { id: 'en-a1-0004', text: 'خداحافظ (رسمی)', correct: false },
  { id: 'en-a1-0006', text: 'عصر به‌خیر', correct: false },
];

/** The widest option, so a layout that only fits short answers is caught. */
const WIDEST_ANSWER = OPTIONS[2].text;

type Reading = {
  footer: Box;
  note: Box;
  prompt: Box;
  list: Box;
  tiles: Box[];
  badges: Box[];
  meanings: Box[];
  rows: { meaning: Box | null; verdict: Box | null }[];
  statusLines: Box[];
  verdicts: { text: string; align: string; box: Box; glyph: Box }[];
  continueButton: Box | null;
  progress: Box;
  tileHeights: number[];
  overflow: number;
  dock: {
    background: string;
    backgroundImage: string;
    boxShadow: string;
    filter: string;
    backdropFilter: string;
  };
};

async function read(page: Page): Promise<Reading> {
  return page.evaluate(() => {
    const rect = (element: Element | null) => {
      if (!element) throw new Error('the session is not mounted');
      const box = element.getBoundingClientRect();
      return {
        top: box.top,
        bottom: box.bottom,
        left: box.left,
        right: box.right,
        width: box.width,
        height: box.height,
      };
    };
    const one = (selector: string) => document.querySelector<HTMLElement>(selector);
    const all = (selector: string) => [...document.querySelectorAll<HTMLElement>(selector)];
    const button = [...document.querySelectorAll<HTMLElement>('button')].find(
      (candidate) => (candidate.getAttribute('aria-label') ?? candidate.textContent ?? '').trim() === 'Continue'
    );
    const dock = one('[data-testid="session-footer"]');
    if (!dock) throw new Error('the dock is not mounted');
    const style = getComputedStyle(dock);
    const tiles = all('[role="radio"]');
    return {
      footer: rect(dock),
      note: rect(one('[data-testid="session-note"]')),
      prompt: rect(one('[data-testid="choice-prompt"]')),
      list: rect(one('[data-testid="choice-options"]')),
      tiles: tiles.map((tile) => rect(tile)),
      badges: all('[data-testid="choice-number"]').map((badge) => rect(badge)),
      meanings: all('[role="radio"] [lang]').map((meaning) => rect(meaning)),
      // Per row: the answer line and any verdict, so the two are only ever
      // compared inside the row that owns them.
      rows: tiles.map((tile) => {
        const meaning = tile.querySelector<HTMLElement>('[lang]');
        const verdict = tile.querySelector<HTMLElement>('[data-testid="choice-verdict"]');
        const glyph = (element: HTMLElement | null) => {
          if (!element) return null;
          const node = element.firstChild;
          if (!node) return rect(element);
          const range = document.createRange();
          range.selectNodeContents(node);
          const box = range.getBoundingClientRect();
          return { top: box.top, bottom: box.bottom, left: box.left, right: box.right, width: box.width, height: box.height };
        };
        return { meaning: glyph(meaning), verdict: glyph(verdict) };
      }),
      statusLines: all('[data-testid="choice-status-line"]').map((line) => rect(line)),
      // The block, and the glyph run itself: the block is a full-width text
      // line, so only the painted words can prove where the verdict reads.
      verdicts: all('[data-testid="choice-verdict"]').map((verdict) => {
        const node = verdict.firstChild;
        let glyph = rect(verdict);
        if (node) {
          const range = document.createRange();
          range.selectNodeContents(node);
          const box = range.getBoundingClientRect();
          glyph = { top: box.top, bottom: box.bottom, left: box.left, right: box.right, width: box.width, height: box.height };
        }
        return {
          text: verdict.textContent ?? '',
          align: getComputedStyle(verdict).textAlign,
          box: rect(verdict),
          glyph,
        };
      }),
      continueButton: button ? rect(button) : null,
      progress: rect(one('[data-testid="session-progress"]')),
      tileHeights: tiles.map((tile) => Math.round(tile.getBoundingClientRect().height)),
      overflow:
        Math.max(document.documentElement.scrollWidth, document.body.scrollWidth) - window.innerWidth,
      dock: {
        background: style.backgroundColor,
        backgroundImage: style.backgroundImage,
        boxShadow: style.boxShadow,
        filter: style.filter,
        backdropFilter: (style as unknown as { backdropFilter?: string }).backdropFilter ?? 'none',
      },
    };
  });
}

function drift(before: Box, after: Box): number {
  return Math.max(
    Math.abs(after.top - before.top),
    Math.abs(after.left - before.left),
    Math.abs(after.width - before.width),
    Math.abs(after.height - before.height)
  );
}

async function startChoice(page: Page, viewport: { width: number; height: number }): Promise<void> {
  await page.setViewportSize(viewport);
  await seedSession(page, choiceSession('en-a1-0001', OPTIONS, 'hi'));
  await openV4(page, '/session');
  await expect(page.getByTestId('choice-options')).toBeVisible();
  await settle(page);
}

for (const viewport of [
  { width: 390, height: 844 },
  { width: 320, height: 700 },
]) {
  const label = `${viewport.width}×${viewport.height}`;

  test(`${label}: no instruction line is drawn above the word`, async ({ page }) => {
    await startChoice(page, viewport);

    const prompt = page.getByTestId('choice-prompt');
    await expect(prompt).toBeVisible();
    // The prompt carries the headword alone: no eyebrow, no label, no caption.
    expect((await prompt.innerText()).trim()).toBe('hi');
    await expect(page.getByText(/choose the persian meaning/i)).toHaveCount(0);
    await expect(page.getByText(/choose the english word/i)).toHaveCount(0);
    await expect(page.getByText(/listen, then choose/i)).toHaveCount(0);
  });

  test(`${label}: the verdict sits in the leading status slot, once`, async ({ page }) => {
    await startChoice(page, viewport);

    // Nothing is written before the answer is judged.
    await expect(page.getByTestId('choice-verdict')).toHaveCount(0);
    await expect(page.getByText('Correct', { exact: true })).toHaveCount(0);
    await expect(page.getByText('Not quite', { exact: true })).toHaveCount(0);

    await page.getByRole('radio').first().click();
    await expect(page.getByRole('radio', { name: /— Correct$/ })).toHaveCount(1);
    await settle(page);

    const marked = page.getByRole('radio', { name: /— Correct$/ });
    const verdict = marked.getByTestId('choice-verdict');
    await expect(verdict).toHaveCount(1);
    await expect(verdict).toHaveText('Correct');

    const reading = await read(page);
    expect(reading.verdicts, 'one verdict in the row').toHaveLength(1);
    const [badge] = reading.badges;
    const [judged] = reading.verdicts;
    const placed = judged.glyph;
    const tile = reading.tiles[0];
    expect(judged.align, 'the verdict reads from the left').toBe('left');
    // It starts at the badge's trailing edge, in the leading status column...
    expect(Math.abs(placed.left - badge.right), 'verdict starts at the status badge').toBeLessThanOrEqual(4);
    // ...not centred under the meaning, which is the duplicate that went.
    expect(
      tile.left + tile.width / 2 - (placed.left + placed.width / 2),
      'verdict sits well left of the row centre'
    ).toBeGreaterThan(40);
    // And it never lands on the Persian answer in its own row.
    const judgedRow = reading.rows.find((row) => row.verdict);
    expect(judgedRow?.meaning, 'the judged row still draws its answer').not.toBeNull();
    expect(judgedRow!.verdict!.top, 'the verdict starts below its answer line').toBeGreaterThanOrEqual(
      judgedRow!.meaning!.bottom - 2
    );
    // The only copy of the word on the card, and it is the tile's own.
    await expect(page.getByText('Correct', { exact: true })).toHaveCount(1);
  });

  test(`${label}: answering moves nothing, and the dock paints no surface`, async ({ page }) => {
    await startChoice(page, viewport);
    const before = await read(page);

    // The reserve exists from the first frame: the status line, the note, the
    // action and the promise are all laid out before there is anything to say.
    expect(before.statusLines, 'a status line per option is reserved').toHaveLength(4);
    expect(before.verdicts).toHaveLength(0);
    expect(before.continueButton).not.toBeNull();

    await page.getByRole('radio').nth(2).click();
    await settle(page);
    const after = await read(page);

    // A wrong pick marks its own row and the correct one: two verdicts, each in
    // its own leading slot, and neither under the answer text.
    expect(after.verdicts.map((verdict) => verdict.text).sort(), 'both judged rows are labelled').toEqual(
      ['Correct', 'Not quite']
    );
    expect(drift(before.footer, after.footer), 'dock').toBeLessThanOrEqual(1);
    expect(drift(before.note, after.note), 'note line').toBeLessThanOrEqual(1);
    expect(drift(before.prompt, after.prompt), 'question card').toBeLessThanOrEqual(1);
    expect(drift(before.list, after.list), 'answer grid').toBeLessThanOrEqual(1);
    expect(drift(before.progress, after.progress), 'progress').toBeLessThanOrEqual(1);
    expect(drift(before.continueButton!, after.continueButton!), 'Continue').toBeLessThanOrEqual(1);
    before.tiles.forEach((tile, index) => {
      expect(drift(tile, after.tiles[index]), `tile ${index + 1}`).toBeLessThanOrEqual(1);
    });
    before.badges.forEach((badge, index) => {
      expect(drift(badge, after.badges[index]), `badge ${index + 1}`).toBeLessThanOrEqual(1);
    });
    before.statusLines.forEach((line, index) => {
      expect(drift(line, after.statusLines[index]), `status line ${index + 1}`).toBeLessThanOrEqual(1);
    });
    expect(after.tileHeights, 'tile heights are unchanged').toEqual(before.tileHeights);
    expect(after.overflow, 'no horizontal overflow').toBeLessThanOrEqual(1);

    // The widest answer is still fully reachable above the dock.
    const widest = page.getByRole('radio').nth(2);
    await widest.scrollIntoViewIfNeeded();
    await expect(widest).toBeInViewport();
    await expect(widest).toContainText(WIDEST_ANSWER);

    // The feedback block is bare page: no fill, no blur, no shadow.
    for (const state of [before.dock, after.dock]) {
      expect(state.background, 'the dock has no fill').toMatch(/^(transparent|rgba\(0, 0, 0, 0\))$/);
      expect(state.backgroundImage, 'the dock has no gradient').toBe('none');
      expect(state.boxShadow, 'the dock has no shadow').toBe('none');
      expect(state.filter, 'the dock has no filter').toBe('none');
      expect(state.backdropFilter, 'the dock has no backdrop blur').toBe('none');
    }
  });
}

test('the lesson caption no longer renders, and its line stays reserved', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await seedSession(page, introSession('en-a1-0003'));
  await openV4(page, '/session');
  await expect(page.getByTestId('vocab-card')).toBeVisible();
  await settle(page);

  await expect(page.getByText(/A lesson introduces a word/)).toHaveCount(0);
  await expect(page.getByText(/Display alone never counts/)).toHaveCount(0);
  await expect(page.getByTestId('session-promise')).toHaveCount(1);
  await expect(page.getByTestId('session-promise')).toHaveText('');

  const measured = await page.evaluate(() => {
    const dock = document.querySelector<HTMLElement>('[data-testid="session-footer"]');
    const promise = document.querySelector<HTMLElement>('[data-testid="session-promise"]');
    if (!dock || !promise) throw new Error('the dock is not mounted');
    return {
      dockHeight: dock.getBoundingClientRect().height,
      promiseHeight: promise.getBoundingClientRect().height,
      background: getComputedStyle(dock).backgroundColor,
    };
  });

  // The caption's box is still there, empty: deleting the copy must not resize
  // the block, so the action keeps its position.
  expect(measured.dockHeight).toBeGreaterThanOrEqual(140);
  expect(measured.promiseHeight).toBeGreaterThanOrEqual(18);
  expect(measured.background).toMatch(/^(transparent|rgba\(0, 0, 0, 0\))$/);

  // A practice run keeps its own promise: only the lesson caption was struck.
  await seedSession(page, choiceSession('en-a1-0001', OPTIONS, 'hi'));
  await openV4(page, '/session');
  await expect(page.getByTestId('session-promise')).toHaveText(
    'Practice never changes your review schedule.'
  );
});
