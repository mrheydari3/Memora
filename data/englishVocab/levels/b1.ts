/** B1 assembled, with only B1's slices. See `./a1.ts`. */
import { b1Vocab } from '../b1';
import { B1_EXAMPLES } from '../examples/b1';
import { mergeExamples } from '../examples/patch';
import { applyGloss } from '../glosses/apply';
import { B1_GLOSSES } from '../glosses/b1';
import { applySpelling } from '../spelling/apply';
import { SPELLING_PATCHES } from '../spelling/patch';
import type { LevelWords } from './types';

export const levelWords: LevelWords = {
  code: 'b1',
  words: mergeExamples(b1Vocab, B1_EXAMPLES)
    .map((entry) => applySpelling(entry, 'b1', SPELLING_PATCHES))
    .map((entry) => applyGloss(entry, B1_GLOSSES)),
};
