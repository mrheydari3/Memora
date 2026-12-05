import type { Deck, DeckFolder, Flashcard } from './types';
import {
  buildEnglishCards,
  buildEnglishDecks,
  buildEnglishFolder,
} from './englishVocab/index';

/**
 * The shipped library: one course, English with Persian.
 *
 * A fresh install seeds the five English CEFR decks — the English word on the
 * front, its Persian meaning on the back, plus an example sentence — filed in
 * their own folder. Nothing else ships: Memora teaches English with Persian
 * meanings, so the shelf starts as the course the release is about and the app
 * never asks which language to show first.
 *
 * The decks, the folder that holds them and their cards are built together so
 * no caller can save one without the others. A restored library whose decks
 * point at a folder that was never written would render as five unfiled rows.
 */
export function buildShippedLibrary(now: number = Date.now()): {
  decks: Deck[];
  folders: DeckFolder[];
  cards: Record<string, Flashcard[]>;
} {
  const folder = buildEnglishFolder(now);
  return {
    // buildEnglishDecks already files every deck into ENGLISH_FOLDER_ID; the
    // test below holds the two in step if either changes.
    decks: buildEnglishDecks(now),
    folders: [folder],
    cards: buildEnglishCards(now),
  };
}

const shipped = buildShippedLibrary(Date.now());

/** The decks a fresh install writes. */
export const sampleDecks: Deck[] = shipped.decks;
/** The cards that belong to `sampleDecks`, keyed by deck id. */
export const sampleCards: Record<string, Flashcard[]> = shipped.cards;
