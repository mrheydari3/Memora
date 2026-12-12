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
  // 5.0.3 removed the way back from this page. The stored copy stays; the
  // control that opened it is gone.
  await expect(page.getByRole('button', { name: /Return to the previous scheduler/ })).toHaveCount(0);

  // The claim is about the stored library, not the screen's memory of a call.
  const stored = await readRoot<StoredEngine>(page);
  expect(stored.learning.engine?.id).toBe('FSRS-7');
  const records = Object.values(stored.learning.memory) as { stabilityFast?: unknown }[];
  expect(records.length).toBe(4);
  for (const record of records) expect(typeof record.stabilityFast).toBe('number');
});

test('the way back is not on the page, at 320 and at 393', async ({ page }) => {
  await seedV4(page, { introduced: 4, due: 4, reviews: 40 });

  // The control is gone at both widths, and nothing else took its place: the
  // chapter reports the scheduler once and offers no second row.
  for (const width of [320, 393]) {
    await page.setViewportSize({ width, height: 852 });
    await openV4(page, '/settings');
    await expect(page.getByText(/FSRS-7 · 4 of 4 words use it/)).toBeVisible();
    await expect(page.getByText('Return to the previous scheduler')).toHaveCount(0);
    await expect(page.getByRole('button', { name: /Return to the previous scheduler/ })).toHaveCount(0);
    await expect(page.getByTestId('engine-return-count')).toHaveCount(0);
    const chapterRows = await page
      .getByRole('heading', { name: 'Memory engine', exact: true })
      .locator('xpath=..')
      .getByTestId('settings-row')
      .count();
    expect(chapterRows, `${width}px: the Memory engine chapter holds one row`).toBe(1);
  }

  // Removing the control changed no stored word: the library is still on the new
  // scheduler, with its own record for every word.
  const stored = await readRoot<StoredEngine>(page);
  expect(stored.learning.engine?.id).toBe('FSRS-7');
  const records = Object.values(stored.learning.memory) as { stabilityFast?: unknown }[];
  expect(records.length).toBe(4);
  for (const record of records) expect(typeof record.stabilityFast).toBe('number');
});

test('a learner already on the previous scheduler keeps that choice across launch', async ({
  page,
}) => {
  // The state the removed control used to leave behind, written directly: the
  // choice is stored, so launch must not migrate the library again and Settings
  // must offer the switch instead of claiming it is already on.
  await seedV4(page, { introduced: 4, due: 4, reviews: 40, engineOptOut: true });
  await openV4(page, '/settings');

  await expect(page.getByRole('button', { name: /Switch to the new scheduler/ })).toBeVisible();
  await expect(page.getByText(/FSRS-7 ·/)).toHaveCount(0);
  await expect(page.getByText('Return to the previous scheduler')).toHaveCount(0);

  await page.reload();
  await waitForLaunch(page);

  await expect(page.getByRole('button', { name: /Switch to the new scheduler/ })).toBeVisible();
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
  await seedV4(page, { introduced: 40, due: 4, reviews: 28 });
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
