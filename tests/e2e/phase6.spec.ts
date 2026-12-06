import { expect, test, type Page } from '@playwright/test';
import { openV4, seedV4, waitForLaunch } from './v4';

test.use({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });

function fakeSpeechScript({ fail = false }: { fail?: boolean } = {}) {
  const target = window as unknown as {
    __spoken: { text: string; lang: string; voice?: string }[];
  };
  target.__spoken = [];
  const voices = [
    {
      voiceURI: 'fake-en-us',
      name: 'Fake English',
      lang: 'en-US',
      localService: true,
      default: true,
    },
  ];
  // Headless Chromium has no platform SpeechSynthesisVoice objects. The real
  // expo-speech adapter assigns the selected voice, so allow that assignment
  // for the fake catalogue while retaining the same interface in the stub.
  Object.defineProperty(SpeechSynthesisUtterance.prototype, 'voice', {
    configurable: true,
    get(this: SpeechSynthesisUtterance & { __fakeVoice?: unknown }) {
      return this.__fakeVoice ?? null;
    },
    set(this: SpeechSynthesisUtterance & { __fakeVoice?: unknown }, value: unknown) {
      this.__fakeVoice = value;
    },
  });
  const synth = {
    getVoices: () => voices,
    speak: (utterance: SpeechSynthesisUtterance) => {
      target.__spoken.push({
        text: utterance.text,
        lang: utterance.lang,
        voice: utterance.voice?.voiceURI,
      });
      setTimeout(() => {
        if (fail) utterance.onerror?.(new Event('error') as SpeechSynthesisErrorEvent);
        else utterance.onend?.(new Event('end') as SpeechSynthesisEvent);
      }, 5);
    },
    cancel: () => {},
    pause: () => {},
    resume: () => {},
    speaking: false,
    onvoiceschanged: null,
  };
  Object.defineProperty(window, 'speechSynthesis', {
    configurable: true,
    value: synth as unknown as SpeechSynthesis,
  });
}

async function spoken(page: Page) {
  return page.evaluate(
    () =>
      (window as unknown as { __spoken: { text: string; lang: string; voice?: string }[] })
        .__spoken
  );
}

test('Settings reports the v4 course and the live haptics preference', async ({ page }) => {
  await seedV4(page, { introduced: 40, due: 4, overdue: 0, reviews: 28 });
  await openV4(page, '/settings');

  await expect(page.getByText('Words', { exact: true }).locator('..')).toContainText('40');
  await expect(page.getByText('Lessons', { exact: true }).locator('..')).toContainText('8');
  await expect(page.getByText('Due', { exact: true }).locator('..')).toContainText('4');
  await expect(page.getByText('Cards', { exact: true })).toHaveCount(0);
  await expect(page.getByText('Decks', { exact: true })).toHaveCount(0);
  await expect(page.getByText('Scheduler', { exact: true })).toHaveCount(0);

  // The repair lock is cleared now that the iOS web layer has been confirmed on
  // hardware, so the row states the feature plainly and the switch follows the
  // stored preference instead of a locked "off".
  await expect(
    page.getByText('Tactile feedback for navigation, actions and learning interactions.')
  ).toBeVisible();
  const haptics = page.getByRole('switch', { name: 'Haptic feedback' });
  await expect(haptics).toBeEnabled();
  await expect(haptics).toBeChecked();
  await haptics.click();
  await expect(haptics).not.toBeChecked();
});

test('sound, speech, card-reading and autoplay switches survive a reload', async ({ page }) => {
  await seedV4(page, { introduced: 40, due: 4, reviews: 28 });
  await openV4(page, '/settings');

  const sound = page.getByRole('switch', { name: 'Quiz sound effects' });
  await expect(sound).toBeChecked();
  await sound.click();
  await expect(sound).not.toBeChecked();

  await page.getByRole('button', { name: /Text-to-Speech/ }).click();
  await expect(page).toHaveURL(/\/settings\/tts$/);
  const speech = page.getByRole('switch', { name: 'Text-to-Speech', exact: true });
  const whole = page.getByRole('switch', { name: 'Read Entire Card' });
  const auto = page.getByRole('switch', { name: 'Automatic Playback' });
  await speech.click();
  await whole.click();
  await auto.click();
  await expect(speech).not.toBeChecked();
  await expect(whole).toBeChecked();
  await expect(auto).not.toBeChecked();

  await page.reload();
  await waitForLaunch(page);
  await expect(page.getByRole('switch', { name: 'Text-to-Speech', exact: true })).not.toBeChecked();
  await expect(page.getByRole('switch', { name: 'Read Entire Card' })).toBeChecked();
  await expect(page.getByRole('switch', { name: 'Automatic Playback' })).not.toBeChecked();
  await expect
    .poll(() =>
      page.evaluate(() => {
        const raw = localStorage.getItem('memory:settings');
        return raw ? (JSON.parse(raw) as { soundEnabled?: boolean; ttsAutoPlay?: boolean }) : null;
      })
    )
    .toMatchObject({ soundEnabled: false, ttsAutoPlay: false });
});

test('speech is silent when muted and names a missing Persian voice', async ({ page }) => {
  await page.addInitScript(fakeSpeechScript, { fail: false });
  await seedV4(page, { introduced: 12, due: 0, reviews: 0 });
  await openV4(page, '/settings/tts');

  const speech = page.getByRole('switch', { name: 'Text-to-Speech', exact: true });
  await speech.click();
  await expect(speech).not.toBeChecked();
  await page.getByRole('button', { name: /Preview voices/ }).click();
  await expect(page.getByText('Text-to-Speech is off. Turn it on to preview the voices.')).toBeVisible();
  expect(await spoken(page)).toHaveLength(0);

  await speech.click();
  await expect(speech).toBeChecked();
  await page.getByRole('button', { name: /Preview voices/ }).click();
  await expect(
    page.getByText('No Persian (fa-IR) voice is installed on this device.')
  ).toBeVisible();
  const heard = await spoken(page);
  expect(heard).toHaveLength(1);
  expect(heard[0].lang).toBe('en-US');
  expect(heard[0].voice).toBe('fake-en-us');
});

test('an async speech failure is shown on the card control', async ({ page }) => {
  await page.addInitScript(fakeSpeechScript, { fail: true });
  await seedV4(page, { introduced: 12, due: 0, reviews: 0 });
  await openV4(page, '/word/en-a1-0001');

  await page.getByRole('button', { name: 'Play pronunciation' }).click();
  await expect(page.getByText('The speech engine could not play this card.')).toBeVisible();
});

test('automatic playback off leaves a new card silent until the button is pressed', async ({
  page,
}) => {
  await page.addInitScript(fakeSpeechScript, { fail: false });
  await seedV4(page, { introduced: 12, due: 4, reviews: 0 });
  await openV4(page, '/settings/tts');

  await page.getByRole('switch', { name: 'Automatic Playback' }).click();
  await openV4(page, '/review');
  await page.getByRole('button', { name: 'Review 4 words' }).click();
  await expect(page).toHaveURL(/\/session$/);
  await page.waitForTimeout(500);
  expect(await spoken(page)).toHaveLength(0);
});

test('answer sounds are silent when the sound switch is off and play when it is on', async ({
  page,
}) => {
  await page.addInitScript(() => {
    const target = window as unknown as { __audioPlays: number };
    target.__audioPlays = 0;
    HTMLMediaElement.prototype.play = function play() {
      target.__audioPlays += 1;
      return Promise.resolve();
    };
  });
  await seedV4(page, { introduced: 12, due: 4, reviews: 0 });
  await openV4(page, '/settings');
  await page.getByRole('switch', { name: 'Quiz sound effects' }).click();
  await openV4(page, '/review');
  await page.getByRole('button', { name: 'Review 4 words' }).click();
  await page.getByRole('button', { name: 'Show answer' }).click();
  await page.getByRole('button', { name: /^Good/ }).click();
  await page.waitForTimeout(400);
  expect(
    await page.evaluate(() => (window as unknown as { __audioPlays: number }).__audioPlays)
  ).toBe(0);
});

test('answer sounds play while the sound switch is on', async ({ page }) => {
  await page.addInitScript(() => {
    const target = window as unknown as { __audioPlays: number };
    target.__audioPlays = 0;
    HTMLMediaElement.prototype.play = function play() {
      target.__audioPlays += 1;
      return Promise.resolve();
    };
  });
  await seedV4(page, { introduced: 12, due: 4, reviews: 0 });
  await openV4(page, '/review');
  await page.getByRole('button', { name: 'Review 4 words' }).click();
  await page.getByRole('button', { name: 'Show answer' }).click();
  await page.getByRole('button', { name: /^Good/ }).click();
  await expect
    .poll(() =>
      page.evaluate(() => (window as unknown as { __audioPlays: number }).__audioPlays)
    )
    .toBeGreaterThan(0);
});
