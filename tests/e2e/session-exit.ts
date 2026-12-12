import type { Page } from '@playwright/test';

/**
 * Leave a live session the way a learner does (A1).
 *
 * The header control is named for its outcome — "Pause lesson", "Pause review",
 * "End practice" — and the press opens a sheet that confirms it. Since 5.0 the
 * confirmation names what happens: a lesson and a review are left and resume
 * later, and a practice run is left and lost. Every spec that leaves a session
 * goes through this one function, so a change to that vocabulary is a change in
 * one place.
 */
export async function exitSession(page: Page): Promise<void> {
  await page.getByRole('button', { name: /^(Pause lesson|Pause review|End practice)$/ }).click();
  await page
    .getByRole('button', { name: /^(Leave, resume later|Leave and lose this run)$/ })
    .click();
}

/** The header's exit control, without pressing it. */
export function exitControl(page: Page) {
  return page.getByRole('button', { name: /^(Pause lesson|Pause review|End practice)$/ });
}
