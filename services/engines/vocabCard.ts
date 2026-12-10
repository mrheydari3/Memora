/**
 * The vocabulary card's data adapter.
 *
 * It joins three things that must not drift apart: the bundled entry (headword,
 * Persian meaning, English examples), the offline-validated grammar metadata,
 * and the grammar engine that re-derives both when an entry has no metadata
 * yet. The entry and its grammar row both come from
 * `services/content/vocabulary.ts`, the one module that reads the pack. Nothing
 * here mutates the curriculum, the memory record or the session — reading a card
 * is display only.
 */
import { grammarFor } from '../content/vocabulary';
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

/**
 * The badge's role for a headword: the first example's stored role, or the role
 * derived from the word's form when the pack has no span for it.
 */
export function grammarRoleOf(word: VocabWord): GrammarRole {
  return grammarFor(word.id)?.spans[0]?.pos ?? headwordRole(word.en);
}

/**
 * The stored span for one example, trusted only while it still points at a real
 * mention of the headword in *that* sentence.
 *
 * Each entry carries one span per example, in order, so the second sentence is
 * highlighted from its own range rather than re-searched. A corrected sentence
 * invalidates its stored range and the card draws no highlight: guessing there
 * is what would colour an unrelated word that merely shares the letters.
 */
function storedSpan(text: string, word: VocabWord, index: number): GrammarSpan | null {
  const stored = grammarFor(word.id)?.spans[index];
  if (!stored) return null;
  if (stored.start < 0 || stored.end > text.length || stored.end <= stored.start) return null;
  const slice = text.slice(stored.start, stored.end);
  if (!/[\p{L}]/u.test(slice)) return null;
  if (slice !== slice.trim()) return null;
  return { start: stored.start, end: stored.end, role: stored.pos };
}

/**
 * Every example the card can show, in order.
 *
 * The pack ships two English examples per entry (the bundled sentence plus the
 * one written for it). An entry that carries fewer shows fewer — the card never
 * invents a sentence it cannot vouch for — and one that carries more shows the
 * first two.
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
    span: storedSpan(text, word, index) ?? (analyzeExample(text, word.en) ?? null),
  }));
}
