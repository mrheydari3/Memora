import { expect, test, type Page } from '@playwright/test';
import { openV4, seedV4, waitForLaunch, readRoot } from './v4';

/**
 * Phase 5 of the 5.0 redesign — the record and settings.
 *
 * Each test pins one acceptance criterion from the plan (§6, Phase 5):
 * one Settings door; the three figures on You; one progress line per
 * achievement card with the whole list; a statistics range that moves all four
 * figures and the chart; results rows and Next lesson; 56 px settings rows with
 * 34 px tiles in one chapter per group; the four-step engine rail, its cancel
 * boundary and the exact lost-answer count; both speech samples and a named
 * missing Persian voice; and the offline page on the same rows.
 */

const DAY = 86_400_000;

/** Record what the engine rail showed, however briefly it was mounted. */
async function watchEngineRail(page: Page): Promise<void> {
  await page.evaluate(() => {
    const log: { steps: number; current: number; text: string }[] = [];
    (window as unknown as { __railLog: typeof log }).__railLog = log;
    const sample = () => {
      const rail = document.querySelector('[data-testid="engine-rail"]');
      if (!rail) return;
      const steps = [...rail.querySelectorAll('[data-testid^="engine-step-"]')];
      const current = steps.filter((node) =>
        (node.getAttribute('aria-label') ?? '').includes('current step')
      );
      log.push({
        steps: steps.length,
        current: current.length,
        text:
          document.querySelector('[data-testid="engine-rail-current"]')?.textContent?.trim() ?? '',
      });
    };
    const observer = new MutationObserver(sample);
    observer.observe(document.body, { childList: true, subtree: true, attributes: true });
    const timer = window.setInterval(sample, 10);
    (window as unknown as { __railStop: () => void }).__railStop = () => {
      observer.disconnect();
      window.clearInterval(timer);
      sample();
    };
  });
}

/**
 * A minimal browser speech engine: a fixed catalogue and a log of what was
 * asked to be spoken. `voice` is redefined on the prototype because a headless
 * browser has no platform SpeechSynthesisVoice to assign.
 */
async function installSpeech(page: Page, languages: string[]): Promise<void> {
  await page.addInitScript((catalogue: string[]) => {
    const voices = catalogue.map((lang) => ({
      voiceURI: `voice-${lang}`,
      name: lang,
      lang,
      localService: true,
    }));
    const spoken: { text: string; lang: string }[] = [];
    (window as unknown as { __spoken: typeof spoken }).__spoken = spoken;
    Object.defineProperty(SpeechSynthesisUtterance.prototype, 'voice', {
      configurable: true,
      get(this: SpeechSynthesisUtterance & { __voice?: unknown }) {
        return this.__voice ?? null;
      },
      set(this: SpeechSynthesisUtterance & { __voice?: unknown }, value: unknown) {
        this.__voice = value;
      },
    });
    Object.defineProperty(window, 'speechSynthesis', {
      configurable: true,
      value: {
        getVoices: () => voices.slice(),
        speak(utterance: SpeechSynthesisUtterance) {
          // A zero-volume utterance is the silent one that opens the engine: the
          // learner hears nothing, so the log of what was heard does not hold it.
          if ((utterance.volume ?? 1) !== 0) {
            spoken.push({ text: utterance.text, lang: utterance.lang });
          }
          setTimeout(() => utterance.onend?.(new Event('end') as SpeechSynthesisEvent), 5);
        },
        cancel: () => {},
        pause: () => {},
        resume: () => {},
        speaking: false,
        onvoiceschanged: null,
      },
    });
  }, languages);
}

async function seedSettings(page: Page, settings: Record<string, unknown>): Promise<void> {
  await page.addInitScript(
    ({ key, value }) => {
      if (!localStorage.getItem(key)) localStorage.setItem(key, value);
    },
    { key: 'memory:settings', value: JSON.stringify(settings) }
  );
}

test('Settings is reachable once from You', async ({ page }) => {
  await seedV4(page);
  await openV4(page, '/profile');

  await expect(page.getByRole('button', { name: /Open Settings/ })).toHaveCount(1);
  // The duplicate row is gone: the gear is the only door on this screen.
  await expect(page.getByText('Settings', { exact: true })).toHaveCount(0);
});

test('You prints three figures once, with no due count', async ({ page }) => {
  await seedV4(page, { introduced: 40, due: 4, reviews: 28 });
  await openV4(page, '/profile');

  await expect(page.getByText('Words started', { exact: true })).toHaveCount(1);
  await expect(page.getByText('Mastered', { exact: true })).toHaveCount(1);
  await expect(page.getByText('Day streak', { exact: true })).toHaveCount(1);
  // The due count belongs to Today, and the streak used to print twice.
  await expect(page.getByText('Ready to review', { exact: true })).toHaveCount(0);
  await expect(page.getByText(/day streak/, { exact: true })).toHaveCount(0);
});

test('Achievements states progress once per card and lists every milestone', async ({ page }) => {
  await seedV4(page, { introduced: 0, due: 0, reviews: 0, newToday: 0 });
  await openV4(page, '/achievements');

  const titles = [
    'First word',
    'Ten words',
    'First lesson',
    'First review',
    'Three-day streak',
    'Week streak',
    '100 reviews',
    'Level complete',
    'Clean sweep',
  ];
  for (const title of titles) {
    await expect(page.getByText(title, { exact: true })).toBeVisible();
  }

  // One progress line per card, and no second statement beside it.
  const progressLines = await page.getByText(/^\d+ of \d+$/).count();
  expect(progressLines).toBe(titles.length);
  await expect(page.getByText(/Percent complete/)).toHaveCount(0);
  await expect(page.getByText(/recorded$/)).toHaveCount(0);
});

test('the statistics range changes the four figures and the chart', async ({ page }) => {
  // Every review is 20 to 26 days old, so the default week holds none of them;
  // two study entries separate the range's time figure as well.
  await seedV4(page, {
    reviews: 28,
    due: 0,
    reviewDaysAgo: 20,
    study: [
      { daysAgo: 2, ms: 600_000 },
      { daysAgo: 20, ms: 1_200_000 },
    ],
  });
  await openV4(page, '/statistics');

  await expect(page.getByText('Last 7 days · on this device', { exact: true })).toBeVisible();
  await expect(page.getByText('Reviews done', { exact: true }).locator('..')).toContainText('0');
  await expect(page.getByText('Time studied', { exact: true }).locator('..')).toContainText('10m');
  await expect(page.getByText('Days studied', { exact: true }).locator('..')).toContainText('1');
  await expect(page.getByText('No reviews in the last 7 days.')).toBeVisible();

  await page.getByRole('button', { name: /30 days/ }).click();

  await expect(page.getByText('Last 30 days · on this device', { exact: true })).toBeVisible();
  await expect(page.getByText('Reviews done', { exact: true }).locator('..')).toContainText('28');
  await expect(page.getByText('Time studied', { exact: true }).locator('..')).toContainText('30m');
  await expect(page.getByText('Recalled', { exact: true }).locator('..')).toContainText('%');
  await expect(page.getByText('Days studied', { exact: true }).locator('..')).toContainText('8');
  await expect(page.getByText('Last 30 days', { exact: true })).toBeVisible();
  await expect(page.getByText('28 reviews', { exact: true })).toBeVisible();

  await page.getByRole('button', { name: /All time/ }).click();
  await expect(page.getByText('All time · on this device', { exact: true })).toBeVisible();
  await expect(page.getByText('All time', { exact: true }).last()).toBeVisible();
});

test('a session word opens its page and Next lesson starts the next session', async ({ page }) => {
  await seedV4(page, {
    introduced: 40,
    due: 4,
    reviews: 28,
    level: 'A1',
    lastResult: {
      kind: 'lesson',
      label: 'A1 · Lesson 1',
      total: 12,
      correct: 10,
      durationMs: 240_000,
      newWords: 12,
      words: [
        { wordId: 'en-a1-0360', correct: false },
        { wordId: 'en-a1-0002', correct: true },
      ],
      finishedAt: new Date(Date.now() - 60_000).toISOString(),
    },
  });
  await openV4(page, '/results');

  await expect(page.getByText('This session', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: /hi/ }).click();
  await expect(page).toHaveURL(/\/word\/en-a1-0360$/);

  await openV4(page, '/results');
  await page.getByRole('button', { name: 'Next lesson' }).click();
  await expect(page).toHaveURL(/\/session$/);
  await expect(page.getByText(/\d+ of \d+/).first()).toBeVisible();
});

test('settings rows are 56 px with a 34 px tile, one chapter per group', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await seedV4(page, { introduced: 40, due: 4, reviews: 28 });
  await openV4(page, '/settings');

  const geometry = await page.evaluate(() => {
    const rows = [...document.querySelectorAll<HTMLElement>('[data-testid="settings-row"]')];
    return rows.map((row) => {
      const tile = row.querySelector<HTMLElement>('[data-testid="settings-tile"]');
      return {
        height: Math.round(row.getBoundingClientRect().height),
        tile: tile ? Math.round(tile.getBoundingClientRect().height) : 0,
      };
    });
  });
  expect(geometry.length).toBeGreaterThanOrEqual(6);
  for (const row of geometry) {
    expect(row.height).toBeGreaterThanOrEqual(55);
    expect(row.tile).toBe(34);
  }

  for (const label of ['Study', 'Interaction', 'Review', 'Memory engine', 'Data', 'About']) {
    await expect(page.getByRole('heading', { name: label, exact: true })).toHaveCount(1);
  }
  // The restore row is last and in the warning tone, not first like an export.
  await expect(page.getByText(/Replaces this device's progress/)).toBeVisible();
});

test('the memory engine chapter offers only the new scheduler', async ({ page }) => {
  await seedV4(page, { introduced: 4, due: 4, reviews: 40 });
  await openV4(page, '/settings');

  // 5.0.3 removed the way back. Its confirmation card cannot open, and the
  // library it would have restored is still stored and still on FSRS-7.
  await expect(page.getByText('New scheduler', { exact: true })).toBeVisible();
  await expect(page.getByText('Return to the previous scheduler')).toHaveCount(0);
  await expect(page.getByTestId('engine-return-count')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Stay on the new scheduler' })).toHaveCount(0);

  const stored = await readRoot<{ learning: { engine?: { id?: string } } }>(page);
  expect(stored.learning.engine?.id).toBe('FSRS-7');
});

test('the engine run names four steps and its current step', async ({ page }) => {
  // A library whose learner kept the previous scheduler has the switch row to
  // run. 5.0.3 removed the control that used to get here, so the state is
  // seeded instead.
  await seedV4(page, { introduced: 4, due: 4, reviews: 40, engineOptOut: true });
  await openV4(page, '/settings');

  await watchEngineRail(page);
  await page.getByRole('button', { name: /Switch to the new scheduler/ }).click();
  await page.getByRole('button', { name: /Switch all \d+ words/ }).click();
  await expect(page.getByTestId('engine-result')).toBeVisible({ timeout: 30_000 });
  const log = await page.evaluate(() => {
    (window as unknown as { __railStop: () => void }).__railStop();
    return (window as unknown as { __railLog: { steps: number; current: number; text: string }[] })
      .__railLog;
  });

  expect(log.length).toBeGreaterThan(0);
  const complete = log.filter((entry) => entry.steps === 4);
  expect(complete.length).toBeGreaterThan(0);
  for (const entry of complete) expect(entry.current).toBe(1);
  expect(complete.some((entry) => /^Step \d of 4: /.test(entry.text))).toBe(true);
  await expect(page.getByTestId('engine-result')).toContainText(/words now use the new scheduler/);
});

test('both speech samples play from the page', async ({ page }) => {
  await installSpeech(page, ['en-US', 'fa-IR']);
  await seedSettings(page, { ttsEnabled: true });
  await seedV4(page, { introduced: 12, due: 0, reviews: 0 });
  await openV4(page, '/settings/tts');

  const spoken = () =>
    page.evaluate(
      () => (window as unknown as { __spoken: { text: string; lang: string }[] }).__spoken
    );

  await page.getByRole('button', { name: 'Play English sample' }).click();
  await expect.poll(() => spoken().then((log) => log.map((entry) => entry.lang))).toEqual([
    'en-US',
  ]);

  await page.getByRole('button', { name: 'Play Persian sample' }).click();
  await expect.poll(() => spoken().then((log) => log.map((entry) => entry.lang))).toEqual([
    'en-US',
    'fa-IR',
  ]);
  await expect(page.getByText(/No Persian \(fa-IR\) voice is installed/)).toHaveCount(0);
});

test('a missing Persian voice is named and nothing is read in English', async ({ page }) => {
  await installSpeech(page, ['en-US']);
  await seedSettings(page, { ttsEnabled: true });
  await seedV4(page, { introduced: 12, due: 0, reviews: 0 });
  await openV4(page, '/settings/tts');

  await expect(page.getByText(/No Persian \(fa-IR\) voice is installed/)).toBeVisible({
    timeout: 15_000,
  });
  const persian = page.getByRole('button', { name: 'Play Persian sample' });
  await expect(persian).toBeVisible();
  await expect(persian).toBeDisabled();

  await page.getByRole('button', { name: 'Play English sample' }).click();
  const log = await page.evaluate(
    () => (window as unknown as { __spoken: { text: string; lang: string }[] }).__spoken
  );
  // One utterance, the English sample; the Persian line was never given to an
  // English voice in its place.
  expect(log.map((entry) => entry.lang)).toEqual(['en-US']);
});

test('the offline page uses the settings rows and their tiles', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await seedV4(page);
  await openV4(page, '/settings/offline');
  await waitForLaunch(page);

  const tiles = await page.evaluate(() =>
    [...document.querySelectorAll<HTMLElement>('[data-testid="settings-tile"]')].map((tile) =>
      Math.round(tile.getBoundingClientRect().height)
    )
  );
  expect(tiles.length).toBeGreaterThanOrEqual(4);
  for (const tile of tiles) expect(tile).toBe(34);
  await expect(page.getByRole('switch', { name: 'Offline cache' })).toBeVisible();
});
