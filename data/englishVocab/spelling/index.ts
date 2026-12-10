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
import { applySpelling as applyWith } from './apply';
import type { AssembledEntry, SpellingEntry } from './apply';
import { SPELLING_PATCHES } from './patch';
import type { SpellingPatch } from './rules';

export type { AssembledEntry, SpellingEntry } from './apply';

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
  return applyWith(entry, level, patches);
}
