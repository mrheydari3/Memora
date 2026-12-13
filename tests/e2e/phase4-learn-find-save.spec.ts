import { expect, test, type Page } from '@playwright/test';

import { ALL_ENTRIES } from '../../services/content/vocabulary';
import { LEVELS } from '../../services/engines/curriculum';
import { PRACTICE_LABELS } from '../../services/engines/exercises';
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

const MODES = [
  'quick',
  'reverse',
  'spelling',
  'listening',
  'matching',
  'cloze',
  'speed',
  'difficult',
  'mixed',
] as const;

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

/**
 * The nine modes are nine full-width rows, one column (5.0.10).
 *
 * This replaces the 5.0 tile-grid assertion (nine cards on one screen, no
 * scroll): that layout is gone, Hadi asked for the rows he had before 5.0, so
 * nine rows no longer fit above the fold by design. The behaviour checks below
 * (one control per mode, its wording, its state, its destination) are untouched.
 */
test('Practice: nine modes are full-width rows in one column', async ({ page }) => {
  await seedV4(page, { introduced: 40 });
  await openV4(page, '/practice');
  await settle(page);

  // Nothing above the first row says what the old hero said.
  await expect(page.getByText('Choose an exercise', { exact: true })).toHaveCount(0);
  await expect(
    page.getByText('Words on this device. Practice never changes the schedule.', { exact: true })
  ).toHaveCount(0);

  const rows = await page.evaluate(() =>
    [...document.querySelectorAll('[role="button"]')]
      .map((element) => {
        const rect = element.getBoundingClientRect();
        return {
          label: (element.textContent ?? '').trim().replace(/\s+/g, ' ').slice(0, 30),
          top: Math.round(rect.top),
          left: Math.round(rect.left),
          width: Math.round(rect.width),
          height: Math.round(rect.height),
        };
      })
      .filter((row) => row.width > 0)
  );

  const modeRows = MODE_TITLES.map((title) => {
    const row = rows.find((entry) => entry.label.startsWith(title));
    expect(row, `${title} is one row`).toBeTruthy();
    return { title, ...row! };
  });

  for (const row of modeRows) {
    // Full width: the row fills the content column, not half of it.
    expect(row.width, `${row.title} is the content width`).toBeGreaterThan(
      Math.round(PHONE.width * 0.6)
    );
    expect(row.width, `${row.title} matches the first row's width`).toBeCloseTo(modeRows[0].width, 0);
    expect(row.left, `${row.title} shares the column`).toBeCloseTo(modeRows[0].left, 0);
    expect(row.height, `${row.title} is at least 56 px tall`).toBeGreaterThanOrEqual(56);
  }

  // One column: each row starts below the one before it.
  for (let index = 1; index < modeRows.length; index += 1) {
    expect(modeRows[index].top, `${modeRows[index].title} is under the row before it`).toBeGreaterThan(
      modeRows[index - 1].top
    );
  }

  // Every row still shows its title and its own instruction. Listening ships
  // with speech off, so its line is the 5.0 state, not the blurb.
  for (const [mode, title] of MODE_TITLES.entries()) {
    const label = PRACTICE_LABELS[MODES[mode]];
    const row = page.getByRole('button', { name: new RegExp(`^${title}`) });
    await expect(row, `${title} shows its title`).toContainText(title);
    const instruction =
      title === 'Listening' ? 'Text-to-Speech is off' : (label?.blurb ?? '');
    await expect(row, `${title} shows its instruction`).toContainText(instruction);
  }
});

/**
 * The three Practice row defects Hadi reported (5.0.12).
 *
 * A two-line instruction made its row taller than a one-line row, the leading
 * icon then sat against the text block instead of the row, and the last row
 * could finish under the floating dock. Each of the three is measured here, at
 * 393 × 852, with the shipped blurbs (Quick Recall, Reverse Recall, Listening
 * and Speed Challenge are the two-line ones).
 */
test('Practice rows: one height, centred icons, and a last row that clears the dock', async ({
  page,
}) => {
  await page.setViewportSize({ width: 393, height: 852 });
  await seedV4(page, { introduced: 40 });
  await openV4(page, '/practice');
  await settle(page);

  const measure = async () =>
    page.evaluate(() => {
      const rows = [...document.querySelectorAll('[role="button"]')]
        .filter((element) => {
          const width = element.getBoundingClientRect().width;
          return width > 0 && /^(Quick Recall|Reverse Recall|Spelling|Listening|Word Matching|Fill in the Blank|Speed Challenge|Difficult Words|Mixed Practice)/.test((element.textContent ?? '').trim());
        })
        .map((element) => {
          const rect = element.getBoundingClientRect();
          const icon = element.querySelector('svg')?.getBoundingClientRect();
          return {
            label:
              (element.textContent ?? '').trim().match(/^(Quick Recall|Reverse Recall|Spelling|Listening|Word Matching|Fill in the Blank|Speed Challenge|Difficult Words|Mixed Practice)/)?.[0] ?? '',
            top: rect.top,
            bottom: rect.bottom,
            height: rect.height,
            centre: rect.top + rect.height / 2,
            iconCentre: icon ? icon.top + icon.height / 2 : null,
          };
        });
      const bar = document.querySelector('[role="tablist"]')?.getBoundingClientRect();
      return { rows, dockTop: bar ? bar.top : null };
    });

  const { rows, dockTop } = await measure();
  expect(rows.length, 'nine mode rows').toBe(9);
  expect(dockTop, 'the floating dock is on screen').not.toBeNull();

  // 1. Every row is the same height: two lines of instruction are reserved in
  //    all nine, so a two-line row and a one-line row are one height.
  const heights = rows.map((row) => row.height);
  expect(
    Math.max(...heights) - Math.min(...heights),
    `rows share one height: ${rows.map((row) => `${row.label} ${Math.round(row.height)}`).join(', ')}`
  ).toBeLessThanOrEqual(1);
  const twoLine = rows.filter((row) => ['Quick Recall', 'Reverse Recall', 'Listening'].includes(row.label));
  expect(twoLine.length, 'the fixture has two-line instructions').toBeGreaterThanOrEqual(2);

  // 2. The leading icon is centred on its row, not on the first text line.
  for (const row of rows) {
    expect(row.iconCentre, `${row.label} has an icon`).not.toBeNull();
    expect(
      Math.abs((row.iconCentre ?? 0) - row.centre),
      `${row.label}: icon centre ${Math.round(row.iconCentre ?? 0)} vs row centre ${Math.round(row.centre)}`
    ).toBeLessThanOrEqual(1);
  }

  // 3. Scrolled to the end, the last row finishes above the dock: the tail pads
  //    the dock's drawn height, the safe area and one gutter step.
  await page.evaluate(() => {
    const scroll = document.querySelector('[data-testid="screen-scroll"]');
    if (scroll) scroll.scrollTop = scroll.scrollHeight;
  });
  await page.waitForTimeout(400);
  const atEnd = await measure();
  const last = atEnd.rows[atEnd.rows.length - 1];
  expect(last.bottom, `the last row (${last.label}) clears the dock`).toBeLessThanOrEqual(
    (atEnd.dockTop ?? 0) - 8
  );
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
