/**
 * One vocabulary card, in the shape Phase 2 delivers.
 *
 * The build writes the same shape from `scripts/ace-content.mjs`, which cannot be
 * imported here: it reads `node:crypto`. This module is the runtime twin used to
 * seed the on-device store from the bundle, and a test compares the two builders
 * entry for entry, so the store can never hold a card the app would not have
 * rendered.
 *
 * The card is the entry, both of its example sentences and the stored span of
 * each sentence. Nothing is computed: the sentences come from the pack and the
 * spans from `data/englishVocab/grammar.ts`.
 */

import type { StoredGrammar } from '../../data/englishVocab/grammar';
import type { VocabWord } from '../engines/types';
import type { DeliveredCard } from './delivery';

/** Two sentences is the shipped payload; the primary one comes first. */
const MAX_EXAMPLES = 2;

export function cardFor(entry: VocabWord, grammar?: StoredGrammar): DeliveredCard {
  const examples: string[] = [];
  if (typeof entry.example === 'string' && entry.example.trim()) examples.push(entry.example);
  for (const extra of entry.examples ?? []) {
    if (examples.length >= MAX_EXAMPLES) break;
    if (typeof extra === 'string' && extra.trim()) examples.push(extra);
  }
  const stored = Array.isArray(grammar?.spans) ? grammar.spans : [];
  const spans = examples.map((_, index) => {
    const span = stored[index];
    return span && typeof span.pos === 'string'
      ? { pos: span.pos, start: span.start, end: span.end }
      : null;
  });
  return {
    id: entry.id,
    level: String(entry.level).toLowerCase(),
    en: entry.en,
    fa: entry.fa,
    examples,
    spans,
  };
}
