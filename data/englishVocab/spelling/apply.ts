/**
 * The spelling rewrite itself, without the aggregate map.
 *
 * `index.ts` imports the whole patch table; the lazy level chunks in
 * `../levels/*` import this module and pass the table themselves, so the
 * applier can be shared without pulling the aggregate into every chunk.
 */
import type { EnglishLevelCode } from '../index';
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
  patches: Record<string, SpellingPatch>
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
