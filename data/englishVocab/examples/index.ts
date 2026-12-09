/**
 * The example layer, assembled.
 *
 * Every file below is keyed by the entry's stable id and only says what to add
 * to (or correct in) the generated base data. `mergeExamples` folds them
 * together once, at module load, so every consumer — the card builder, the
 * curriculum adapter, the audit script and the coverage test — sees the same two
 * sentences for the same id. Nothing here renumbers an id, so a saved word, its
 * FSRS record and its review history keep pointing at the same card.
 *
 * B2 and C1 are split in two slices only so the writing can be reviewed in
 * digestible diffs; the split is by id range and carries no meaning.
 */
import { a1Vocab } from '../a1';
import { a2Vocab } from '../a2';
import { b1Vocab } from '../b1';
import { b2Vocab } from '../b2';
import { c1Vocab } from '../c1';

import { A1_EXAMPLES } from './a1';
import { A2_EXAMPLES } from './a2';
import { B1_EXAMPLES } from './b1';
import { B2_EXAMPLES_1 } from './b2-1';
import { B2_EXAMPLES_2 } from './b2-2';
import { C1_EXAMPLES_1 } from './c1-1';
import { C1_EXAMPLES_2 } from './c1-2';
import { mergeExamples, type ExamplePatch, type RawVocabEntry } from './patch';
import { applyGloss } from '../glosses/index';
import { applySpelling } from '../spelling/index';

/**
 * The whole layer in one map.
 *
 * Ids are level-prefixed (`en-b1-0007`), so no two slices can collide and a
 * duplicate key would be a bug the coverage test catches, not a silent
 * overwrite here.
 */
export const ENGLISH_EXAMPLE_PATCHES: Record<string, ExamplePatch> = {
  ...A1_EXAMPLES,
  ...A2_EXAMPLES,
  ...B1_EXAMPLES,
  ...B2_EXAMPLES_1,
  ...B2_EXAMPLES_2,
  ...C1_EXAMPLES_1,
  ...C1_EXAMPLES_2,
};

/**
 * The assembly: examples first, then the spelling layer, then the R4 gloss.
 *
 * Order matters. The examples layer needs the generated headword to keep its
 * sentences in agreement with the front, the spelling layer is the only step
 * that may change the front, and the gloss layer is the only step that may
 * change the back. Each step is id-keyed, so a card that no layer names keeps
 * exactly the generated text.
 */
const assemble = (entries: readonly RawVocabEntry[], level: 'a1' | 'a2' | 'b1' | 'b2' | 'c1') =>
  mergeExamples(entries, ENGLISH_EXAMPLE_PATCHES)
    .map((entry) => applySpelling(entry, level))
    .map((entry) => applyGloss(entry));

export const a1Words = assemble(a1Vocab, 'a1');
export const a2Words = assemble(a2Vocab, 'a2');
export const b1Words = assemble(b1Vocab, 'b1');
export const b2Words = assemble(b2Vocab, 'b2');
export const c1Words = assemble(c1Vocab, 'c1');

export type { ExamplePatch };
export { GLOSS_PATCHES, applyGloss } from '../glosses/index';
