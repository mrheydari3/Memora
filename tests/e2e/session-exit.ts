import type { Page } from '@playwright/test';

/**
 * Leave a live session the way a learner does (A1).
 *
 * Since 4.5 the header control is named for its outcome — "Pause lesson",
 * "Pause review", "End practice" — and the press opens a sheet that confirms
 * it. Every spec that leaves a session goes through this one function, so a
 * change to that vocabulary is a change in one place.
 */
export async function exitSession(page: Page): Promise<void> {
  await page.getByRole('button', { name: /^(Pause lesson|Pause review|End practice)$/ }).click();
  await page.getByRole('button', { name: /^(Pause|End run)$/ }).click();
}

/** The header's exit control, without pressing it. */
export function exitControl(page: Page) {
  return page.getByRole('button', { name: /^(Pause lesson|Pause review|End practice)$/ });
}
