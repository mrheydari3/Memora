/** C1 assembled, with all of its slices. See `./a1.ts`. */
import { c1Vocab } from '../c1';
import { C1_EXAMPLES_1 } from '../examples/c1-1';
import { C1_EXAMPLES_2 } from '../examples/c1-2';
import { mergeExamples } from '../examples/patch';
import { applyGloss } from '../glosses/apply';
import { C1_GLOSSES_1 } from '../glosses/c1-1';
import { C1_GLOSSES_2 } from '../glosses/c1-2';
import { C1_GLOSSES_3 } from '../glosses/c1-3';
import { C1_GLOSSES_4 } from '../glosses/c1-4';
import { applySpelling } from '../spelling/apply';
import { SPELLING_PATCHES } from '../spelling/patch';
import type { LevelWords } from './types';

export const levelWords: LevelWords = {
  code: 'c1',
  words: mergeExamples(c1Vocab, { ...C1_EXAMPLES_1, ...C1_EXAMPLES_2 })
    .map((entry) => applySpelling(entry, 'c1', SPELLING_PATCHES))
    .map((entry) =>
      applyGloss(entry, { ...C1_GLOSSES_1, ...C1_GLOSSES_2, ...C1_GLOSSES_3, ...C1_GLOSSES_4 })
    ),
};
