/**
 * The spelling layer, applied.
 *
 * `applySpelling` is pure and id-keyed: it returns the entry with the British
 * headword, the recorded American variant, the corrected sentences and its CEFR
 * level stamped on it. An entry the layer does not mention comes back unchanged
 * except for the level.
 *
 * It runs once, in `../examples/index.ts`, so every consumer sees the same text
 * for the same id — the deck, the card adapter, the curriculum and the resource
 * build. Nothing here renumbers a card, so a saved word keeps its record.
 */
import type { EnglishLevelCode } from '../index';
import { SPELLING_PATCHES } from './patch';
import type { SpellingPatch } from './rules';

export type SpellingEntry = {
  id: string;
  front: string;
  back: string;
  example?: string;
  examples?: string[];
};

export type AssembledEntry<T extends SpellingEntry> = T & {
  level: EnglishLevelCode;
  /** The American form this card used, kept as a record and never shown. */
  variants?: string[];
};

/**
 * One entry, in European spelling and with its level.
 *
 * A patch's `examples` replaces the card's sentences in order. Every patch in
 * `./patch.ts` supplies the whole pair, so a corrected card never mixes a
 * British headword with an American sentence.
 */
export function applySpelling<T extends SpellingEntry>(
  entry: T,
  level: EnglishLevelCode,
  patches: Record<string, SpellingPatch> = SPELLING_PATCHES
): AssembledEntry<T> {
  const patch = patches[entry.id];
  if (!patch) return { ...entry, level };
  const sentences = patch.examples ?? [
    ...(entry.example ? [entry.example] : []),
    ...(entry.examples ?? []),
  ];
  const [primary, ...rest] = sentences;
  return {
    ...entry,
    front: patch.headword ?? entry.front,
    level,
    ...(patch.variants && patch.variants.length > 0 ? { variants: [...patch.variants] } : {}),
    ...(primary ? { example: primary } : {}),
    ...(rest.length > 0 ? { examples: rest } : {}),
  };
}
