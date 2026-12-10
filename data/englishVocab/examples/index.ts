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
 * The five levels are assembled in `../levels/*`, one module each, because the
 * web build loads them as separate chunks. This file is the whole pack in one
 * place for everything that runs in Node — the tests, the scripts and the
 * resource build — and it takes the levels from those same modules, so there is
 * one assembly and not two. Nothing on the web boot path imports this file.
 *
 * B2 and C1 are split in two slices only so the writing can be reviewed in
 * digestible diffs; the split is by id range and carries no meaning.
 */
import { levelWords as a1Level } from '../levels/a1';
import { levelWords as a2Level } from '../levels/a2';
import { levelWords as b1Level } from '../levels/b1';
import { levelWords as b2Level } from '../levels/b2';
import { levelWords as c1Level } from '../levels/c1';

import { A1_EXAMPLES } from './a1';
import { A2_EXAMPLES } from './a2';
import { B1_EXAMPLES } from './b1';
import { B2_EXAMPLES_1 } from './b2-1';
import { B2_EXAMPLES_2 } from './b2-2';
import { C1_EXAMPLES_1 } from './c1-1';
import { C1_EXAMPLES_2 } from './c1-2';
import type { ExamplePatch } from './patch';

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
 * The five levels, assembled once.
 *
 * Examples first, then the spelling layer, then the R4 gloss — the order is the
 * one `../levels/a1.ts` documents, and these are its results, not a second pass.
 */
export const a1Words = a1Level.words;
export const a2Words = a2Level.words;
export const b1Words = b1Level.words;
export const b2Words = b2Level.words;
export const c1Words = c1Level.words;

export type { ExamplePatch };
export { GLOSS_PATCHES, applyGloss } from '../glosses/index';
