/**
 * WP-03/WP-05: one answer path, over one stored record.
 *
 * Every interval preview, every retrievability read and every rating in the app
 * goes through `services/memory/policy/schedule.ts`. These tests hold that line:
 * the boundary is the only caller of the adapter's `rate`, nothing in the answer
 * path knows about scheduling modes, and a missing engine refuses instead of
 * falling back to another algorithm.
 *
 * WP-05 removed the translation layer: the boundary now takes and returns the
 * record the app stores, so what these tests hand it is what a store really
 * holds.
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

import { bootEngine } from '../../services/memory/model/bootstrap';
import {
  hasEngine7State,
  installSchedulingEngine,
  installedSchedulingEngine,
} from '../../services/memory/model/live';
import {
  previewsFor,
  retrievabilityFor,
  scheduleAnswer,
} from '../../services/memory/policy/schedule';
import { createRecord } from '../../services/memory/model/record';
import { countsOf, LEGACY_IDENTITY } from '../../services/memory/model/legacyStore';
import { attemptRating, revealAnswer } from '../../services/engines/session';
import type { AppState, Prefs } from '../../services/engines/types';
import type { EngineRecord } from '../../services/memory/model/types';
const WORD_UNDER_TEST = 'en-a1-0001';

const NOW = new Date('2026-12-13T12:00:00.000Z');
const WORD = 'en-a1-0001';

let booted: Parameters<typeof installSchedulingEngine>[0] = null;

test.before(async () => {
  const boot = await bootEngine();
  assert.ok(boot.ok, 'the shipped scheduler boots');
  booted = boot.ok ? boot.engine : null;
  installSchedulingEngine(booted);
});

const PREFS: Prefs = {
  level: 'A1',
  dailyNewGoal: 20,
  dailyReviewLimit: 80,
  voice: 'en-US',
  speechRate: 0.9,
  autoPronounce: false,
  sound: true,
  haptics: true,
  reducedMotion: false,
  offlineCache: true,
  onboardingComplete: true,
};

function stateOf(memory: Record<string, EngineRecord> = {}): AppState {
  return {
    version: 1,
    scenario: 'test',
    prefs: PREFS,
    memory,
    reviews: [],
    mistakes: [],
    bookmarks: [],
    lessons: {},
    practice: [],
    session: null,
    newByDay: {},
    simulatedOffline: false,
    studyLog: [],
    lastResult: null,
    createdAt: NOW.toISOString(),
  };
}

/** A card FSRS-7 has rated once, produced by the boundary itself. */
function scheduledCard(): EngineRecord {
  assert.ok(installedSchedulingEngine(), 'the shipped engine is installed');
  const fresh = scheduleAnswer({ wordId: WORD, record: undefined, rating: 3, now: NOW });
  assert.equal(fresh.ok, true);
  if (!fresh.ok) throw new Error('the first answer did not schedule');
  return fresh.record;
}

test('the boundary is the only production caller of adapter.rate', () => {
  const callers: string[] = [];
  const walk = (dir: string) => {
    for (const entry of readdirSync(dir)) {
      const path = join(dir, entry);
      if (statSync(path).isDirectory()) {
        walk(path);
        continue;
      }
      if (!path.endsWith('.ts') && !path.endsWith('.tsx')) continue;
      if (path.endsWith('.test.ts') || path.endsWith('.test.tsx')) continue;
      const source = readFileSync(path, 'utf8');
      if (/\.adapter\.rate\s*\(/.test(source)) callers.push(path);
    }
  };
  walk('services');
  walk('app');
  walk('store');
  assert.deepEqual(
    callers,
    [join('services', 'memory', 'policy', 'schedule.ts')],
    `exactly one module may rate, got: ${callers.join(', ')}`
  );
});

test('no scheduling module knows about a scheduling mode', () => {
  const schedulingFiles = [
    'services/memory/policy/schedule.ts',
    'services/engines/session.ts',
    'app/session.tsx',
    'app/word/[id].tsx',
    'store/useLearningStore.ts',
  ];
  for (const path of schedulingFiles) {
    const source = readFileSync(path, 'utf8');
    assert.doesNotMatch(source, /SchedulingMode|schedulingModeFor/, `${path} still branches on a mode`);
  }
});

test('the scheduling boundary takes no store: one answer, one engine', () => {
  const source = readFileSync('services/memory/policy/schedule.ts', 'utf8');
  assert.doesNotMatch(source, /\bAppState\b/, 'the boundary must not take a store');
  assert.doesNotMatch(source, /SchedulingMode|schedulingModeFor/, 'no mode branch');
  assert.match(source, /installedSchedulingEngine\(\)/, 'the boundary reads the installed engine');
});

test('an answer with no engine is refused and writes no row', () => {
  installSchedulingEngine(null);
  try {
    const before = stateOf();
    const session = {
      id: 'session-review',
      kind: 'review' as const,
      label: 'review',
      steps: [{ kind: 'rate' as const, wordId: WORD }],
      index: 0,
      answers: [],
      done: 0,
      total: 1,
      newWords: 0,
      startedAt: NOW.toISOString(),
      activeMs: 0,
      activeSince: null,
      activeIntervals: [],
      revealed: false,
      feedback: null,
      finished: false,
      undo: [],
      newlyIntroduced: 0,
    };
    const started: AppState = { ...before, session };

    const result = attemptRating(revealAnswer(started), 3, NOW);
    assert.equal(result.ok, false);
    if (result.ok) return;
    assert.equal(result.reason, 'engine-unavailable');
    assert.equal((result.state.reviews ?? []).length, 0, 'no review row');
    assert.equal(result.state.ledger?.length ?? 0, 0, 'no ledger row');
    assert.equal(result.state.memory[WORD], undefined, 'no card was created');

    const direct = scheduleAnswer({ wordId: WORD, record: undefined, rating: 3, now: NOW });
    assert.equal(direct.ok, false);
    if (direct.ok) return;
    assert.equal(direct.reason, 'engine-unavailable');
  } finally {
    installSchedulingEngine(booted);
  }
});

test('an answer refused by the engine keeps the answer as evidence, not a schedule', () => {
  assert.ok(installedSchedulingEngine());
  // A record with a schedule but no FSRS-7 state is never converted.
  const legacy: EngineRecord = {
    introducedAt: new Date(NOW.getTime() - 5 * 86_400_000).toISOString(),
    lastReviewAt: new Date(NOW.getTime() - 86_400_000).toISOString(),
    dueAt: NOW.toISOString(),
    reps: 3,
    lapses: 0,
    stability: 12,
    stabilityFast: null,
    difficulty: 5,
    state: 'review',
    scheduledDays: 4,
    learningStep: 0,
    model: LEGACY_IDENTITY,
  };
  assert.equal(hasEngine7State(legacy), false);
  const outcome = scheduleAnswer({ wordId: WORD, record: legacy, rating: 3, now: NOW });
  assert.equal(outcome.ok, false);
  if (outcome.ok) return;
  assert.equal(outcome.reason, 'invalid-record');
});

test('previews equal what the adapter answers', () => {
  const engine = installedSchedulingEngine();
  assert.ok(engine);
  const card = scheduledCard();
  const previews = previewsFor({ wordId: WORD, record: card, now: NOW });
  const direct = engine.adapter.preview(WORD_UNDER_TEST, card, NOW);
  assert.equal(direct.ok, true);
  if (!direct.ok) return;

  const expected = direct.items
    .map((item) => ({ rating: item.rating, due: item.dueAt }))
    .sort((a, b) => a.rating - b.rating);
  assert.deepEqual(
    previews.map((item) => ({ rating: item.rating, due: item.due })),
    expected
  );
  assert.equal(previews.length, 4);
});

test('retrievability is null for a card that has never been rated', () => {
  const identity = installedSchedulingEngine()?.identity ?? LEGACY_IDENTITY;
  assert.equal(retrievabilityFor({ wordId: WORD, record: undefined, now: NOW }), null);
  assert.equal(
    retrievabilityFor({
      wordId: WORD,
      record: createRecord({ now: NOW, identity }),
      now: NOW,
    }),
    null
  );
});

test('retrievability of a rated card is a probability', () => {
  const card = scheduledCard();
  const value = retrievabilityFor({ wordId: WORD, record: card, now: NOW });
  assert.ok(value !== null);
  assert.ok(value >= 0 && value <= 1, `got ${value}`);
});

test('a rated card carries FSRS-7 state and one rating moves it', () => {
  const first = scheduledCard();
  assert.equal(hasEngine7State(first), true);
  const second = scheduleAnswer({ wordId: WORD, record: first, rating: 4, now: NOW });
  assert.equal(second.ok, true);
  if (!second.ok) return;
  assert.equal(hasEngine7State(second.record), true);
  assert.equal(second.record.reps, first.reps + 1);
  assert.notEqual(second.record.dueAt, first.dueAt);
  // The counters are the learner's. One rating is one answer, and the grade
  // decides which side of the count it lands on.
  const before = countsOf(first, null);
  const after = countsOf(second.record, null);
  assert.equal(after.exposures, before.exposures + 1, 'one more answer');
  assert.equal(after.correct, before.correct + 1, 'Good is a correct answer');
  assert.equal(after.wrong, before.wrong, 'Good adds no wrong answer');
  assert.equal(after.lastRating, 4, 'the grade just given is the last rating');

  // Again is the other side of the same rule: one answer, counted as wrong.
  const again = scheduleAnswer({ wordId: WORD, record: first, rating: 1, now: NOW });
  assert.equal(again.ok, true);
  if (!again.ok) return;
  const afterAgain = countsOf(again.record, null);
  assert.equal(afterAgain.exposures, before.exposures + 1, 'Again is counted too');
  assert.equal(afterAgain.correct, before.correct, 'Again adds no correct answer');
  assert.equal(afterAgain.wrong, before.wrong + 1, 'Again is a wrong answer');
  assert.equal(afterAgain.lastRating, 1, 'Again is the last rating');
});
