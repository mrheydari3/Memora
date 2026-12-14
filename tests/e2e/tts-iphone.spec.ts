import { expect, test, type Page } from '@playwright/test';
import type { Step } from '../../services/engines/types';
import { openV4, seedV4, waitForLaunch } from './v4';
import { rateSession, seedSession } from './session-fixtures';

/**
 * Text-to-Speech on an iPhone, against the real bundle.
 *
 * The bug this guards was iOS-only: sound was on, the switch was on, the tap
 * landed, and the phone stayed silent with no error anywhere. Two things the
 * device does that a desktop browser does not are modelled here, because a real
 * iPhone cannot be driven from this suite:
 *
 *   1. the voice catalogue is empty on the first read and arrives later, on
 *      `voiceschanged` (the Web Speech API says `getVoices()` returns an empty
 *      list while the list is not yet known);
 *   2. the first `speak()` must be issued in the same task as the trusted
 *      gesture. WebKit drops an utterance started from a timer or an async
 *      callback — "no sound and no error" — so a request that first waits for
 *      the voice list, or for anything else, is lost. After one utterance has
 *      started from a tap, later ones from timers play normally, which is what
 *      `unlocked` models; that is also why automatic playback may stay silent
 *      until the learner taps once.
 *
 * 5.0.6 adds the third device rule, and it is the one that made a card silent:
 * nothing in the session spoke when a card opened, and even a card that did
 * would have been refused by WebKit, because an open is not a gesture. The app
 * now spends the learner's first tap on one silent utterance that opens the
 * engine, and reads each card once as it opens. The unlock is logged apart from
 * the spoken words, so "what did the learner hear" stays a strict list.
 *
 * What is real: the exported/dev app bundle, the settings store and its gate,
 * the TTS controller, the AudioButton, the native-switch haptic overlay, the
 * word route and the taps themselves. What is mocked: `window.speechSynthesis`
 * and its voice objects, exactly as `phase6.spec.ts` already does, because a
 * headless browser has no platform voice to hand out. The mock records every
 * `speak()` with the text, the language and voice it carried, and whether it
 * was still inside the gesture — so the assertions are about what the app
 * actually asked the engine to say, and when.
 */

const IPHONE_UA =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 27_2 like Mac OS X) AppleWebKit/621.1.15 (KHTML, like Gecko) Version/27.2 Mobile/15E148 Safari/604.1';

test.use({
  userAgent: IPHONE_UA,
  hasTouch: true,
  viewport: { width: 393, height: 852 },
  reducedMotion: 'reduce',
});

type Spoken = {
  text: string;
  lang: string;
  voice: string | null;
  inGesture: boolean;
};

type SpeechLog = {
  spoken: Spoken[];
  dropped: { reason: string; text: string }[];
  cancels: number;
  resumes: number;
  hapticToggles: number;
  /** Silently spoken utterances — the ones that open the engine. */
  silent: number;
};

type SpeechHarness = {
  pause: () => void;
  resumed: () => number;
  /** Whether the app has already read the catalogue (it reads on mount). */
  ready: () => boolean;
};

declare global {
  interface Window {
    __speech: SpeechLog;
    __speechHarness: SpeechHarness;
  }
}

/**
 * The iOS speech engine, installed before the bundle runs.
 *
 * `speak()` is refused the way WebKit refuses it: silently, and before the
 * engine considers the utterance, when the first call comes from a later task
 * than the tap, when the engine is paused (what iOS leaves behind after the page
 * is backgrounded), or when the text is blank.
 */
function installIosSpeechModel() {
  const log: SpeechLog = {
    spoken: [],
    dropped: [],
    cancels: 0,
    resumes: 0,
    hapticToggles: 0,
    silent: 0,
  };
  window.__speech = log;

  const catalogue = [
    { voiceURI: 'iphone-voice-en-US', name: 'Samantha', lang: 'en-US', localService: true },
    { voiceURI: 'iphone-voice-fa-IR', name: 'Dariush', lang: 'fa-IR', localService: true },
  ];

  let voices: typeof catalogue = [];
  let reading = false;
  let paused = false;
  let unlocked = false;
  let inGesture = false;
  let cancelledInTurn = false;
  let speaking = false;

  /** iOS fills the catalogue a moment after the first read, not before it. */
  const startReading = () => {
    if (reading || voices.length > 0) return;
    reading = true;
    setTimeout(() => {
      voices = catalogue.slice();
      synth.onvoiceschanged?.();
    }, 180);
  };

  // A headless browser has no platform SpeechSynthesisVoice to assign, so the
  // model keeps the assignment the adapter makes and reads it back.
  Object.defineProperty(SpeechSynthesisUtterance.prototype, 'voice', {
    configurable: true,
    get(this: SpeechSynthesisUtterance & { __modelVoice?: unknown }) {
      return this.__modelVoice ?? null;
    },
    set(this: SpeechSynthesisUtterance & { __modelVoice?: unknown }, value: unknown) {
      this.__modelVoice = value;
    },
  });

  const synth = {
    getVoices: () => {
      startReading();
      return voices.slice();
    },
    speak(utterance: SpeechSynthesisUtterance) {
      const text = utterance.text ?? '';
      const reason = !text.trim()
        ? 'blank-text'
        : !inGesture && !unlocked
          ? 'outside-the-tap'
          : paused
            ? 'engine-paused'
            : cancelledInTurn
              ? 'cancelled-in-the-same-turn'
              : null;
      if (reason) {
        log.dropped.push({ reason, text });
        return;
      }
      unlocked = true;
      // A zero-volume utterance is the unlock: the engine counts it, the learner
      // does not hear it. It is logged apart so `spoken` stays what was heard.
      if ((utterance.volume ?? 1) === 0) {
        log.silent += 1;
        return;
      }
      speaking = true;
      const assigned = (utterance as SpeechSynthesisUtterance & {
        __modelVoice?: { voiceURI?: string };
      }).__modelVoice;
      log.spoken.push({
        text,
        lang: utterance.lang,
        voice: assigned?.voiceURI ?? null,
        inGesture,
      });
      setTimeout(() => {
        speaking = false;
        utterance.onend?.(new Event('end') as SpeechSynthesisEvent);
      }, 10);
    },
    cancel() {
      log.cancels += 1;
      cancelledInTurn = true;
      speaking = false;
      // The engine settles its queue before the next turn; a `speak()` issued
      // in the same turn as a cancel is the call iOS drops.
      setTimeout(() => {
        cancelledInTurn = false;
      }, 0);
    },
    pause() {
      paused = true;
    },
    resume() {
      log.resumes += 1;
      paused = false;
    },
    get speaking() {
      return speaking;
    },
    get paused() {
      return paused;
    },
    onvoiceschanged: null as (() => void) | null,
  };

  Object.defineProperty(window, 'speechSynthesis', {
    configurable: true,
    value: synth as unknown as SpeechSynthesis,
  });

  // A trusted press is a gesture for the rest of its own task. The flag is
  // released on the next task, so a `speak()` that waited for a timer, a
  // `voiceschanged` event or any other later task is outside it — the rule the
  // utterance used to die on.
  const enterGesture = () => {
    inGesture = true;
    setTimeout(() => {
      inGesture = false;
    }, 0);
  };
  for (const type of ['pointerdown', 'pointerup', 'touchend', 'click']) {
    document.addEventListener(type, enterGesture, true);
  }

  // The native switch under the button: proof the haptic layer saw the same tap.
  document.addEventListener(
    'change',
    (event) => {
      const target = event.target as HTMLElement | null;
      if (target?.getAttribute?.('data-memora-haptic') === 'switch') log.hapticToggles += 1;
    },
    true
  );

  window.__speechHarness = {
    pause: () => {
      paused = true;
    },
    resumed: () => log.resumes,
    ready: () => voices.length > 0,
  };
}

async function seedSettings(page: Page, settings: Record<string, unknown>) {
  await page.addInitScript(
    ({ key, value }) => {
      if (!localStorage.getItem(key)) localStorage.setItem(key, value);
    },
    { key: 'memory:settings', value: JSON.stringify(settings) }
  );
}

const speech = (page: Page) => page.evaluate(() => window.__speech);

test.beforeEach(async ({ page }) => {
  await page.addInitScript(installIosSpeechModel);
});

test('the speaker on a word speaks inside the tap, on an iPhone', async ({ page }) => {
  await seedSettings(page, { ttsEnabled: true });
  await seedV4(page, { introduced: 12, due: 0, reviews: 0 });
  await openV4(page, '/word/en-a1-0360');
  // The screen reads the voices as it mounts, before anyone can tap: that is
  // what keeps the utterance inside the tap below. A learner cannot out-tap a
  // load that starts at mount, and the wait is how this test states that.
  await expect
    .poll(() => page.evaluate(() => window.__speechHarness.ready()), {
      message: 'the screen never read the voice catalogue before the tap',
    })
    .toBe(true);

  const button = page.getByRole('button', { name: 'Play pronunciation' });
  await expect(button).toBeVisible();
  await button.tap();

  // The engine must be asked at all, and then it must accept: a refused
  // utterance is silence with no error anywhere on the screen.
  await expect
    .poll(() => speech(page).then((log) => log.spoken.length + log.dropped.length), {
      message: 'the tap never reached the speech engine',
    })
    .toBeGreaterThan(0);

  const log = await speech(page);
  expect(log.dropped, `the engine refused it: ${JSON.stringify(log.dropped)}`).toEqual([]);
  expect(log.spoken[0]).toMatchObject({
    text: 'hi',
    lang: 'en-US',
    voice: 'iphone-voice-en-US',
    // The utterance exists before the tap ends. This single field is the bug.
    inGesture: true,
  });
  // The same tap reached the native switch and the switch ticked: the haptics
  // layer did not eat the press that speech needs.
  expect(log.hapticToggles).toBeGreaterThan(0);
  await expect(page.getByText(/unavailable|No .* voice is installed/)).toHaveCount(0);
});

test('an engine left paused by the background is resumed before it speaks', async ({ page }) => {
  await seedSettings(page, { ttsEnabled: true });
  await seedV4(page, { introduced: 12, due: 0, reviews: 0 });
  await openV4(page, '/word/en-a1-0002');
  await expect
    .poll(() => page.evaluate(() => window.__speechHarness.ready()))
    .toBe(true);
  await page.evaluate(() => window.__speechHarness.pause());

  await page.getByRole('button', { name: 'Play pronunciation' }).tap();

  await expect
    .poll(() => page.evaluate(() => window.__speechHarness.resumed()), {
      message: 'a paused engine was left paused',
    })
    .toBeGreaterThan(0);
  const log = await speech(page);
  expect(log.dropped, `the engine refused it: ${JSON.stringify(log.dropped)}`).toEqual([]);
  expect(log.spoken.length).toBeGreaterThan(0);
});

test('the settings preview speaks the front and then the back', async ({ page }) => {
  await seedSettings(page, { ttsEnabled: true, ttsReadWholeCard: true });
  await seedV4(page, { introduced: 12, due: 0, reviews: 0 });
  await openV4(page, '/settings/tts');
  await expect
    .poll(() => page.evaluate(() => window.__speechHarness.ready()))
    .toBe(true);

  await page.getByRole('button', { name: /Preview voices/ }).tap();

  await expect
    .poll(() => speech(page).then((log) => log.spoken.length), {
      message: 'the preview never reached the speech engine',
    })
    .toBeGreaterThanOrEqual(2);
  const log = await speech(page);
  expect(log.dropped, `the engine refused it: ${JSON.stringify(log.dropped)}`).toEqual([]);
  expect(log.spoken.slice(0, 2).map((entry) => entry.lang)).toEqual(['en-US', 'fa-IR']);
});

/**
 * A two-card review, so a rating opens a second card. Both words are in the
 * seeded library, and the tap that opens the session is the tap that unlocks
 * speech — the real order on a phone.
 */
function twoCardReview() {
  const first = rateSession('en-a1-0360');
  const steps: Step[] = [
    { kind: 'rate', wordId: 'en-a1-0360' },
    { kind: 'rate', wordId: 'en-a1-0002' },
  ];
  return { ...first, steps, total: steps.length };
}

/** Open the seeded session with a real tap, the way a learner starts one. */
async function startSeededSession(page: Page) {
  await openV4(page, '/level/A1');
  await page.getByRole('button', { name: /^(Start|Continue|Revisit) ·/ }).tap();
  await expect(page).toHaveURL(/\/session$/, { timeout: 15_000 });
  await expect(page.getByTestId('vocab-headword')).toBeVisible({ timeout: 15_000 });
}

test('a session card reads its word as it opens, once, on an iPhone', async ({ page }) => {
  await seedSettings(page, { ttsEnabled: true });
  await seedSession(page, twoCardReview(), { introduced: 12, due: 0, reviews: 0 });
  await startSeededSession(page);

  const firstWord = await page.getByTestId('vocab-headword').innerText();
  await expect
    .poll(() => speech(page).then((log) => log.spoken.length), {
      message: 'opening the card never reached the speech engine',
    })
    .toBeGreaterThan(0);

  const log = await speech(page);
  expect(log.dropped, `the engine refused it: ${JSON.stringify(log.dropped)}`).toEqual([]);
  expect(log.silent, 'the first tap must open the engine').toBeGreaterThanOrEqual(1);
  expect(log.spoken[0].text, 'the card is not the first thing said').toBe(firstWord);
  // The read happens when the card opens, which is not a tap: the unlock is
  // what allows it. This is the whole of 5.0.6.
  expect(log.spoken[0].inGesture).toBe(false);
  expect(log.spoken[0].lang).toBe('en-US');
  expect(log.spoken.filter((entry) => entry.text === firstWord)).toHaveLength(1);

  // Showing the answer re-renders the card and must not read it again.
  await page.getByRole('button', { name: 'Show answer' }).tap();
  await expect(page.getByTestId('vocab-meaning')).toBeVisible();
  await page.waitForTimeout(600);
  const revealed = await speech(page);
  expect(revealed.spoken.filter((entry) => entry.text === firstWord)).toHaveLength(1);

  // The next card is a new open, so it is read — once.
  await page.getByRole('button', { name: /^Good/ }).tap();
  await expect
    .poll(() => speech(page).then((log) => log.spoken.length), {
      message: 'the next card was never read',
    })
    .toBeGreaterThan(1);
  const secondWord = await page.getByTestId('vocab-headword').innerText();
  const next = await speech(page);
  expect(next.spoken[next.spoken.length - 1].text).toBe(secondWord);
  expect(next.spoken.filter((entry) => entry.text === secondWord)).toHaveLength(1);
});

test('a muted profile reads no card when a session opens', async ({ page }) => {
  await seedSession(page, twoCardReview(), { introduced: 12, due: 0, reviews: 0 });
  await openV4(page, '/session');
  await expect(page.getByTestId('vocab-headword')).toBeVisible({ timeout: 30_000 });
  // A tap would unlock the engine; without speech on, it must stay quiet.
  await page.getByTestId('vocab-headword').tap();
  await page.waitForTimeout(800);

  const log = await speech(page);
  expect(log.spoken, 'a muted profile said something').toEqual([]);
  expect(log.dropped, 'a muted profile asked the engine to speak').toEqual([]);
});

test('a muted profile still says nothing', async ({ page }) => {
  await seedV4(page, { introduced: 12, due: 0, reviews: 0 });
  await openV4(page, '/word/en-a1-0360');
  await waitForLaunch(page);

  const button = page.getByRole('button', { name: /Text-to-Speech is off/ });
  await expect(button).toBeDisabled();
  const log = await speech(page);
  expect(log.spoken).toEqual([]);
});
