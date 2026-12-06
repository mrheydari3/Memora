import { test, expect } from '@playwright/test';
import { openV4, readRoot, seedV4 } from './v4';

/**
 * Phase 9 — the visible, once-only switch.
 *
 * What this proves: Settings offers one action, it says in plain words what will
 * happen, nothing is written until it is confirmed, the result is built from the
 * store rather than from the call, and the way back is offered afterwards with the
 * boundary of the snapshot copy stated.
 */

type StoredEngine = { learning: { engine?: { id?: string }; memory: Record<string, unknown> } };

test('the switch is one confirmed action, and the result comes from the store', async ({ page }) => {
  // Every word in this store has answers, so every word can be rebuilt.
  await seedV4(page, { introduced: 4, due: 4, reviews: 40 });
  await openV4(page, '/settings');

  await page.getByRole('button', { name: /Switch to the new scheduler/ }).click();
  await expect(page.getByText(/or not at all/)).toBeVisible();
  await expect(page.getByText(/due dates stay exactly as/)).toBeVisible();

  // Opening the confirmation writes nothing.
  const beforeConfirm = await readRoot<StoredEngine>(page);
  expect(beforeConfirm.learning.engine?.id).toBeUndefined();

  await page.getByRole('button', { name: /Switch all \d+ words/ }).click();
  await expect(page.getByTestId('engine-result')).toBeVisible({ timeout: 30_000 });
  await expect(page.getByTestId('engine-result')).toContainText(/words now use the new scheduler/);
  await expect(page.getByTestId('engine-result')).toContainText(/No word stayed on the old record/);
  await expect(page.getByTestId('engine-result')).toContainText(/Due dates moved: 0/);

  // The claim is about the stored library, not the screen's memory of the call.
  const after = await readRoot<StoredEngine>(page);
  expect(after.learning.engine?.id).toBe('FSRS-7');
  for (const record of Object.values(after.learning.memory)) {
    expect(typeof (record as { stabilityFast?: unknown }).stabilityFast).toBe('number');
  }

  await page.getByRole('button', { name: 'Done' }).click();
  await expect(page.getByRole('button', { name: /Return to the previous scheduler/ })).toBeVisible();
});

test('returning to the previous scheduler restores the copy and says what it costs', async ({ page }) => {
  await seedV4(page, { introduced: 4, due: 4, reviews: 40 });
  await openV4(page, '/settings');

  await page.getByRole('button', { name: /Switch to the new scheduler/ }).click();
  await page.getByRole('button', { name: /Switch all \d+ words/ }).click();
  await expect(page.getByTestId('engine-result')).toBeVisible({ timeout: 30_000 });
  await page.getByRole('button', { name: 'Done' }).click();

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

test('a library that cannot switch wholly is refused and put back, not split', async ({ page }) => {
  // 40 words, 28 answers: some words carry a record but no history, which cannot
  // be rebuilt. A full switch must refuse and restore rather than leave a split.
  await seedV4(page, { introduced: 40, due: 4, reviews: 28 });
  await openV4(page, '/settings');

  await page.getByRole('button', { name: /Switch to the new scheduler/ }).click();
  await page.getByRole('button', { name: /Switch all \d+ words/ }).click();
  await expect(page.getByTestId('engine-result')).toBeVisible({ timeout: 30_000 });
  await expect(page.getByTestId('engine-result')).toContainText(/could not be rebuilt/);
  await expect(page.getByTestId('engine-result')).toContainText(/put the library back exactly as it was/i);

  const stored = await readRoot<StoredEngine>(page);
  expect(stored.learning.engine?.id).toBeUndefined();
  for (const record of Object.values(stored.learning.memory)) {
    expect((record as { stabilityFast?: unknown }).stabilityFast).toBeUndefined();
  }
});
