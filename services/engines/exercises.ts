/**
 * Exercise generation.
 *
 * Two rules drive this file:
 *   1. never generate an exercise the data cannot support — a cloze is only
 *      built when the bundled example really contains the headword, and an
 *      option list is only built from distinct, non-overlapping answers;
 *   2. never create an ambiguous distractor — if two different words share the
 *      same Persian gloss, the second one cannot be a wrong answer, because
 *      choosing it would be right.
 */

import { WORDS_PER_LESSON } from './curriculum';
import { ALL_ENTRIES, entriesByIds } from '../content/vocabulary';
import { normalizeEn, normalizeFa } from './persian';
import type { Step, VocabWord } from './types';

export type Rng = () => number;

/** Deterministic PRNG so a scenario rebuilds identically on every load. */
export function makeRng(seed: number): Rng {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function shuffle<T>(items: readonly T[], rng: Rng = Math.random): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

const escapeRegExp = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * Build a cloze from the bundled example sentence.
 * Returns null when no example contains the word as a whole phrase, so the
 * exercise is skipped rather than generated with a fabricated sentence.
 */
export function buildCloze(word: VocabWord): { before: string; after: string; answer: string } | null {
  if (!word.example) return null;
  const pattern = word.en
    .trim()
    .split(/\s+/)
    .map(escapeRegExp)
    .join('\\s+');
  if (!pattern) return null;
  const matcher = new RegExp(`(^|[^\\p{L}])(${pattern})(?=$|[^\\p{L}])`, 'iu');
  const match = matcher.exec(word.example);
  if (!match) return null;
  const start = match.index + match[1].length;
  const end = start + match[2].length;
  const before = word.example.slice(0, start);
  const after = word.example.slice(end);
  if (after.length === 0 && before.length === 0) return null;
  return { before, after, answer: match[2] };
}

/**
 * Four-option question. `direction` names which side is asked:
 * `en-fa` shows English and asks for the Persian meaning; `fa-en` the reverse.
 */
export function buildChoice(
  word: VocabWord,
  direction: 'en-fa' | 'fa-en',
  pool: readonly VocabWord[] = ALL_ENTRIES,
  rng: Rng = Math.random,
  audio = false
): Step | null {
  const answerKey = direction === 'en-fa' ? normalizeFa(word.fa) : normalizeEn(word.en);
  const seen = new Set<string>([answerKey]);
  const candidates: VocabWord[] = [];

  for (const candidate of pool) {
    if (candidate.id === word.id) continue;
    const key = direction === 'en-fa' ? normalizeFa(candidate.fa) : normalizeEn(candidate.en);
    if (seen.has(key)) continue;
    seen.add(key);
    candidates.push(candidate);
  }
  if (candidates.length < 3) return null;

  const distractors = shuffle(candidates, rng).slice(0, 3);
  const options = shuffle(
    [
      {
        id: word.id,
        text: direction === 'en-fa' ? word.fa : word.en,
        correct: true,
      },
      ...distractors.map((candidate) => ({
        id: candidate.id,
        text: direction === 'en-fa' ? candidate.fa : candidate.en,
        correct: false,
      })),
    ],
    rng
  );

  return {
    kind: 'choice',
    wordId: word.id,
    direction,
    prompt: direction === 'en-fa' ? word.en : word.fa,
    options,
    ...(audio ? { audio: true } : {}),
  };
}

export function buildSpell(word: VocabWord): Step {
  return {
    kind: 'spell',
    wordId: word.id,
    prompt: word.fa,
    hint: word.en
      .split(' ')
      .map((part) => `${part.slice(0, 1)}${'·'.repeat(Math.max(0, part.length - 1))}`)
      .join(' '),
  };
}

export function buildClozeStep(word: VocabWord): Step | null {
  const cloze = buildCloze(word);
  if (!cloze) return null;
  return {
    kind: 'cloze',
    wordId: word.id,
    before: cloze.before,
    after: cloze.after,
    answer: cloze.answer,
    hint: word.fa,
  };
}

/** Four English/Persian pairs for one matching round. */
export function buildMatch(words: readonly VocabWord[], rng: Rng = Math.random): Step | null {
  const uniqueEn = new Set<string>();
  const uniqueFa = new Set<string>();
  const pairs: { id: string; en: string; fa: string }[] = [];
  // The four pairs are the next four words in the order the caller gives them
  // (WP-09): the pool is ranked, so which words are matched is not a coin toss.
  // Only the layout inside the round is shuffled.
  for (const word of words) {
    const en = normalizeEn(word.en);
    const fa = normalizeFa(word.fa);
    if (uniqueEn.has(en) || uniqueFa.has(fa)) continue;
    uniqueEn.add(en);
    uniqueFa.add(fa);
    pairs.push({ id: word.id, en: word.en, fa: word.fa });
    if (pairs.length === 4) break;
  }
  if (pairs.length < 4) return null;
  return { kind: 'match', wordId: pairs[0].id, pairs: shuffle(pairs, rng) };
}

/** Build a lesson: introduce every word, then test active recall of it. */
export function buildLessonSteps(lessonWordIds: readonly string[], rng: Rng = Math.random): Step[] {
  const words = entriesByIds(lessonWordIds);
  const steps: Step[] = [];

  words.forEach((word, index) => {
    steps.push({ kind: 'intro', wordId: word.id });

    // Interleave recognition and production, and use a real sentence every
    // third word where the bundled example supports one.
    const mode = index % 3;
    if (mode === 2) {
      const cloze = buildClozeStep(word);
      if (cloze) {
        steps.push(cloze);
        return;
      }
    }
    if (index % 5 === 4) {
      steps.push(buildSpell(word));
      return;
    }
    const direction = mode === 0 ? 'en-fa' : 'fa-en';
    const choice = buildChoice(word, direction, words.length >= WORDS_PER_LESSON ? words : ALL_ENTRIES, rng);
    steps.push(choice ?? buildSpell(word));
  });

  return steps;
}

export const PRACTICE_LABELS: Record<string, { title: string; blurb: string; icon: string }> = {
  quick: {
    title: 'Quick Recall',
    // Quick has no clock of any kind, per card or in total (B7). The blurb says
    // so, and Speed's blurb answers it with the one clock the app does show.
    blurb: 'See the English word, choose the Persian meaning. No clock.',
    icon: 'bolt',
  },
  reverse: {
    title: 'Reverse Recall',
    blurb: 'Read the Persian meaning, produce the English word.',
    icon: 'swap',
  },
  spelling: {
    title: 'Spelling',
    blurb: 'Type the English word from its Persian meaning.',
    icon: 'keyboard',
  },
  listening: {
    title: 'Listening',
    blurb: 'Hear a word, then choose what it means.',
    icon: 'volume',
  },
  matching: {
    title: 'Word Matching',
    blurb: 'Pair four English words with their meanings.',
    icon: 'grid',
  },
  cloze: {
    title: 'Fill in the Blank',
    blurb: 'Complete a real example sentence.',
    icon: 'quote',
  },
  speed: {
    title: 'Speed Challenge',
    // One clock for the whole run, in the header. Not a timer per card: the
    // learner chose speed, not a stopwatch on every question.
    blurb: 'Six quick questions against one clock for the whole run.',
    icon: 'speed',
  },
  difficult: {
    title: 'Difficult Words',
    blurb: 'The words you keep missing, back in rotation.',
    icon: 'alert',
  },
  mixed: {
    title: 'Mixed Practice',
    blurb: 'A little of everything, chosen for you.',
    icon: 'sparkle',
  },
};
