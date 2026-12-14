import { expect, test } from '@playwright/test';

import { getWord } from '../../services/engines/curriculum';
import { choiceSession, introSession, rateSession, seedSession, settle } from './session-fixtures';
import { exitControl, exitSession } from './session-exit';
import { buildV4Root, openV4, readRoot, seedV4, waitForLaunch } from './v4';

/**
 * The four P0 defects of the 5.0 audit (A1–A4), one block each, against the
 * behaviour the audit asks for. Every one of them fails on 4.4.4.
 */

const WORD = 'en-a1-0360';
const OPTIONS = [
  { id: 'en-a1-0360', text: 'سلام', correct: true },
  { id: 'en-a1-0002', text: 'خداحافظ', correct: false },
  { id: 'en-a1-0004', text: 'خداحافظ (رسمی)', correct: false },
  { id: 'en-a1-0006', text: 'عصر به‌خیر', correct: false },
];

test.describe('A1 · the exit names its outcome', () => {
  test('a practice run says it ends and leaves no session and no result', async ({ page }) => {
    await seedSession(page, choiceSession(WORD, OPTIONS, 'سلام'));
    await openV4(page, '/session');
    const before = await readRoot<{ learning: { lastResult: unknown } }>(page);

    // The control is not "Close": the run ends, and the header says so.
    await expect(exitControl(page)).toHaveAccessibleName('End practice');
    await exitControl(page).click();

    // The sheet names the loss before the tap that causes it.
    await expect(page.getByText('End this practice?', { exact: true })).toBeVisible();
    await expect(
      page.getByText(
        'This run ends and its result is not saved. Your review schedule does not change.',
        { exact: true }
      )
    ).toBeVisible();

    // Keeping going returns to the same card, not to Today.
    await page.getByRole('button', { name: 'Keep going' }).click();
    await expect(page).toHaveURL(/\/session$/);
    await expect(page.getByTestId('session-footer')).toBeVisible();

    await exitControl(page).click();
    await page.getByRole('button', { name: 'Leave and lose this run' }).click();
    await expect(page).toHaveURL(/\/home$/);

    const after = await readRoot<{ learning: { lastResult: unknown; session: unknown } }>(page);
    expect(after.learning.session).toBeNull();
    expect(after.learning.lastResult).toEqual(before.learning.lastResult);
    await expect(page.getByRole('button', { name: 'Resume session' })).toHaveCount(0);
    await expect(page.getByText('Unfinished session', { exact: true })).toHaveCount(0);
  });

  test('a paused lesson names the kept work and Today offers it back', async ({ page }) => {
    await seedSession(page, introSession(WORD));
    await openV4(page, '/session');

    await expect(exitControl(page)).toHaveAccessibleName('Pause lesson');
    await exitControl(page).click();
    await expect(page.getByText('Pause this lesson?', { exact: true })).toBeVisible();
    await expect(
      page.getByText('Your answers are saved. Today will offer Resume.', { exact: true })
    ).toBeVisible();
    await page.getByRole('button', { name: 'Leave, resume later' }).click();
    await expect(page).toHaveURL(/\/home$/);

    const root = await readRoot<{ learning: { session: { kind: string } | null } }>(page);
    expect(root.learning.session?.kind).toBe('lesson');
    await expect(page.getByText('Unfinished session', { exact: true }).last()).toBeVisible();
    await expect(page.getByRole('button', { name: 'Resume session' })).toBeVisible();
  });

  test('a paused review names the saved answers and keeps the session', async ({ page }) => {
    await seedSession(page, rateSession(WORD));
    await openV4(page, '/session');

    await expect(exitControl(page)).toHaveAccessibleName('Pause review');
    await exitControl(page).click();
    await expect(page.getByText('Pause this review?', { exact: true })).toBeVisible();
    await expect(
      page.getByText(/answers? (is|are) saved\. Their next dates are already set\./)
    ).toBeVisible();
    await page.getByRole('button', { name: 'Leave, resume later' }).click();
    await expect(page).toHaveURL(/\/home$/);

    const root = await readRoot<{ learning: { session: { kind: string } | null } }>(page);
    expect(root.learning.session?.kind).toBe('review');
  });
});

test.describe('A2 · the keyboard does not cover the action', () => {
  test('the shell sizes from visualViewport while a field is focused', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    // A phone keyboard leaves the layout viewport at 844 and shrinks the visual
    // viewport to 500: the exact condition the dock used to ignore.
    await page.addInitScript(() => {
      const visual = window.visualViewport;
      if (!visual) return;
      Object.defineProperty(visual, 'height', { configurable: true, get: () => 500 });
      Object.defineProperty(visual, 'offsetTop', { configurable: true, get: () => 0 });
      Object.defineProperty(visual, 'offsetLeft', { configurable: true, get: () => 0 });
    });
    await seedSession(page, {
      ...choiceSession(WORD, OPTIONS, 'سلام'),
      mode: 'spelling',
      label: 'Spelling',
      steps: [{ kind: 'spell', wordId: WORD, prompt: 'سلام', hint: 'h·' }],
    });
    await openV4(page, '/session');

    const input = page.getByTestId('answer-input');
    await input.click();
    await expect(input).toBeFocused();
    await settle(page);

    const check = page.getByRole('button', { name: 'Check answer' });
    await expect(check).toBeVisible();

    const boxes = await page.evaluate(() => {
      const box = (selector: string) => {
        const element = document.querySelector<HTMLElement>(selector);
        if (!element) throw new Error(`${selector} is not mounted`);
        const rect = element.getBoundingClientRect();
        return { top: rect.top, bottom: rect.bottom };
      };
      const button = [...document.querySelectorAll<HTMLElement>('button')].find(
        (candidate) =>
          (candidate.getAttribute('aria-label') ?? candidate.textContent ?? '').trim() ===
          'Check answer'
      );
      if (!button) throw new Error('Check answer is not mounted');
      const rect = button.getBoundingClientRect();
      return {
        input: box('[data-testid="answer-input"]'),
        check: { top: rect.top, bottom: rect.bottom },
        footer: box('[data-testid="session-footer"]'),
        visualHeight: window.visualViewport?.height ?? window.innerHeight,
      };
    });

    // The field, the only action and the dock's verdict slot are all above the
    // keyboard's edge, in that order.
    expect(boxes.visualHeight).toBe(500);
    expect(boxes.input.bottom).toBeLessThanOrEqual(500);
    expect(boxes.check.bottom).toBeLessThanOrEqual(500);
    expect(boxes.footer.bottom).toBeLessThanOrEqual(500);
    expect(boxes.input.bottom).toBeLessThanOrEqual(boxes.check.top + 1);

    // The verdict after the answer is in the same band.
    await input.fill(getWord(WORD)!.en);
    await expect(check).toBeEnabled();
    // The button itself, pressed while the field is focused: it must keep its
    // place through the blur the press causes.
    await check.click();
    await expect(page.getByTestId('session-footer')).toContainText(/Correct|Not quite/);
    const footerBottom = await page.evaluate(
      () => document.querySelector('[data-testid="session-footer"]')!.getBoundingClientRect().bottom
    );
    expect(footerBottom).toBeLessThanOrEqual(500);
  });
});

test.describe('A3 · a restore leaves a receipt', () => {
  test('the reloaded page prints the counts and the backup date, and dismissal clears the marker', async ({
    page,
  }) => {
    await seedV4(page, { introduced: 40 });
    await openV4(page, '/settings');

    const restored = JSON.parse(buildV4Root({ introduced: 12, due: 3 })) as {
      learning: { memory: Record<string, unknown>; reviews: unknown[] };
    };
    const backup = JSON.stringify({
      format: 'memora-backup',
      version: 2,
      appVersion: '4.5.0',
      exportedAt: '2026-12-02T18:40:00.000Z',
      root: restored,
    });
    const counts = `${Object.keys(restored.learning.memory).length} words · ${
      (restored.learning.reviews ?? []).length
    } reviews`;

    const chooser = page.waitForEvent('filechooser');
    await page.getByText('Restore backup', { exact: true }).click();
    await (await chooser).setFiles({
      name: 'memora-backup.json',
      mimeType: 'application/json',
      buffer: Buffer.from(backup),
    });

    await expect(page.getByText('Replace my progress with this backup')).toBeVisible();
    await page.getByText('Replace my progress with this backup').click();

    // The restore reloads onto its own receipt.
    await page.waitForURL(/restored=backup/, { timeout: 30_000 });
    await waitForLaunch(page);
    await expect(page.getByTestId('restore-receipt-counts')).toHaveText(counts);
    await expect(page.getByTestId('restore-receipt-date')).toContainText('2 Dec 2026');

    await page.getByText('Dismiss', { exact: true }).click();
    await expect(page.getByTestId('restore-receipt-counts')).toHaveCount(0);
    await expect(page).not.toHaveURL(/restored=/);
  });

  test('a failed restore names the reason and changes nothing', async ({ page }) => {
    await seedV4(page, { introduced: 40 });
    await openV4(page, '/settings');
    const before = await readRoot<{ learning: { memory: Record<string, unknown> } }>(page);

    const chooser = page.waitForEvent('filechooser');
    await page.getByText('Restore backup', { exact: true }).click();
    await (await chooser).setFiles({
      name: 'not-a-backup.json',
      mimeType: 'application/json',
      buffer: Buffer.from('{"hello":"world"}'),
    });

    await expect(page.getByText(/not a supported Memora backup/)).toBeVisible();
    await expect(page.getByText('Replace my progress with this backup')).toHaveCount(0);
    const after = await readRoot<{ learning: { memory: Record<string, unknown> } }>(page);
    expect(Object.keys(after.learning.memory)).toHaveLength(
      Object.keys(before.learning.memory).length
    );
    await expect(page).not.toHaveURL(/restored=/);
  });
});

test.describe('A4 · Today at 320 px and 200% text', () => {
  test('the figure grows with text and the Review entry stays above the fold', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 700 });
    // One rated answer per word, so the engine's rebuild notice stays off the
    // screen this test measures.
    await seedV4(page, { introduced: 28, due: 8, overdue: 8, reviews: 28 });
    await openV4(page, '/home');
    await settle(page);

    const figure = page.getByTestId('today-review-figure');
    await expect(figure).toBeVisible();

    // 100%: the 4.4.4 figure, 44 px.
    const base = await figure.evaluate((element) =>
      Number.parseFloat(getComputedStyle(element).fontSize)
    );
    expect(Math.round(base)).toBe(44);

    // 200% text: the same step in rem, so it grows like every word beside it.
    await page.evaluate(() => {
      document.documentElement.style.fontSize = '200%';
      window.dispatchEvent(new Event('resize'));
    });
    await settle(page);

    const zoomed = await figure.evaluate((element) =>
      Number.parseFloat(getComputedStyle(element).fontSize)
    );
    expect(zoomed).toBeGreaterThan(base + 10);

    const overflow = await page.evaluate(
      () => Math.max(document.documentElement.scrollWidth, document.body.scrollWidth) - window.innerWidth
    );
    expect(overflow).toBeLessThanOrEqual(1);

    // The one door to Review is on the first screen — whole, and not hidden under
    // the floating dock — without a scroll.
    const review = await page.getByTestId('today-review-link').boundingBox();
    expect(review).not.toBeNull();
    expect(review!.y).toBeGreaterThanOrEqual(0);
    expect(review!.y + review!.height).toBeLessThanOrEqual(700);
    const onTop = await page.evaluate(() => {
      const link = document.querySelector('[data-testid="today-review-link"]')!;
      const box = link.getBoundingClientRect();
      const hit = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2);
      return Boolean(hit && (hit === link || link.contains(hit)));
    });
    expect(onTop).toBe(true);
    expect(await page.getByTestId('screen-scroll').evaluate((node) => node.scrollTop)).toBe(0);
  });
});
