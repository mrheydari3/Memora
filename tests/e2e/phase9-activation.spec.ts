import { test, expect } from '@playwright/test';
import { openV4, readRoot, seedV4, waitForLaunch } from './v4';

/**
 * Phase 10 — FSRS-7 is what the app runs, and the move is visible.
 *
 * What this proves: a stored library is on the new scheduler by the time the
 * first screen reads a due date; Settings reports the state instead of asking
 * for a tap; the way back is still offered with the boundary of its copy; and a
 * library the move cannot complete is left exactly as it was, with the reason
 * and the numbers on screen.
 */

type StoredEngine = {
  learning: {
    engine?: { id?: string };
    engineOptOut?: { at?: string };
    memory: Record<string, unknown>;
  };
};

test('a brand-new install is on the new scheduler from its first screen', async ({ page }) => {
  // No seed: this is the fresh-origin path. Launch used to find no root, write
  // nothing, and let the first session record FSRS-6 state; Settings then asked
  // the learner to "switch to the new scheduler" on day one.
  await openV4(page, '/settings');

  await expect(page.getByText(/FSRS-7 · starts every new word on it/)).toBeVisible();
  // Scoped to the scheduler row: Settings also reports the interaction
  // switches (speech, animated icons), so a bare "On" is ambiguous.
  const schedulerRow = page.getByText('New scheduler', { exact: true }).locator('xpath=../..');
  await expect(schedulerRow.getByText('On', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: /Switch to the new scheduler/ })).toHaveCount(0);

  // Nothing is written until the first answer: an empty library is FSRS-7 by
  // default, not because a launch marker exists. The first saved word carries the
  // marker (the defaultEngine unit test covers the scheduled mode and the write).
  const stored = await readRoot<StoredEngine>(page);
  expect(stored.learning?.engine?.id).toBeUndefined();
});

test('a stored library arrives on the new scheduler, and Settings says On', async ({ page }) => {
  // Every word in this store has answers, so every word can be rebuilt.
  await seedV4(page, { introduced: 4, due: 4, reviews: 40, legacy: true });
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
  await seedV4(page, { introduced: 4, due: 4, reviews: 40, legacy: true });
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

test('the return to the previous scheduler is not undone by a reload', async ({ page }) => {
  await seedV4(page, { introduced: 4, due: 4, reviews: 40, legacy: true });
  await openV4(page, '/settings');

  await page.getByRole('button', { name: /Return to the previous scheduler/ }).click();
  await page.getByRole('button', { name: /Go back and drop what came after/ }).click();
  await expect(page.getByTestId('engine-result')).toBeVisible({ timeout: 30_000 });

  await page.reload();
  await waitForLaunch(page);

  // The choice survives launch: the library is not migrated back, and Settings
  // offers the switch instead of claiming it is already on.
  await expect(page.getByRole('button', { name: /Switch to the new scheduler/ })).toBeVisible();
  await expect(page.getByText(/FSRS-7 ·/)).toHaveCount(0);

  const stored = await readRoot<StoredEngine>(page);
  expect(stored.learning.engine?.id).toBeUndefined();
  expect(stored.learning.engineOptOut?.at).toBeTruthy();
  for (const record of Object.values(stored.learning.memory)) {
    expect((record as { stabilityFast?: unknown }).stabilityFast).toBeUndefined();
  }
});

test('a library that cannot move wholly stays on the old record and says why', async ({ page }) => {
  // 40 words, 28 answers: some words carry a record but no history, which cannot
  // be rebuilt. The launch move must put the library back, not split it.
  await seedV4(page, { introduced: 40, due: 4, reviews: 28, legacy: true });
  await openV4(page, '/settings');

  // The reason reaches the page, in words that name the words at fault: a count
  // that agrees with its sentence, and a capitalised model name.
  const notice = page.getByTestId('engine-setup-notice');
  await expect(notice).toBeVisible({ timeout: 30_000 });
  await expect(notice).toContainText(/cannot be rebuilt from their answers/);
  await expect(notice).toContainText(/12 words have no rated answer stored/);
  await expect(notice).toContainText(/left on the scheduler it already uses/i);
  await expect(notice).toContainText(/Nothing was changed/);

  // The notice is a floating row: it must not sit on the page header.
  const hero = page.getByTestId('settings-hero');
  const [noticeBox, heroBox] = await Promise.all([notice.boundingBox(), hero.boundingBox()]);
  expect(noticeBox && heroBox).toBeTruthy();
  if (noticeBox && heroBox) {
    const overlapY = noticeBox.y < heroBox.y + heroBox.height && heroBox.y < noticeBox.y + noticeBox.height;
    const overlapX = noticeBox.x < heroBox.x + heroBox.width && heroBox.x < noticeBox.x + noticeBox.width;
    expect(overlapY && overlapX, 'the scheduler notice covers the Settings hero').toBe(false);
  }

  // And the library is untouched: no marker, no word on the new record.
  const stored = await readRoot<StoredEngine>(page);
  expect(stored.learning.engine?.id).toBeUndefined();
  for (const record of Object.values(stored.learning.memory)) {
    expect((record as { stabilityFast?: unknown }).stabilityFast).toBeUndefined();
  }
});
