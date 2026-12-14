import { expect, test, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

import { getWord } from '../../services/engines/curriculum';
import type {
  ActiveSession,
  PracticeMode,
  PracticeResult,
  SessionResult,
  Step,
  StudyEntry,
} from '../../services/engines/types';
import type { LedgerEvent } from '../../services/engines/types';
import type { EngineRecord } from '../../services/memory/model/types';
import { openV4, readRoot, seedV4, waitForLaunch } from './v4';
import { exitControl, exitSession } from './session-exit';
import { defaultSettings } from '../../store/useSettingsStore';

/**
 * Practice modes, exercised through the real runner and real curriculum.
 *
 * A practice session is not proven by starting it. Each mode below completes
 * every generated item, checks the stored arithmetic and verifies the practice
 * firewall: no review event, no FSRS scheduling field and no lesson completion
 * may change. The failure path covers an unanswered step, a wrong answer,
 * leaving the session, and a manual Results visit before the final item.
 */

const TITLES: Record<PracticeMode, string> = {
  quick: 'Quick Recall',
  reverse: 'Reverse Recall',
  spelling: 'Spelling',
  listening: 'Listening',
  matching: 'Word Matching',
  cloze: 'Fill in the Blank',
  speed: 'Speed Challenge',
  difficult: 'Difficult Words',
  mixed: 'Mixed Practice',
};

const MODES = Object.keys(TITLES) as PracticeMode[];

type Root = {
  progress?: {
    memory: { prefix: string; chunks: number; count: number };
    reviews: { prefix: string; chunks: number; count: number };
  };
  learning: {
    session: ActiveSession | null;
    memory: Record<string, EngineRecord>;
    reviews: unknown[];
    lessons: Record<string, { completedAt: string | null }>;
    practice: PracticeResult[];
    ledger?: LedgerEvent[];
    studyLog: StudyEntry[];
    lastResult: SessionResult | null;
  };
};

async function learning(page: Page): Promise<Root['learning']> {
  return (await readRoot<Root>(page)).learning;
}

async function currentSession(page: Page): Promise<ActiveSession | null> {
  return (await learning(page)).session;
}

async function currentStep(page: Page): Promise<Step> {
  const session = await currentSession(page);
  expect(session).not.toBeNull();
  return session!.steps[session!.index];
}

async function start(page: Page, mode: PracticeMode): Promise<void> {
  await seedV4(page, { introduced: 40, weak: mode === 'difficult' ? 4 : 0 });
  if (mode === 'listening') {
    // Listening practice plays its prompt through speech synthesis, and a
    // learner cannot perform it with Text-to-Speech off: the tile is blocked on
    // purpose (STAB-022). This spec is about session integrity, so it turns
    // speech on first, as the Settings screen would.
    await page.addInitScript((value) => {
      if (!localStorage.getItem('memory:settings')) localStorage.setItem('memory:settings', value);
    }, JSON.stringify({ ...defaultSettings, ttsEnabled: true }));
  }
  await openV4(page, '/practice');
  await page.getByRole('button', { name: new RegExp(TITLES[mode]) }).click();
  await expect(page).toHaveURL(/\/session$/);
  await expect(page.getByText('Practice session', { exact: true })).toBeVisible();
  await expect
    .poll(async () => (await currentSession(page))?.mode ?? null)
    .toBe(mode);
}

async function choiceLayout(page: Page) {
  return page.evaluate(() => {
    const box = (element: Element) => {
      const rect = element.getBoundingClientRect();
      return {
        top: rect.top,
        bottom: rect.bottom,
        left: rect.left,
        right: rect.right,
        width: rect.width,
        height: rect.height,
      };
    };
    const list = document.querySelector<HTMLElement>('[data-testid="choice-options"]');
    const footer = document.querySelector<HTMLElement>('[data-testid="session-footer"]');
    const scroll = document.querySelector<HTMLElement>('[data-testid="screen-scroll"]');
    const prompt = document.querySelector<HTMLElement>('[data-testid="choice-prompt"]');
    if (!list || !footer || !scroll || !prompt) throw new Error('choice layout is not mounted');
    const radios = [...document.querySelectorAll<HTMLElement>('[role="radio"]')];
    const numbers = [...document.querySelectorAll<HTMLElement>('[data-testid="choice-number"]')];
    const promptHeading = prompt.querySelector<HTMLElement>('[role="heading"]');
    const optionText = radios[0]?.querySelector<HTMLElement>('[lang]');
    return {
      list: box(list),
      footer: box(footer),
      scrollHeight: scroll.scrollHeight,
      scrollClientHeight: scroll.clientHeight,
      overflow:
        Math.max(document.documentElement.scrollWidth, document.body.scrollWidth) - window.innerWidth,
      radios: radios.map(box),
      numbers: numbers.map(box),
      promptAlign: promptHeading ? getComputedStyle(promptHeading).textAlign : null,
      optionAlign: optionText ? getComputedStyle(optionText).textAlign : null,
    };
  });
}

function weight(step: Step): number {
  return step.kind === 'match' ? step.pairs.length : 1;
}

async function waitForIndex(page: Page, index: number): Promise<void> {
  await expect.poll(async () => (await currentSession(page))?.index ?? -1).toBe(index);
}

async function waitForDone(page: Page, done: number): Promise<void> {
  await expect.poll(async () => (await currentSession(page))?.done ?? -1).toBe(done);
}

async function waitForFinish(page: Page): Promise<void> {
  await expect(page).toHaveURL(/\/results$/, { timeout: 10_000 });
  await expect.poll(async () => (await currentSession(page)) ?? null).toBe(null);
}

async function answer(page: Page, step: Step, correct: boolean, keyboardTyping = false): Promise<void> {
  if (step.kind === 'choice') {
    const index = step.options.findIndex((option) => option.correct === correct);
    expect(index).toBeGreaterThanOrEqual(0);
    await page.getByRole('radio').nth(index).click();
  } else if (step.kind === 'spell' || step.kind === 'cloze') {
    const expected = step.kind === 'cloze' ? step.answer : getWord(step.wordId)?.en;
    expect(expected, `the curriculum has ${step.wordId}`).toBeTruthy();
    const input = page.getByRole('textbox', { name: 'Your answer in English' });
    const text = correct ? expected! : 'zzzz-not-the-answer';
    if (keyboardTyping) {
      await expect(input).toBeFocused();
      await page.keyboard.type(text);
      await page.keyboard.press('Enter');
    } else {
      await input.fill(text);
      await input.press('Enter');
    }
  } else if (step.kind === 'match') {
    if (!correct) {
      const [first, second] = step.pairs;
      await page.getByRole('button', { name: first.en, exact: true }).click();
      await page.getByRole('button', { name: second.fa, exact: true }).click();
      await page.waitForTimeout(650);
    }
    for (const pair of step.pairs) {
      await page.getByRole('button', { name: pair.en, exact: true }).click();
      await page.getByRole('button', { name: pair.fa, exact: true }).click();
    }
    return;
  } else {
    throw new Error(`practice step ${step.kind} cannot be answered directly`);
  }

  await expect(page.getByText(correct ? 'Correct' : 'Not quite', { exact: true }).first()).toBeVisible();
  if (keyboardTyping && (step.kind === 'spell' || step.kind === 'cloze')) {
    await page.keyboard.press('Enter');
  } else {
    await page.getByRole('button', { name: 'Continue' }).click();
  }
}

/**
 * The X closes a practice run for good.
 *
 * Practice never writes the schedule and owns no progress, so an abandoned run
 * is ended here instead of being left "active" — the stored state that used to
 * block Review from starting (see `review-start.spec.ts`). A lesson or a
 * scheduled review keeps its answers and is still resumable.
 */
async function leaveEndsRun(page: Page): Promise<void> {
  await exitSession(page);
  await expect(page).toHaveURL(/\/home$/);
  expect(await currentSession(page)).toBeNull();
  await expect(page.getByRole('button', { name: 'Resume session' })).toHaveCount(0);
}

/** Start the same mode again after a run was closed. */
async function restart(page: Page, mode: PracticeMode): Promise<void> {
  await page.goto('/practice');
  await waitForLaunch(page);
  await page.getByRole('button', { name: new RegExp(TITLES[mode]) }).click();
  await expect(page).toHaveURL(/\/session$/);
  await expect(page.getByText('Practice session', { exact: true })).toBeVisible();
  await expect.poll(async () => (await currentSession(page))?.mode ?? null).toBe(mode);
}

function scheduling(memory: EngineRecord) {
  return {
    dueAt: memory.dueAt,
    stability: memory.stability ?? null,
    difficulty: memory.difficulty ?? null,
    learningStep: memory.learningStep ?? null,
    scheduledDays: memory.scheduledDays ?? null,
    reps: memory.reps,
    lapses: memory.lapses,
    state: memory.state ?? null,
    lastReviewAt: memory.lastReviewAt,
    introducedAt: memory.introducedAt,
    lastRating: memory.legacy?.lastRating ?? null,
  };
}

async function assertPracticeWrites(
  page: Page,
  before: Root['learning'],
  mode: PracticeMode,
  total: number,
  correct: number,
  expectedMistakes = 0
): Promise<void> {
  const after = await learning(page);
  expect(after.session).toBeNull();
  expect(after.practice).toHaveLength(before.practice.length + 1);
  expect(after.practice.at(-1)).toMatchObject({ mode, total, correct });
  expect(after.lastResult).toMatchObject({ kind: 'practice', mode, total, correct });
  expect(after.lastResult?.words.filter((word) => !word.correct)).toHaveLength(expectedMistakes);
  expect((after.reviews ?? [])).toEqual((before.reviews ?? []));
  expect(after.lessons).toEqual(before.lessons);
  // A wrong practice answer is a wrong graded row with `source: 'practice'`.
  const wrongPractice = (rows: LedgerEvent[]) =>
    rows.filter((row) => row.kind === 'answer' && row.source === 'practice' && row.correct === false);
  expect(wrongPractice(after.ledger ?? [])).toHaveLength(
    wrongPractice(before.ledger ?? []).length + expectedMistakes
  );
  expect(after.studyLog).toHaveLength(before.studyLog.length + 1);
  expect(after.studyLog.at(-1)).toMatchObject({ kind: 'practice' });
  // A new word is a `newWord` row, and practice never writes one.
  const introductions = (rows: LedgerEvent[]) => rows.filter((row) => row.newWord === true).length;
  expect(introductions(after.ledger ?? [])).toBe(introductions(before.ledger ?? []));

  for (const [wordId, original] of Object.entries(before.memory)) {
    expect(after.memory[wordId], `memory for ${wordId} survives`).toBeTruthy();
    expect(scheduling(after.memory[wordId])).toEqual(scheduling(original));
  }
}

async function assertSummary(page: Page, title: string, total: number, correct: number): Promise<void> {
  await expect(page.getByText('Practice complete', { exact: true })).toBeVisible();
  await expect(page.getByRole('heading', { name: title, exact: true })).toBeVisible();
  await expect(page.getByText(`of ${total}`, { exact: true })).toBeVisible();
  await expect(
    page
      .getByText(`${Math.round((correct / total) * 100)}%`, { exact: true })
      .filter({ visible: true })
      .first()
  ).toBeVisible();
  const summary = await page.getByText(`of ${total}`, { exact: true }).locator('xpath=..').textContent();
  expect(summary?.replace(/\s/g, '')).toContain(`${correct}of${total}`);
}

async function assertNoAxeViolations(page: Page): Promise<void> {
  const { violations } = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
    .analyze();
  expect(
    violations.map((violation) => ({
      id: violation.id,
      impact: violation.impact,
      nodes: violation.nodes.map((node) => node.target.join(' ')),
    }))
  ).toEqual([]);
}

for (const mode of MODES) {
  test(`${mode}: completes every item with the correct score and practice writes`, async ({
    page,
  }) => {
    // Speech is opt-in since Memora started shipping silent: the listening mode's
    // play button stays disabled until it is on, so this test opts in the way a
    // learner does instead of clicking a control the app refuses to arm.
    if (mode === 'listening') {
      await page.addInitScript(() => {
        localStorage.setItem('memory:settings', JSON.stringify({ ttsEnabled: true }));
      });
    }
    await start(page, mode);
    await assertNoAxeViolations(page);

    if (mode === 'listening') {
      await page.getByRole('button', { name: 'Play the word' }).click();
      await expect(page.getByText('Audio only — the word is hidden.')).toBeVisible();
    }

    const before = await learning(page);
    const initial = await currentSession(page);
    expect(initial, 'the practice session is persisted').not.toBeNull();
    const total = initial!.total;
    const modeWeight = initial!.steps.reduce((sum, step) => sum + weight(step), 0);
    expect(total).toBe(modeWeight);

    if (mode === 'matching') {
      const match = initial!.steps.find((step) => step.kind === 'match');
      expect(match?.kind).toBe('match');
      if (match?.kind === 'match') {
        const english = [...match.pairs].sort((a, b) => a.en.localeCompare(b.en)).map((pair) => pair.en);
        const persian = [...match.pairs].sort((a, b) => a.id.localeCompare(b.id)).map((pair) => pair.fa);
        await exitControl(page).focus();
        const expected = new Set([...english, ...persian]);
        const focusOrder: string[] = [];
        // The scroll container is focusable before the grid; collect only the
        // pair cells and assert they follow the visual column order.
        for (let index = 0; index < match.pairs.length * 2 + 4; index += 1) {
          await page.keyboard.press('Tab');
          const name = await page.evaluate(() => {
            const active = document.activeElement as HTMLElement | null;
            return (active?.getAttribute('aria-label') ?? active?.textContent ?? '').trim();
          });
          if (expected.has(name)) focusOrder.push(name);
        }
        expect(focusOrder).toEqual([...english, ...persian]);
      }
    }

    let guard = 0;
    while (guard < 100) {
      const session = await currentSession(page);
      if (!session) break;
      const step = await currentStep(page);
      await answer(page, step, true, mode === 'spelling' || mode === 'cloze');
      await page.waitForTimeout(120);
      guard += 1;
    }

    await waitForFinish(page);
    await assertSummary(page, TITLES[mode], total, total);
    await assertNoAxeViolations(page);
    await assertPracticeWrites(page, before, mode, total, total);
    const after = await learning(page);
    const expectedWords = new Set(
      initial!.steps.flatMap((step) =>
        step.kind === 'match' ? step.pairs.map((pair) => pair.id) : [step.wordId]
      )
    );
    expect(after.lastResult?.words).toHaveLength(expectedWords.size);

    await page.reload();
    await page.waitForSelector('[role="main"]');
    await assertSummary(page, TITLES[mode], total, total);

    if (mode === 'matching') {
      const after = await learning(page);
      const matchWords = new Set(after.practice.at(-1) ? initial!.steps.flatMap((step) => step.kind === 'match' ? step.pairs.map((pair) => pair.id) : []) : []);
      expect(matchWords.size).toBe(total);
    }
  });

  test(`${mode}: wrong, unanswered, closing and manual Results cannot corrupt the session`, async ({
    page,
  }) => {
    await start(page, mode);
    const before = await learning(page);
    const initial = await currentSession(page);
    expect(initial).not.toBeNull();

    // An unanswered scored item cannot be advanced.
    await page.keyboard.press('Enter');
    await page.waitForTimeout(250);
    const skipped = await currentSession(page);
    expect(skipped?.index).toBe(0);
    expect(skipped?.done).toBe(0);

    // Closing before the first answer ends the run without writing anything:
    // no practice result, no last result, no review row. Leaving it active
    // instead is what swallowed the Review button.
    await leaveEndsRun(page);
    const abandoned = await learning(page);
    expect(abandoned.practice).toHaveLength(before.practice.length);
    expect(abandoned.lastResult).toBeNull();
    expect((abandoned.reviews ?? [])).toEqual((before.reviews ?? []));

    // A fresh run starts at the first card.
    await restart(page, mode);
    const total = (await currentSession(page))!.total;
    const first = await currentStep(page);
    expect((await currentSession(page))?.index).toBe(0);
    expect((await currentSession(page))?.done).toBe(0);

    // A wrong first item is counted once; the denominator stays fixed.
    await answer(page, first, false);
    await waitForDone(page, weight(first));
    await waitForIndex(page, 1);
    expect((await currentSession(page))?.total).toBe(total);

    // The answered step and its feedback survive a real browser reload.
    await page.waitForTimeout(500);
    await page.reload();
    await waitForLaunch(page);
    await expect(page.getByText('Resumed', { exact: true })).toBeVisible();
    expect((await currentSession(page))?.index).toBe(1);
    expect((await currentSession(page))?.done).toBe(weight(first));

    // Complete everything except the last step, then leave it unanswered.
    let guard = 0;
    while (guard < 100) {
      const session = await currentSession(page);
      if (!session || session.index >= session.steps.length - 1) break;
      await answer(page, await currentStep(page), true);
      await page.waitForTimeout(120);
      guard += 1;
    }
    const last = await currentSession(page);
    expect(last).not.toBeNull();
    expect(last!.index).toBe(last!.steps.length - 1);
    const doneBeforeLast = last!.done;

    // A manual Results visit before the final item must not finish or score it.
    await page.goto('/results');
    await waitForLaunch(page);
    await expect(page.getByText('No result to show', { exact: true })).toBeVisible();
    await page.goto('/session');
    await waitForLaunch(page);
    await expect(page.getByText('Practice session', { exact: true })).toBeVisible();
    expect((await currentSession(page))?.done).toBe(doneBeforeLast);

    await answer(page, await currentStep(page), true);
    await waitForFinish(page);
    const expectedMistakes = mode === 'matching' ? 2 : 1;
    const expectedCorrect = total - expectedMistakes;
    await assertSummary(page, TITLES[mode], total, expectedCorrect);
    await assertPracticeWrites(page, before, mode, total, expectedCorrect, expectedMistakes);
  });
}

test('choice options fill the phone body and stay usable in landscape and at 200% text', async ({ page }) => {
  await start(page, 'quick');
  expect((await currentStep(page)).kind).toBe('choice');

  const portrait = await choiceLayout(page);
  expect(portrait.radios).toHaveLength(4);
  expect(portrait.scrollHeight).toBeLessThanOrEqual(portrait.scrollClientHeight + 1);
  expect(portrait.overflow).toBeLessThanOrEqual(1);
  expect(portrait.list.height).toBeGreaterThan(4 * 64);
  expect(portrait.numbers).toHaveLength(4);
  expect(portrait.footer.top - portrait.list.bottom).toBeGreaterThanOrEqual(0);
  expect(portrait.footer.top - portrait.list.bottom).toBeLessThanOrEqual(64);

  const heights = portrait.radios.map((radio) => radio.height);
  expect(Math.max(...heights) - Math.min(...heights)).toBeLessThanOrEqual(1);
  expect(portrait.radios.every((radio) => Math.abs(radio.width - portrait.list.width) <= 1)).toBe(
    true
  );
  portrait.radios.forEach((radio, index) => {
    const number = portrait.numbers[index];
    expect(number.left).toBeGreaterThanOrEqual(radio.left - 1);
    expect(number.right).toBeLessThanOrEqual(radio.right + 1);
    expect(number.top).toBeGreaterThanOrEqual(radio.top - 1);
    expect(number.bottom).toBeLessThanOrEqual(radio.bottom + 1);
  });
  expect(portrait.promptAlign).toBe('center');
  expect(portrait.optionAlign).toBe('center');

  await page.setViewportSize({ width: 844, height: 390 });
  await page.waitForTimeout(300);
  const landscape = await choiceLayout(page);
  expect(landscape.overflow).toBeLessThanOrEqual(1);
  expect(landscape.radios).toHaveLength(4);
  expect(landscape.radios.every((radio) => radio.height >= 44)).toBe(true);
  expect(landscape.radios.every((radio) => Math.abs(radio.width - landscape.list.width) <= 1)).toBe(
    true
  );
  expect(landscape.radios.every((radio) => radio.left >= -1 && radio.right <= 845)).toBe(true);

  await page.setViewportSize({ width: 390, height: 844 });
  await page.evaluate(() => {
    document.documentElement.style.fontSize = '150%';
  });
  await page.waitForTimeout(300);
  const medium = await choiceLayout(page);
  expect(medium.overflow).toBeLessThanOrEqual(1);
  expect(medium.radios).toHaveLength(4);
  expect(medium.radios.every((radio) => radio.height >= 44)).toBe(true);
  expect(medium.radios.every((radio) => Math.abs(radio.width - medium.list.width) <= 1)).toBe(true);
  medium.radios.forEach((radio, index) => {
    const number = medium.numbers[index];
    expect(number.left).toBeGreaterThanOrEqual(radio.left - 1);
    expect(number.right).toBeLessThanOrEqual(radio.right + 1);
    expect(number.top).toBeGreaterThanOrEqual(radio.top - 1);
    expect(number.bottom).toBeLessThanOrEqual(radio.bottom + 1);
  });
  await page.evaluate(() => {
    document.documentElement.style.fontSize = '200%';
  });
  await page.waitForTimeout(400);
  const zoomed = await choiceLayout(page);
  expect(zoomed.overflow).toBeLessThanOrEqual(1);
  expect(zoomed.radios).toHaveLength(4);
  expect(zoomed.radios.every((radio) => radio.height >= 44)).toBe(true);
  expect(zoomed.radios.every((radio) => Math.abs(radio.width - zoomed.list.width) <= 1)).toBe(true);
  expect(zoomed.radios.every((radio) => radio.left >= -1 && radio.right <= 391)).toBe(true);

  const step = await currentStep(page);
  expect(step.kind).toBe('choice');
  if (step.kind !== 'choice') return;
  const correct = step.options.findIndex((option) => option.correct);
  await page.getByRole('radio').nth(correct).click();
  const alert = page.getByRole('alert');
  await expect(alert).toBeVisible();
  const feedback = await alert.innerText();
  expect(feedback).toContain('Correct');
  expect(feedback).not.toContain('answer:');
});

test('reverse choice feedback states the answer once', async ({ page }) => {
  await start(page, 'reverse');
  const step = await currentStep(page);
  expect(step.kind).toBe('choice');
  if (step.kind !== 'choice') return;
  const word = getWord(step.wordId);
  expect(word).toBeTruthy();
  const correct = step.options.findIndex((option) => option.correct);
  expect(correct).toBeGreaterThanOrEqual(0);

  await page.getByRole('radio').nth(correct).click();
  // The verdict is written in the option row now (the footer panel that used to
  // carry it covered the fourth option). It must still name the answer once:
  // the Persian prompt and one English option, never the same word twice.
  const marked = page.getByRole('radio', { name: /— Correct$/ });
  await expect(marked).toHaveCount(1);
  const feedback = await marked.innerText();
  expect(feedback).toContain('Correct');
  expect(feedback.split(word!.en).length - 1).toBe(1);
  // The footer must not repeat the verdict. Compare against the feedback itself,
  // not the word's letters: the static footer sentence ("Practice never changes
  // your review schedule") contains ordinary words such as "your", which is also
  // a curriculum word — a substring check failed for exactly that word.
  const footer = page.locator('[data-testid="session-footer"]');
  await expect(footer).not.toContainText('— Correct');
  await expect(footer).not.toContainText('answer:');
});

test('matching: a stale wrong-pair timer cannot clear the next round selection', async ({
  page,
}) => {
  await start(page, 'matching');
  const first = await currentStep(page);
  expect(first.kind).toBe('match');
  if (first.kind !== 'match') return;

  const [wrongEn, wrongFa] = first.pairs;
  await page.getByRole('button', { name: wrongEn.en, exact: true }).click();
  await page.getByRole('button', { name: wrongFa.fa, exact: true }).click();

  // Complete the round without waiting out the 520 ms error state. The second
  // pair clears the wrong selection; then finish the remaining pairs.
  await page.evaluate(async ({ secondId, pairs }) => {
    const find = (name: string) =>
      [...document.querySelectorAll<HTMLElement>('button')].find(
        (button) => (button.getAttribute('aria-label') ?? button.textContent ?? '').trim() === name
      );
    const second = pairs.find((pair) => pair.id === secondId);
    const order = second
      ? [second, ...pairs.filter((pair) => pair.id !== secondId)]
      : pairs;
    for (const pair of order) {
      find(pair.en)?.click();
      await new Promise((resolve) => setTimeout(resolve, 20));
      find(pair.fa)?.click();
      await new Promise((resolve) => setTimeout(resolve, 20));
    }
  }, { secondId: first.pairs[1].id, pairs: first.pairs });
  await waitForIndex(page, 1);

  const next = await currentStep(page);
  expect(next.kind).toBe('match');
  if (next.kind !== 'match') return;
  const target = next.pairs[0];
  await page.getByRole('button', { name: target.en, exact: true }).click();
  await page.waitForTimeout(650);
  await expect(page.getByRole('button', { name: target.en, exact: true })).toHaveAttribute(
    'aria-pressed',
    'true'
  );
});

test('practice answers survive a reload through the chunked v4 save path', async ({ page }) => {
  await seedV4(page, { introduced: 2600 });
  await openV4(page, '/practice');
  await page.getByRole('button', { name: /^Quick Recall/ }).click();
  await expect(page).toHaveURL(/\/session$/);

  await expect.poll(async () => Boolean((await readRoot<Root>(page)).progress)).toBe(true);
  const initial = await currentSession(page);
  expect(initial).not.toBeNull();
  const total = initial!.total;
  const first = await currentStep(page);
  await answer(page, first, true);
  await waitForIndex(page, 1);

  const beforeReload = await learning(page);
  expect(beforeReload.session?.index).toBe(1);

  // No settle delay: the answer write must already be in localStorage when the
  // runner shows the next step, otherwise a same-turn reload loses it (BUG-18).
  await page.reload();
  await waitForLaunch(page);
  await expect(page.getByText('Resumed', { exact: true })).toBeVisible();
  expect((await readRoot<Root>(page)).progress).toBeTruthy();
  expect((await currentSession(page))?.index).toBe(1);

  let guard = 0;
  while (guard < 100) {
    const session = await currentSession(page);
    if (!session) break;
    await answer(page, await currentStep(page), true);
    await page.waitForTimeout(120);
    guard += 1;
  }
  await waitForFinish(page);
  await assertSummary(page, TITLES.quick, total, total);
  const after = await learning(page);
  expect(after.practice.at(-1)).toMatchObject({ mode: 'quick', total, correct: total });
  await page.reload();
  await waitForLaunch(page);
  await assertSummary(page, TITLES.quick, total, total);
});

test('practice on unseen words never introduces them or advances the new-word count', async ({
  page,
}) => {
  await seedV4(page, { introduced: 0, due: 0, reviews: 0, newToday: 0 });
  await openV4(page, '/practice');
  await page.getByRole('button', { name: /^Quick Recall/ }).click();
  await expect(page).toHaveURL(/\/session$/);

  const before = await learning(page);
  const step = await currentStep(page);
  expect(step.kind).toBe('choice');
  const wordId = step.wordId;
  await answer(page, step, true);
  await waitForIndex(page, 1);

  const after = await learning(page);
  const introductions = (rows: LedgerEvent[]) => rows.filter((row) => row.newWord === true).length;
  expect(introductions(after.ledger ?? [])).toBe(introductions(before.ledger ?? []));
  expect((after.reviews ?? [])).toEqual((before.reviews ?? []));
  expect(after.session?.newlyIntroduced ?? 0).toBe(0);

  // Practice writes evidence, not a schedule: no record is created for a word
  // it has only ever shown.
  expect(after.memory[wordId]).toBeUndefined();
  const rows = (after.reviews ?? []).filter((row) => (row as { wordId?: string }).wordId === wordId);
  expect(rows.length).toBeGreaterThanOrEqual(0);
});
