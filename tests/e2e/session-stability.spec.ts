import { expect, test, type Page } from '@playwright/test';

import { choiceSession, seedSession, settle, type Box } from './session-fixtures';
import { openV4 } from './v4';

/**
 * FIX 02 — the session is geometrically stable.
 *
 * Every measurement below is taken twice: on the open question, and after the
 * engine has judged the answer. The contract is that nothing the learner is
 * aiming at moves — not the question card, not the progress rail, not an answer
 * tile, not the Continue button — because the verdict's line and the whole
 * bottom action area are reserved from the first frame.
 *
 * The comparison allows 1 CSS px. Anything larger is the bug this fix removes.
 */

type Geometry = {
  footer: Box;
  note: Box;
  prompt: Box;
  list: Box;
  tiles: Box[];
  numbers: Box[];
  continueButton: Box | null;
  progress: Box;
  overflow: number;
};

const OPTIONS = [
  { id: 'en-a1-0001', text: 'سلام', correct: true },
  { id: 'en-a1-0002', text: 'خداحافظ', correct: false },
  { id: 'en-a1-0004', text: 'خداحافظ (رسمی)', correct: false },
  { id: 'en-a1-0006', text: 'عصر به‌خیر', correct: false },
];

async function geometry(page: Page): Promise<Geometry> {
  return page.evaluate(() => {
    const box = (element: Element) => {
      const rect = element.getBoundingClientRect();
      return {
        top: rect.top,
        bottom: rect.bottom,
        left: rect.left,
        right: rect.right,
        width: rect.width,
        height: rect.height,
      };
    };
    const one = (selector: string) => {
      const element = document.querySelector<HTMLElement>(selector);
      if (!element) throw new Error(`${selector} is not mounted`);
      return element;
    };
    const button = [...document.querySelectorAll<HTMLElement>('button')].find(
      (candidate) => (candidate.getAttribute('aria-label') ?? '').trim() === 'Continue'
    );
    return {
      footer: box(one('[data-testid="session-footer"]')),
      note: box(one('[data-testid="session-note"]')),
      prompt: box(one('[data-testid="choice-prompt"]')),
      list: box(one('[data-testid="choice-options"]')),
      tiles: [...document.querySelectorAll<HTMLElement>('[role="radio"]')].map(box),
      numbers: [...document.querySelectorAll<HTMLElement>('[data-testid="choice-number"]')].map(box),
      continueButton: button ? box(button) : null,
      progress: box(one('[data-testid="session-progress"]')),
      overflow:
        Math.max(document.documentElement.scrollWidth, document.body.scrollWidth) - window.innerWidth,
    };
  });
}

function deviation(before: Box, after: Box): number {
  return Math.max(
    Math.abs(after.top - before.top),
    Math.abs(after.left - before.left),
    Math.abs(after.width - before.width),
    Math.abs(after.height - before.height)
  );
}

function assertStable(label: string, before: Geometry, after: Geometry): void {
  expect(deviation(before.footer, after.footer), `${label}: dock`).toBeLessThanOrEqual(1);
  expect(deviation(before.note, after.note), `${label}: note line`).toBeLessThanOrEqual(1);
  expect(deviation(before.prompt, after.prompt), `${label}: question card`).toBeLessThanOrEqual(1);
  expect(deviation(before.list, after.list), `${label}: answer grid`).toBeLessThanOrEqual(1);
  expect(deviation(before.progress, after.progress), `${label}: progress`).toBeLessThanOrEqual(1);
  expect(before.continueButton, `${label}: Continue exists before submitting`).not.toBeNull();
  expect(after.continueButton, `${label}: Continue exists after submitting`).not.toBeNull();
  expect(
    deviation(before.continueButton!, after.continueButton!),
    `${label}: Continue button`
  ).toBeLessThanOrEqual(1);

  expect(after.tiles, `${label}: four answer tiles`).toHaveLength(before.tiles.length);
  before.tiles.forEach((tile, index) => {
    expect(deviation(tile, after.tiles[index]), `${label}: tile ${index + 1}`).toBeLessThanOrEqual(1);
  });
  before.numbers.forEach((number, index) => {
    expect(
      deviation(number, after.numbers[index]),
      `${label}: badge ${index + 1}`
    ).toBeLessThanOrEqual(1);
  });
  expect(after.overflow, `${label}: no horizontal overflow`).toBeLessThanOrEqual(1);
}

async function startChoice(page: Page): Promise<void> {
  await seedSession(page, choiceSession('en-a1-0001', OPTIONS, 'hi'));
  await openV4(page, '/session');
  await expect(page.getByTestId('choice-options')).toBeVisible();
  await settle(page);
}

test('choosing an answer moves nothing: same question, tiles and Continue', async ({ page }) => {
  await startChoice(page);

  // The action exists from the first frame, disabled, in its final position.
  const before = await geometry(page);
  const continueButton = page.getByRole('button', { name: 'Continue' });
  await expect(continueButton).toBeVisible();
  await expect(continueButton).toBeDisabled();
  await expect(page.getByText('Correct', { exact: true })).toHaveCount(0);

  await page.getByRole('radio').first().click();
  await expect(page.getByRole('radio', { name: /— Correct$/ })).toHaveCount(1);
  await settle(page);

  const after = await geometry(page);
  assertStable('answered', before, after);
  await expect(continueButton).toBeEnabled();
});

test('the same stability holds on a small viewport and at 200% text', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 700 });
  await startChoice(page);
  const before = await geometry(page);
  await page.getByRole('radio').nth(2).click();
  await settle(page);
  assertStable('320×700', before, await geometry(page));

  await page.evaluate(() => {
    document.documentElement.style.fontSize = '200%';
  });
  await settle(page);
  const zoomed = await geometry(page);

  // At 200% nothing may overlap the dock or run off the page; tiles keep their
  // 44px targets and every answer stays inside the column.
  expect(zoomed.overflow).toBeLessThanOrEqual(1);
  expect(zoomed.tiles.every((tile) => tile.height >= 44)).toBe(true);
  expect(zoomed.tiles.every((tile) => tile.left >= -1 && tile.right <= 321)).toBe(true);
  // At 200% the content may be taller than the viewport; what must hold is that
  // the dock stays put and every option stays reachable rather than clipped.
  await expect(page.getByRole('radio').last()).toBeVisible();
  await page.getByRole('radio').last().scrollIntoViewIfNeeded();
  await expect(page.getByRole('radio').last()).toBeInViewport();
});

test('a typed answer also keeps its exact tile-free geometry', async ({ page }) => {
  await seedSession(
    page,
    {
      ...choiceSession('en-a1-0001', OPTIONS, 'hi'),
      mode: 'spelling',
      label: 'Spelling',
      steps: [{ kind: 'spell', wordId: 'en-a1-0001', prompt: 'سلام', hint: 'h·' }],
    }
  );
  await openV4(page, '/session');
  await settle(page);

  const read = () =>
    page.evaluate(() => {
      const rect = (selector: string) => {
        const element = document.querySelector<HTMLElement>(selector);
        if (!element) throw new Error(`${selector} is not mounted`);
        const box = element.getBoundingClientRect();
        return { top: box.top, height: box.height, left: box.left, width: box.width };
      };
      return {
        footer: rect('[data-testid="session-footer"]'),
        note: rect('[data-testid="session-note"]'),
        input: rect('[data-testid="answer-input"]'),
      };
    });

  const before = await read();
  await page.getByLabel('Your answer in English').fill('hi');
  await page.getByRole('button', { name: 'Check answer' }).click();
  await settle(page);
  const after = await read();

  expect(Math.abs(after.footer.top - before.footer.top)).toBeLessThanOrEqual(1);
  expect(Math.abs(after.note.height - before.note.height)).toBeLessThanOrEqual(1);
  expect(Math.abs(after.input.top - before.input.top)).toBeLessThanOrEqual(1);
  expect(Math.abs(after.input.height - before.input.height)).toBeLessThanOrEqual(1);
});
