/**
 * The vocabulary data, for Node and native.
 *
 * This is the platform module that `services/content/vocabulary.ts` reads. On
 * Node and native everything ships in one bundle anyway, so the words arrive
 * synchronously and every reader keeps working at import time exactly as it did
 * before the web chunks existed.
 *
 * The web build resolves `./levelData.web.ts` instead, which has no synchronous
 * data and loads one chunk per level. `SYNC_LEVEL_DATA` is how the vocabulary
 * source knows which of the two it is talking to: non-null means the pack is
 * already in memory.
 */
import { a1Words, a2Words, b1Words, b2Words, c1Words } from './examples/index';
import type { LevelWords } from './levels/types';

export const SYNC_LEVEL_DATA: readonly LevelWords[] | null = [
  { code: 'a1', words: a1Words },
  { code: 'a2', words: a2Words },
  { code: 'b1', words: b1Words },
  { code: 'b2', words: b2Words },
  { code: 'c1', words: c1Words },
];

/** This platform already holds the pack: there is nothing to load. */
export async function loadLevelData(): Promise<readonly LevelWords[]> {
  if (!SYNC_LEVEL_DATA) throw new Error('levelData: the synchronous pack is missing');
  return SYNC_LEVEL_DATA;
}
