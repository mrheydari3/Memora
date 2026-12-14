/**
 * The English CEFR starter pack.
 *
 * Five decks, one per CEFR level, built from the b-amooz wordlists: the English
 * word on the front, its Persian gloss on the back, and two English example
 * sentences. The wordlists are bundled as generated data (see `./a1.ts` …
 * `./c1.ts`) and the examples are completed by the reviewed layer in
 * `./examples/`, which is keyed by the stable id and never renumbers a card. It
 * is all offline content: the app never fetches a word or generates a sentence
 * at runtime.
 *
 * Deck ids and card ids are stable so a re-install can never duplicate a card,
 * and the `english-cefr-v2` marker keeps a deleted deck deleted.
 */

import type { Deck, DeckFolder, Flashcard } from '../types';
import { findFolderByName } from '../folders';
import { V3_DECK_DEFAULTS } from '../deckDefaults';
import { defaultV3CardState } from '../v3Card';
import { a1Words, a2Words, b1Words, b2Words, c1Words } from './examples/index';

export type EnglishVocabEntry = {
  id: string;
  /**
   * The card's CEFR level, as data.
   *
   * The id is a frozen label: it keeps the level it was minted with for ever, so
   * a saved word, its FSRS record and its review history never break. When a
   * card's level is corrected, the id stays and this field changes. The course
   * is built from this field, never from the id's prefix.
   */
  level: EnglishLevelCode;
  front: string;
  back: string;
  /** The primary example sentence. */
  example?: string;
  /** The further example sentences, in order; the card shows both. */
  examples?: string[];
  /** The American form this card used, if any. Recorded, never displayed. */
  variants?: string[];
};

export type EnglishLevelCode = 'a1' | 'a2' | 'b1' | 'b2' | 'c1';

type EnglishLevel = {
  code: EnglishLevelCode;
  deckId: string;
  name: string;
  description: string;
  icon: string;
  /** Palette value: the level tint, read through the same tokens as the rest. */
  color: string;
  words: EnglishVocabEntry[];
};

export const ENGLISH_LEVELS: readonly EnglishLevel[] = [
  {
    code: 'a1',
    deckId: 'deck-en-a1',
    name: 'English A1 · Beginner',
    description: 'Beginner English with Persian meanings and an example sentence. Source: b-amooz CEFR wordlist.',
    icon: 'abc',
    color: '#5FD39A',
    words: a1Words,
  },
  {
    code: 'a2',
    deckId: 'deck-en-a2',
    name: 'English A2 · Elementary',
    description: 'Elementary English with Persian meanings and an example sentence. Source: b-amooz CEFR wordlist.',
    icon: 'spellcheck',
    color: '#6FD6E5',
    words: a2Words,
  },
  {
    code: 'b1',
    deckId: 'deck-en-b1',
    name: 'English B1 · Intermediate',
    description: 'Intermediate English with Persian meanings and an example sentence. Source: b-amooz CEFR wordlist.',
    icon: 'menu-book',
    color: '#7CBBFF',
    words: b1Words,
  },
  {
    code: 'b2',
    deckId: 'deck-en-b2',
    name: 'English B2 · Upper-intermediate',
    description: 'Upper-intermediate English with Persian meanings and an example sentence. Source: b-amooz CEFR wordlist.',
    icon: 'auto-stories',
    color: '#C9D3E0',
    words: b2Words,
  },
  {
    code: 'c1',
    deckId: 'deck-en-c1',
    name: 'English C1 · Advanced',
    description: 'Advanced English with Persian meanings and an example sentence. Source: b-amooz CEFR wordlist.',
    icon: 'local-library',
    color: '#F1C75B',
    words: c1Words,
  },
];

/** The fronts are English, so Study names them ENGLISH and reads them in en-US. */
export const ENGLISH_FRONT_LANGUAGE = 'en-US';

/** The folder the five level decks are filed in, so the shelf reads as one course. */
export const ENGLISH_FOLDER_ID = 'folder-en';
export const ENGLISH_FOLDER_NAME = 'English';
export const ENGLISH_FOLDER_ICON = 'translate';
export const ENGLISH_FOLDER_COLOR = '#7CBBFF';

export function buildEnglishFolder(now: number = Date.now()): DeckFolder {
  return {
    id: ENGLISH_FOLDER_ID,
    name: ENGLISH_FOLDER_NAME,
    createdAt: now,
    icon: ENGLISH_FOLDER_ICON,
    color: ENGLISH_FOLDER_COLOR,
  };
}

/**
 * The folder the decks belong in. A folder the user already named "English" is
 * reused rather than duplicated, and its id is what the decks must point at, so
 * the caller can file decks into `folderId` without knowing which case it hit.
 */
export function ensureEnglishFolder(
  folders: readonly DeckFolder[],
  now: number = Date.now()
): { folders: DeckFolder[]; folderId: string; added: boolean } {
  const existing =
    folders.find((folder) => folder.id === ENGLISH_FOLDER_ID) ??
    findFolderByName(folders, ENGLISH_FOLDER_NAME);
  if (existing) {
    return { folders: [...folders], folderId: existing.id, added: false };
  }
  return { folders: [...folders, buildEnglishFolder(now)], folderId: ENGLISH_FOLDER_ID, added: true };
}

export const ENGLISH_DECK_IDS: readonly string[] = ENGLISH_LEVELS.map((level) => level.deckId);

export const ENGLISH_CARD_COUNT = ENGLISH_LEVELS.reduce(
  (sum, level) => sum + level.words.length,
  0
);

/** A copy installs into the library exactly where the user's own decks end. */
export function buildEnglishDecks(now: number): Deck[] {
  return ENGLISH_LEVELS.map((level) => ({
    id: level.deckId,
    name: level.name,
    description: level.description,
    icon: level.icon,
    color: level.color,
    rating: 4.7,
    frontLanguage: ENGLISH_FRONT_LANGUAGE,
    algorithmPreset: 'fsrs',
    newCardsPerDay: 20,
    maxCardsPerDay: 80,
    shuffleCards: true,
    adaptiveOrdering: true,
    learningSteps: ['12 hours', '1 day', '2 days', '3 days'],
    masteredIntervalMultiplier: 2.5,
    ...V3_DECK_DEFAULTS,
    createdAt: now,
    archivedAt: null,
    folderId: ENGLISH_FOLDER_ID,
    pinnedAt: null,
  }));
}

export function buildEnglishCards(now: number): Record<string, Flashcard[]> {
  const cards: Record<string, Flashcard[]> = {};
  ENGLISH_LEVELS.forEach((level, levelIndex) => {
    cards[level.deckId] = level.words.map((entry, index) => ({
      id: entry.id,
      deckId: level.deckId,
      front: { text: entry.front, direction: 'ltr' as const },
      back: { text: entry.back, direction: 'rtl' as const },
      ...(entry.example ? { example: entry.example } : {}),
      ...(entry.examples && entry.examples.length > 0 ? { examples: [...entry.examples] } : {}),
      createdAt: now + levelIndex * 1000 + index,
      fsrs: defaultV3CardState(),
    }));
  });
  return cards;
}
