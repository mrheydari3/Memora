/**
 * The vocabulary card's data adapter.
 *
 * It joins three things that must not drift apart: the bundled entry (headword,
 * Persian meaning, English example), the offline-validated grammar metadata
 * (`data/englishVocab/grammar.ts`), and the grammar engine that re-derives both
 * when an entry has no metadata yet. Nothing here mutates the curriculum, the
 * memory record or the session — reading a card is display only.
 */
import { ENGLISH_GRAMMAR } from '../../data/englishVocab/grammar';
import type { GrammarRole, GrammarSpan } from './grammar';
import { analyzeExample, headwordRole } from './grammar';
import type { VocabWord } from './types';

export type VocabExample = {
  /** Stable per card, used to tell the three audio controls apart. */
  key: string;
  /** The card's own label: Example 01, Example 02. */
  label: string;
  text: string;
  /** The validated mention of the headword, or null when the data has none. */
  span: GrammarSpan | null;
};

/** The badge's role for a headword: stored, or derived from its form. */
export function grammarRoleOf(word: VocabWord): GrammarRole {
  return ENGLISH_GRAMMAR[word.id]?.pos ?? headwordRole(word.en);
}

/**
 * A stored span is trusted only while it still points at a real mention of the
 * headword; a corrected example invalidates its stored range, and the analysis
 * recomputes rather than highlighting the wrong letters.
 */
function storedSpan(text: string, word: VocabWord): GrammarSpan | null {
  const stored = ENGLISH_GRAMMAR[word.id];
  if (!stored) return null;
  if (stored.start < 0 || stored.end > text.length || stored.end <= stored.start) return null;
  const slice = text.slice(stored.start, stored.end);
  const analysed = analyzeExample(text, word.en);
  if (!analysed || analysed.start !== stored.start || analysed.end !== stored.end) return null;
  if (analysed.text.toLowerCase() !== slice.toLowerCase()) return null;
  return { start: stored.start, end: stored.end, role: stored.pos };
}

/**
 * Every example the card can show, in order.
 *
 * The pack stores one English example per entry. An entry that carries a
 * curated second example (`examples`) shows both; an entry with one shows one,
 * rather than the card inventing a sentence it cannot vouch for.
 */
export function examplesOf(word: VocabWord): VocabExample[] {
  const texts: string[] = [];
  if (word.example) texts.push(word.example);
  for (const extra of word.examples ?? []) {
    if (extra.trim() && !texts.some((text) => text.toLowerCase() === extra.toLowerCase())) {
      texts.push(extra);
    }
  }
  return texts.slice(0, 2).map((text, index) => ({
    key: `${word.id}:${index + 1}`,
    label: index === 0 ? 'Example 01' : 'Example 02',
    text,
    span: storedSpan(text, word) ?? (analyzeExample(text, word.en) ?? null),
  }));
}
