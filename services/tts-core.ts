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
  getVoices: () => Promise<TtsVoice[]>;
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

  const voices = async (): Promise<TtsVoice[]> => {
    if (cachedVoices && cachedVoices.length > 0) return cachedVoices;
    try {
      const found = await Promise.race([adapter.getVoices(), wait(voiceTimeoutMs)]);
      if (found.length > 0) cachedVoices = found;
      return found;
    } catch {
      return [];
    }
  };

  const stopInternal = async (): Promise<void> => {
    generation += 1;
    try {
      await adapter.stop();
    } catch {
      // A browser without speech support must not turn a screen into an error.
    }
  };

  const start = async (request: TtsSpeakRequest, token: number): Promise<TtsResult> => {
    const text = request.text.trim();
    if (!text) return emptyResult();

    const found = await voices();
    if (token !== generation) return { ok: false, reason: 'cancelled' };
    if (found.length === 0) {
      return { ok: false, reason: 'unavailable', message: 'Speech is unavailable on this device.' };
    }

    const voice = pickVoice(found, request.language);
    if (!voice) {
      return {
        ok: false,
        reason: 'no-voice',
        message: missingVoiceMessage(request.language),
      };
    }

    return new Promise<TtsResult>((resolve) => {
      let settled = false;
      const settle = (result: TtsResult) => {
        if (settled) return;
        settled = true;
        resolve(result);
      };
      try {
        adapter.speak(text, {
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

  // Opt-in, not opt-out: an absent preference is as silent as an off one.
  const checkEnabled = (): TtsResult | null =>
    getSettings().ttsEnabled === true ? null : disabledResult();

  const speak = async (request: TtsSpeakRequest): Promise<TtsResult> => {
    const blocked = checkEnabled();
    if (blocked) return blocked;
    await stopInternal();
    return start(request, generation);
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
    await stopInternal();
    const token = generation;
    const frontResult = await start(front, token);
    if (!frontResult.ok || !wholeCard) return frontResult;
    if (token !== generation) return { ok: false, reason: 'cancelled' };
    return start(back, token);
  };

  return {
    speak,
    speakCard,
    stop: stopInternal,
    clearVoiceCache: () => {
      cachedVoices = null;
    },
  };
}

export type TtsController = ReturnType<typeof createTtsController>;
