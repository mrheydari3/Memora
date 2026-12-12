import { expect, test, type Page } from '@playwright/test';

import { ALL_ENTRIES } from '../../services/content/vocabulary';
import { LEVELS } from '../../services/engines/curriculum';
import { searchCurriculum } from '../../services/engines/persian';
import { openV4, readRoot, seedV4, waitForLaunch } from './v4';
import { settle } from './session-fixtures';

/**
 * Phase 4 acceptance — Learn and find/save (docs/ui-redesign-5.0.md §6,
 * "Phase 4 — Learn and find/save", one test per row).
 *
 * The rows are: the Practice grid, the mode state, the verb rule, search
 * totals and paging, URL state, save, the saved run, and the gloss rule. The
 * lesson-row half of the verb rule has its own test, because a row that opens a
 * place and a button that starts a run are two different controls.
 */

const PHONE = { width: 390, height: 844 };

const MODE_TITLES = [
  'Quick Recall',
  'Reverse Recall',
  'Spelling',
  'Listening',
  'Word Matching',
  'Fill in the Blank',
  'Speed Challenge',
  'Difficult Words',
  'Mixed Practice',
];

type Root = {
  learning: {
    bookmarks: string[];
    session: {
      kind: string;
      label: string;
      scope?: string;
      mode?: string;
      index: number;
      steps: {
        kind: string;
        options?: { id: string; text: string; correct: boolean }[];
      }[];
    } | null;
    lastResult: { kind: string; label: string; mode?: string } | null;
  };
};

async function learning(page: Page): Promise<Root['learning']> {
  return (await readRoot<Root>(page)).learning;
}

/**
 * The v4 seed records the first eight A1 lessons as complete, so the next
 * lesson is number nine. The unit that holds it is the one with a hero start
 * control; reading it from the curriculum keeps this test off a hard-coded id.
 */
const NEXT_LESSON_ID = 'l-a1-09';
const NEXT_LESSON_UNIT =
  LEVELS[0].units.find((unit) => unit.lessons.some((lesson) => lesson.id === NEXT_LESSON_ID))?.id ??
  LEVELS[0].units[0].id;

/** The integer the count line prints before "result". */
async function resultTotal(page: Page): Promise<number> {
  const text = await page.getByTestId('dictionary-total').innerText();
  const digits = text.match(/[\d,]+/)?.[0] ?? '0';
  return Number(digits.replace(/,/g, ''));
}

test.use({ viewport: PHONE, reducedMotion: 'reduce' });

test('Practice: all nine modes are on screen without a scroll at 390 × 844', async ({ page }) => {
  await seedV4(page, { introduced: 40 });
  await openV4(page, '/practice');
  await settle(page);

  for (const title of MODE_TITLES) {
    const tile = page.getByRole('button', { name: new RegExp(`^${title}`) });
    await expect(tile, `${title} is on the page`).toHaveCount(1);
    const box = await tile.boundingBox();
    expect(box, `${title} has a box`).not.toBeNull();
    expect(box!.y, `${title} starts below the app bar`).toBeGreaterThanOrEqual(0);
    expect(box!.y + box!.height, `${title} ends above the fold`).toBeLessThanOrEqual(PHONE.height);
    expect(box!.height, `${title} is a 44 px target`).toBeGreaterThanOrEqual(44);
  }

  // Nothing was scrolled to reach the ninth mode: the body still sits at zero.
  const scrollTop = await page.evaluate(
    () => document.querySelector<HTMLElement>('[data-testid="screen-scroll"]')?.scrollTop ?? -1
  );
  expect(scrollTop).toBe(0);
});

test('Mode state: Listening with TTS off explains itself and opens Speech settings in one press', async ({
  page,
}) => {
  await seedV4(page, { introduced: 40 });
  await openV4(page, '/practice');
  await settle(page);

  // The default library ships silent, so this is the state a new learner meets.
  const tile = page.getByRole('button', { name: /^Listening/ });
  await expect(tile).toContainText('Text-to-Speech is off');
  expect(await tile.getAttribute('aria-disabled')).toBeNull();

  await tile.click();
  await expect(page).toHaveURL(/\/settings\/tts$/, { timeout: 15_000 });
  await expect(page.getByText('Text-to-Speech', { exact: true }).first()).toBeVisible();
});

test('Verb rule: every Start and Continue control on a level and a unit starts a session', async ({
  browser,
}) => {
  for (const path of ['/level/A1', `/unit/${NEXT_LESSON_UNIT}`]) {
    const context = await browser.newContext({ viewport: PHONE, reducedMotion: 'reduce' });
    const page = await context.newPage();
    await seedV4(page, { introduced: 40 });
    await openV4(page, path);
    await settle(page);

    const hero = page.getByRole('button', { name: /^(Start|Continue|Revisit) · / });
    await expect(hero, `${path} has one start control`).toHaveCount(1);
    await hero.click();

    await expect(page, `${path} starts a session`).toHaveURL(/\/session$/, { timeout: 20_000 });
    expect((await learning(page)).session?.kind).toBe('lesson');
    await context.close();
  }
});

test('Verb rule: a lesson row opens the lesson detail instead of starting the run', async ({
  browser,
}) => {
  for (const [path, action] of [
    ['/level/A1', 'Open Lesson'],
    ['/unit/u-a1-1', 'Open this lesson'],
  ] as const) {
    const context = await browser.newContext({ viewport: PHONE, reducedMotion: 'reduce' });
    const page = await context.newPage();
    await seedV4(page, { introduced: 0, due: 0, reviews: 0 });
    await openV4(page, path);
    await settle(page);

    await page.getByRole('button', { name: new RegExp(`^${action}`) }).first().click();

    await expect(page, `${path} opens the lesson page`).toHaveURL(/\/lesson\/l-a1-\d+$/, {
      timeout: 20_000,
    });
    // The detail page asks before it starts anything.
    await expect(
      page.getByRole('button', { name: /^(Start lesson|Practise this lesson again|Resume session)$/ })
    ).toBeVisible();
    expect((await learning(page)).session, `${path} started no session`).toBeNull();
    await context.close();
  }
});

test('Search: a broad query reports a true total and pages in 50s', async ({ page }) => {
  await seedV4(page, { introduced: 40 });
  await openV4(page, '/dictionary');
  await settle(page);

  await page.getByRole('textbox', { name: 'Search the dictionary' }).fill('a');
  await expect
    .poll(() => resultTotal(page))
    .toBeGreaterThan(60);

  const total = await resultTotal(page);
  const expected = searchCurriculum(ALL_ENTRIES, 'a', ALL_ENTRIES.length).length;
  expect(total, 'the count is the whole match set, not the loaded page').toBe(expected);

  // One page of rows, then exactly 50 more.
  await expect(page.getByTestId('word-row')).toHaveCount(50);
  await page.getByRole('button', { name: 'Show 50 more' }).click();
  await expect(page.getByTestId('word-row')).toHaveCount(100);
});

test('Search: a filter applies to the whole set, not only the loaded page', async ({ page }) => {
  await seedV4(page, { introduced: 40 });
  await openV4(page, '/dictionary');
  await settle(page);

  await page.getByRole('textbox', { name: 'Search the dictionary' }).fill('a');
  await expect.poll(() => resultTotal(page)).toBeGreaterThan(60);
  const all = await resultTotal(page);

  await page.getByRole('button', { name: 'C1', exact: true }).click();
  await expect.poll(() => resultTotal(page)).not.toBe(all);

  const expected = searchCurriculum(ALL_ENTRIES, 'a', ALL_ENTRIES.length).filter(
    (hit) => hit.word.level === 'C1'
  ).length;
  expect(await resultTotal(page)).toBe(expected);
  // The filter narrowed the list; the page still starts at its first row.
  await expect(page.getByTestId('word-row')).toHaveCount(Math.min(50, expected));
});

test('URL state: the query survives a refresh and a Back from a word, and a bad param falls back to All', async ({
  page,
}) => {
  await seedV4(page, { introduced: 40 });
  await openV4(page, '/dictionary');
  await settle(page);

  const search = page.getByRole('textbox', { name: 'Search the dictionary' });
  await search.fill('goodbye');
  await expect(page).toHaveURL(/q=goodbye/);

  await page.reload();
  await waitForLaunch(page);
  await expect(search).toHaveValue('goodbye');
  await expect(page.getByTestId('word-row').first()).toContainText('goodbye');

  await page.getByTestId('word-row').first().click();
  await expect(page).toHaveURL(/\/word\/en-a1-\d+$/);
  await page.getByRole('button', { name: 'Go back' }).click();
  await expect(page).toHaveURL(/\/dictionary\?q=goodbye$/);
  await expect(search).toHaveValue('goodbye');

  // An unknown filter and level are ignored, and the URL settles on All.
  await openV4(page, '/dictionary?filter=nonsense&level=ZZ');
  await settle(page);
  await expect(page.getByRole('button', { name: 'All', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true'
  );
  await expect(page.getByRole('button', { name: 'All levels' })).toHaveAttribute(
    'aria-pressed',
    'true'
  );
  await expect(page).toHaveURL(/\/dictionary$/);
  await expect(page.getByTestId('dictionary-total')).toContainText('words · offline');
});

test('Save: one tap from a dictionary row, a toast that names the word, and Undo', async ({
  page,
}) => {
  await seedV4(page, { introduced: 40 });
  await openV4(page, '/dictionary');
  await settle(page);

  const search = page.getByRole('textbox', { name: 'Search the dictionary' });
  await search.fill('goodbye');
  await expect(page.getByTestId('word-row')).toHaveCount(1);

  const before = (await learning(page)).bookmarks.length;
  const save = page.getByRole('button', { name: /^Save / });
  await expect(save).toHaveAccessibleName('Save goodbye');
  await save.click();

  const toast = page.getByTestId('dictionary-toast');
  await expect(toast).toBeVisible();
  await expect(toast).toContainText('Saved goodbye');
  expect((await learning(page)).bookmarks).toHaveLength(before + 1);

  await toast.getByRole('button', { name: 'Undo' }).click();
  await expect
    .poll(async () => (await learning(page)).bookmarks.length)
    .toBe(before);
  await expect(page.getByRole('button', { name: 'Save goodbye' })).toBeVisible();
});

test('Save: a refused write reverts the change and says so', async ({ page }) => {
  await seedV4(page, { introduced: 40 });
  await openV4(page, '/dictionary');
  await settle(page);

  await page.getByRole('textbox', { name: 'Search the dictionary' }).fill('goodbye');
  await expect(page.getByTestId('word-row')).toHaveCount(1);
  const before = (await learning(page)).bookmarks.length;

  // The browser refuses the write, as a full device does.
  await page.evaluate(() => {
    Storage.prototype.setItem = function blocked() {
      throw new DOMException('full', 'QuotaExceededError');
    };
  });

  await page.getByRole('button', { name: 'Save goodbye' }).click();
  await expect(page.getByTestId('dictionary-save-error')).toBeVisible();
  // The shelf is unchanged, on the screen and in the library.
  await expect(page.getByRole('button', { name: 'Save goodbye' })).toBeVisible();
  await expect(page.getByTestId('dictionary-toast')).toHaveCount(0);
  expect((await learning(page)).bookmarks).toHaveLength(before);
});

test('Save: one tap on a word page gives the same receipt', async ({ page }) => {
  await seedV4(page, { introduced: 40 });
  await openV4(page, '/word/en-a1-0360');
  await settle(page);

  const before = (await learning(page)).bookmarks.length;
  const save = page.getByRole('button', { name: /^(Save word|Remove from saved)$/ });
  const wasSaved = (await save.getAttribute('aria-label')) === 'Remove from saved';
  await save.click();

  const toast = page.getByTestId('word-toast');
  await expect(toast).toBeVisible();
  await expect(toast).toContainText(wasSaved ? 'Removed' : 'Saved');
  await expect(toast.getByRole('button', { name: 'Undo' })).toBeVisible();
  expect((await learning(page)).bookmarks).toHaveLength(before + (wasSaved ? -1 : 1));

  await toast.getByRole('button', { name: 'Undo' }).click();
  await expect.poll(async () => (await learning(page)).bookmarks.length).toBe(before);
});

test('Saved run: "Practise these N words" starts a run whose result names the saved scope', async ({
  page,
}) => {
  await seedV4(page, { introduced: 40 });
  await openV4(page, '/saved');
  await settle(page);

  const bookmarks = (await learning(page)).bookmarks.length;
  expect(bookmarks, 'the seed saves more than one word').toBeGreaterThanOrEqual(4);

  await page.getByRole('button', { name: `Practise these ${bookmarks} words` }).click();
  await expect(page).toHaveURL(/\/session$/, { timeout: 20_000 });

  const started = (await learning(page)).session;
  expect(started?.scope).toBe('SAVED');
  expect(started?.label).toBe('Saved words');
  await expect(page.getByText('Saved words', { exact: false }).filter({ visible: true }).first()).toBeVisible();

  // Answer the run out; the result must still name the shelf.
  for (let guard = 0; guard < 20; guard += 1) {
    const session = (await learning(page)).session;
    if (!session) break;
    const step = session.steps[session.index];
    expect(step.kind, 'Quick Recall asks choices').toBe('choice');
    const correct = step.options!.findIndex((option) => option.correct);
    await page.getByRole('radio').nth(correct).click();
    await page.getByRole('button', { name: 'Continue' }).click();
    await page.waitForTimeout(120);
  }

  await expect(page).toHaveURL(/\/results$/, { timeout: 20_000 });
  await expect(page.getByRole('heading', { name: 'Saved words' })).toBeVisible();
  // The scope line prints the shelf's name, not the stored 'SAVED' token.
  await expect(page.getByTestId('results-label')).toContainText('Saved words');
  expect((await learning(page)).lastResult?.label).toBe('Saved words');
  expect((await learning(page)).lastResult?.kind).toBe('practice');
});

test('Gloss: no screen puts Persian and English in one run, and every Persian run is isolated', async ({
  page,
}) => {
  await seedV4(page, { introduced: 40, weak: 6 });
  const routes = [
    '/dictionary',
    '/difficult',
    '/saved',
    '/word/en-a1-0896',
    '/practice',
    '/learn',
    '/level/A1',
    '/unit/u-a1-1',
    '/lesson/l-a1-01',
    '/statistics',
  ];

  for (const path of routes) {
    await openV4(page, path);
    await settle(page);

    const mixed = await page.evaluate(() => {
      const out: string[] = [];
      for (const element of Array.from(document.querySelectorAll('*'))) {
        if (element.children.length > 0) continue;
        const text = (element.textContent ?? '').trim();
        if (!text) continue;
        const persian = /[\u0600-\u06FF]/.test(text);
        const latin = /[A-Za-z]/.test(text);
        if (persian && latin) out.push(text);
      }
      return out;
    });
    expect(mixed, `${path} mixes Persian and English in one string`).toEqual([]);

    const notIsolated = await page.evaluate(() =>
      Array.from(document.querySelectorAll<HTMLElement>('[lang="fa"]'))
        .filter((element) => getComputedStyle(element).unicodeBidi !== 'isolate')
        .map((element) => (element.textContent ?? '').trim())
    );
    expect(notIsolated, `${path} has an unisolated Persian run`).toEqual([]);
  }
});
