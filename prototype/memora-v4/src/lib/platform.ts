/**
 * Device capabilities.
 *
 * Speech and haptics are enhancements: every call is capability-guarded and
 * returns a value instead of throwing, and nothing here blocks an answer.
 */

export function speechSupported(): boolean {
  return typeof window !== 'undefined' && 'speechSynthesis' in window;
}

export function hapticsAvailable(): boolean {
  return typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function';
}

/** Optional, capability-aware, and never blocks the answer that triggered it. */
export function tap(pattern: number | number[] = 8): void {
  if (!hapticsAvailable()) return;
  try {
    navigator.vibrate(pattern);
  } catch {
    /* a refused vibration is not an error the learner needs to see */
  }
}

/**
 * Voice lists arrive asynchronously in most browsers: the first call is often
 * empty and `voiceschanged` fires later. Resolve either way within 500ms so a
 * settings screen can never hang on a browser that never fires the event.
 */
function loadVoices(): Promise<SpeechSynthesisVoice[]> {
  if (!speechSupported()) return Promise.resolve([]);
  return new Promise((resolve) => {
    const synth = window.speechSynthesis;
    const existing = synth.getVoices();
    if (existing.length > 0) {
      resolve(existing);
      return;
    }
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      synth.onvoiceschanged = null;
      resolve(synth.getVoices());
    };
    synth.onvoiceschanged = finish;
    window.setTimeout(finish, 500);
  });
}

/** True when the device exposes at least one English voice. */
export async function englishVoiceAvailable(): Promise<boolean> {
  if (!speechSupported()) return false;
  const voices = await loadVoices();
  return voices.some((voice) => voice.lang.toLowerCase().startsWith('en'));
}

/** Voices grouped for the pronunciation settings screen. */
export async function voiceOptions(): Promise<{ id: string; label: string; lang: string }[]> {
  const voices = await loadVoices();
  return voices
    .filter((voice) => voice.lang.toLowerCase().startsWith('en'))
    .map((voice) => ({ id: voice.name, label: voice.name, lang: voice.lang.replace('_', '-') }));
}

export type SpeakOptions = { lang?: string; rate?: number };

/**
 * Speak a word or sentence. Returns false when speech is unavailable or the
 * utterance could not be started, so callers can show a text fallback.
 */
export async function speak(text: string, options: SpeakOptions = {}): Promise<boolean> {
  const trimmed = text.trim();
  if (!speechSupported() || !trimmed) return false;
  try {
    const voices = await loadVoices();
    const wanted = (options.lang ?? 'en-US').replace('_', '-').toLowerCase();
    const exact = voices.find((voice) => voice.lang.replace('_', '-').toLowerCase() === wanted);
    const fallback = voices.find((voice) => voice.lang.toLowerCase().startsWith('en'));
    const voice = exact ?? fallback;
    const utterance = new SpeechSynthesisUtterance(trimmed);
    if (voice) {
      utterance.voice = voice;
      utterance.lang = voice.lang.replace('_', '-');
    } else {
      utterance.lang = wanted;
    }
    utterance.rate = Math.min(2, Math.max(0.5, options.rate ?? 1));
    window.speechSynthesis.cancel();
    window.speechSynthesis.speak(utterance);
    return true;
  } catch {
    return false;
  }
}
