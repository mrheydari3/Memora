import { expect, test, type Page } from '@playwright/test';

import type { ActiveSession, Step } from '../../services/engines/types';
import type { EngineRecord } from '../../services/memory/model/types';
import { PRACTICE_LABELS } from '../../services/engines/exercises';
import { buildV4Root, openV4, readRoot, V4_KEY } from './v4';
import { choiceSession, clozeSession, introSession, rateSession, seedSession, settle } from './session-fixtures';

/**
 * Phase 3 — the session (docs/ui-redesign-5.0.md §6).
 *
 * One test per acceptance row of that table, in the table's order:
 *
 *   1. Exit copy — three header labels and three sheet bodies, and a practice
 *      exit names the loss and the unchanged schedule.
 *   2. No silent exit — a practice exit leaves no session and no result; a
 *      lesson or review exit keeps the session resumable.
 *   3. Keyboard — with a simulated 336 px keyboard the field, its action and the
 *      verdict all stay inside the visual viewport, on spelling and cloze.
 *   4. Ratings — 320 px at 200 % gives 2 × 2 tiles, each ≥ 44 × 44, labels
 *      whole, and every accessible name carries its interval.
 *   5. Stability — answering moves the prompt, tiles, note, action and dock by
 *      ≤ 1 px. The two frozen specs (`session-chrome`, `session-stability`) own
 *      the long form of this contract; this is the Phase 3 row, measured here.
 *   6. Echo — a rating states the interval it applied and offers Undo, and Undo
 *      restores the previous card and its schedule.
 *   7. Speed/Quick — no per-card clock in Quick, one total clock in Speed, and
 *      both blurbs agree.
 *   8. Scope — the session and its result both name the scope.
 *   9. Undo — offered for a review, never where the engine cannot undo.
 */

const WORD = 'en-a1-0360';
const SECOND_WORD = 'en-a1-0002';
const OPTIONS = [
  { id: 'en-a1-0360', text: 'سلام', correct: true },
  { id: 'en-a1-0002', text: 'خداحافظ', correct: false },
  { id: 'en-a1-0004', text: 'خداحافظ (رسمی)', correct: false },
  { id: 'en-a1-0006', text: 'عصر به‌خیر', correct: false },
];

type Learning = {
  session: ActiveSession | null;
  memory: Record<string, EngineRecord>;
  practice: { mode: string; total: number; correct: number }[];
  reviews: unknown[];
  lastResult: { kind: string } | null;
};

async function learning(page: Page): Promise<Learning> {
  return (await readRoot<{ learning: Learning }>(page)).learning;
}

/**
 * The schedule fields a test compares, in the 5.1.0 record's names.
 *
 * 5.1.0 keeps one record per word (`EngineRecord`), so the flat `due`,
 * `lastReview` and `state` of the 5.0 shape are `dueAt`, `lastReviewAt` and
 * `state`. The assertions below are unchanged; only the field names moved.
 */
function scheduling(memory: EngineRecord) {
  return {
    due: memory.dueAt,
    stability: memory.stability,
    difficulty: memory.difficulty,
    reps: memory.reps,
    lapses: memory.lapses,
    state: memory.state,
    lastReview: memory.lastReviewAt,
    introducedAt: memory.introducedAt,
  };
}

/** A review whose two cards are both rate steps, so a rating has a next card. */
function twoCardReview(first: string = WORD, second: string = SECOND_WORD): ActiveSession {
  const base = rateSession(first);
  const steps: Step[] = [
    { kind: 'rate', wordId: first },
    { kind: 'rate', wordId: second },
  ];
  return { ...base, steps, total: steps.length };
}

/** Two words the seeded library already carries a schedule for. */
async function scheduledWords(page: Page): Promise<string[]> {
  const state = (await readRoot<{ learning: { memory: Record<string, EngineRecord> } }>(page)).learning;
  const ids = Object.keys(state.memory).slice(0, 2);
  if (ids.length < 2) throw new Error('the seed carries fewer than two scheduled words');
  return ids;
}

/** A practice run with two cards, so a first answer does not end it. */
function twoCardChoice(): ActiveSession {
  const step: Step = { kind: 'choice', wordId: WORD, direction: 'en-fa', prompt: 'سلام', options: OPTIONS };
  return { ...choiceSession(WORD, OPTIONS, 'سلام'), steps: [step, step], total: 2 };
}

async function openSession(page: Page, session: ActiveSession): Promise<void> {
  await seedSession(page, session);
  await openV4(page, '/session');
  await settle(page);
}

/* ------------------------------------------------------------------------- */
/* 1 · Exit copy                                                              */
/* ------------------------------------------------------------------------- */

test('exit copy: three header labels, three sheet bodies, three confirmations', async ({ page }) => {
  const rounds = [
    {
      name: 'practice',
      session: choiceSession(WORD, OPTIONS, 'سلام'),
      header: 'End practice',
      title: 'End this practice?',
      body: 'This run ends and its result is not saved. Your review schedule does not change.',
      confirm: 'Leave and lose this run',
    },
    {
      name: 'lesson',
      session: introSession(WORD),
      header: 'Pause lesson',
      title: 'Pause this lesson?',
      body: 'Your answers are saved. Today will offer Resume.',
      confirm: 'Leave, resume later',
    },
    {
      name: 'review',
      session: rateSession(WORD),
      header: 'Pause review',
      title: 'Pause this review?',
      body: '0 answers are saved. Their next dates are already set.',
      confirm: 'Leave, resume later',
    },
  ];

  const labels = new Set<string>();
  const bodies = new Set<string>();

  for (const round of rounds) {
    await openSession(page, round.session);

    const control = page.getByRole('button', { name: round.header });
    await expect(control, `${round.name}: the header names the outcome`).toBeVisible();
    labels.add(round.header);

    await control.click();
    await expect(page.getByText(round.title, { exact: true })).toBeVisible();
    await expect(page.getByText(round.body, { exact: true })).toBeVisible();
    bodies.add(round.body);
    // The safe control and the one that leaves are both present, and each is a
    // 44 px target.
    await expect(page.getByRole('button', { name: 'Keep going' })).toBeVisible();
    const confirm = page.getByRole('button', { name: round.confirm });
    await expect(confirm).toBeVisible();
    const box = await confirm.boundingBox();
    expect(box!.height, `${round.name}: the confirm is a 44 px target`).toBeGreaterThanOrEqual(44);

    await page.getByRole('button', { name: 'Keep going' }).click();
    await expect(page).toHaveURL(/\/session$/);
  }

  expect([...labels].sort(), 'three distinct header labels').toEqual([
    'End practice',
    'Pause lesson',
    'Pause review',
  ]);
  expect(bodies.size, 'three distinct sheet bodies').toBe(3);
});

/* ------------------------------------------------------------------------- */
/* 2 · No silent exit                                                         */
/* ------------------------------------------------------------------------- */

test('no silent exit: practice leaves nothing behind, lesson and review stay resumable', async ({
  page,
}) => {
  // Practice: the run ends, and neither a session nor a result is written.
  await openSession(page, twoCardChoice());
  const before = await learning(page);
  expect(before.session?.kind).toBe('practice');

  await page.getByRole('button', { name: 'End practice' }).click();
  await page.getByRole('button', { name: 'Leave and lose this run' }).click();
  await expect(page).toHaveURL(/\/home$/);

  const closed = await learning(page);
  expect(closed.session, 'no active session').toBeNull();
  expect(closed.lastResult, 'no result').toBeNull();
  expect(closed.practice, 'the practice log did not grow').toHaveLength(before.practice.length);
  expect(closed.reviews, 'the review log is untouched').toEqual(before.reviews);

  // Lesson: the session is kept, at the same card, for Resume.
  await seedSession(page, introSession(WORD));
  await openV4(page, '/session');
  await page.getByRole('button', { name: 'Pause lesson' }).click();
  await page.getByRole('button', { name: 'Leave, resume later' }).click();
  await expect(page).toHaveURL(/\/home$/);
  const paused = await learning(page);
  expect(paused.session?.kind, 'the lesson is resumable').toBe('lesson');
  expect(paused.lastResult).toBeNull();

  // Review: the same, and Today offers it back.
  await seedSession(page, rateSession(WORD));
  await openV4(page, '/session');
  await page.getByRole('button', { name: 'Pause review' }).click();
  await page.getByRole('button', { name: 'Leave, resume later' }).click();
  await expect(page).toHaveURL(/\/home$/);
  const review = await learning(page);
  expect(review.session?.kind, 'the review is resumable').toBe('review');
  await expect(page.getByText('Unfinished session', { exact: true }).last()).toBeVisible();
});

/* ------------------------------------------------------------------------- */
/* 3 · Keyboard                                                               */
/* ------------------------------------------------------------------------- */

const KEYBOARD_INSET = 336;

/**
 * Open a 336 px keyboard.
 *
 * The layout viewport does not move when a phone keyboard opens: `innerHeight`
 * stays 844 and `visualViewport.height` is the number that falls. That is
 * exactly the input `services/viewport.ts` reads, so the simulation is the same
 * value the platform supplies — set on the instance and announced with the
 * event the browser would send.
 */
async function openKeyboard(page: Page, inset = KEYBOARD_INSET): Promise<void> {
  await page.getByTestId('answer-input').focus();
  await page.evaluate((height) => {
    const visual = window.visualViewport;
    if (!visual) throw new Error('this browser has no visualViewport');
    Object.defineProperty(visual, 'height', {
      configurable: true,
      get: () => Math.max(1, window.innerHeight - height),
    });
    Object.defineProperty(visual, 'offsetTop', { configurable: true, get: () => 0 });
    visual.dispatchEvent(new Event('resize'));
  }, inset);
  // The shell lifts on the next frame; let it settle before measuring.
  await page.waitForTimeout(120);
  await settle(page);
}

type Band = {
  visualBottom: number;
  input: { top: number; bottom: number; height: number };
  action: { top: number; bottom: number; height: number } | null;
  note: { top: number; bottom: number; height: number };
  noteText: string;
};

async function band(page: Page): Promise<Band> {
  return page.evaluate(() => {
    const visual = window.visualViewport;
    const visualBottom = (visual?.height ?? window.innerHeight) + (visual?.offsetTop ?? 0);
    const rect = (element: Element | null, name: string) => {
      if (!element) throw new Error(`${name} is not mounted`);
      const box = element.getBoundingClientRect();
      return { top: box.top, bottom: box.bottom, height: box.height };
    };
    const action = [...document.querySelectorAll<HTMLElement>('button')].find((candidate) =>
      ['Check answer', 'Continue'].includes(
        (candidate.getAttribute('aria-label') ?? candidate.textContent ?? '').trim()
      )
    );
    const note = document.querySelector<HTMLElement>('[data-testid="session-note"]');
    return {
      visualBottom,
      input: rect(document.querySelector('[data-testid="answer-input"]'), 'the field'),
      action: action ? rect(action, 'the action') : null,
      note: rect(note, 'the note line'),
      noteText: (note?.textContent ?? '').trim(),
    };
  });
}

function assertInBand(measured: Band, label: string): void {
  const inside = (box: { top: number; bottom: number }) =>
    box.top >= -1 && box.bottom <= measured.visualBottom + 1;

  expect(inside(measured.input), `${label}: the field is above the keyboard`).toBe(true);
  expect(measured.action, `${label}: the action is mounted`).not.toBeNull();
  expect(inside(measured.action!), `${label}: the action is above the keyboard`).toBe(true);
  expect(inside(measured.note), `${label}: the verdict is above the keyboard`).toBe(true);
}

test('keyboard: spelling and cloze keep the field, Check answer and the verdict in view', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });

  // Spelling: the field and "Check answer" while typing, then the verdict.
  await openSession(page, {
    ...choiceSession(WORD, OPTIONS, 'hi'),
    mode: 'spelling',
    label: 'Spelling',
    steps: [{ kind: 'spell', wordId: WORD, prompt: 'سلام', hint: 'h·' }],
  });
  await openKeyboard(page);
  const typing = await band(page);
  expect(typing.visualBottom, 'the simulated keyboard really took 336 px').toBeLessThan(
    await page.evaluate(() => window.innerHeight - 300)
  );
  assertInBand(typing, 'spelling, typing');

  await page.getByTestId('answer-input').fill('hello');
  await page.getByRole('button', { name: 'Check answer' }).click();
  await settle(page);
  const judged = await band(page);
  expect(judged.noteText, 'the verdict is drawn').toMatch(/Correct|Not quite/);
  assertInBand(judged, 'spelling, judged');
  // The same control, read as Continue, is still in the band under the field.
  await expect(page.getByRole('button', { name: 'Continue' })).toBeVisible();

  // Cloze: the sentence is longer, so this is the tighter of the two.
  await openSession(
    page,
    clozeSession({
      wordId: 'en-a1-0011',
      before: 'Where do you ',
      after: '?',
      answer: 'come from',
      hint: 'اهل جایی بودن',
    })
  );
  await openKeyboard(page);
  assertInBand(await band(page), 'cloze, typing');

  await page.getByTestId('answer-input').fill('come from');
  await page.getByRole('button', { name: 'Check answer' }).click();
  await settle(page);
  const clozeJudged = await band(page);
  expect(clozeJudged.noteText).toMatch(/Correct|Not quite/);
  assertInBand(clozeJudged, 'cloze, judged');
});

/* ------------------------------------------------------------------------- */
/* 4 · Ratings                                                                */
/* ------------------------------------------------------------------------- */

test('ratings: 320 px at 200 % is a 2 × 2 grid with whole labels and named intervals', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 700 });
  await openSession(page, rateSession(WORD));
  await page.evaluate(() => {
    document.documentElement.style.fontSize = '200%';
  });
  await settle(page);

  await page.getByRole('button', { name: 'Show answer' }).click();
  await settle(page);

  const tiles = await page.evaluate(() =>
    [1, 2, 3, 4].map((value) => {
      const tile = document.querySelector<HTMLElement>(`[data-testid="rating-buttons-${value}"]`);
      if (!tile) throw new Error(`rating ${value} is not mounted`);
      const box = tile.getBoundingClientRect();
      const label = tile.querySelector<HTMLElement>(`[data-testid="rating-buttons-${value}-label"]`);
      if (!label) throw new Error(`rating ${value} has no label`);
      return {
        left: Math.round(box.left),
        top: Math.round(box.top),
        width: box.width,
        height: box.height,
        label: (label.textContent ?? '').trim(),
        labelClipped: label.scrollWidth > label.clientWidth + 1,
        interval: (tile.innerText ?? '').split('\n')[0].trim(),
      };
    })
  );

  expect(tiles, 'four tiles').toHaveLength(4);
  expect(new Set(tiles.map((tile) => tile.left)).size, 'two columns').toBe(2);
  expect(new Set(tiles.map((tile) => tile.top)).size, 'two rows').toBe(2);

  for (const tile of tiles) {
    expect(tile.width, `${tile.label}: at least 44 px wide`).toBeGreaterThanOrEqual(44);
    expect(tile.height, `${tile.label}: at least 44 px tall`).toBeGreaterThanOrEqual(44);
    expect(tile.labelClipped, `${tile.label}: the label is never truncated`).toBe(false);
  }

  // The accessible name carries the interval, whatever layout the tile is in.
  for (const [index, tile] of tiles.entries()) {
    const name = await page.getByTestId(`rating-buttons-${index + 1}`).getAttribute('aria-label');
    expect(name, `rating ${index + 1} is named`).toContain(tile.label);
    expect(name, `rating ${index + 1} names its interval`).toContain(tile.interval);
    expect(name!.length, `rating ${index + 1} names more than the label`).toBeGreaterThan(
      tile.label.length
    );
  }
});

/* ------------------------------------------------------------------------- */
/* 5 · Stability                                                              */
/* ------------------------------------------------------------------------- */

test('stability: answering moves the prompt, tiles, note, action and dock by 1 px at most', async ({
  page,
}) => {
  await openSession(page, choiceSession(WORD, OPTIONS, 'hi'));

  const read = () =>
    page.evaluate(() => {
      const rect = (selector: string) => {
        const element = document.querySelector<HTMLElement>(selector);
        if (!element) throw new Error(`${selector} is not mounted`);
        const box = element.getBoundingClientRect();
        return { top: box.top, left: box.left, width: box.width, height: box.height };
      };
      const button = [...document.querySelectorAll<HTMLElement>('button')].find(
        (candidate) =>
          (candidate.getAttribute('aria-label') ?? candidate.textContent ?? '').trim() === 'Continue'
      );
      if (!button) throw new Error('the action is not mounted');
      const action = button.getBoundingClientRect();
      return {
        prompt: rect('[data-testid="choice-prompt"]'),
        tiles: [...document.querySelectorAll<HTMLElement>('[role="radio"]')].map((tile) => {
          const box = tile.getBoundingClientRect();
          return { top: box.top, left: box.left, width: box.width, height: box.height };
        }),
        note: rect('[data-testid="session-note"]'),
        action: { top: action.top, left: action.left, width: action.width, height: action.height },
        dock: rect('[data-testid="session-footer"]'),
      };
    });

  const drift = (before: { top: number; left: number; width: number; height: number }, after: typeof before) =>
    Math.max(
      Math.abs(after.top - before.top),
      Math.abs(after.left - before.left),
      Math.abs(after.width - before.width),
      Math.abs(after.height - before.height)
    );

  const before = await read();
  await page.getByRole('radio').first().click();
  await expect(page.getByRole('radio', { name: /— Correct$/ })).toHaveCount(1);
  await settle(page);
  const after = await read();

  expect(drift(before.prompt, after.prompt), 'the prompt').toBeLessThanOrEqual(1);
  expect(drift(before.note, after.note), 'the note').toBeLessThanOrEqual(1);
  expect(drift(before.action, after.action), 'the action').toBeLessThanOrEqual(1);
  expect(drift(before.dock, after.dock), 'the dock').toBeLessThanOrEqual(1);
  expect(after.tiles, 'four tiles').toHaveLength(before.tiles.length);
  before.tiles.forEach((tile, index) => {
    expect(drift(tile, after.tiles[index]), `tile ${index + 1}`).toBeLessThanOrEqual(1);
  });
});

/* ------------------------------------------------------------------------- */
/* 6 · Echo                                                                   */
/* ------------------------------------------------------------------------- */

test('echo: a rating states the interval it applied and Undo restores the card and schedule', async ({
  page,
}) => {
  // A word the seed already has a schedule for, so Undo has one to restore.
  await seedSession(page, rateSession(WORD));
  await openV4(page, '/home');
  const [first, second] = await scheduledWords(page);

  await openSession(page, twoCardReview(first, second));
  const before = await learning(page);
  const schedule = scheduling(before.memory[first]);

  await page.getByRole('button', { name: 'Show answer' }).click();
  // A rating is only scheduled once the engine is loaded, and its previews are
  // what say so: "—" is the honest label before then. Waiting for a real
  // interval is waiting for the scheduler, not for the test to be flattering.
  await expect
    .poll(
      async () => (await page.getByTestId('rating-buttons-3').getAttribute('aria-label')) ?? '',
      { timeout: 15_000 }
    )
    .not.toContain('—');
  await page.getByTestId('rating-buttons-3').click();
  await expect(page.getByTestId('rating-echo')).toBeVisible();

  const echo = (await page.getByTestId('rating-echo').innerText()).trim();
  expect(echo, 'the note states the rating and the interval').toMatch(/^Good · next in \S+$/);
  // The rating really advanced the schedule. The save is asynchronous, so this
  // is polled against the root the app wrote, not the click's own frame.
  await expect
    .poll(async () => scheduling((await learning(page)).memory[first]), {
      message: 'the rating really advanced the schedule',
    })
    .not.toEqual(schedule);
  expect((await learning(page)).session?.index, 'the next card is open').toBe(1);

  await page.getByTestId('rating-echo-undo').click();
  await expect.poll(async () => (await learning(page)).session?.index ?? -1).toBe(0);

  await expect
    .poll(async () => scheduling((await learning(page)).memory[first]), {
      message: 'the schedule is back where it was',
    })
    .toEqual(schedule);
  expect((await learning(page)).session?.undo, 'the undo stack is empty again').toHaveLength(0);
  await expect(page.getByTestId('rating-echo')).toHaveCount(0);
});

/* ------------------------------------------------------------------------- */
/* 7 · Speed and Quick                                                        */
/* ------------------------------------------------------------------------- */

test('speed and quick: no clock per card in Quick, one total clock in Speed, same story in both blurbs', async ({
  page,
}) => {
  // The copy first: it is the promise the two clocks have to keep.
  expect(PRACTICE_LABELS.quick.blurb).toMatch(/no clock/i);
  expect(PRACTICE_LABELS.speed.blurb).toMatch(/one clock/i);
  expect(PRACTICE_LABELS.speed.blurb).not.toMatch(/no (timer|clock)/i);

  // Quick: no clock anywhere, per card or in total.
  await openSession(page, twoCardChoice());
  await expect(page.getByTestId('session-timer')).toHaveCount(0);
  await page.getByRole('radio').first().click();
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect.poll(async () => (await learning(page)).session?.index ?? -1).toBe(1);
  await expect(page.getByTestId('session-timer'), 'still none on the second card').toHaveCount(0);

  // Speed: one clock, for the whole run, that keeps counting across cards.
  await openSession(page, {
    ...choiceSession(WORD, OPTIONS, 'سلام'),
    mode: 'speed',
    label: 'Speed Challenge',
  });
  const clock = page.getByTestId('session-timer');
  await expect(clock).toBeVisible();
  await expect(clock).toHaveText(/^\d+:\d{2}$/);
  await expect.poll(async () => (await clock.innerText()).trim(), { timeout: 5_000 }).not.toBe(
    '0:00'
  );
});

/* ------------------------------------------------------------------------- */
/* 8 · Scope                                                                  */
/* ------------------------------------------------------------------------- */

test('scope: the session and its result both name the scope that was chosen', async ({ page }) => {
  await openSession(page, { ...choiceSession(WORD, OPTIONS, 'سلام'), scope: 'A1' });
  await expect(page.getByTestId('session-scope')).toHaveText('A1');

  // A result carries the same scope: seeded here so the page can be opened on
  // its own, exactly as a finished run leaves it.
  await seedV4Result(page, {
    kind: 'practice',
    label: 'Quick Recall',
    mode: 'quick',
    scope: 'A1',
    total: 6,
    correct: 4,
    durationMs: 60_000,
    newWords: 0,
    words: [{ wordId: WORD, correct: true }],
    finishedAt: new Date().toISOString(),
  });
  await openV4(page, '/results');
  const label = page.getByTestId('results-label');
  await expect(label).toContainText('Quick Recall');
  await expect(label).toContainText('A1');

  // Every level is a scope too, and it says so in words.
  await openSession(page, { ...choiceSession(WORD, OPTIONS, 'سلام'), scope: 'ALL' });
  await expect(page.getByTestId('session-scope')).toHaveText('All levels');
});

/** Seed a finished result without running a session, so /results can be opened. */
async function seedV4Result(page: Page, result: Record<string, unknown>): Promise<void> {
  const root = JSON.parse(buildV4Root({ introduced: 40, due: 2 })) as {
    learning: Record<string, unknown>;
  };
  root.learning.lastResult = result;
  const payload = JSON.stringify(root);
  await page.addInitScript(
    ({ key, value }) => localStorage.setItem(key, value),
    { key: V4_KEY, value: payload }
  );
}

/* ------------------------------------------------------------------------- */
/* 9 · Undo                                                                   */
/* ------------------------------------------------------------------------- */

test('undo: offered for a review, never where the engine cannot undo', async ({ page }) => {
  // A review can undo a rating, so both the header and the note offer it.
  await openSession(page, twoCardReview());
  await page.getByRole('button', { name: 'Show answer' }).click();
  await page.getByTestId('rating-buttons-3').click();
  await expect(page.getByTestId('rating-echo-undo')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Undo last review' })).toBeVisible();

  // A lesson has no rating to undo, and the engine refuses one outright.
  await openSession(page, introSession(WORD));
  await expect(page.getByRole('button', { name: /undo/i })).toHaveCount(0);

  // A practice run never touches the schedule, so there is nothing to undo.
  await openSession(page, twoCardChoice());
  await page.getByRole('radio').first().click();
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(page.getByRole('button', { name: /undo/i })).toHaveCount(0);
});
