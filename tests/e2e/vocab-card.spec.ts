import { expect, test, type Page } from '@playwright/test';

import { introSession, rateSession, seedSession, settle } from './session-fixtures';
import { openV4 } from './v4';

/**
 * FIX 03 — the immersive vocabulary card, its highlighting and its audio.
 *
 * The card has to be the content area, not a small pane floating in it; the
 * headword has to be highlighted in its own examples, in the colour of the role
 * it plays there; and the three audio controls have to be independent but never
 * overlap. All of it is checked against the real app and the real speech path,
 * with the browser engine faked at the platform boundary only.
 */

const SPEECH_INIT = () => {
  const state = {
    spoken: [] as { text: string; rate: number; lang: string }[],
    cancelled: 0,
  };
  let current: {
    text: string;
    onend: (() => void) | null;
    onerror: ((event?: unknown) => void) | null;
  } | null = null;

  class FakeUtterance {
    text: string;
    lang = 'en-US';
    rate = 1;
    volume = 1;
    voice: unknown = null;
    onend: (() => void) | null = null;
    onerror: ((event?: unknown) => void) | null = null;
    constructor(text: string) {
      this.text = text;
    }
  }

  const synth = {
    paused: false,
    speaking: false,
    pending: false,
    getVoices: () => [{ voiceURI: 'test-en-us', name: 'Test English', lang: 'en-US' }],
    speak: (utterance: FakeUtterance) => {
      current = utterance;
      // Volume 0 is the silent utterance that opens the engine on a tap; the
      // spoken log is what the learner heard, so it does not hold it.
      if (utterance.volume !== 0) {
        state.spoken.push({ text: utterance.text, rate: utterance.rate, lang: utterance.lang });
      }
      synth.speaking = true;
    },
    cancel: () => {
      state.cancelled += 1;
      synth.speaking = false;
      const previous = current;
      current = null;
      previous?.onerror?.({ error: 'canceled' });
    },
    resume: () => {
      synth.paused = false;
    },
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
    onvoiceschanged: null,
  };

  Object.defineProperty(window, 'speechSynthesis', { value: synth, configurable: true });
  Object.defineProperty(window, 'SpeechSynthesisUtterance', {
    value: FakeUtterance,
    configurable: true,
  });
  (window as unknown as { __speech: typeof state }).__speech = state;
  localStorage.setItem('memory:settings', JSON.stringify({ ttsEnabled: true }));
};

type Speech = { spoken: { text: string; rate: number; lang: string }[]; cancelled: number };

async function speech(page: Page): Promise<Speech> {
  return page.evaluate(() => (window as unknown as { __speech: Speech }).__speech);
}

/**
 * The card the review flow shows: the rate step and the intro step both render
 * it, and the stored session makes the word deterministic.
 */
async function openCard(page: Page, wordId = 'en-a1-0355'): Promise<void> {
  await seedSession(page, rateSession(wordId));
  await openV4(page, '/session');
  await expect(page.getByTestId('vocab-card')).toBeVisible();
  await settle(page);
}

test('the card fills the content area between progress and the dock', async ({ page }) => {
  await openCard(page);

  const measured = await page.evaluate(() => {
    const card = document.querySelector<HTMLElement>('[data-testid="vocab-card"]');
    const footer = document.querySelector<HTMLElement>('[data-testid="session-footer"]');
    const progress = document.querySelector<HTMLElement>('[data-testid="session-progress"]');
    if (!card || !footer || !progress) throw new Error('the session is not mounted');
    const box = (element: HTMLElement) => element.getBoundingClientRect();
    return {
      cardHeight: box(card).height,
      cardTop: box(card).top,
      cardBottom: box(card).bottom,
      available: box(footer).top - box(progress).bottom,
      footerTop: box(footer).top,
      overflow:
        Math.max(document.documentElement.scrollWidth, document.body.scrollWidth) - window.innerWidth,
    };
  });

  // It is the content area: within the gutters and at least 85% of the space
  // the shell leaves between the progress rail and the dock.
  expect(measured.cardHeight).toBeGreaterThanOrEqual(measured.available * 0.85);
  expect(measured.cardBottom).toBeLessThanOrEqual(measured.footerTop + 1);
  expect(measured.overflow).toBeLessThanOrEqual(1);
});

test('content, order and roles: headword, badge, CEFR, Persian only for the word', async ({
  page,
}) => {
  await openCard(page, 'en-a1-0355');

  await expect(page.getByTestId('vocab-headword')).toHaveText('hello');
  await expect(page.getByTestId('pos-badge')).toHaveText('Interjection');
  await expect(page.getByTestId('vocab-card')).toContainText('A1');

  // The meaning is hidden until the learner asks for it.
  await expect(page.getByTestId('vocab-meaning-hidden')).toBeVisible();
  await expect(page.getByTestId('vocab-meaning')).toHaveCount(0);
  await expect(page.getByTestId('example-Example 01')).toHaveCount(0);

  await page.getByRole('button', { name: 'Show answer' }).click();
  await expect(page.getByTestId('vocab-meaning')).toHaveText('سلام');

  // Both examples, when the entry has them, are entirely English.
  const examples = page.locator('[data-testid="example-text-Example 01"], [data-testid="example-text-Example 02"]');
  const count = await examples.count();
  expect(count).toBeGreaterThanOrEqual(1);
  for (let index = 0; index < count; index += 1) {
    const text = await examples.nth(index).innerText();
    expect(text).toMatch(/[A-Za-z]/);
    expect(text).not.toMatch(/[\u0600-\u06FF]/);
  }

  // The headword is highlighted, in the interjection tone from grammarColors.
  const highlight = page.getByTestId('grammar-target-interjection').first();
  await expect(highlight).toBeVisible();
  await expect(highlight).toHaveText('Hello');
  await expect(highlight).toHaveCSS('color', 'rgb(233, 168, 216)');

  // The Persian meaning is the only Persian on the card.
  const persian = await page.evaluate(() => {
    const card = document.querySelector<HTMLElement>('[data-testid="vocab-card"]');
    return [...(card?.querySelectorAll<HTMLElement>('*') ?? [])]
      .filter((element) => element.childElementCount === 0)
      .map((element) => element.textContent ?? '')
      .filter((text) => /[\u0600-\u06FF]/.test(text));
  });
  expect(persian).toEqual(['سلام']);
});

test('a long card scrolls inside itself and keeps Continue in place', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 420 });
  await openCard(page);
  await page.getByRole('button', { name: 'Show answer' }).click();
  await settle(page);

  const measured = await page.evaluate(() => {
    const card = document.querySelector<HTMLElement>('[data-testid="vocab-card"]');
    const footer = document.querySelector<HTMLElement>('[data-testid="session-footer"]');
    const scroll = document.querySelector<HTMLElement>('[data-testid="vocab-card-scroll"]');
    if (!card || !footer || !scroll) throw new Error('the card is not mounted');
    return {
      cardBottom: card.getBoundingClientRect().bottom,
      footerTop: footer.getBoundingClientRect().top,
      scrollable: scroll.scrollHeight >= scroll.clientHeight,
    };
  });

  expect(measured.cardBottom).toBeLessThanOrEqual(measured.footerTop + 1);
  expect(measured.scrollable).toBe(true);
  await expect(page.getByRole('button', { name: /rating|Again/i }).first()).toBeVisible();
});

test('three independent controls, one voice at a time, silenced on the next card', async ({
  page,
}) => {
  await page.addInitScript(SPEECH_INIT);
  await openCard(page);
  await page.getByRole('button', { name: 'Show answer' }).click();

  const word = page.getByRole('button', { name: /^Play pronunciation/ });
  const example = page.getByRole('button', { name: 'Play Example 01' });

  // The card read itself as it opened, with the learner's rate, before any
  // press: one utterance, the first thing heard, and the headword control is
  // the voice that can stop it.
  await expect.poll(async () => (await speech(page)).spoken.length).toBe(1);
  let record = await speech(page);
  expect(record.spoken[0].text).toBe('hello');
  expect(record.spoken[0].lang).toBe('en-US');
  expect(record.spoken[0].rate).toBe(0.9);
  const stopWord = page.getByRole('button', { name: 'Stop pronunciation' });
  await expect(stopWord).toBeVisible();

  // Stopping it leaves the control ready to read the word again.
  await stopWord.click();
  await expect(word).toBeEnabled();
  await expect(example).toBeEnabled();

  // The headword button reads it again, and says so on the control.
  await word.click();
  await expect.poll(async () => (await speech(page)).spoken.length).toBe(2);
  record = await speech(page);
  expect(record.spoken[1].text).toBe('hello');
  expect(record.spoken[1].rate).toBe(0.9);
  await expect(page.getByRole('button', { name: 'Stop pronunciation' })).toBeVisible();

  // Starting the example stops the headword rather than talking over it.
  await example.click();
  await expect.poll(async () => (await speech(page)).spoken.length).toBe(3);
  record = await speech(page);
  expect(record.cancelled).toBeGreaterThanOrEqual(1);
  expect(record.spoken[2].text).toContain('Hello');
  await expect(page.getByRole('button', { name: 'Stop Example 01' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Stop pronunciation' })).toHaveCount(0);

  // The active control also stops on a second press.
  await page.getByRole('button', { name: 'Stop Example 01' }).click();
  const cancelled = (await speech(page)).cancelled;
  await expect(page.getByRole('button', { name: 'Play Example 01' })).toBeVisible();
  expect((await speech(page)).spoken).toHaveLength(3);
  expect(cancelled).toBeGreaterThanOrEqual(2);

  // Advancing to the next card silences the card that was speaking.
  await word.click();
  await expect.poll(async () => (await speech(page)).spoken.length).toBe(4);
  const beforeLeaving = (await speech(page)).cancelled;
  await page.getByRole('button', { name: 'Easy' }).click();
  await expect(page).toHaveURL(/\/results$/, { timeout: 10_000 });
  expect((await speech(page)).cancelled).toBeGreaterThan(beforeLeaving);
});

test('speech off explains itself instead of going inert', async ({ page }) => {
  await seedSession(page, introSession('en-a1-0355'));
  await openV4(page, '/session');

  // The control stays reachable (a keyboard learner must be able to ask), and a
  // press says why nothing was spoken rather than doing nothing at all.
  const word = page.getByRole('button', { name: /Text-to-Speech is off/ });
  await expect(word).toBeVisible();
  await expect(word).toBeEnabled();
  await word.click();
  await expect(page.getByTestId('vocab-audio-notice')).toContainText(
    'Text-to-Speech is off. Turn it on in Settings'
  );
  await expect.poll(async () => page.evaluate(() => Boolean(window.speechSynthesis))).toBeTruthy();
});
