/**
 * Text-to-speech policy, separated from expo-speech for Node tests.
 *
 * The controller owns the rules Settings promises:
 *  - disabled means no utterance at all;
 *  - a new request stops the previous one, so cards never overlap;
 *  - a language is spoken only by a voice that is actually installed;
 *  - a missing Persian voice is a visible result, never an English fallback.
 */

export type TtsVoice = {
  identifier: string;
  language: string;
  name?: string;
};

export type TtsResult =
  | { ok: true; voice: TtsVoice }
  | {
      ok: false;
      reason: 'disabled' | 'empty' | 'no-voice' | 'unavailable' | 'cancelled' | 'error';
      message?: string;
    };

export type TtsSpeakRequest = {
  text: string;
  language: string;
  rate?: number;
  onDone?: () => void;
};

export type TtsAdapter = {
  /** The catalogue, waited for when the engine has not filled it yet. */
  getVoices: () => Promise<TtsVoice[]>;
  /**
   * The catalogue as of right now, when the platform can answer without
   * waiting. A browser can: `SpeechSynthesis.getVoices()` is synchronous. When
   * it answers, the request speaks in the caller's own turn — which is the only
   * way iOS starts the first utterance at all.
   */
  getVoicesSync?: () => TtsVoice[];
  speak: (
    text: string,
    options: {
      language: string;
      voice: string;
      rate?: number;
      onDone: () => void;
      onError: (error: unknown) => void;
      onStopped: () => void;
    }
  ) => void;
  stop: () => Promise<void> | void;
  /**
   * Make the engine ready for speech that does not start inside a tap.
   *
   * iOS Safari refuses every utterance until the page has spoken once inside a
   * real gesture, and then allows later ones from a timer or a state update. A
   * card that reads itself as it opens has no gesture to lean on, so the first
   * tap of the session calls this: one silent utterance, and the engine stays
   * open for the rest of the page's life. A platform that needs no unlock omits
   * it, and the controller then treats the engine as already open.
   */
  unlock?: () => void;
};

type ControllerOptions = {
  adapter: TtsAdapter;
  getSettings: () => { ttsEnabled?: boolean };
  /** Voice discovery can wait for the browser's voiceschanged event. */
  voiceTimeoutMs?: number;
};

const LANGUAGE_NAMES: Record<string, string> = {
  'en-US': 'English (en-US)',
  'de-DE': 'German (de-DE)',
  'fr-FR': 'French (fr-FR)',
  'es-ES': 'Spanish (es-ES)',
  'fa-IR': 'Persian (fa-IR)',
  'ja-JP': 'Japanese (ja-JP)',
};

export function normalizeLanguage(language: string): string {
  return language.trim().replace('_', '-').toLowerCase();
}

/**
 * Prefer the exact BCP-47 voice, then the same base language (fa for fa-IR).
 * A different base language is never accepted.
 */
export function pickVoice(voices: readonly TtsVoice[], language: string): TtsVoice | null {
  const wanted = normalizeLanguage(language);
  const base = wanted.split('-')[0] ?? wanted;
  const exact = voices.find((voice) => normalizeLanguage(voice.language) === wanted);
  if (exact) return exact;
  return voices.find((voice) => normalizeLanguage(voice.language).split('-')[0] === base) ?? null;
}

export function languageName(language: string): string {
  return LANGUAGE_NAMES[language] ?? language;
}

/**
 * Whether the installed catalogue can speak this language.
 *
 * The same rule `pickVoice` applies: the exact BCP-47 tag, or a voice of the
 * same base language (fa for fa-IR). A voice of another base language is not a
 * match, so this can never report Persian as covered by an English voice.
 */
export function languageIsInstalled(
  languages: readonly string[],
  language: string
): boolean {
  const wanted = normalizeLanguage(language);
  const base = wanted.split('-')[0] ?? wanted;
  return languages.some((entry) => {
    const installed = normalizeLanguage(entry);
    return installed === wanted || installed.split('-')[0] === base;
  });
}

export function missingVoiceMessage(language: string): string {
  return `No ${languageName(language)} voice is installed on this device.`;
}

function emptyResult(): TtsResult {
  return { ok: false, reason: 'empty' };
}

function disabledResult(): TtsResult {
  return { ok: false, reason: 'disabled' };
}

function wait(ms: number): Promise<TtsVoice[]> {
  return new Promise((resolve) => {
    setTimeout(() => resolve([]), ms);
  });
}

export function createTtsController({
  adapter,
  getSettings,
  voiceTimeoutMs = 1200,
}: ControllerOptions) {
  let generation = 0;
  let cachedVoices: TtsVoice[] | null = null;
  // Whether a real tap has opened the engine for speech that starts on its own.
  // One per controller (one per page), because the unlock is a fact about this
  // document, not about a card or a screen.
  let unlocked = false;

  /** The catalogue without waiting, when the platform can answer now. */
  const readyVoices = (): TtsVoice[] => {
    if (cachedVoices && cachedVoices.length > 0) return cachedVoices;
    const immediate = adapter.getVoicesSync?.() ?? [];
    if (immediate.length > 0) cachedVoices = immediate;
    return immediate;
  };

  const voices = async (): Promise<TtsVoice[]> => {
    const immediate = readyVoices();
    if (immediate.length > 0) return immediate;
    try {
      const found = await Promise.race([adapter.getVoices(), wait(voiceTimeoutMs)]);
      if (found.length > 0) cachedVoices = found;
      return found;
    } catch {
      return [];
    }
  };

  /**
   * Cancel whatever is queued and return the generation this request owns.
   *
   * Deliberately not awaited: every `await` between the learner's tap and
   * `speak()` is one the iOS gesture does not survive.
   */
  const stopInternal = (): number => {
    generation += 1;
    try {
      void adapter.stop();
    } catch {
      // A browser without speech support must not turn a screen into an error.
    }
    return generation;
  };

  /** Start an utterance with a catalogue that is already in hand. */
  const begin = (
    request: TtsSpeakRequest,
    token: number,
    found: readonly TtsVoice[]
  ): Promise<TtsResult> => {
    if (token !== generation) return Promise.resolve({ ok: false, reason: 'cancelled' });
    if (found.length === 0) {
      return Promise.resolve({
        ok: false,
        reason: 'unavailable',
        message: 'Speech is unavailable on this device.',
      });
    }

    const voice = pickVoice(found, request.language);
    if (!voice) {
      return Promise.resolve({
        ok: false,
        reason: 'no-voice',
        message: missingVoiceMessage(request.language),
      });
    }

    return new Promise<TtsResult>((resolve) => {
      let settled = false;
      const settle = (result: TtsResult) => {
        if (settled) return;
        settled = true;
        resolve(result);
      };
      try {
        adapter.speak(request.text, {
          language: request.language,
          voice: voice.identifier,
          rate: request.rate,
          onDone: () => {
            settle({ ok: true, voice });
            try {
              request.onDone?.();
            } catch {
              // A UI callback cannot turn a completed utterance into a failure.
            }
          },
          onError: () =>
            settle({
              ok: false,
              reason: 'error',
              message: 'The speech engine could not play this card.',
            }),
          onStopped: () => settle({ ok: false, reason: 'cancelled' }),
        });
      } catch {
        settle({
          ok: false,
          reason: 'error',
          message: 'The speech engine could not play this card.',
        });
      }
    });
  };

  /**
   * Start a request: synchronously when the catalogue is already known, and
   * with one wait for the engine otherwise (a cold page on iOS).
   */
  const start = (request: TtsSpeakRequest, token: number): Promise<TtsResult> => {
    const text = request.text.trim();
    if (!text) return Promise.resolve(emptyResult());

    const known = readyVoices();
    if (known.length > 0) return begin({ ...request, text }, token, known);

    return (async () => {
      const found = await voices();
      return begin({ ...request, text }, token, found);
    })();
  };

  // Opt-in, not opt-out: an absent preference is as silent as an off one.
  const checkEnabled = (): TtsResult | null =>
    getSettings().ttsEnabled === true ? null : disabledResult();

  const speak = (request: TtsSpeakRequest): Promise<TtsResult> => {
    const blocked = checkEnabled();
    if (blocked) return Promise.resolve(blocked);
    return start(request, stopInternal());
  };

  /**
   * Load the catalogue before it is needed.
   *
   * The first tap must not pay for voice discovery: on iOS the utterance has to
   * exist inside the gesture, so a catalogue that is still loading would force
   * the wait — and the wait is what the engine drops. Warming it on mount makes
   * the common first tap a synchronous one.
   */
  const prime = (): void => {
    if (cachedVoices && cachedVoices.length > 0) return;
    if (readyVoices().length > 0) return;
    void voices();
  };

  /**
   * The languages this device can actually speak, or null when the engine has
   * no catalogue at all.
   *
   * A screen uses it to say "no Persian voice is installed" before the learner
   * taps, instead of after: null (speech is unavailable) and a list that lacks
   * fa-IR (a voice is missing) are two different sentences.
   */
  const installedLanguages = async (): Promise<string[] | null> => {
    const found = await voices();
    if (found.length === 0) return null;
    const languages: string[] = [];
    for (const voice of found) {
      const language = normalizeLanguage(voice.language);
      if (!languages.includes(language)) languages.push(language);
    }
    return languages;
  };

  /**
   * Read the front, then optionally the back, without letting the first
   * utterance's stop event cancel the second one.
   */
  const speakCard = async (
    front: TtsSpeakRequest,
    back: TtsSpeakRequest,
    wholeCard: boolean
  ): Promise<TtsResult> => {
    const blocked = checkEnabled();
    if (blocked) return blocked;
    const token = stopInternal();
    // The front half starts before this function yields, so it lands inside the
    // tap that asked for it; only the back half waits for the front to finish.
    const frontResult = await start(front, token);
    if (!frontResult.ok || !wholeCard) return frontResult;
    if (token !== generation) return { ok: false, reason: 'cancelled' };
    return start(back, token);
  };

  return {
    speak,
    speakCard,
    prime,
    installedLanguages,
    /**
     * Open the engine from inside a real tap, once.
     *
     * Deliberately independent of the settings: the utterance it speaks is
     * silent, so a learner who has never turned speech on hears nothing. That
     * is what lets the first turn-on be the gesture — the switch's own tap
     * unlocks, and the card after it speaks.
     */
    unlock: (): boolean => {
      if (unlocked) return false;
      unlocked = true;
      try {
        adapter.unlock?.();
      } catch {
        // A platform without an unlock must not turn a tap into an error.
      }
      return true;
    },
    isUnlocked: (): boolean => unlocked,
    stop: (): Promise<void> => {
      stopInternal();
      return Promise.resolve();
    },
    clearVoiceCache: () => {
      cachedVoices = null;
    },
  };
}

export type TtsController = ReturnType<typeof createTtsController>;
