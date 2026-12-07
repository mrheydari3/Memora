import { test, expect } from '@playwright/test';
import { openV4, readRoot, seedV4 } from './v4';

/**
 * Phase 10 — FSRS-7 is what the app runs, and the move is visible.
 *
 * What this proves: a stored library is on the new scheduler by the time the
 * first screen reads a due date; Settings reports the state instead of asking
 * for a tap; the way back is still offered with the boundary of its copy; and a
 * library the move cannot complete is left exactly as it was, with the reason
 * and the numbers on screen.
 */

type StoredEngine = { learning: { engine?: { id?: string }; memory: Record<string, unknown> } };

test('a stored library arrives on the new scheduler, and Settings says On', async ({ page }) => {
  // Every word in this store has answers, so every word can be rebuilt.
  await seedV4(page, { introduced: 4, due: 4, reviews: 40 });
  await openV4(page, '/settings');

  await expect(page.getByText(/FSRS-7 · 4 of 4 words use it/)).toBeVisible();
  // Scoped to the scheduler row: Settings now reports several switches' states,
  // so a bare "On" is ambiguous and would assert a different setting's value.
  // The value chip is the row's third column (title → text column → row).
  const schedulerRow = page.getByText('New scheduler', { exact: true }).locator('xpath=../..');
  await expect(schedulerRow.getByText('On', { exact: true })).toBeVisible();
  // The opt-in row is gone: there is nothing left to switch on.
  await expect(page.getByRole('button', { name: /Switch to the new scheduler/ })).toHaveCount(0);
  await expect(page.getByRole('button', { name: /Return to the previous scheduler/ })).toBeVisible();

  // The claim is about the stored library, not the screen's memory of a call.
  const stored = await readRoot<StoredEngine>(page);
  expect(stored.learning.engine?.id).toBe('FSRS-7');
  const records = Object.values(stored.learning.memory) as { stabilityFast?: unknown }[];
  expect(records.length).toBe(4);
  for (const record of records) expect(typeof record.stabilityFast).toBe('number');
});

test('returning to the previous scheduler restores the copy and says what it costs', async ({ page }) => {
  await seedV4(page, { introduced: 4, due: 4, reviews: 40 });
  await openV4(page, '/settings');

  await page.getByRole('button', { name: /Return to the previous scheduler/ }).click();
  await expect(page.getByText(/only way back/)).toBeVisible();
  await expect(page.getByText(/answers\s+given after the switch are not in it/)).toBeVisible();

  await page.getByRole('button', { name: /Go back and drop what came after/ }).click();
  await expect(page.getByTestId('engine-result')).toBeVisible({ timeout: 30_000 });
  await expect(page.getByTestId('engine-result')).toContainText(/no longer counted|nothing was lost/);

  const restored = await readRoot<StoredEngine>(page);
  expect(restored.learning.engine?.id).toBeUndefined();
  for (const record of Object.values(restored.learning.memory)) {
    expect((record as { stabilityFast?: unknown }).stabilityFast).toBeUndefined();
  }
});

test('a library that cannot move wholly stays on the old record and says why', async ({ page }) => {
  // 40 words, 28 answers: some words carry a record but no history, which cannot
  // be rebuilt. The launch move must put the library back, not split it.
  await seedV4(page, { introduced: 40, due: 4, reviews: 28 });
  await openV4(page, '/settings');

  // The reason reaches the page, in words that name the words at fault.
  const notice = page.getByTestId('engine-setup-notice');
  await expect(notice).toBeVisible({ timeout: 30_000 });
  await expect(notice).toContainText(/cannot be rebuilt from their answers/);
  await expect(notice).toContainText(/left on the scheduler it already uses/i);
  await expect(notice).toContainText(/Nothing was changed/);

  // And the library is untouched: no marker, no word on the new record.
  const stored = await readRoot<StoredEngine>(page);
  expect(stored.learning.engine?.id).toBeUndefined();
  for (const record of Object.values(stored.learning.memory)) {
    expect((record as { stabilityFast?: unknown }).stabilityFast).toBeUndefined();
  }
});
