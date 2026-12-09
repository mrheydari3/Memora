/**
 * The one-time starter-pack decision.
 *
 * The English CEFR decks must land in the database of an install that already
 * exists, not only on a fresh one, so `useDeckStore.load()` asks this module
 * what to do before it renders a library. Keeping the decision pure means the
 * three cases that matter can be tested without AsyncStorage or React:
 *
 *   1. never delivered  → install the decks that are not already there;
 *   2. already delivered → do nothing, so a deck the user deleted stays deleted;
 *   3. empty library     → do nothing, because "no decks" is a decision the app
 *                          documents it will not undo (see `data/repository.ts`).
 *
 * Case 3 is checked on the deck list rather than a flag: a wiped library and a
 * corrupt read both read as zero decks, and neither may be repopulated.
 */

import { ENGLISH_DECK_IDS } from './englishVocab/index';

/**
 * Versioned so a later revision can ship a second pack without re-adding this
 * one. R3 moved it to v2 with the pack rebuild: the cards and their ids changed,
 * so there is no user-data migration and an old library is not carried forward.
 */
export const ENGLISH_PACK_ID = 'english-cefr-v2';
export const STARTER_PACK_VERSION = 2;

export type StarterPackState = {
  version: number;
  installed: string[];
  /**
   * Set once the level decks have been filed into their folder. Without it the
   * folder backfill would recreate the folder on every boot, so a user who
   * deleted it could never get rid of it.
   */
  foldered?: boolean;
};

export type EnglishPackDecision =
  | { install: false; reason: 'installed' | 'emptied' | 'present' }
  | { install: true; deckIds: string[] };

const asStringArray = (value: unknown): string[] =>
  Array.isArray(value) ? value.filter((entry): entry is string => typeof entry === 'string') : [];

/** Normalise whatever JSON was on disk; an unknown shape reads as "never installed". */
export function readStarterPackState(value: unknown): StarterPackState | null {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return null;
  const record = value as Record<string, unknown>;
  return {
    version:
      typeof record.version === 'number' && Number.isFinite(record.version)
        ? record.version
        : STARTER_PACK_VERSION,
    installed: asStringArray(record.installed),
    ...(record.foldered === true ? { foldered: true } : {}),
  };
}

export function decideEnglishPack(input: {
  state: StarterPackState | null;
  deckIds: readonly string[];
}): EnglishPackDecision {
  if (input.state?.installed.includes(ENGLISH_PACK_ID)) {
    return { install: false, reason: 'installed' };
  }
  if (input.deckIds.length === 0) {
    return { install: false, reason: 'emptied' };
  }
  const present = new Set(input.deckIds);
  const missing = ENGLISH_DECK_IDS.filter((id) => !present.has(id));
  if (missing.length === 0) {
    // The decks are already here, so record the delivery and never touch them.
    return { install: false, reason: 'present' };
  }
  return { install: true, deckIds: missing };
}

export function withEnglishPackInstalled(state: StarterPackState | null): StarterPackState {
  const installed = state?.installed ?? [];
  return {
    version: STARTER_PACK_VERSION,
    installed: installed.includes(ENGLISH_PACK_ID) ? installed : [...installed, ENGLISH_PACK_ID],
    ...(state?.foldered ? { foldered: true } : {}),
  };
}

/** Records that the decks were filed, so a deleted folder is never recreated. */
export function withEnglishFolderRecorded(state: StarterPackState | null): StarterPackState {
  return { ...withEnglishPackInstalled(state), foldered: true };
}
