import test from 'node:test';
import assert from 'node:assert/strict';

import {
  ENGLISH_PACK_ID,
  STARTER_PACK_VERSION,
  decideEnglishPack,
  readStarterPackState,
  withEnglishFolderRecorded,
  withEnglishPackInstalled,
  type StarterPackState,
} from './englishPack';
import {
  ENGLISH_CARD_COUNT,
  ENGLISH_DECK_IDS,
  ENGLISH_FOLDER_ID,
  ENGLISH_FRONT_LANGUAGE,
  ENGLISH_LEVELS,
  buildEnglishCards,
  buildEnglishDecks,
  ensureEnglishFolder,
} from './englishVocab/index';
import { sampleDecks } from './seed';
import type { DeckFolder } from './types';

const GERMAN = 'deck-german-a2b1';

test('the pack installs into a library that already has decks', () => {
  const decision = decideEnglishPack({ state: null, deckIds: [GERMAN] });
  assert.equal(decision.install, true);
  if (!decision.install) return;
  assert.deepEqual(decision.deckIds, [...ENGLISH_DECK_IDS]);
});

test('the marker stops a second delivery, so a deleted deck stays deleted', () => {
  const state: StarterPackState = { version: 1, installed: [ENGLISH_PACK_ID] };
  assert.deepEqual(decideEnglishPack({ state, deckIds: [GERMAN] }), {
    install: false,
    reason: 'installed',
  });
  // Even with every English deck deleted, the marker wins.
  assert.deepEqual(decideEnglishPack({ state, deckIds: [] }), {
    install: false,
    reason: 'installed',
  });
});

test('an emptied library is never repopulated', () => {
  assert.deepEqual(decideEnglishPack({ state: null, deckIds: [] }), {
    install: false,
    reason: 'emptied',
  });
});

test('a partial library receives only the decks it is missing', () => {
  const decision = decideEnglishPack({
    state: null,
    deckIds: [GERMAN, ENGLISH_DECK_IDS[0], ENGLISH_DECK_IDS[3]],
  });
  assert.equal(decision.install, true);
  if (!decision.install) return;
  assert.deepEqual(decision.deckIds, [ENGLISH_DECK_IDS[1], ENGLISH_DECK_IDS[2], ENGLISH_DECK_IDS[4]]);
});

test('a complete library records delivery without installing again', () => {
  const decision = decideEnglishPack({ state: null, deckIds: [GERMAN, ...ENGLISH_DECK_IDS] });
  assert.deepEqual(decision, { install: false, reason: 'present' });
});

test('the marker is normalised and idempotent', () => {
  assert.equal(readStarterPackState(null), null);
  assert.equal(readStarterPackState('[1,2]'), null);
  assert.deepEqual(readStarterPackState({ installed: ['x', 7, null], version: 'nope' }), {
    version: 1,
    installed: ['x'],
  });
  assert.deepEqual(readStarterPackState({}), { version: 1, installed: [] });

  const once = withEnglishPackInstalled(null);
  assert.deepEqual(once, { version: 1, installed: [ENGLISH_PACK_ID] });
  assert.deepEqual(withEnglishPackInstalled(once), once);
});

test('filing the decks is recorded, and a later marker write keeps it', () => {
  const filed = withEnglishFolderRecorded(null);
  assert.deepEqual(filed, {
    version: STARTER_PACK_VERSION,
    installed: [ENGLISH_PACK_ID],
    foldered: true,
  });
  // The marker is written again by the install path; that must not reset the
  // flag, or the folder would come back on the next boot.
  assert.equal(withEnglishPackInstalled(filed).foldered, true);
  assert.equal(readStarterPackState(filed)?.foldered, true);
  // A marker written before filing existed reads as unfiled, so it migrates.
  assert.equal(readStarterPackState({ version: 1, installed: [ENGLISH_PACK_ID] })?.foldered, undefined);
});

test('the five level decks are filed in one English folder', () => {
  const none: DeckFolder[] = [];
  const made = ensureEnglishFolder(none, 1);
  assert.equal(made.added, true);
  assert.equal(made.folderId, ENGLISH_FOLDER_ID);
  assert.equal(made.folders.length, 1);
  assert.equal(made.folders[0]?.name, 'English');
  assert.equal(made.folders[0]?.icon, 'translate');

  // Idempotent: a second boot finds it and adds nothing.
  const again = ensureEnglishFolder(made.folders, 2);
  assert.equal(again.added, false);
  assert.equal(again.folderId, ENGLISH_FOLDER_ID);
  assert.equal(again.folders.length, 1);

  // A folder the user already named "English" is reused, never duplicated.
  const mine: DeckFolder = { id: 'folder-mine', name: 'english', createdAt: 3 };
  const reused = ensureEnglishFolder([mine], 4);
  assert.equal(reused.added, false);
  assert.equal(reused.folderId, 'folder-mine');
  assert.equal(reused.folders.length, 1);
});

test('every shipped deck declares the language of its fronts', () => {
  assert.equal(ENGLISH_FRONT_LANGUAGE, 'en-US');
  assert.equal(sampleDecks[0]?.frontLanguage, 'de-DE');
});

test('the bundled data is complete and every card is a real card', () => {
  const decks = buildEnglishDecks(1_700_000_000_000);
  const cards = buildEnglishCards(1_700_000_000_000);

  assert.equal(decks.length, 5);
  assert.deepEqual(decks.map((deck) => deck.id), [...ENGLISH_DECK_IDS]);
  for (const deck of decks) {
    assert.equal(deck.algorithmPreset, 'fsrs');
    assert.equal(deck.folderId, ENGLISH_FOLDER_ID);
    assert.ok(deck.name.startsWith('English '));
    // Every English deck names its fronts and their voice from its own data,
    // instead of inheriting the German global voice setting.
    assert.equal(deck.frontLanguage, ENGLISH_FRONT_LANGUAGE);
  }

  const ids = new Set<string>();
  let total = 0;
  for (const level of ENGLISH_LEVELS) {
    const list = level.words;
    assert.ok(list.length > 100, `${level.code} has ${list.length} words`);
    for (const entry of list) {
      assert.ok(entry.front.length > 0, `${entry.id} has a front`);
      assert.ok(entry.back.length > 0, `${entry.id} has a back`);
      assert.ok(!ids.has(entry.id), `${entry.id} is unique`);
      ids.add(entry.id);
      total += 1;
    }
  }
  assert.equal(total, ENGLISH_CARD_COUNT);
  assert.ok(ENGLISH_CARD_COUNT > 6_000, `pack holds ${ENGLISH_CARD_COUNT} cards`);

  // The card builder must use the stored ids, not re-derive them, so a
  // re-install overwrites rather than duplicates.
  for (const deckId of ENGLISH_DECK_IDS) {
    const list = cards[deckId];
    assert.ok(list && list.length > 0, `${deckId} has cards`);
    for (const card of list) {
      assert.equal(card.deckId, deckId);
      assert.equal(card.front.direction, 'ltr');
      assert.equal(card.back.direction, 'rtl');
      assert.equal(card.fsrs.state, 'New');
    }
  }
});
