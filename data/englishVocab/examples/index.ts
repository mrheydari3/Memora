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
import { mergeExamples, type ExamplePatch } from './patch';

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

export const a1Words = mergeExamples(a1Vocab, ENGLISH_EXAMPLE_PATCHES);
export const a2Words = mergeExamples(a2Vocab, ENGLISH_EXAMPLE_PATCHES);
export const b1Words = mergeExamples(b1Vocab, ENGLISH_EXAMPLE_PATCHES);
export const b2Words = mergeExamples(b2Vocab, ENGLISH_EXAMPLE_PATCHES);
export const c1Words = mergeExamples(c1Vocab, ENGLISH_EXAMPLE_PATCHES);

export type { ExamplePatch };
