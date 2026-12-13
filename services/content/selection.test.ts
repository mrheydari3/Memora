/**
 * The predictive offline selection: the order, the read-only contract, the
 * frame budget, the eviction policy, and the store seam it plugs into.
 *
 * The contract with Memory Engine 7 is the first thing asserted: a ranking run
 * reads `memory` and leaves it byte-identical. The store tests run on the
 * hand-written IndexedDB double from Phase 3, so the predictive policy is proven
 * through a real write transaction, not a mock of one.
 */

import test from 'node:test';
import assert from 'node:assert/strict';

import { ALL_ENTRIES, findEntry, grammarFor } from './vocabulary';
import { buildContentPlan, deliveredCard } from '../../scripts/ace-content.mjs';
import { cardFor } from './card';
import {
  ALL_WORDS,
  getLesson,
  getLevel,
  LESSONS_PER_UNIT,
  WORDS_PER_LESSON,
} from '../engines/curriculum';
import type { Prefs } from '../engines/types';
import type { EngineRecord } from '../memory/model/types';
import {
  DEFAULT_OFFLINE_TARGET,
  createPredictivePolicy,
  rankOfflineCards,
  type SelectionState,
} from './offlineSelection';
import {
  CONTENT_CAPACITY,
  createContentRepository,
  leastRecentlyUsed,
  setContentPolicy,
  type StoredSummary,
} from './repository';
import { FakeIndexedDB } from './testSupport/fake-idb';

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

const NOW = Date.parse('2026-03-10T08:00:00.000Z');
const DAY = 86_400_000;

const SEED_IDENTITY = {
  engine: '7.0.0',
  model: 'FSRS-7',
  library: 'ts-fsrs@6.0.1',
  weights: 's:seed',
  policy: 'pseed',
};

/** A card FSRS-7 rated once, due the given number of days from now. */
function seededRecord(wordId: string, dueInDays: number): EngineRecord {
  return {
    wordId,
    introducedAt: new Date(NOW - 30 * DAY).toISOString(),
    lastReviewAt: new Date(NOW - 2 * DAY).toISOString(),
    dueAt: new Date(NOW + dueInDays * DAY).toISOString(),
    reps: 4,
    lapses: 0,
    schedule: {
      stability: 20,
      stabilityFast: 12,
      difficulty: 5,
      state: 'review',
      scheduledDays: 20,
      learningStep: 0,
    },
    model: SEED_IDENTITY,
  };
}

function stateOf(overrides: Partial<SelectionState> = {}): SelectionState {
  return {
    memory: {},
    prefs: PREFS,
    lessons: {},
    session: null,
    ...overrides,
  };
}

function memoryDueIn(dueInDays: number): EngineRecord {
  return seededRecord('en-a1-0001', dueInDays);
}

function ids(level: 'A1' | 'A2'): string[] {
  return (getLevel(level)?.words ?? []).map((word) => word.id);
}

/** The first words of a lesson, as a stored lesson session names them. */
function lessonSession(lessonId: string) {
  const lesson = getLesson(lessonId);
  assert.ok(lesson, `lesson ${lessonId} exists`);
  return {
    id: 'session-1',
    kind: 'lesson' as const,
    lessonId,
    label: 'Lesson',
    steps: lesson.wordIds.map((wordId) => ({ kind: 'intro' as const, wordId })),
    index: 0,
    answers: [],
    total: lesson.wordIds.length,
    startedAt: new Date(NOW).toISOString(),
    revealed: false,
    feedback: null,
    done: 0,
    finished: false,
    undo: [],
  };
}

/** A clock that moves forward on every read, so eviction order is observable. */
function clock(start = 1_000) {
  let value = start;
  return () => (value += 10);
}

test('due and overdue cards come first, soonest due ahead of later, in due order', () => {
  // Three introduced cards, out of curriculum order on purpose.
  const memory: Record<string, EngineRecord> = {
    'en-a1-0007': memoryDueIn(4),
    'en-a1-0003': memoryDueIn(-2),
    'en-a1-0011': memoryDueIn(0.01),
  };
  const selection = rankOfflineCards({ state: stateOf({ memory }), now: NOW, target: 3 });

  assert.deepEqual(selection.ids, ['en-a1-0003', 'en-a1-0011', 'en-a1-0007']);
  assert.equal(selection.counts.scheduled, 3);
});

test('an unreadable due date is ranked before every real one, since it needs repair', () => {
  const broken = { ...memoryDueIn(9), dueAt: 'not-a-date' };
  const memory: Record<string, EngineRecord> = {
    'en-a1-0002': memoryDueIn(-30),
    'en-a1-0009': broken,
  };
  const selection = rankOfflineCards({ state: stateOf({ memory }), now: NOW, target: 2 });
  assert.deepEqual(selection.ids, ['en-a1-0009', 'en-a1-0002']);
});

test('the current lesson ranks first, then its unit, then the rest of the level', () => {
  const level = getLevel('A1');
  assert.ok(level);
  const lesson = level.lessons[5];
  assert.ok(lesson);
  const unit = level.units.find((entry) => entry.id === lesson.unitId);
  assert.ok(unit);
  const laterInUnit = unit.lessons
    .filter((entry) => entry.id !== lesson.id)
    .flatMap((entry) => entry.wordIds)[0];
  assert.ok(laterInUnit);

  const selection = rankOfflineCards({
    state: stateOf({ session: lessonSession(lesson.id) }),
    now: NOW,
    target: 300,
  });

  assert.equal(selection.lessonId, lesson.id);
  assert.equal(selection.unitId, lesson.unitId);
  // The lesson's own words lead, in lesson order.
  assert.deepEqual(selection.ids.slice(0, WORDS_PER_LESSON), lesson.wordIds);
  // The next words are the rest of the unit, not the next lesson of the level.
  assert.equal(selection.ids[WORDS_PER_LESSON], laterInUnit);
  assert.ok(selection.counts.lesson === WORDS_PER_LESSON);
  assert.ok(selection.counts.unit > 0);
  // A lesson from another unit does not lead.
  const outsider = level.lessons.find((entry) => entry.unitId !== lesson.unitId);
  assert.ok(outsider);
  assert.ok(!selection.ids.slice(0, WORDS_PER_LESSON).includes(outsider.wordIds[0]));
});

test('a unit is four lessons, and the level order follows after the whole unit', () => {
  const level = getLevel('A1');
  assert.ok(level);
  const unit = level.units[0];
  assert.equal(unit.lessons.length, LESSONS_PER_UNIT);
  const selection = rankOfflineCards({
    state: stateOf({ session: lessonSession(unit.lessons[0].id) }),
    now: NOW,
    target: 100,
  });
  const unitWords = unit.lessons.flatMap((lesson) => lesson.wordIds);
  assert.deepEqual(selection.ids.slice(0, unitWords.length), unitWords);
});

test('with no learning state the first lesson of the level leads, in curriculum order', () => {
  const selection = rankOfflineCards({ state: stateOf(), now: NOW });
  const level = getLevel('A1');
  assert.ok(level);
  assert.equal(selection.ids.length, DEFAULT_OFFLINE_TARGET);
  assert.equal(selection.lessonId, level.lessons[0].id);
  assert.deepEqual(selection.ids.slice(0, WORDS_PER_LESSON), level.lessons[0].wordIds);
  assert.equal(selection.counts.scheduled, 0);
  for (const id of selection.ids) assert.equal(findEntry(id)?.level, 'A1');
});

test('a completed lesson is skipped: the context is the next one to study', () => {
  const level = getLevel('A1');
  assert.ok(level);
  const lessons = level.lessons.slice(0, 2);
  const lessonsState = Object.fromEntries(
    lessons.map((lesson) => [
      lesson.id,
      {
        lessonId: lesson.id,
        startedAt: new Date(NOW - DAY).toISOString(),
        completedAt: new Date(NOW - DAY).toISOString(),
        introduced: lesson.wordIds,
      },
    ])
  );
  const selection = rankOfflineCards({
    state: stateOf({ lessons: lessonsState }),
    now: NOW,
  });
  assert.equal(selection.lessonId, level.lessons[2].id);
});

test('a due card from another level outranks a not-due card of the lesson', () => {
  const level = getLevel('A1');
  assert.ok(level);
  const a2 = ids('A2')[0];
  assert.ok(a2);
  const selection = rankOfflineCards({
    state: stateOf({
      memory: { [a2]: memoryDueIn(-1) },
      session: lessonSession(level.lessons[0].id),
    }),
    now: NOW,
    target: 2,
  });
  assert.equal(selection.ids[0], a2);
  assert.equal(selection.ids[1], level.lessons[0].wordIds[0]);
});

test('the same state and the same now give the same list, and a different now keeps the order', () => {
  const memory: Record<string, EngineRecord> = {};
  for (const word of ALL_WORDS.slice(0, 120)) memory[word.id] = memoryDueIn((Number(word.id.slice(-4)) % 7) - 3);
  const state = stateOf({ memory });

  const first = rankOfflineCards({ state, now: NOW });
  const again = rankOfflineCards({ state, now: NOW });
  const later = rankOfflineCards({ state, now: NOW + 90 * DAY });

  assert.deepEqual(again.ids, first.ids);
  assert.deepEqual(later.ids, first.ids);
  assert.equal(first.ids.length, DEFAULT_OFFLINE_TARGET);
});

test('a bounded target is exact, and a target bigger than the candidates keeps them all', () => {
  for (const target of [0, 1, 3, 5]) {
    const selection = rankOfflineCards({ state: stateOf(), now: NOW, target });
    assert.equal(selection.ids.length, target);
    assert.equal(selection.keep.size, target);
  }
  const level = ids('A1');
  const wide = rankOfflineCards({ state: stateOf(), now: NOW, target: 10_000 });
  assert.equal(wide.ids.length, level.length);
  assert.equal(new Set(wide.ids).size, level.length);
});

test('ranking leaves every scheduling field of every record byte-identical', () => {
  const memory: Record<string, EngineRecord> = {};
  for (const word of ALL_WORDS) {
    memory[word.id] = memoryDueIn((Number(word.id.slice(-4)) % 30) - 10);
  }
  const state = stateOf({ memory, session: lessonSession(getLevel('A1')!.lessons[0].id) });
  const before = JSON.stringify(state);

  for (let run = 0; run < 3; run += 1) rankOfflineCards({ state, now: NOW + run * DAY, target: 100 });
  // A policy run reads the same records through the snapshot it is given.
  const selection = rankOfflineCards({ state, now: NOW, target: 100 });
  createPredictivePolicy(() => selection).select(
    Object.keys(memory).map((id) => ({ id, level: 'a1', lastUsedAt: 1 })),
    10
  );

  assert.equal(JSON.stringify(state), before);
  const fields = ['dueAt', 'schedule', 'reps', 'lapses', 'introducedAt', 'lastReviewAt'] as const;
  const frozen = JSON.parse(before).memory as Record<string, EngineRecord>;
  for (const [id, record] of Object.entries(memory)) {
    const snapshot = frozen[id];
    for (const field of fields) {
      assert.deepEqual(record[field], snapshot[field], `${id}.${field} unchanged`);
    }
  }
});

test('5,746 records rank well inside a frame, and no clock is read inside the module', () => {
  assert.equal(ALL_WORDS.length, 5_746);
  const memory: Record<string, EngineRecord> = {};
  for (const word of ALL_WORDS) memory[word.id] = memoryDueIn((Number(word.id.slice(-4)) % 40) - 20);
  const state = stateOf({ memory });

  const samples: number[] = [];
  for (let run = 0; run < 5; run += 1) {
    const started = performance.now();
    const selection = rankOfflineCards({ state, now: NOW + run, target: 100 });
    samples.push(performance.now() - started);
    assert.equal(selection.ids.length, 100);
  }
  const sorted = [...samples].sort((a, b) => a - b);
  const median = sorted[Math.floor(sorted.length / 2)];
  console.log(`ranking 5,746 records: median ${median.toFixed(2)} ms over 5 runs (${samples.map((ms) => ms.toFixed(1)).join(', ')})`);
  assert.ok(median < 16, `median ${median.toFixed(2)} ms is inside the 16 ms frame budget`);

  // The module must not read a clock: freeze a throwing `Date.now` and rank.
  const realNow = Date.now;
  Date.now = () => {
    throw new Error('the ranking read the clock');
  };
  try {
    assert.equal(rankOfflineCards({ state, now: NOW }).ids.length, 100);
  } finally {
    Date.now = realNow;
  }
});

test('cardFor writes the shape the build delivers, for all 5,746 entries', () => {
  const plan = buildContentPlan(
    ALL_ENTRIES.map((entry) => deliveredCard(entry, grammarFor(entry.id))),
    { cardSize: 24 }
  );
  assert.ok(plan.files.length > 0);
  for (const entry of ALL_ENTRIES) {
    assert.deepEqual(cardFor(entry, grammarFor(entry.id)), deliveredCard(entry, grammarFor(entry.id)), entry.id);
  }
});

function summary(id: string, lastUsedAt: number): StoredSummary {
  return { id, level: 'a1', lastUsedAt };
}

test('the predictive policy drops what the ranking does not keep, before what it does', () => {
  const keep = new Set(['en-a1-0001', 'en-a1-0002']);
  const rank = new Map([
    ['en-a1-0001', 0],
    ['en-a1-0002', 1],
  ]);
  const policy = createPredictivePolicy(() => ({ keep, rank }));
  const entries = [summary('en-a1-0001', 10), summary('en-a1-0002', 20), summary('en-a1-0009', 30)];

  assert.deepEqual(policy.select(entries, 1), ['en-a1-0009']);
  assert.deepEqual(policy.select(entries, 2), ['en-a1-0009', 'en-a1-0002']);
  assert.equal(policy.select(entries, 0).length, 0);
});

test('the predictive policy falls back to the least recently used order', () => {
  const entries = [summary('en-a1-0004', 40), summary('en-a1-0001', 10), summary('en-a1-0002', 20)];
  const lru = leastRecentlyUsed.select(entries, 2);
  assert.deepEqual(lru, ['en-a1-0001', 'en-a1-0002']);

  assert.deepEqual(createPredictivePolicy(() => null).select(entries, 2), lru);
  assert.deepEqual(
    createPredictivePolicy(() => ({ keep: new Set<string>(), rank: new Map<string, number>() })).select(entries, 2),
    lru
  );
  const throwing = createPredictivePolicy(() => {
    throw new Error('ranking failed');
  });
  assert.deepEqual(throwing.select(entries, 2), lru);
  assert.equal(throwing.name, 'predictive');
});

test('the installed policy is what the store uses, and a null install puts LRU back', async () => {
  const idb = new FakeIndexedDB();
  const now = clock();
  const repo = createContentRepository({ indexedDB: idb as unknown as IDBFactory, now });
  const a1 = ids('A1').slice(0, CONTENT_CAPACITY);
  const keepIds = new Set(a1.slice(0, 50));
  const rank = new Map(a1.slice(0, 50).map((id, index) => [id, index]));
  setContentPolicy(createPredictivePolicy(() => ({ keep: keepIds, rank })));

  try {
    const cards = a1.map((id) => cardFor(findEntry(id)!, grammarFor(id)));
    const seeded = await repo.put(cards);
    assert.ok(seeded.ok);
    assert.equal(await repo.count(), CONTENT_CAPACITY);

    // The ranking keeps the 50 oldest writes. LRU would drop exactly those; the
    // predictive policy must drop the 50 it does not keep instead.
    const foreign = ids('A2')
      .slice(0, 20)
      .map((id) => cardFor(findEntry(id)!, grammarFor(id)));
    const written = await repo.put(foreign);
    assert.ok(written.ok);
    assert.equal(await repo.count(), CONTENT_CAPACITY);
    const evicted = new Set(written.evicted);
    assert.equal(evicted.size, 20);
    for (const id of a1.slice(0, 50)) assert.ok(!evicted.has(id), `${id} is kept by the ranking`);
    assert.deepEqual([...evicted].sort(), a1.slice(50, 70).sort());
  } finally {
    setContentPolicy(null);
    repo.close();
  }

  // With no installed policy the store is back to the oldest-first order.
  const plain = createContentRepository({ indexedDB: new FakeIndexedDB() as unknown as IDBFactory, now: clock() });
  const second = await plain.put(a1.map((id) => cardFor(findEntry(id)!, grammarFor(id))));
  assert.ok(second.ok);
  const foreign = await plain.put(ids('A2').slice(0, 5).map((id) => cardFor(findEntry(id)!, grammarFor(id))));
  assert.ok(foreign.ok);
  assert.deepEqual([...foreign.evicted].sort(), a1.slice(0, 5).sort());
  plain.close();
});
