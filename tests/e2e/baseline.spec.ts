import { test, expect, type Page } from '@playwright/test';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { ALL_WORDS } from '../../services/engines/curriculum';
import { buildV4Root, openV4, readRoot, seedV4, waitForLaunch } from './v4';

/**
 * Phase 0 · behaviour baseline — the stored state after four flows.
 *
 * Nothing visual is recorded. Each flow ends with a JSON file under
 * `tests/e2e/baseline/` that holds only the fields a later phase must not
 * change: the words and their due dates, the review log, the practice log, the
 * lesson record and `lastResult`. Absolute timestamps are normalised to whole
 * days from the run, so the file compares field for field across runs and
 * machines.
 *
 * Write the files once with `BASELINE_WRITE=1 npx playwright test
 * tests/e2e/baseline.spec.ts`, then run it again without the variable: the
 * second run compares. A change in behaviour fails on the exact field.
 */

const DAY = 86_400_000;
const DIR = join(process.cwd(), 'tests/e2e/baseline');

type MemoryRow = {
  state: string;
  /** Days from this card's last review to its due date. */
  dueInDays: number;
  stability: number;
  difficulty: number;
  scheduledDays: number;
  reps: number;
  lapses: number;
  lastRating: number;
  correct: number;
  wrong: number;
  exposures: number;
};

type Baseline = {
  words: Record<string, MemoryRow>;
  reviews: { wordId: string; rating: number; correct: boolean; source: string; inDays: number }[];
  practice: { mode: string; total: number; correct: number; durationMs: number }[];
  lessons: Record<string, string[]>;
  lastResult: {
    kind: string;
    total: number;
    correct: number;
    newWords: number;
    words: { wordId: string; correct: boolean }[];
  } | null;
  session: null;
};

type Root = {
  learning: {
    memory: Record<string, Record<string, unknown> & { due: string }>;
    reviews: { wordId: string; rating: number; correct: boolean; source: string; at: string }[];
    ledger?: { kind: string; wordId: string; rating: number | null; correct: boolean; source: string; at: string }[];
    practice: { mode: string; total: number; correct: number; durationMs: number }[];
    lessons: Record<string, { introduced?: string[] } | string[]>;
    lastResult: Baseline['lastResult'] extends null ? never : unknown;
    session: unknown;
  };
};

import { decodeLegacyCounters } from '../../services/storage/recordShape';

const round = (value: number) => Math.round(value);
const norm = (value: string) => value.replace(/\u200c/g, '').replace(/\s+/g, ' ').trim().toLowerCase();

/**
 * 5.1.0 stores the record flat (`dueAt`, `lastReviewAt`, lowercase `state`, and
 * the legacy counters as one ordered array). The compared facts are the same
 * ones the 5.0.10 files hold, so they are read by name here and the vocabulary
 * of the files does not change: the baseline still compares state, interval and
 * counters, not field names.
 */
const STATE_LABEL: Record<string, string> = {
  new: 'New',
  learning: 'Learning',
  review: 'Review',
  relearning: 'Relearning',
};

type StoredRow = Record<string, unknown> & {
  state?: unknown;
  due?: unknown;
  dueAt?: unknown;
  lastReview?: unknown;
  lastReviewAt?: unknown;
  legacy?: unknown;
};

function fieldsOf(row: StoredRow): Record<string, unknown> {
  // The store may keep the counters as the 5.1.0 ordered array or as the 5.0.10
  // scalars; the product's own decoder reads both.
  const counters = decodeLegacyCounters(row.legacy) ?? {};
  const state = String(row.state ?? '');
  return {
    ...row,
    state: STATE_LABEL[state.toLowerCase()] ?? state,
    due: (row.dueAt ?? row.due) as string,
    lastReview: (row.lastReviewAt ?? row.lastReview) as string | null,
    ...counters,
  };
}

function normalize(root: Root, now: number, mode: 'full' | 'practice' = 'full'): unknown {
  const learning = root.learning;
  const words: Record<string, Record<string, string | number>> = {};
  const counters = { correct: 0, wrong: 0, exposures: 0 };

  for (const wordId of Object.keys(learning.memory).sort()) {
    const row = fieldsOf(learning.memory[wordId] as StoredRow);
    // The interval is measured from the card's own last review, not from the
    // clock, so a run at 09:00 and the same run at 15:00 record one number.
    const anchor = typeof row.lastReview === 'string' ? Date.parse(row.lastReview) : now;
    const schedule: Record<string, string | number> = {
      state: String(row.state),
      dueInDays: Number(((Date.parse(String(row.due)) - anchor) / DAY).toFixed(2)),
      // FSRS-7 reads the time elapsed since the last review, and in a browser run
      // that interval is wall-clock. The stored numbers differ in their last
      // digits between two runs, so they are compared at the precision the model
      // promises; dates, states and counters stay exact.
      stability: Number(Number(row.stability as number).toFixed(2)),
      difficulty: Number(Number(row.difficulty as number).toFixed(2)),
      scheduledDays: Number(Number(row.scheduledDays as number).toFixed(4)),
      reps: Number(row.reps as number),
      lapses: Number(row.lapses as number),
      lastRating: Number(row.lastRating as number),
    };
    if (mode === 'full') {
      schedule.correct = Number(row.correct as number);
      schedule.wrong = Number(row.wrong as number);
      schedule.exposures = Number(row.exposures as number);
    } else {
      // A practice run reviews a drawn set of words, so the per-word counters
      // move with the draw. Their sum is what the run proves, and it moves by
      // exactly one per answered card.
      counters.correct += Number(row.correct as number);
      counters.wrong += Number(row.wrong as number);
      counters.exposures += Number(row.exposures as number);
    }
    words[wordId] = schedule;
  }

  // The review log is the ledger's answer rows. A store that predates the ledger
  // still has the review rows, and the same facts, so one reader covers both.
  const log = (learning.ledger ?? []).filter((row) => row.kind === 'answer');
  const reviews = (log.length > 0 ? log : (learning.reviews ?? []))
    .map((entry) => ({
      wordId: entry.wordId,
      rating: entry.rating,
      correct: entry.correct,
      source: entry.source,
      inDays: round((now - Date.parse(entry.at)) / DAY),
    }))
    .sort((a, b) => (a.wordId + a.inDays + a.source).localeCompare(b.wordId + b.inDays + b.source));

  const practice = learning.practice.map((entry) =>
    mode === 'practice'
      ? // Duration is wall-clock time, not behaviour, so it is not recorded.
        { mode: entry.mode, total: entry.total, correct: entry.correct }
      : {
          mode: entry.mode,
          total: entry.total,
          correct: entry.correct,
          durationMs: entry.durationMs,
        }
  );

  const lessons: Record<string, string[]> = {};
  for (const lessonId of Object.keys(learning.lessons).sort()) {
    const record = learning.lessons[lessonId];
    lessons[lessonId] = Array.isArray(record) ? record : (record.introduced ?? []);
  }

  const lastResult = learning.lastResult as Baseline['lastResult'];

  const result = lastResult
    ? {
        kind: lastResult.kind,
        total: lastResult.total,
        correct: lastResult.correct,
        newWords: lastResult.newWords,
        words: lastResult.words.map((entry) => ({ wordId: entry.wordId, correct: entry.correct })),
      }
    : null;

  if (mode === 'practice') {
    return {
      words,
      counters,
      practice,
      lastResult: lastResult
        ? {
            kind: lastResult.kind,
            total: lastResult.total,
            correct: lastResult.correct,
            newWords: lastResult.newWords,
            wordCount: lastResult.words.length,
            allCorrect: lastResult.words.every((entry) => entry.correct),
          }
        : null,
      session: null,
    };
  }

  return { words, reviews, practice, lessons, lastResult: result, session: null };
}

function compareBaseline(name: string, value: unknown): void {
  const file = join(DIR, `${name}.json`);
  const actual = JSON.stringify(value, null, 2) + '\n';
  if (process.env.BASELINE_WRITE === '1') {
    mkdirSync(DIR, { recursive: true });
    writeFileSync(file, actual);
    return;
  }
  expect(existsSync(file), `missing baseline ${file}; write it with BASELINE_WRITE=1`).toBe(true);
  expect(actual).toBe(readFileSync(file, 'utf8'));
}

/**
 * Pin `Math.random` to a seeded stream before the app boots.
 *
 * A practice run draws its words and a choice shuffles its options, so without
 * this the same flow stores a different set of words on every run and no
 * baseline could compare field for field.
 */
async function pinRandom(page: Page, seed = 0x5eed): Promise<void> {
  await page.addInitScript(`(() => {
    let a = ${seed};
    Math.random = () => {
      a |= 0;
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  })();`);
}

/** Seed the library and pin the stream, in that order, before any navigation. */
async function seedBaseline(page: Page, options: Parameters<typeof seedV4>[1]): Promise<void> {
  await seedV4(page, options);
  await pinRandom(page);
}

async function seen(page: Page, selector: string): Promise<boolean> {
  return page
    .locator(selector)
    .first()
    .isVisible({ timeout: 500 })
    .catch(() => false);
}

async function seenButton(page: Page, name: string | RegExp): Promise<boolean> {
  return page
    .getByRole('button', { name })
    .first()
    .isVisible({ timeout: 500 })
    .catch(() => false);
}

/**
 * Drive one session to its Results page, answering every step correctly.
 *
 * Correct answers keep the stored state deterministic: the engine's schedule
 * depends on the rating, so a coin-toss answer would make the snapshot useless.
 * The current word is read from the lesson's introduction card, and a choice is
 * answered by matching the prompt to the bundled curriculum.
 */
async function runSession(page: Page): Promise<void> {
  let current: { en: string; fa: string } | null = null;

  for (let guard = 0; guard < 200; guard += 1) {
    if (/\/results$/.test(page.url())) return;

    if (await seenButton(page, 'Show meaning')) {
      await page.getByRole('button', { name: 'Show meaning' }).click();
      await page.waitForTimeout(150);
      continue;
    }

    // A choice keeps a disabled "Continue" in the same dock slot, so the loop
    // must read the enabled state before it presses.
    const continueButton = page.getByRole('button', { name: 'Continue' });
    const continueReady =
      (await continueButton.isVisible().catch(() => false)) &&
      (await continueButton.isEnabled().catch(() => false));
    if (continueReady) {
      const headword = page.getByTestId('vocab-headword');
      if (await headword.isVisible().catch(() => false)) {
        const en = (await headword.innerText()).trim();
        const meaning = page.getByTestId('vocab-meaning');
        const fa: string = (await meaning.isVisible().catch(() => false))
          ? (await meaning.innerText()).trim()
          : (current?.fa ?? '');
        current = { en, fa };
      }
      await continueButton.click();
      await page.waitForTimeout(200);
      continue;
    }

    if (await seen(page, '[data-testid="answer-input"]')) {
      if (!current) throw new Error('typed step with no introduced word');
      const input = page.getByTestId('answer-input');
      await input.fill(current.en);
      const check = page.getByRole('button', { name: 'Check answer' });
      await expect(check).toBeEnabled();
      await check.click();
      await page.waitForTimeout(200);
      continue;
    }

    if (await seen(page, '[data-testid="choice-prompt"]')) {
      const prompt = norm(await page.getByTestId('choice-prompt').innerText());
      const word =
        ALL_WORDS.find((entry) => norm(entry.en) === prompt) ??
        ALL_WORDS.find((entry) => norm(entry.fa) === prompt);
      if (!word) throw new Error(`choice prompt is not a bundled word: ${prompt}`);
      const radios = page.getByRole('radio');
      const count = await radios.count();
      let answered = false;
      for (let index = 0; index < count; index += 1) {
        // The tile is a radio whose text starts with its 1–4 badge, sometimes
        // followed by a period and a direction mark.
        const label = norm((await radios.nth(index).innerText()).replace(/^\d+[\s.\u200e\u200f\u061c]*/, ''));
        if (label === norm(word.fa) || label === norm(word.en)) {
          await radios.nth(index).click();
          await page.waitForTimeout(250);
          answered = true;
          break;
        }
      }
      if (!answered) {
        throw new Error(`no option matches ${word.en} / ${word.fa} (${count} radios)`);
      }
      continue;
    }

    if (await seenButton(page, 'Show answer')) {
      await page.getByRole('button', { name: 'Show answer' }).click();
      await page.waitForTimeout(150);
      continue;
    }

    // "Again" schedules one day: the FSRS preset fuzzes intervals above 2.5
    // days with a random stream, and a fuzzed interval would move by a day
    // between two runs of the same flow.
    if (await seenButton(page, /^Again/)) {
      await page.getByRole('button', { name: /^Again/ }).click();
      await page.waitForTimeout(250);
      continue;
    }

    await page.waitForTimeout(250);
  }

  throw new Error(`session did not reach Results; still at ${page.url()}`);
}

test.use({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });

test.describe('behaviour baseline · 4.5.1', () => {
  test.setTimeout(180_000);

  test('one lesson stores the lesson record, its twelve introductions and no active session', async ({
    page,
  }) => {
    await seedBaseline(page, { introduced: 40, due: 4, overdue: 4, reviews: 28 });
    // A lesson the seeded 40 words are not part of: a pre-seeded word brings a
    // 20-day stability with it, and FSRS fuzzes an interval above 2.5 days, so
    // the same flow would store a different day count on every run.
    await openV4(page, '/lesson/l-a1-10');
    await page.getByRole('button', { name: 'Start lesson' }).click();
    await runSession(page);
    await expect(page).toHaveURL(/\/results$/);
    await page.waitForTimeout(600);

    const root = await readRoot<Root>(page);
    expect(root.learning.session).toBeNull();
    compareBaseline('lesson', normalize(root, Date.now()));
  });

  test('one review rates the due card and stores the review log', async ({ page }) => {
    // One due card: the engine draws its review queue, so a larger set would
    // move a different word into each interval and the file could not compare.
    await seedBaseline(page, { introduced: 40, due: 1, overdue: 1, reviews: 28 });
    await openV4(page, '/home');
    await page.getByRole('button', { name: /^Start review$/ }).click();
    await expect(page).toHaveURL(/\/session$/);
    await runSession(page);
    await expect(page).toHaveURL(/\/results$/);
    await page.waitForTimeout(600);

    const root = await readRoot<Root>(page);
    expect(root.learning.session).toBeNull();
    compareBaseline('review', normalize(root, Date.now()));
  });

  test('one practice run stores its practice record and leaves the schedule alone', async ({
    page,
  }) => {
    await seedBaseline(page, { introduced: 40, due: 4, overdue: 4, reviews: 28 });
    await openV4(page, '/practice');
    await page.getByRole('button', { name: /^Quick Recall/ }).click();
    await expect(page).toHaveURL(/\/session$/);
    await runSession(page);
    await expect(page).toHaveURL(/\/results$/);
    await page.waitForTimeout(600);

    const root = await readRoot<Root>(page);
    expect(root.learning.session).toBeNull();
    compareBaseline('practice', normalize(root, Date.now(), 'practice'));
  });

  test('one restore replaces the library and leaves the receipt markers out of storage', async ({
    page,
  }) => {
    await seedBaseline(page, { introduced: 40, due: 4, overdue: 4, reviews: 28 });
    await openV4(page, '/settings');

    const backupRoot = JSON.parse(buildV4Root({ introduced: 12, due: 3, reviews: 9 })) as unknown;
    const backup = JSON.stringify({
      format: 'memora-backup',
      version: 2,
      appVersion: '4.5.1',
      exportedAt: '2026-12-02T18:40:00.000Z',
      root: backupRoot,
    });

    const chooser = page.waitForEvent('filechooser');
    await page.getByText('Restore backup', { exact: true }).click();
    await (await chooser).setFiles({
      name: 'memora-backup.json',
      mimeType: 'application/json',
      buffer: Buffer.from(backup),
    });
    await page.getByText('Replace my progress with this backup').click();
    await page.waitForURL(/restored=backup/, { timeout: 30_000 });
    await waitForLaunch(page);
    await page.getByText('Dismiss', { exact: true }).click();
    await page.waitForTimeout(600);

    const root = await readRoot<Root>(page);
    expect(root.learning.session).toBeNull();
    compareBaseline('restore', normalize(root, Date.now()));
  });
});
