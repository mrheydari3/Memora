import { expect, test, type Page } from '@playwright/test';

import { clozeSession, seedSession, settle } from './session-fixtures';
import { openV4, readRoot } from './v4';

/**
 * FIX 01 — the cloze reveal happens in place.
 *
 * The contract:
 *
 *   1. nothing is revealed before submission: the sentence keeps its blank and
 *      the answer is not on the page anywhere;
 *   2. after submission the correct word replaces the blank *inside the same
 *      sentence*, in the success colour, whether the answer was right or wrong;
 *   3. the learner's own text stays in the input with its success/error state;
 *   4. the old "The sentence reads" card is gone, and the answer is not
 *      restated a second time anywhere;
 *   5. the next card starts blank again — no stale word leaks forward.
 */

type Learning = {
  session: {
    index: number;
    feedback: { correct: boolean } | null;
    steps: { kind: string; answer?: string }[];
  } | null;
};

async function session(page: Page) {
  return (await readRoot<{ learning: Learning }>(page)).learning.session;
}

async function submit(page: Page, text: string): Promise<void> {
  const input = page.getByTestId('answer-input');
  await input.fill(text);
  await input.press('Enter');
}

test('a right answer is written into the sentence and the old card is gone', async ({ page }) => {
  await seedSession(
    page,
    clozeSession({
      wordId: 'en-a1-0011',
      before: 'Where do you ',
      after: '?',
      answer: 'come from',
      hint: 'اهل جایی بودن',
    })
  );
  await openV4(page, '/session');
  await expect(page.getByTestId('cloze-prompt')).toBeVisible();

  // Before submission: a blank, no answer, and nothing that claims a result.
  await expect(page.getByTestId('cloze-blank')).toBeVisible();
  await expect(page.getByTestId('cloze-reveal')).toHaveCount(0);
  await expect(page.getByTestId('cloze-prompt')).not.toContainText('come from');
  await expect(page.getByText('The sentence reads')).toHaveCount(0);

  await submit(page, 'come from');

  // After: the same paragraph now carries the answer in its own place.
  await expect(page.getByTestId('cloze-reveal')).toBeVisible();
  await expect(page.getByTestId('cloze-reveal')).toHaveText('come from');
  await expect(page.getByTestId('cloze-blank')).toHaveCount(0);
  await expect(page.getByTestId('cloze-prompt')).toContainText('Where do you come from?');

  // The typed answer stays where it was typed, in the success state.
  const input = page.getByTestId('answer-input');
  await expect(input).toHaveValue('come from');
  await expect(page.locator('[data-testid="session-footer"]')).toContainText('Correct');
  // Nothing restates the answer: the reveal is the only place it appears.
  await expect(page.locator('[data-testid="session-footer"]')).not.toContainText('come from');
  await expect(page.getByText('The sentence reads')).toHaveCount(0);

  // The typed input is the learner's own answer, never replaced by the reveal.
  const stored = await session(page);
  expect(stored?.feedback).toEqual({ correct: true, chosen: 'come from', expected: 'come from' });
});

test('a wrong answer still reveals the correct word in place', async ({ page }) => {
  await seedSession(
    page,
    clozeSession({
      wordId: 'en-a1-0011',
      before: 'Where do you ',
      after: '?',
      answer: 'come from',
      hint: 'اهل جایی بودن',
    })
  );
  await openV4(page, '/session');

  await submit(page, 'live in');

  await expect(page.getByTestId('cloze-reveal')).toHaveText('come from');
  await expect(page.getByTestId('cloze-prompt')).toContainText('Where do you come from?');
  // The learner's attempt is still visible in its error state.
  await expect(page.getByTestId('answer-input')).toHaveValue('live in');
  await expect(page.locator('[data-testid="session-footer"]')).toContainText('Not quite');
  await expect(page.getByText('The sentence reads')).toHaveCount(0);
  await expect(page.getByTestId('cloze-reveal')).toHaveCSS('color', 'rgb(95, 211, 154)');
});

test('an inflected sentence reveals the form the sentence needs, not the headword', async ({
  page,
}) => {
  await seedSession(
    page,
    clozeSession({
      wordId: 'en-a1-0031',
      before: 'She ',
      after: ' in a bank.',
      answer: 'works',
      hint: 'شغل',
    })
  );
  await openV4(page, '/session');

  await expect(page.getByTestId('cloze-blank')).toBeVisible();
  await submit(page, 'worked');

  await expect(page.getByTestId('cloze-reveal')).toHaveText('works');
  await expect(page.getByTestId('cloze-prompt')).toContainText('She works in a bank.');
});

test('the next card starts blank: no stale answer or feedback leaks forward', async ({ page }) => {
  // Two cards: the second must open exactly as the first did.
  const first = clozeSession({
    wordId: 'en-a1-0011',
    before: 'Where do you ',
    after: '?',
    answer: 'come from',
    hint: 'اهل جایی بودن',
  });
  const second = {
    kind: 'cloze' as const,
    wordId: 'en-a1-0031',
    before: 'She ',
    after: ' in a bank.',
    answer: 'works',
    hint: 'شغل',
  };
  await seedSession(page, {
    ...first,
    steps: [...first.steps, second],
    total: 2,
  });
  await openV4(page, '/session');

  await submit(page, 'come from');
  await expect(page.getByTestId('cloze-reveal')).toBeVisible();
  await page.getByRole('button', { name: 'Continue' }).click();

  await expect.poll(async () => (await session(page))?.index ?? -1).toBe(1);
  await expect(page.getByTestId('cloze-blank')).toBeVisible();
  await expect(page.getByTestId('cloze-reveal')).toHaveCount(0);
  await expect(page.getByTestId('cloze-prompt')).not.toContainText('come from');
  await expect(page.getByTestId('cloze-prompt')).not.toContainText('works');
  await expect(page.getByTestId('answer-input')).toHaveValue('');
  await expect(page.locator('[data-testid="session-footer"]')).not.toContainText('Correct');
});

test('the reveal does not move the dock or the typed field', async ({ page }) => {
  await seedSession(
    page,
    clozeSession({
      wordId: 'en-a1-0011',
      before: 'Where do you ',
      after: '?',
      answer: 'come from',
      hint: 'اهل جایی بودن',
    })
  );
  await openV4(page, '/session');
  await settle(page);

  const measure = () =>
    page.evaluate(() => {
      const box = (selector: string) => {
        const element = document.querySelector<HTMLElement>(selector);
        if (!element) throw new Error(`${selector} is not mounted`);
        const rect = element.getBoundingClientRect();
        return { top: rect.top, bottom: rect.bottom, height: rect.height, left: rect.left };
      };
      return {
        footer: box('[data-testid="session-footer"]'),
        input: box('[data-testid="answer-input"]'),
        progress: box('[data-testid="session-progress"]'),
      };
    });

  const before = await measure();
  await submit(page, 'come from');
  await settle(page);
  const after = await measure();

  expect(Math.abs(after.footer.top - before.footer.top)).toBeLessThanOrEqual(1);
  expect(Math.abs(after.footer.height - before.footer.height)).toBeLessThanOrEqual(1);
  expect(Math.abs(after.input.top - before.input.top)).toBeLessThanOrEqual(1);
  expect(Math.abs(after.progress.top - before.progress.top)).toBeLessThanOrEqual(1);
});
