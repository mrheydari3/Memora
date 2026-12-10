/**
 * A1 assembled, and nothing else in the chunk.
 *
 * The three layers that build a card — the bundled base, the example sentences
 * and the Persian gloss — are applied in the same order and with the same
 * functions as the whole-pack assembly in `../examples/index.ts`, but each level
 * imports only its own slices. That is what lets the web build ship one chunk
 * per level: a chunk that imported the aggregates would carry the whole pack.
 *
 * The spelling table is the one layer that is not split by level; it is small,
 * it is applied id-by-id, and it moves with every chunk rather than pulling the
 * gloss aggregates in.
 */
import { a1Vocab } from '../a1';
import { A1_EXAMPLES } from '../examples/a1';
import { mergeExamples } from '../examples/patch';
import { applyGloss } from '../glosses/apply';
import { A1_GLOSSES } from '../glosses/a1';
import { applySpelling } from '../spelling/apply';
import { SPELLING_PATCHES } from '../spelling/patch';
import type { LevelWords } from './types';

export const levelWords: LevelWords = {
  code: 'a1',
  words: mergeExamples(a1Vocab, A1_EXAMPLES)
    .map((entry) => applySpelling(entry, 'a1', SPELLING_PATCHES))
    .map((entry) => applyGloss(entry, A1_GLOSSES)),
};
