/**
 * The Persian gloss layer, applied.
 *
 * `applyGloss` is pure and id-keyed: an entry the layer names comes back with
 * the rewritten Persian gloss; every other entry comes back unchanged. It runs
 * once, in `../examples/index.ts`, after the example and spelling layers, so
 * every consumer — the deck, the card adapter, the curriculum and the resource
 * build — shows the same gloss for the same id.
 *
 * The layer is keyed by the frozen card id and holds only the gloss. It is not a
 * copy of the generated deck: R5 can regenerate the base and this file still
 * applies. A card the layer does not name cannot change, and an id the pack does
 * not hold cannot be added.
 */
import { applyGloss as applyWith } from './apply';
import type { GlossEntry } from './apply';
import { A1_GLOSSES } from './a1';
import { A2_GLOSSES } from './a2';
import { B1_GLOSSES } from './b1';
import { B2_GLOSSES_1 } from './b2-1';
import { B2_GLOSSES_2 } from './b2-2';
import { C1_GLOSSES_1 } from './c1-1';
import { C1_GLOSSES_2 } from './c1-2';
import { C1_GLOSSES_3 } from './c1-3';
import { C1_GLOSSES_4 } from './c1-4';

/** Every rewrite in one map. Ids carry their level, so no two slices collide. */
export const GLOSS_PATCHES: Record<string, string> = {
  ...A1_GLOSSES,
  ...A2_GLOSSES,
  ...B1_GLOSSES,
  ...B2_GLOSSES_1,
  ...B2_GLOSSES_2,
  ...C1_GLOSSES_1,
  ...C1_GLOSSES_2,
  ...C1_GLOSSES_3,
  ...C1_GLOSSES_4,
};

export type { GlossEntry } from './apply';

/**
 * One entry with its rewritten gloss, or the same entry when none is written.
 *
 * The whole layer by default, which is what every consumer outside a lazy level
 * chunk wants; the chunk modules call `applyGloss` from `./apply` with their own
 * slice, so one level never pulls the other four in.
 */
export function applyGloss<T extends GlossEntry>(
  entry: T,
  patches: Record<string, string> = GLOSS_PATCHES
): T {
  return applyWith(entry, patches);
}
