import type { Page } from '@playwright/test';
import type { ActiveSession, Step } from '../../services/engines/types';
import { buildV4Root, V4_KEY, type V4SeedOptions } from './v4';

/**
 * A session seeded exactly, instead of drawn from the generator.
 *
 * The generator is the right thing to test in `practice.spec.ts`; it is the
 * wrong thing for a spec that has to prove what happens to *one* sentence —
 * "come from" appearing as "came from", or a cloze whose answer is two words.
 * Seeding the stored session keeps those cases deterministic without touching
 * the engine.
 */
export async function seedSession(
  page: Page,
  session: ActiveSession,
  options: V4SeedOptions = { introduced: 40 }
): Promise<void> {
  const root = JSON.parse(buildV4Root(options)) as { learning: Record<string, unknown> };
  root.learning.session = session;
  const value = JSON.stringify(root);
  await page.addInitScript(
    ({ key, payload }) => {
      localStorage.setItem(key, payload);
    },
    { key: V4_KEY, payload: value }
  );
}

function base(kind: ActiveSession['kind'], steps: Step[], total: number): ActiveSession {
  const now = new Date();
  return {
    id: `seed-${kind}-${now.getTime()}`,
    kind,
    label: kind === 'practice' ? 'Fill in the Blank' : 'Scheduled review',
    steps,
    index: 0,
    answers: [],
    total,
    startedAt: now.toISOString(),
    activeMs: 0,
    activeSince: now.toISOString(),
    activeIntervals: [],
    revealed: false,
    feedback: null,
    done: 0,
    finished: false,
    undo: [],
    newlyIntroduced: 0,
  };
}

/** A practice run whose single card is a cloze sentence. */
export function clozeSession(input: {
  wordId: string;
  before: string;
  after: string;
  answer: string;
  hint: string;
}): ActiveSession {
  const session = base(
    'practice',
    [
      {
        kind: 'cloze',
        wordId: input.wordId,
        before: input.before,
        after: input.after,
        answer: input.answer,
        hint: input.hint,
      },
    ],
    1
  );
  return { ...session, mode: 'cloze' };
}

/** A practice run whose single card is a choice, for geometry measurements. */
export function choiceSession(
  wordId: string,
  options: { id: string; text: string; correct: boolean }[],
  prompt: string
): ActiveSession {
  const session = base(
    'practice',
    [{ kind: 'choice', wordId, direction: 'en-fa', prompt, options }],
    1
  );
  return { ...session, mode: 'quick' };
}

/** A lesson whose first card is the new-word introduction. */
export function introSession(wordId: string): ActiveSession {
  return base('lesson', [{ kind: 'intro', wordId }], 1);
}

/** A scheduled review whose single card is the rate step (the vocab card too). */
export function rateSession(wordId: string): ActiveSession {
  return base('review', [{ kind: 'rate', wordId }], 1);
}

export type Box = {
  top: number;
  bottom: number;
  left: number;
  right: number;
  width: number;
  height: number;
};

/** Settle fonts and two frames, so a measurement is not taken mid-paint. */
export async function settle(page: Page): Promise<void> {
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
  await page.evaluate(
    () =>
      new Promise<void>((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
      )
  );
}
