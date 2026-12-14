import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import { rank, tierOf, weakWords, weaknessOf } from './ranking';
import { evidenceOf } from './evidence';
import { createRecord } from '../model/record';
import type { EngineRecord } from '../model/types';
import type { AppState, LedgerEvent, Prefs, Rating } from '../../engines/types';


const NOW = new Date('2026-12-05T12:00:00.000Z');
const DAY = 86_400_000;
const iso = (offsetDays: number) => new Date(NOW.getTime() + offsetDays * DAY).toISOString();

const IDENTITY = {
  engine: '7.0.0',
  model: 'FSRS-7',
  library: 'ts-fsrs@6.0.1',
  weights: 's:test',
  policy: 'ptest',
};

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

function answerRow(input: {
  seq: number;
  id: string;
  wordId: string;
  at: string;
  rating: Rating;
  correct: boolean;
  source: 'review' | 'lesson' | 'practice';
  detail?: { chosen: string; expected: string };
}): LedgerEvent {
  return {
    seq: input.seq,
    id: input.id,
    key: `k-${input.id}`,
    wordId: input.wordId,
    at: input.at,
    kind: 'answer',
    source: input.source,
    rating: input.rating,
    correct: input.correct,
    exercise: input.source === 'review' ? 'rate' : 'choice',
    stateBefore: 'Review',
    ...(input.detail ? { detail: input.detail } : {}),
  };
}

function record(overrides: Partial<EngineRecord>): EngineRecord {
  return { ...createRecord({ now: NOW, identity: IDENTITY }), ...overrides };
}

function state(memory: Record<string, EngineRecord>, rows: readonly LedgerEvent[] = []): AppState {
  return {
    version: 1,
    scenario: 'test',
    prefs: PREFS,
    memory,
    ledger: [...rows],
    ledgerHead: rows.length,
    bookmarks: [],
    lessons: {},
    practice: [],
    session: null,
    simulatedOffline: false,
    studyLog: [],
    lastResult: null,
    createdAt: iso(-90),
  };
}

test('a tier names what the word is waiting for', () => {
  assert.equal(tierOf(record({ introducedAt: iso(-1), state: 'learning', dueAt: iso(-0.01) }), NOW), 0);
  assert.equal(tierOf(record({ introducedAt: iso(-9), state: 'relearning', dueAt: iso(-0.02) }), NOW), 0);
  assert.equal(tierOf(record({ introducedAt: iso(-9), state: 'review', dueAt: iso(-2) }), NOW), 1);
  assert.equal(tierOf(record({ introducedAt: iso(-9), state: 'review', dueAt: iso(-0.01) }), NOW), 2);
  assert.equal(tierOf(record({ introducedAt: null }), NOW), 3);
  assert.equal(tierOf(record({ introducedAt: iso(-9), state: 'review', dueAt: iso(5) }), NOW), 4);
});

test('the order is the tiers, and a due step leads every review', () => {
  const memory = {
    'en-a1-0001': record({ introducedAt: iso(-9), state: 'review', dueAt: iso(-3), stability: 5 }),
    'en-a1-0002': record({ introducedAt: iso(-1), state: 'learning', dueAt: iso(-0.02) }),
    'en-a1-0003': record({ introducedAt: iso(-9), state: 'review', dueAt: iso(-0.01), stability: 5 }),
    'en-a1-0004': record({ introducedAt: iso(-9), state: 'review', dueAt: iso(6), stability: 5 }),
  };
  const ids = rank(state(memory), ['en-a1-0004', 'en-a1-0003', 'en-a1-0001', 'en-a1-0002'], { now: NOW });
  assert.deepEqual(ids, ['en-a1-0002', 'en-a1-0001', 'en-a1-0003', 'en-a1-0004']);
});

test('within one tier the highest risk leads, and an unassessed card sorts last', () => {
  const memory = {
    'en-a1-0001': record({ introducedAt: iso(-9), state: 'review', dueAt: iso(-2), stability: 40 }),
    'en-a1-0002': record({ introducedAt: iso(-9), state: 'review', dueAt: iso(-5), stability: 2 }),
    'en-a1-0003': record({ introducedAt: iso(-9), state: 'review', dueAt: iso(-1), stability: 10 }),
  };
  const risk: Record<string, number | null> = {
    'en-a1-0001': null,
    'en-a1-0002': 0.9,
    'en-a1-0003': 0.2,
  };
  const ids = rank(state(memory), ['en-a1-0001', 'en-a1-0002', 'en-a1-0003'], {
    now: NOW,
    retrievability: (wordId) => (risk[wordId] === null ? null : 1 - (risk[wordId] as number)),
  });
  assert.deepEqual(ids, ['en-a1-0002', 'en-a1-0003', 'en-a1-0001']);
});

test('the same input ranks the same way twice', () => {
  const memory = {
    'en-a1-0001': record({ introducedAt: iso(-9), state: 'review', dueAt: iso(-2), stability: 6 }),
    'en-a1-0002': record({ introducedAt: iso(-9), state: 'review', dueAt: iso(-2), stability: 6 }),
  };
  const first = rank(state(memory), ['en-a1-0001', 'en-a1-0002'], { now: NOW });
  const second = rank(state(memory), ['en-a1-0002', 'en-a1-0001'], { now: NOW });
  assert.deepEqual(first, second);
});

test('a weakness answers the same for one word and for many', () => {
  const memory = {
    'en-a1-0001': record({ introducedAt: iso(-9), state: 'review', dueAt: iso(-2), lapses: 2, stability: 2, difficulty: 8 }),
    'en-a1-0002': record({ introducedAt: iso(-9), state: 'review', dueAt: iso(4), lapses: 0, stability: 40 }),
  };
  const ids = ['en-a1-0001', 'en-a1-0002'];
  const rows: LedgerEvent[] = [
    answerRow({ seq: 1, id: 'r1', wordId: 'en-a1-0001', at: iso(-1), rating: 1, correct: false, source: 'review' }),
    answerRow({
      seq: 2,
      id: 'r2',
      wordId: 'en-a1-0001',
      at: iso(-2),
      rating: 1,
      correct: false,
      source: 'practice',
      detail: { chosen: 'wrong', expected: 'right' },
    }),
  ];
  const many = weaknessOf(state(memory, rows), ids);
  const one = weaknessOf(state(memory, rows), 'en-a1-0001');
  assert.deepEqual(many.get('en-a1-0001'), one);
  assert.equal(one.weak, true);
  // Observed evidence first, a model estimate last, and never a reason that
  // makes a word weak on its own.
  assert.deepEqual(one.reasons, ['recent-lapse', 'repeated-lapses', 'practice-misses', 'high-difficulty', 'short-stability']);
  assert.equal(many.get('en-a1-0002')?.weak, false);
  assert.equal(many.get('en-a1-0002')?.reasons.length, 0);
});

test('a high difficulty alone does not make a word weak', () => {
  const memory = {
    'en-a1-0001': record({ introducedAt: iso(-9), state: 'review', dueAt: iso(4), lapses: 0, difficulty: 9, stability: 40 }),
  };
  const verdict = weaknessOf(state(memory), 'en-a1-0001');
  assert.equal(verdict.weak, false);
  assert.deepEqual(verdict.reasons, []);
});

test('the weak list is weak words only, in the one order', () => {
  const memory = {
    'en-a1-0001': record({ introducedAt: iso(-9), state: 'review', dueAt: iso(-3), lapses: 1, stability: 6 }),
    'en-a1-0002': record({ introducedAt: iso(-9), state: 'review', dueAt: iso(9), lapses: 3, stability: 6 }),
    'en-a1-0003': record({ introducedAt: iso(-9), state: 'review', dueAt: iso(9), lapses: 0, stability: 30 }),
  };
  const ids = weakWords(state(memory), 10, { now: NOW });
  assert.equal(ids.includes('en-a1-0003'), false, 'a word with no evidence is not weak');
  // The due weak word leads the not-due weak word, even though the second has
  // the higher score: the one order is the tier, the score only breaks ties.
  assert.deepEqual(ids, ['en-a1-0001', 'en-a1-0002']);
});

test('no module keeps its own weakness arithmetic', () => {
  // The guard from the plan: lapses x 2 + wrong + misses x 1.5 is written once.
  for (const file of ['../../engines/session.ts', '../../engines/stats.ts']) {
    const source = readFileSync(new URL(file, import.meta.url), 'utf8');
    assert.equal(source.includes('lapses * 2'), false, `${file} scores weakness on its own`);
    assert.equal(source.includes('* 1.5'), false, `${file} scores weakness on its own`);
  }
});

test('evidence counts a practice miss apart from a wrong answer in recall', () => {
  const memory = {
    'en-a1-0001': record({ introducedAt: iso(-9), state: 'review', dueAt: iso(-2) }),
  };
  const rows: LedgerEvent[] = [
    answerRow({ seq: 1, id: 'r1', wordId: 'en-a1-0001', at: iso(-1), rating: 2, correct: false, source: 'review' }),
    answerRow({
      seq: 2,
      id: 'r2',
      wordId: 'en-a1-0001',
      at: iso(-2),
      rating: 1,
      correct: false,
      source: 'practice',
      detail: { chosen: 'wrong', expected: 'right' },
    }),
    answerRow({ seq: 3, id: 'r3', wordId: 'en-a1-0001', at: iso(-3), rating: 3, correct: true, source: 'review' }),
  ];
  const evidence = evidenceOf(state(memory, rows), 'en-a1-0001');
  assert.equal(evidence.answers, 3);
  assert.equal(evidence.correct, 1);
  // `wrong` counts every graded wrong answer; `practiceMisses` names the part of
  // it that came from practice, so a reader can tell the two apart.
  assert.equal(evidence.wrong, 2);
  assert.equal(evidence.practiceMisses, 1);
});
