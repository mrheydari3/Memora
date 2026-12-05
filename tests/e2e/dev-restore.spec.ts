import { test, expect, type Page } from '@playwright/test';
import { STORAGE_KEYS as K } from '../../data/storageKeys';
import { ENGLISH_CARD_COUNT, ENGLISH_DECK_IDS } from '../../data/englishVocab/index';

/**
 * The Developer screen's "Restore shipped library" used to write the decks
 * without their folder, so Home showed five unfiled rows under "Folders 0"
 * while every deck still pointed at `folder-en`. This pins the shipped library
 * as one write: five English decks, one English folder, every deck filed.
 */

test.use({ reducedMotion: 'reduce', viewport: { width: 390, height: 844 } });

const settle = async (page: Page) => {
  await page.waitForSelector('[role="main"]', { timeout: 30_000 });
  await page.waitForTimeout(700);
};

type StoredDeck = { id: string; folderId?: string | null };

test('dev: restoring the shipped library writes the English folder with its decks', async ({
  page,
}) => {
  await page.goto('/dev');
  await settle(page);

  // The fixture writes German speech settings over the shipped English course.
  await page.getByRole('button', { name: 'Load test library' }).click();
  await expect(page.getByText('Test library loaded. It stays until you reset or wipe it.')).toBeVisible();

  await page.getByRole('button', { name: 'Restore shipped library' }).click();
  await expect(page.getByText('Back to the shipped library, with no history.')).toBeVisible();

  const state = await page.evaluate(
    (keys) => {
      const read = (key: string) => {
        const raw = localStorage.getItem(key);
        return raw ? JSON.parse(raw) : null;
      };
      return {
        folders: read(keys.folders) as { id: string; name: string }[],
        decks: read(keys.decks) as { id: string; folderId?: string | null }[],
        cards: read(keys.allCards) as Record<string, unknown[]>,
        starterPacks: read(keys.starterPacks) as { foldered?: boolean } | null,
        settings: read(keys.settings) as { ttsFrontVoiceLang?: string } | null,
      };
    },
    {
      folders: K.folders,
      decks: K.decks,
      allCards: K.allCards,
      starterPacks: K.starterPacks,
      settings: K.settings,
    }
  );

  expect(state.folders).toHaveLength(1);
  expect(state.folders[0]?.name).toBe('English');
  const folderId = state.folders[0]?.id;
  expect(state.decks.map((deck: StoredDeck) => deck.id)).toEqual([...ENGLISH_DECK_IDS]);
  for (const deck of state.decks) expect(deck.folderId).toBe(folderId);

  const cards = Object.values(state.cards ?? {}).reduce<number>(
    (sum, list) => sum + list.length,
    0
  );
  expect(cards).toBe(ENGLISH_CARD_COUNT);
  // The marker must agree with the write, or the next load would re-file or
  // recreate the folder the restore just saved.
  expect(state.starterPacks?.foldered).toBe(true);
  // Restoring the shipped course must also stop reading its English fronts in
  // the test library's German voice.
  expect(state.settings?.ttsFrontVoiceLang).toBe('en-US');

  await page.goto('/home');
  await settle(page);
  // The phone shelf draws the folder as a group, so the English course must be
  // visible as one group holding all five decks.
  await expect(page.getByTestId('folder-group').filter({ hasText: 'English' })).toContainText(
    '5 decks'
  );
  await expect(page.getByTestId('deck-row').filter({ hasText: 'Schritt Plus Neu' })).toHaveCount(0);
});
