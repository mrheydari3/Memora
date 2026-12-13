import { expect, test } from '@playwright/test';
import { rateSession, seedSession } from './session-fixtures';
import { openV4 } from './v4';

/**
 * A defect the 5.0.8 bug round found by using the app.
 *
 * Every meter was a `progressbar` with no value on web: React Native Web drops
 * `accessibilityValue`, so the element a screen reader reached had a name and
 * then nothing — no position, no range. The session progress, the daily goal and
 * the level meters now report a value from 0 to 100, from the same computed
 * percentage they already draw.
 *
 * The storage row that floats over a session's last answer is written up in
 * `docs/release/5.0.8/README.md` instead: reserving its band shrinks the card and
 * breaks the rule that the answer list fills the body, so that one is Hadi's call.
 */

test('the session and the daily goal report a meter value', async ({ page }) => {
  await page.setViewportSize({ width: 393, height: 852 });
  const base = rateSession('en-a1-0360');
  await seedSession(page, {
    ...base,
    steps: [
      { kind: 'rate', wordId: 'en-a1-0360' },
      { kind: 'rate', wordId: 'en-a1-0355' },
      { kind: 'rate', wordId: 'en-a1-0002' },
    ],
    total: 3,
  });
  await openV4(page, '/session');

  const sessionMeter = page.getByRole('progressbar', { name: /Session progress/ });
  await expect(sessionMeter).toHaveAttribute('aria-valuemin', '0');
  await expect(sessionMeter).toHaveAttribute('aria-valuemax', '100');
  await expect(sessionMeter).toHaveAttribute('aria-valuenow', '0');

  // One answer moves the same bar to a third.
  await page.getByRole('button', { name: 'Show answer' }).click();
  await page.getByRole('button', { name: /^Good/ }).first().click();
  await expect(page.getByRole('progressbar', { name: /Session progress/ })).toHaveAttribute(
    'aria-valuenow',
    '33'
  );

  // The goal meter on Today reports its own place too.
  await openV4(page, '/home');
  const goal = page.getByRole('progressbar', { name: 'Daily new-word goal' });
  await expect(goal).toHaveAttribute('aria-valuemax', '100');
  await expect(goal).toHaveAttribute('aria-valuenow', /\d+/);
});
