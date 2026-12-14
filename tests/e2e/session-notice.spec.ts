import { expect, test, type Page } from '@playwright/test';
import type { ActiveSession } from '../../services/engines/types';
import { seedSession } from './session-fixtures';
import { openV4 } from './v4';
import { STORE_KEY_PREFIX } from '../../services/storage/storeKeys';

/**
 * The storage row never covers a practice answer (5.0.9).
 *
 * A live session's body is a fixed stage over a dock, so the shell's floating
 * storage row had nowhere to stand: on a phone it covered the bottom of the
 * fourth answer of a four-option card. The dock already reserves one line for a
 * verdict, so the row is drawn there now — one line, truncated, inside space the
 * dock always holds.
 *
 * The condition is the real one: the library cannot be written, so answering a
 * card raises the "Storage is full" row. It is measured at 393 × 852, at 320 px
 * and at 200 % text.
 */

const OPTIONS = [
  { id: 'en-a1-0001', text: 'یک', correct: false },
  { id: 'en-a1-0002', text: 'درباره', correct: false },
  { id: 'en-a1-0003', text: 'سلام', correct: true },
  { id: 'en-a1-0004', text: 'بالای', correct: false },
];

function twoChoiceSession(): ActiveSession {
  const now = new Date().toISOString();
  const step = (wordId: string, prompt: string) => ({
    kind: 'choice' as const,
    wordId,
    direction: 'en-fa' as const,
    prompt,
    options: OPTIONS,
  });
  return {
    id: 'notice-509',
    kind: 'practice',
    mode: 'quick',
    label: 'Quick Recall',
    steps: [step('en-a1-0360', 'hello'), step('en-a1-0002', 'about')],
    index: 0,
    answers: [],
    total: 2,
    startedAt: now,
    activeMs: 0,
    activeSince: now,
    activeIntervals: [],
    revealed: false,
    feedback: null,
    done: 0,
    finished: false,
    undo: [],
    newlyIntroduced: 0,
  };
}

/** The seed lands first; this patch makes every write after boot fail. */
async function seedUnwritableRun(page: Page) {
  await seedSession(page, twoChoiceSession());
  await page.addInitScript((key) => {
    const original = Storage.prototype.setItem;
    Storage.prototype.setItem = function setItem(this: Storage, name: string, value: string) {
      // 5.1.0 writes the library in chunks under one prefix, so the failure is
      // every key that carries the store, not the single legacy root.
      if (String(name).startsWith(key)) {
        throw new DOMException('The quota has been exceeded.', 'QuotaExceededError');
      }
      return original.call(this, name, value);
    };
  }, `${STORE_KEY_PREFIX}:`);
}

type Box = { top: number; bottom: number; left: number; right: number; height: number };

async function layout(page: Page) {
  return page.evaluate(() => {
    const box = (element: Element) => {
      const rect = element.getBoundingClientRect();
      return {
        top: Math.round(rect.top * 10) / 10,
        bottom: Math.round(rect.bottom * 10) / 10,
        left: Math.round(rect.left * 10) / 10,
        right: Math.round(rect.right * 10) / 10,
        height: Math.round(rect.height * 10) / 10,
      };
    };
    const row = document.querySelector('[data-testid="storage-save-notice"]');
    const dock = document.querySelector('[data-testid="session-footer"]');
    const group = document.querySelector('[role="radiogroup"]');
    if (!row || !dock || !group) throw new Error('row, dock or answer list is not mounted');
    return {
      row: box(row),
      dock: box(dock),
      group: box(group),
      answers: [...group.querySelectorAll('[role="radio"]')].map(box),
      viewport: { width: window.innerWidth, height: window.innerHeight },
    };
  });
}

const CASES = [
  { name: '393 × 852', width: 393, height: 852, text: '100%' },
  { name: '320 × 568', width: 320, height: 568, text: '100%' },
  { name: '393 × 852 at 200 % text', width: 393, height: 852, text: '200%' },
];

for (const shape of CASES) {
  test(`the storage row and the last answer do not overlap at ${shape.name}`, async ({ page }) => {
    await page.setViewportSize({ width: shape.width, height: shape.height });
    await seedUnwritableRun(page);
    await openV4(page, '/session');
    await expect(page.getByRole('radio').first()).toBeVisible();

    if (shape.text !== '100%') {
      await page.evaluate((size) => {
        document.documentElement.style.fontSize = size;
      }, shape.text);
      await page.waitForTimeout(400);
    }

    // Answer the first card: the write that cannot land raises the row.
    await page.getByRole('radio', { name: /3\. سلام/ }).click();
    await page.getByRole('button', { name: /^Continue/ }).click();
    await expect(page.getByTestId('storage-save-notice')).toBeVisible({ timeout: 15_000 });
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(300);

    const measured = await layout(page);

    // The row is part of the dock, not a layer over the page.
    expect(measured.row.top).toBeGreaterThanOrEqual(measured.dock.top - 1);
    expect(measured.row.bottom).toBeLessThanOrEqual(measured.dock.bottom + 1);

    // All four answers are whole, inside the list, and clear of the row.
    expect(measured.answers).toHaveLength(4);
    for (const answer of measured.answers) {
      expect(answer.height).toBeGreaterThanOrEqual(44);
      expect(answer.top).toBeGreaterThanOrEqual(measured.group.top - 1);
      expect(answer.bottom).toBeLessThanOrEqual(measured.group.bottom + 1);
      expect(answer.bottom).toBeLessThanOrEqual(measured.row.top + 1);
      expect(answer.top).toBeGreaterThanOrEqual(0);
      expect(answer.bottom).toBeLessThanOrEqual(measured.viewport.height);
    }

    // Nothing spills past the phone's edge.
    for (const answer of measured.answers) {
      expect(answer.left).toBeGreaterThanOrEqual(-1);
      expect(answer.right).toBeLessThanOrEqual(measured.viewport.width + 1);
    }
  });
}
