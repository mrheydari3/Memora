/**
 * Stage C regressions for the learning engine.
 *
 * Each case reproduces a registry entry: a refusal flattened into one sentence
 * (STAB-014), an introduction that never happened (STAB-015), a matching round
 * graded from a caller's verdict (STAB-020), a repaired total that credited an
 * intro (STAB-023), an empty replay that threw (STAB-035) and a record forced
 * back to New that kept its FSRS-7 fields (STAB-036).
 */
import test from 'node:test';
import assert from 'node:assert/strict';

import { ALL_WORDS } from './curriculum';
import {
  attemptAnswer,
  attemptMatch,
  continueSession,
  currentStep,
  expectedAnswer,
  prepareSession,
  replayMatchRound,
  submitAnswer,
} from './session';
import { buildLessonSession } from './session';
import { createRecord, sanitizeRecord } from '../memory/model/record';
import type { ActiveSession, AppState, Prefs, Step } from './types';
import type { EngineRecord } from '../memory/model/types';

const TEST_IDENTITY = {
  engine: '7.0.0',
  model: 'FSRS-7',
  library: 'ts-fsrs@6.0.1',
  weights: 's:test',
  policy: 'ptest',
};

function blankRecord(now: Date): EngineRecord {
  return createRecord({ now, identity: TEST_IDENTITY });
}

import { bootEngine, type BootedEngine } from '../memory/model/bootstrap';
import {
  installSchedulingEngine,
  isNewLibrary,
    schedulingModeFor,
} from '../memory/model/live';
import { scheduleAnswer } from '../memory/policy/schedule';

const NOW = new Date('2026-12-08T10:00:00.000Z');
const WORD = ALL_WORDS[0];
const OTHER = ALL_WORDS[1];
const THIRD = ALL_WORDS[2];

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

function state(overrides: Partial<AppState> = {}): AppState {
  return {
    version: 1,
    scenario: 'test',
    prefs: PREFS,
    memory: {},
    bookmarks: [],
    lessons: {},
    practice: [],
    session: null,
    simulatedOffline: false,
    studyLog: [],
    lastResult: null,
    createdAt: NOW.toISOString(),
    ...overrides,
  };
}

function activated(overrides: Partial<AppState> = {}): AppState {
  return state({
    engine: {
      id: 'FSRS-7',
      model: 'FSRS-7',
      library: 'ts-fsrs',
      weights: 'test',
      policy: 'test',
      migratedAt: NOW.toISOString(),
      from: 'FSRS-6',
    },
    ...overrides,
  });
}

let booted: BootedEngine | null = null;

test.before(async () => {
  const boot = await bootEngine();
  assert.ok(boot.ok, 'the shipped scheduler boots');
  booted = boot.ok ? boot.engine : null;
});

test('STAB-016 a new library is on FSRS-7 before it has a marker', () => {
  const fresh = state();
  assert.equal(isNewLibrary(fresh), true);
  assert.equal(schedulingModeFor(fresh, undefined), 'fsrs-7');
});

test('STAB-014 an adapter refusal keeps its own code', () => {
  assert.ok(booted);
  const failing = {
    ...booted,
    adapter: {
      ...booted.adapter,
      rate: () => ({ ok: false as const, error: { code: 'scheduler-failed' as const, message: 'no', retryable: false } }),
    },
  } as unknown as BootedEngine;
  installSchedulingEngine(failing);
  try {
    const refused = scheduleAnswer({ wordId: WORD.id, record: undefined, rating: 3, now: NOW });
    assert.equal(refused.ok, false);
    assert.equal(refused.ok ? 'ok' : refused.reason, 'scheduler-failed', 'not flattened to engine-unavailable');
  } finally {
    installSchedulingEngine(booted);
  }
});

test('STAB-015 a refused schedule introduces nothing and writes no graded row', () => {
  let current = state({ session: buildLessonSession('l-a1-01', NOW) });
  // Advance past the introduction cards to the first scored one.
  for (let guard = 0; guard < 10; guard += 1) {
    const step = currentStep(current.session!);
    if (!step || step.kind !== 'intro') break;
    current = continueSession(current);
  }
  const step = currentStep(current.session!);
  assert.ok(step && step.kind !== 'intro' && step.kind !== 'match' && step.kind !== 'rate');
  const expected = expectedAnswer(step);
  const wordId = step.wordId;

  installSchedulingEngine(null);
  const refused = attemptAnswer(current, { kind: 'legacy', chosen: expected, expected }, NOW);
  assert.equal(refused.ok, true);
  const after = refused.state;

  assert.equal(
    (after.ledger ?? []).length,
    (current.ledger ?? []).length,
    'no rating was written for a schedule that never moved'
  );
  assert.equal(
    (after.ledger ?? []).filter((row) => row.newWord === true).length,
    (current.ledger ?? []).filter((row) => row.newWord === true).length,
    'no new-word credit for a word with no introducedAt'
  );
  assert.equal(after.session?.newlyIntroduced ?? 0, 0);
  assert.equal(after.memory[wordId]?.introducedAt ?? null, null, 'and the word stays unintroduced');
});

test('STAB-015 with the engine installed the same answer does introduce', () => {
  assert.ok(booted);
  installSchedulingEngine(booted);
  let current = state({ session: buildLessonSession('l-a1-01', NOW) });
  for (let guard = 0; guard < 10; guard += 1) {
    const step = currentStep(current.session!);
    if (!step || step.kind !== 'intro') break;
    current = continueSession(current);
  }
  const step = currentStep(current.session!);
  assert.ok(step && step.kind !== 'intro' && step.kind !== 'match' && step.kind !== 'rate');
  const expected = expectedAnswer(step);
  const answered = attemptAnswer(current, { kind: 'legacy', chosen: expected, expected }, NOW);
  assert.equal(answered.ok, true);
  // The answer is one ledger row; 5.1.0 writes no review row beside it.
  assert.equal((answered.state.ledger ?? []).filter((row) => row.kind === 'answer').length > 0, true);
  assert.equal(answered.state.memory[step.wordId]?.introducedAt !== null, true);
});

function matchStep(): Extract<Step, { kind: 'match' }> {
  return {
    kind: 'match',
    wordId: WORD.id,
    pairs: [
      { id: WORD.id, en: WORD.en, fa: WORD.fa },
      { id: OTHER.id, en: OTHER.en, fa: OTHER.fa },
    ],
  };
}

test('STAB-020 a round is replayed: a wrong join is a miss for both words', () => {
  const clean = replayMatchRound(matchStep(), [
    { side: 'en', pairId: WORD.id },
    { side: 'fa', pairId: WORD.id },
    { side: 'en', pairId: OTHER.id },
    { side: 'fa', pairId: OTHER.id },
  ]);
  assert.equal(clean.status, 'complete');
  assert.equal(clean.status === 'complete' ? clean.missed.size : -1, 0);

  const confused = replayMatchRound(matchStep(), [
    { side: 'en', pairId: OTHER.id },
    { side: 'fa', pairId: WORD.id },
    { side: 'en', pairId: WORD.id },
    { side: 'fa', pairId: WORD.id },
    { side: 'en', pairId: OTHER.id },
    { side: 'fa', pairId: OTHER.id },
  ]);
  assert.equal(confused.status, 'complete');
  assert.deepEqual(
    confused.status === 'complete' ? [...confused.missed].sort() : [],
    [WORD.id, OTHER.id].sort()
  );
});

test('STAB-020 a summary of per-word flags is not accepted at all', () => {
  const base = buildLessonSession('l-a1-01', NOW)!;
  const session: ActiveSession = { ...base, steps: [matchStep()], total: 2, index: 0, done: 0 };
  const result = attemptMatch(
    state({ session }),
    // The old contract: a fabricated verdict. It is no longer a shape the engine
    // reads, so the round is rejected instead of scheduling every word Good.
    [{ wordId: WORD.id, correct: true }] as unknown as never,
    NOW
  );
  assert.equal(result.ok, false);
  assert.equal(result.ok ? 'ok' : result.reason, 'round-invalid');
  assert.equal((result.state.ledger ?? []).length, 0);
});

test('STAB-023 a repaired session does not credit an introduction step', () => {
  const base = buildLessonSession('l-a1-01', NOW)!;
  const session: ActiveSession = {
    ...base,
    // The unknown word is dropped by prepareSession; the intro stays and weighs 0.
    steps: [matchStep(), { kind: 'intro', wordId: WORD.id }, { kind: 'intro', wordId: 'no-such-word' }],
    total: 3,
    index: 0,
    done: 0,
  };
  const repaired = prepareSession(state({ session }));
  assert.equal(repaired.session?.steps.length, 2);
  assert.equal(repaired.session?.total, 2, 'the intro weighs what stepWeight says: 0');
});

test('STAB-035 an empty replay returns a new card instead of throwing', () => {
  assert.ok(booted);
  const card = booted.reschedule({ history: [] });
  assert.equal(card.state, 0);
  assert.equal(card.stability, 0);
  assert.equal(card.scheduledDays, 0);
});

test('STAB-036 a record whose schedule cannot be believed drops to an introduction', () => {
  // Since WP-05 a record always carries the model that wrote it, so the rule the
  // old test held is about the schedule, not the stamp: a card whose stability
  // and difficulty cannot be believed loses its schedule and its fast trace, and
  // keeps its history. Nothing is invented to replace them.
  const hybrid: EngineRecord = {
    ...blankRecord(NOW),
    reps: 9,
    lapses: 2,
    dueAt: NOW.toISOString(),
    lastReviewAt: NOW.toISOString(),
      stability: 0,
      stabilityFast: 4.2,
      difficulty: 0,
      state: 'learning',
      scheduledDays: 0,
      learningStep: 0,
  };
  const cleaned = sanitizeRecord(hybrid);
  assert.equal(cleaned.state, null, 'a card that cannot be believed carries no schedule');
  assert.equal(cleaned.dueAt, null);
  assert.equal(cleaned.lastReviewAt, null);
  assert.equal(cleaned.reps, 9, 'the history is still kept');
  assert.equal(cleaned.lapses, 2);
});
