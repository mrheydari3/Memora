/**
 * The one asynchronous content boot step.
 *
 * The web build ships no card text in the entry chunk: each CEFR level is its
 * own chunk, fetched here. This module loads them and then builds the course
 * structure over them, so the moment a route mounts every synchronous reader is
 * complete — `findEntry`, `ALL_WORDS`, `LEVELS`, the lesson index, the totals.
 *
 * On Node and native both steps already ran at import time and this is a no-op,
 * which is why the same call can sit in the root layout on every platform.
 *
 * It is deliberately separate from `vocabulary.ts` and `curriculum.ts`: those
 * two must stay importable without boot code, and the curriculum must not import
 * the loader (the loader is web-only).
 */
import { buildCurriculum, curriculumIsBuilt } from '../engines/curriculum';
import { initVocabulary } from './vocabulary';

export async function initContent(): Promise<void> {
  await initVocabulary();
  buildCurriculum();
  if (!curriculumIsBuilt()) {
    throw new Error('initContent: the vocabulary loaded but the course did not build');
  }
}
