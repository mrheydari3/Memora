/** A2 assembled, with only A2's slices. See `./a1.ts`. */
import { a2Vocab } from '../a2';
import { A2_EXAMPLES } from '../examples/a2';
import { mergeExamples } from '../examples/patch';
import { applyGloss } from '../glosses/apply';
import { A2_GLOSSES } from '../glosses/a2';
import { applySpelling } from '../spelling/apply';
import { SPELLING_PATCHES } from '../spelling/patch';
import type { LevelWords } from './types';

export const levelWords: LevelWords = {
  code: 'a2',
  words: mergeExamples(a2Vocab, A2_EXAMPLES)
    .map((entry) => applySpelling(entry, 'a2', SPELLING_PATCHES))
    .map((entry) => applyGloss(entry, A2_GLOSSES)),
};
