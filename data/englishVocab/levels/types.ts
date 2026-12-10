/**
 * One assembled level, as the lazy chunks and the synchronous loader hand it on.
 *
 * `code` is the CEFR level the cards were assembled at, not the label inside an
 * id: the id is frozen with the level it was minted at, and `level` on each
 * entry is the truth. The loader and `../../services/content/vocabulary.ts`
 * group by this code, so the two paths cannot disagree about which deck a card
 * belongs to.
 */
export type LevelName = 'a1' | 'a2' | 'b1' | 'b2' | 'c1';

export type VocabEntry = {
  id: string;
  front: string;
  back: string;
  example?: string;
  examples?: string[];
  variants?: string[];
  level: LevelName;
};

export type LevelWords = {
  code: LevelName;
  words: VocabEntry[];
};
