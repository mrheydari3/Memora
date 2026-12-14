import { expect, test, type Page } from '@playwright/test';
import { getWord } from '../../services/engines/curriculum';
import type { EngineRecord } from '../../services/memory/model/types';
import type { ActiveSession, LedgerEvent, SessionResult, Step } from '../../services/engines/types';
import { openV4, readRoot, seedV4, waitForLaunch } from './v4';
import { exitSession } from './session-exit';

/**
 * Session lifecycle: the stored card, mode and score must survive a reload,
 * and a second entry point may never replace an unfinished session silently.
 */

type Learning = {
  session: ActiveSession | null;
  memory: Record<string, EngineRecord>;
  reviews: unknown[];
  ledger?: LedgerEvent[];
  lastResult: SessionResult | null;
};

/**
 * A wrong answer is a wrong graded row with both sides, not a second collection.
 * The seed carries its own wrong answers, so a premise about this run asks for
 * the word it got wrong.
 */
function mistakesOf(learning: Learning, wordId?: string): number {
  return (learning.ledger ?? []).filter(
    (row) =>
      row.kind === 'answer' &&
      row.correct === false &&
      row.detail !== undefined &&
      (wordId === undefined || row.wordId === wordId)
  ).length;
}

async function learning(page: Page): Promise<Learning> {
  return (await readRoot<{ learning: Learning }>(page)).learning;
}

async function currentSession(page: Page): Promise<ActiveSession | null> {
  return (await learning(page)).session;
}

async function startQuick(page: Page): Promise<void> {
  await page.getByRole('button', { name: /^Quick Recall/ }).click();
  await expect(page).toHaveURL(/\/session$/);
  await expect(page.getByText('Practice session', { exact: true })).toBeVisible();
  await expect.poll(async () => (await currentSession(page))?.mode ?? null).toBe('quick');
}

test('a reload restores the same card, mode, scope, mistakes and score', async ({ page }) => {
  await seedV4(page, { introduced: 40, level: 'B2' });
  await openV4(page, '/practice');

  // BUG-12: the scope must come from hydrated prefs, not the A1 default.
  await expect(page.getByRole('button', { name: 'B2', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true'
  );
  await startQuick(page);

  const first = await currentSession(page);
  expect(first).not.toBeNull();
  expect(first!.kind).toBe('practice');
  expect(first!.scope).toBe('B2');
  expect(first!.index).toBe(0);

  const step = first!.steps[0];
  expect(step.kind).toBe('choice');
  const optionIndex = step.kind === 'choice'
    ? step.options.findIndex((option) => !option.correct)
    : -1;
  expect(optionIndex).toBeGreaterThanOrEqual(0);
  await page.getByRole('radio').nth(optionIndex).click();
  await expect(page.getByText('Not quite', { exact: true })).toBeVisible();

  // Reload while the answer is still on screen: index is still 0, but the
  // answered count makes this a resumed session and the feedback must survive.
  await page.reload();
  await waitForLaunch(page);
  const feedbackState = await learning(page);
  expect(feedbackState.session?.id).toBe(first!.id);
  expect(feedbackState.session?.index).toBe(0);
  expect(feedbackState.session?.done).toBe(1);
  expect(feedbackState.session?.feedback?.correct).toBe(false);
  expect(feedbackState.session?.answers).toHaveLength(1);
  await expect(page.getByText('Resumed', { exact: true })).toBeVisible();
  await expect(page.getByText('Not quite', { exact: true })).toBeVisible();

  await page.getByRole('button', { name: 'Continue' }).click();

  await expect.poll(async () => (await currentSession(page))?.index ?? -1).toBe(1);
  const before = await learning(page);
  const next = before.session!.steps[1];
  const nextWord = getWord(next.wordId);
  expect(nextWord).toBeTruthy();
  expect(before.session!.done).toBe(1);
  expect(before.session!.answers).toHaveLength(1);
  expect(mistakesOf(before, step.wordId)).toBe(1);
  expect(mistakesOf(before)).toBeGreaterThanOrEqual(1);
  expect(before.lastResult).toBeNull();

  // No settle delay: the answer and the advanced position must already be durable.
  await page.reload();
  await waitForLaunch(page);

  const after = await learning(page);
  expect(after.session).not.toBeNull();
  expect(after.session!.id).toBe(first!.id);
  expect(after.session!.kind).toBe('practice');
  expect(after.session!.mode).toBe('quick');
  expect(after.session!.scope).toBe('B2');
  expect(after.session!.index).toBe(1);
  expect(after.session!.done).toBe(1);
  expect(after.session!.answers).toHaveLength(1);
  expect(after.session!.steps[1].wordId).toBe(next.wordId);
  expect(mistakesOf(after, step.wordId)).toBe(1);
  expect(mistakesOf(after)).toBe(mistakesOf(before));
  expect(after.lastResult).toBeNull();

  await expect(page.getByText('Resumed', { exact: true })).toBeVisible();
  await expect(
    page.getByRole('progressbar', { name: 'Session progress: 1 of 12 steps' })
  ).toBeVisible();
  await expect(page.getByText(nextWord!.en, { exact: true })).toBeVisible();
});

test('a second mode offers Resume, Start new, Discard and Cancel before replacing', async ({
  page,
}) => {
  await seedV4(page, { introduced: 40 });
  await openV4(page, '/review');
  const before = await learning(page);
  await page.getByRole('button', { name: 'Review 4 words' }).click();
  await expect(page).toHaveURL(/\/session$/);

  const review = await currentSession(page);
  expect(review?.kind).toBe('review');
  const reviewId = review!.id;

  await exitSession(page);
  await expect(page).toHaveURL(/\/home$/);
  await openV4(page, '/practice');
  await page.getByRole('button', { name: /^Quick Recall/ }).click();

  const conflict = page.getByTestId('session-conflict');
  await expect(conflict).toBeVisible();
  await expect(conflict.getByText('A session is already active', { exact: true })).toBeVisible();
  await expect(conflict.getByText('Scheduled review', { exact: false })).toBeVisible();
  await expect(conflict.getByRole('button', { name: 'Resume session' })).toBeVisible();
  await expect(conflict.getByRole('button', { name: 'Start Quick Recall' })).toBeVisible();
  await expect(conflict.getByRole('button', { name: 'Discard session' })).toBeVisible();
  await expect(conflict.getByRole('button', { name: 'Cancel' })).toBeVisible();
  expect((await currentSession(page))?.id).toBe(reviewId);

  // Resume keeps the review. Start new retires it and builds the chosen mode.
  await conflict.getByRole('button', { name: 'Resume session' }).click();
  await expect(page).toHaveURL(/\/session$/);
  expect((await currentSession(page))?.id).toBe(reviewId);

  await exitSession(page);
  await expect(page).toHaveURL(/\/home$/);
  await openV4(page, '/practice');
  await page.getByRole('button', { name: /^Quick Recall/ }).click();
  await page.getByTestId('session-conflict').getByRole('button', { name: 'Start Quick Recall' }).click();
  await expect(page).toHaveURL(/\/session$/);
  await expect.poll(async () => (await currentSession(page))?.kind ?? null).toBe('practice');

  const after = await learning(page);
  expect(after.session?.mode).toBe('quick');
  expect(after.session?.scope).toBe('A1');
  expect((after.reviews ?? [])).toHaveLength((before.reviews ?? []).length);
  expect(after.lastResult).toBeNull();
});
