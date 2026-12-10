/**
 * The gloss rewrite itself, without the aggregate map.
 *
 * `index.ts` imports every slice of the layer, so a module that only needs one
 * level's glosses must not import it: the lazy level chunks in `../levels/*`
 * pass their own slice here, and the whole pack is still assembled for Node by
 * `../examples/index.ts`.
 */

export type GlossEntry = {
  id: string;
  back: string;
};

/** One entry with its rewritten gloss, or the same entry when none is written. */
export function applyGloss<T extends GlossEntry>(
  entry: T,
  patches: Record<string, string>
): T {
  const gloss = patches[entry.id];
  return gloss ? { ...entry, back: gloss } : entry;
}
