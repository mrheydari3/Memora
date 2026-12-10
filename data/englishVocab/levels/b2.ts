/** B2 assembled, with both of its slices. See `./a1.ts`. */
import { b2Vocab } from '../b2';
import { B2_EXAMPLES_1 } from '../examples/b2-1';
import { B2_EXAMPLES_2 } from '../examples/b2-2';
import { mergeExamples } from '../examples/patch';
import { applyGloss } from '../glosses/apply';
import { B2_GLOSSES_1 } from '../glosses/b2-1';
import { B2_GLOSSES_2 } from '../glosses/b2-2';
import { applySpelling } from '../spelling/apply';
import { SPELLING_PATCHES } from '../spelling/patch';
import type { LevelWords } from './types';

export const levelWords: LevelWords = {
  code: 'b2',
  words: mergeExamples(b2Vocab, { ...B2_EXAMPLES_1, ...B2_EXAMPLES_2 })
    .map((entry) => applySpelling(entry, 'b2', SPELLING_PATCHES))
    .map((entry) => applyGloss(entry, { ...B2_GLOSSES_1, ...B2_GLOSSES_2 })),
};
