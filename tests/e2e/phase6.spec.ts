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
      // Volume 0 is the silent utterance that opens the speech engine on a tap;
      // nobody hears it, so the log of heard speech does not hold it.
      if ((utterance.volume ?? 1) !== 0) {
        target.__spoken.push({
          text: utterance.text,
          lang: utterance.lang,
          voice: utterance.voice?.voiceURI,
        });
      }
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

  await expect(page.getByText('Words started', { exact: true }).locator('..')).toContainText('40');
  await expect(page.getByText('Lessons done', { exact: true }).locator('..')).toContainText('8');
  await expect(page.getByText('Ready to review', { exact: true }).locator('..')).toContainText('4');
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

  // Memora now ships silent, so every playback switch starts off and turning
  // one on is the opt-in this test persists. The silence itself is asserted in
  // the last test of this file.
  const sound = page.getByRole('switch', { name: 'Quiz sound effects' });
  await expect(sound).not.toBeChecked();
  await sound.click();
  await expect(sound).toBeChecked();

  await page.getByRole('button', { name: /Text-to-Speech/ }).click();
  await expect(page).toHaveURL(/\/settings\/tts$/);
  const speech = page.getByRole('switch', { name: 'Text-to-Speech', exact: true });
  const whole = page.getByRole('switch', { name: 'Read Entire Card' });
  const auto = page.getByRole('switch', { name: 'Automatic Playback' });
  await speech.click();
  await whole.click();
  await auto.click();
  await expect(speech).toBeChecked();
  await expect(whole).toBeChecked();
  await expect(auto).toBeChecked();

  await page.reload();
  await waitForLaunch(page);
  await expect(page.getByRole('switch', { name: 'Text-to-Speech', exact: true })).toBeChecked();
  await expect(page.getByRole('switch', { name: 'Read Entire Card' })).toBeChecked();
  await expect(page.getByRole('switch', { name: 'Automatic Playback' })).toBeChecked();
  await expect
    .poll(() =>
      page.evaluate(() => {
        const raw = localStorage.getItem('memory:settings');
        return raw ? (JSON.parse(raw) as { soundEnabled?: boolean; ttsAutoPlay?: boolean }) : null;
      })
    )
    .toMatchObject({ soundEnabled: true, ttsAutoPlay: true });

  // An opt-in can be taken back, and off survives a reload too.
  await page.goto('/settings');
  await waitForLaunch(page);
  await page.getByRole('switch', { name: 'Quiz sound effects' }).click();
  await expect(page.getByRole('switch', { name: 'Quiz sound effects' })).not.toBeChecked();
  await page.reload();
  await waitForLaunch(page);
  await expect(page.getByRole('switch', { name: 'Quiz sound effects' })).not.toBeChecked();
  await expect
    .poll(() =>
      page.evaluate(() => {
        const raw = localStorage.getItem('memory:settings');
        return raw ? (JSON.parse(raw) as { soundEnabled?: boolean }) : null;
      })
    )
    .toMatchObject({ soundEnabled: false });
});

test('speech is silent when muted and names a missing Persian voice', async ({ page }) => {
  await page.addInitScript(fakeSpeechScript, { fail: false });
  await seedV4(page, { introduced: 12, due: 0, reviews: 0 });
  await openV4(page, '/settings/tts');

  const speech = page.getByRole('switch', { name: 'Text-to-Speech', exact: true });
  // Speech is off by default, so the preview refuses before any utterance exists.
  await expect(speech).not.toBeChecked();
  await page.getByRole('button', { name: /Preview voices/ }).click();
  await expect(page.getByText('Text-to-Speech is off. Turn it on to preview the voices.')).toBeVisible();
  expect(await spoken(page)).toHaveLength(0);

  await speech.click();
  await expect(speech).toBeChecked();
  await page.getByRole('button', { name: /Preview voices/ }).click();
  // The Voices chapter states the missing voice before any tap, and the preview
  // adds the controller's own sentence after one: the same fact, twice on screen.
  await expect(
    page.getByText('No Persian (fa-IR) voice is installed on this device.').first()
  ).toBeVisible();
  const heard = await spoken(page);
  expect(heard).toHaveLength(1);
  expect(heard[0].lang).toBe('en-US');
  expect(heard[0].voice).toBe('fake-en-us');
});

test('an async speech failure is shown on the card control', async ({ page }) => {
  await page.addInitScript(fakeSpeechScript, { fail: true });
  await seedV4(page, { introduced: 12, due: 0, reviews: 0 });
  // Speech ships off, and an off button is disabled by design; opt in first so
  // the failure path is the thing under test.
  await openV4(page, '/settings/tts');
  await page.getByRole('switch', { name: 'Text-to-Speech', exact: true }).click();
  // `openV4` loads the document again, so the switch's write must land first.
  await expect
    .poll(() =>
      page.evaluate(() => {
        const raw = localStorage.getItem('memory:settings');
        return raw ? (JSON.parse(raw) as { ttsEnabled?: boolean }) : null;
      })
    )
    .toMatchObject({ ttsEnabled: true });
  await openV4(page, '/word/en-a1-0360');

  await page.getByRole('button', { name: 'Play pronunciation' }).click();
  await expect(page.getByText('The speech engine could not play this card.')).toBeVisible();
});

test('a card reads itself on open, and the button reads it again', async ({
  page,
}) => {
  await page.addInitScript(fakeSpeechScript, { fail: false });
  await seedV4(page, { introduced: 12, due: 4, reviews: 0 });
  await openV4(page, '/settings/tts');

  // Speech is opted in here so the test is about the read, not about the mute
  // that ships as the default. Automatic playback stays off: since 5.0.6 the
  // session card reads itself whenever speech is on, and that switch now speaks
  // for listening practice, where the prompt appears without a card.
  await page.getByRole('switch', { name: 'Text-to-Speech', exact: true }).click();
  await expect(page.getByRole('switch', { name: 'Automatic Playback' })).not.toBeChecked();
  // The next line reloads the document; wait for the write it must read back.
  await expect
    .poll(() =>
      page.evaluate(() => {
        const raw = localStorage.getItem('memory:settings');
        return raw ? (JSON.parse(raw) as { ttsEnabled?: boolean }) : null;
      })
    )
    .toMatchObject({ ttsEnabled: true });
  await openV4(page, '/review');
  await page.getByRole('button', { name: 'Review 4 words' }).click();
  await expect(page).toHaveURL(/\/session$/);
  // The card opened, so it read its word: one utterance, before any press.
  await expect.poll(() => spoken(page)).toHaveLength(1);
  const headword = await page.getByTestId('vocab-headword').innerText();
  expect((await spoken(page))[0].text).toBe(headword);

  // The button reads the same word again, on demand.
  await page.getByRole('button', { name: /Play (the word|pronunciation)/ }).first().click();
  await expect.poll(() => spoken(page)).toHaveLength(2);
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
  // Off is the default now, so silence needs no toggle at all.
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
  // The cue is opt-in, so the learner turns it on first.
  await openV4(page, '/settings');
  await page.getByRole('switch', { name: 'Quiz sound effects' }).click();
  // `openV4` reloads the document, so the opt-in has to be stored first.
  await expect
    .poll(() =>
      page.evaluate(() => {
        const raw = localStorage.getItem('memory:settings');
        return raw ? (JSON.parse(raw) as { soundEnabled?: boolean }) : null;
      })
    )
    .toMatchObject({ soundEnabled: true });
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

test('a default profile answers silently and speaks nothing', async ({ page }) => {
  // The point of this branch: no stored preference, no opt-in, no sound — no
  // answer cue and no utterance, and Settings says so before anything is pressed.
  await page.addInitScript(fakeSpeechScript, { fail: false });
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
  await expect(page).toHaveURL(/\/session$/);
  await page.getByRole('button', { name: 'Show answer' }).click();
  await page.getByRole('button', { name: /^Good/ }).click();
  await page.waitForTimeout(600);

  expect(
    await page.evaluate(() => (window as unknown as { __audioPlays: number }).__audioPlays)
  ).toBe(0);
  expect(await spoken(page)).toHaveLength(0);

  // Both switches show the truth, so the silence is a setting and not a bug.
  await openV4(page, '/settings');
  await expect(page.getByRole('switch', { name: 'Quiz sound effects' })).not.toBeChecked();
  await expect(page.getByRole('button', { name: /Text-to-Speech/ })).toContainText('Off');
});
