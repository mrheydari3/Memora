/**
 * The vocabulary example layer.
 *
 * The five level files (`./a1.ts` … `./c1.ts`) are generated from b-amooz and
 * carry exactly one English example for most words, none for 696 of them, and a
 * handful that never mention the headword at all. They are also the files a
 * re-import would overwrite, so the corrections never live there: they live in
 * this layer, keyed by the entry's stable id.
 *
 * A patch says what to do with that id, never what the whole card looks like:
 *
 *   - `add`    — sentences appended after the bundled example (the usual case:
 *                one bundled example + one written second example).
 *   - `replace`— a corrected primary sentence, for an entry whose bundled
 *                example never mentions the headword or duplicates another.
 *
 * Merging is pure and id-keyed, so a user's saved word, its FSRS record and its
 * review history are untouched by anything here: only the display sentences of
 * the bundled pack change, and they keep their ids.
 */

export type ExamplePatch = {
  /** A corrected primary example; supersedes the bundled one. */
  replace?: string;
  /** Sentences appended after the primary, in order. */
  add?: string[];
};

export type RawVocabEntry = { id: string; front: string; back: string; example?: string };

export type MergedVocabEntry<T extends RawVocabEntry> = T & {
  /** The primary example: the first sentence a card shows. */
  example?: string;
  /** The further examples, in order. Always one when the layer is complete. */
  examples?: string[];
};

/**
 * Every example sentence for an entry, primary first.
 *
 * A patch's `add` sentences are the ones *after* the primary, so an entry with a
 * good bundled example carries one added sentence and an entry with none
 * carries two.
 */
export function mergedExamples(entry: RawVocabEntry, patch?: ExamplePatch): string[] {
  const primary = patch?.replace ?? entry.example;
  const sentences: string[] = [];
  if (primary && primary.trim()) sentences.push(primary.trim());
  for (const extra of patch?.add ?? []) {
    const text = extra.trim();
    if (!text) continue;
    // The layer must not repeat a sentence on the same card, whatever the case.
    if (sentences.some((kept) => kept.toLowerCase() === text.toLowerCase())) continue;
    sentences.push(text);
  }
  return sentences;
}

/**
 * Apply the layer to one level's entries.
 *
 * `example`/`examples` are rebuilt from the merge, so dropping a patch restores
 * the bundled sentence without touching the generated file. An entry the layer
 * does not mention keeps exactly what it shipped with.
 */
export function mergeExamples<T extends RawVocabEntry>(
  entries: readonly T[],
  patches: Record<string, ExamplePatch>
): MergedVocabEntry<T>[] {
  return entries.map((entry) => {
    const sentences = mergedExamples(entry, patches[entry.id]);
    const [primary, ...rest] = sentences;
    return {
      ...entry,
      ...(primary ? { example: primary } : {}),
      ...(rest.length > 0 ? { examples: rest } : {}),
    };
  });
}
