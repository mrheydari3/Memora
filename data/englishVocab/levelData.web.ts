/**
 * The vocabulary data, for the web build.
 *
 * Metro splits every `import()` into its own chunk, so each of these five calls
 * becomes one file holding one level's cards and nothing else. The entry chunk
 * therefore carries no card text at all: a launch parses the app, and the cards
 * arrive as five cached files.
 *
 * The fetches start when this module is evaluated, not when the boot effect
 * asks for them. Evaluation happens while the entry chunk is still running, so
 * the five requests overlap the rest of the entry's parse instead of queueing
 * behind the first render; `loadLevelData()` returns the same promise, so the
 * boot step waits for work that has already begun.
 *
 * All five are asked for together: the curriculum, Search and the offline
 * selection all address any id, so a level that is not loaded yet would read as
 * a missing card. The four that are not drawn immediately still arrive from the
 * service-worker shell cache, not the network.
 *
 * `SYNC_LEVEL_DATA` is null here, which is how
 * `services/content/vocabulary.ts` knows it must wait for `initVocabulary()`
 * before a screen reads a word.
 */
import type { LevelWords } from './levels/types';

export const SYNC_LEVEL_DATA: readonly LevelWords[] | null = null;

let pending: Promise<readonly LevelWords[]> | null = null;

function loadLevels(): Promise<readonly LevelWords[]> {
  return Promise.all([
    import('./levels/a1'),
    import('./levels/a2'),
    import('./levels/b1'),
    import('./levels/b2'),
    import('./levels/c1'),
  ]).then(([a1, a2, b1, b2, c1]) => [
    a1.levelWords,
    a2.levelWords,
    b1.levelWords,
    b2.levelWords,
    c1.levelWords,
  ]);
}

// Kick the requests off now; the boot step awaits this same promise.
pending = loadLevels();

export async function loadLevelData(): Promise<readonly LevelWords[]> {
  if (!pending) pending = loadLevels();
  return pending;
}
