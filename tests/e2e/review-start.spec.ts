import { expect, test, type Page } from '@playwright/test';

import type { ActiveSession, PracticeResult, SessionResult } from '../../services/engines/types';
import type { EngineRecord } from '../../services/memory/model/types';
import { openV4, readRoot, seedV4 } from './v4';
import { exitSession } from './session-exit';

/**
 * Bug 2 regression — Review: "Review 2 words" did nothing.
 *
 * A practice run abandoned with the X stayed in the stored root as the active
 * session, so `startReview()` refused, the screen showed
 * "A session is already active · Reverse Recall · 10 of 12 done" and the Review
 * button gave no feedback at all — a dead tap.
 *
 * The contract this file locks:
 *
 *   1. closing a practice run with the X ends it: it is not left active, it is
 *      not written as finished, and Review is no longer blocked;
 *   2. a practice run left over from an older build cannot swallow the tap
 *      either — practice never writes the schedule, so Review retires it and
 *      starts immediately;
 *   3. the button is never silent: when nothing is due the screen says so in one
 *      line instead of offering a dead control.
 */

type Learning = {
  session: ActiveSession | null;
  memory: Record<string, EngineRecord>;
  reviews: unknown[];
  practice: PracticeResult[];
  lastResult: SessionResult | null;
};

async function learning(page: Page): Promise<Learning> {
  return (await readRoot<{ learning: Learning }>(page)).learning;
}

function scheduling(memory: EngineRecord) {
  return {
    dueAt: memory.dueAt,
    stability: memory.schedule?.stability ?? null,
    difficulty: memory.schedule?.difficulty ?? null,
    reps: memory.reps,
    lapses: memory.lapses,
    state: memory.schedule?.state ?? null,
    lastReviewAt: memory.lastReviewAt,
    introducedAt: memory.introducedAt,
  };
}

async function startPractice(page: Page): Promise<void> {
  await seedV4(page, { introduced: 40, due: 2, overdue: 2 });
  await openV4(page, '/practice');
  await page.getByRole('button', { name: /Quick Recall/ }).click();
  await expect(page).toHaveURL(/\/session$/);
  await expect(page.getByText('Practice session', { exact: true })).toBeVisible();
  // One real answer, so the run is mid-way like Hadi's "10 of 12 done".
  await page.getByRole('radio').first().click();
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect.poll(async () => (await learning(page)).session?.done ?? -1).toBeGreaterThan(0);
}

test('closing a practice run with the X ends it and unblocks Review', async ({ page }) => {
  await startPractice(page);
  const before = await learning(page);
  expect(before.session?.kind).toBe('practice');

  await exitSession(page);
  await expect(page).toHaveURL(/\/home$/);

  const closed = await learning(page);
  // Ended, not finished: no result row, no last result, and the practice log
  // still holds only the sessions that really ran to the end.
  expect(closed.session).toBeNull();
  expect(closed.practice).toHaveLength(before.practice.length);
  expect(closed.lastResult).toBeNull();
  expect(closed.reviews).toEqual(before.reviews);
  // Practice exposure counters may move; the review schedule must not.
  for (const [wordId, original] of Object.entries(before.memory)) {
    expect(scheduling(closed.memory[wordId]), `schedule for ${wordId} is untouched`).toEqual(
      scheduling(original)
    );
  }

  // Review is reachable and starts immediately — no conflict panel, no dead tap.
  await openV4(page, '/review');
  await expect(page.getByRole('button', { name: /^Review 2 words$/ })).toBeVisible();
  await page.getByRole('button', { name: /^Review 2 words$/ }).click();
  await expect(page).toHaveURL(/\/session$/);
  await expect.poll(async () => (await learning(page)).session?.kind ?? null).toBe('review');
});

test('a practice session left by an older build cannot swallow the Review tap', async ({ page }) => {
  await startPractice(page);
  const abandoned = await learning(page);
  expect(abandoned.session?.kind).toBe('practice');

  // Leave through the tab rather than the X: exactly the stored state an older
  // build leaves behind, where the practice run is still "active".
  await openV4(page, '/review');
  expect((await learning(page)).session?.kind).toBe('practice');

  await page.getByRole('button', { name: /^Review 2 words$/ }).click();
  await expect(page).toHaveURL(/\/session$/);
  await expect(page.getByText('Scheduled review', { exact: true })).toBeVisible();
  await expect.poll(async () => (await learning(page)).session?.kind ?? null).toBe('review');

  const started = await learning(page);
  expect(started.practice).toHaveLength(abandoned.practice.length);
  expect(started.lastResult).toBeNull();
});

test('a review of a lesson still asks before it is replaced', async ({ page }) => {
  // A lesson/review carries real schedule work, so it is never discarded
  // silently: the button answers with the conflict panel instead.
  await seedV4(page, { introduced: 40, due: 2, overdue: 2 });
  await openV4(page, '/review');
  await page.getByRole('button', { name: /^Review 2 words$/ }).click();
  await expect(page).toHaveURL(/\/session$/);
  await exitSession(page);
  await expect(page).toHaveURL(/\/home$/);
  expect((await learning(page)).session?.kind).toBe('review');

  await openV4(page, '/review');
  await page.getByRole('button', { name: /^Review 2 words$/ }).click();
  await expect(page.getByTestId('session-conflict')).toBeVisible();
  await expect(page).toHaveURL(/\/review$/);
  expect((await learning(page)).session?.kind).toBe('review');
});

test('with nothing due the Review screen says so instead of offering a dead button', async ({ page }) => {
  await seedV4(page, { introduced: 40, due: 0 });
  await openV4(page, '/review');

  await expect(page.getByText('Nothing is ready right now', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: /^Review \d+ word/ })).toHaveCount(0);
});
