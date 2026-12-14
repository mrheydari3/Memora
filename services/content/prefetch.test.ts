/**
 * Prefetch: what it fetches, what it spends, what it writes and what it does not.
 *
 * The bytes under test are the bytes the build generates — the same plan
 * `delivery.test.ts` uses — so the resources fetched here are the real ones, and
 * every test drives the real loader and the real bounded store. Where a test says
 * "nothing was written" it reads the store back through the repository.
 */

import test from 'node:test';
import assert from 'node:assert/strict';

import { ALL_ENTRIES, findEntry, grammarFor } from './vocabulary';
import { cardFor } from './card';
import { ALL_WORDS } from '../engines/curriculum';
import type { Prefs } from '../engines/types';
import type { EngineRecord } from '../memory/model/types';
import { MANIFEST_PATH, buildContentPlan, deliveredCard } from '../../scripts/ace-content.mjs';
import { createContentDelivery, type ContentManifest } from './delivery';
import {
  PREFETCH_BYTES,
  PREFETCH_MIN_FREE_BYTES,
  PREFETCH_RESOURCES,
  planResources,
  prefetchOfflineCards,
  resourceFor,
} from './prefetch';
import { offlinePriority, type SelectionState } from '../memory/policy/offline';
import {
  CONTENT_CAPACITY,
  createContentRepository,
  type ContentRepository,
} from './repository';
import { FakeIndexedDB } from './testSupport/fake-idb';

const PLAN = buildContentPlan(
  ALL_ENTRIES.map((entry) => deliveredCard(entry, grammarFor(entry.id))),
  { cardSize: 24 }
);
const BODIES = new Map(PLAN.files.map((file) => [file.path, file.body]));
const MANIFEST = PLAN.manifest as ContentManifest;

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

    introducedAt: new Date(NOW - 30 * DAY).toISOString(),
    lastReviewAt: new Date(NOW - 2 * DAY).toISOString(),
    dueAt: new Date(NOW + dueInDays * DAY).toISOString(),
    reps: 4,
    lapses: 0,
      stability: 20,
      stabilityFast: 12,
      difficulty: 5,
      state: 'review',
      scheduledDays: 20,
      learningStep: 0,
    model: SEED_IDENTITY,
  };
}

function stateOf(overrides: Partial<SelectionState> = {}): SelectionState {
  return { memory: {}, prefs: PREFS, lessons: {}, session: null, ...overrides };
}

type Scripted = Response | 'default';

function server(script: (path: string) => Scripted = () => 'default') {
  const calls: string[] = [];
  const fetchImpl = async (input: string) => {
    const path = input.replace(/^https?:\/\/[^/]+/, '');
    calls.push(path);
    const scripted = script(path);
    if (scripted !== 'default') return scripted;
    const body = BODIES.get(path);
    return body === undefined ? new Response('missing', { status: 404 }) : new Response(body, { status: 200 });
  };
  return { calls, fetchImpl };
}

function setup(options: { script?: (path: string) => Scripted; capacity?: number } = {}) {
  const idb = new FakeIndexedDB();
  const repo = createContentRepository({
    indexedDB: idb as unknown as IDBFactory,
    capacity: options.capacity,
  });
  const fake = server(options.script);
  const delivery = createContentDelivery({ fetch: fake.fetchImpl, timeoutMs: 50 });
  return { idb, repo, delivery, calls: fake.calls };
}

const ranked = (state: SelectionState = stateOf()) =>
  offlinePriority({ state, now: NOW, target: CONTENT_CAPACITY });

test('a first run fetches the resources under the ranked cards and writes them in one transaction', async () => {
  const { repo, delivery, calls } = setup();
  let puts = 0;
  const counting: ContentRepository = { ...repo, put: (cards) => (puts += 1, repo.put(cards)) };

  const state = stateOf();
  const selection = ranked(state);
  const result = await prefetchOfflineCards(state, {
    delivery,
    repository: counting,
    now: () => NOW,
  });

  assert.equal(result.status, 'ready');
  if (result.status !== 'ready') return;
  assert.equal(puts, 1, 'one put, so one transaction');
  assert.ok(result.resources > 0 && result.resources <= PREFETCH_RESOURCES);
  assert.ok(result.bytes <= PREFETCH_BYTES);
  assert.equal(calls.filter((path) => path === MANIFEST_PATH).length, 1);
  // Every fetched body is a resource the ranked cards live in.
  const levels = calls.filter((path) => path !== MANIFEST_PATH);
  for (const path of levels) {
    const ids = MANIFEST.levels.flatMap((level) => level.resources.map((resource) => resource.path));
    assert.ok(ids.includes(path), `${path} is a resource the manifest names`);
  }

  const stored = await repo.list();
  assert.ok(stored.length > 0 && stored.length <= CONTENT_CAPACITY);
  for (const entry of stored) {
    assert.ok(selection.keep.has(entry.id), `${entry.id} is a card the ranking wants`);
  }
  // The most wanted cards are on the device: the run covers the top of the list.
  assert.ok(stored.some((entry) => entry.id === selection.ids[0]));
});

test('a store that already holds the ranked cards costs one read and no request', async () => {
  const { repo, delivery, calls } = setup();
  const state = stateOf();
  const first = await prefetchOfflineCards(state, { delivery, repository: repo, now: () => NOW });
  assert.equal(first.status, 'ready');

  // One run fetches only `PREFETCH_RESOURCES` resources. The ranked cards are
  // the next lesson's words, and a lesson mixes starting letters since 5.0.11,
  // so its words sit in several resource ranges and one run cannot hold them
  // all. Fill the device in bounded runs; the last one must read nothing.
  for (let run = 0; run < 20; run += 1) {
    const next = await prefetchOfflineCards(state, { delivery, repository: repo, now: () => NOW });
    if (next.status === 'skipped') break;
    assert.equal(next.status, 'ready', 'a run either fills more of the list or stops');
  }

  calls.length = 0;
  const again = await prefetchOfflineCards(state, { delivery, repository: repo, now: () => NOW });
  assert.deepEqual(again, { status: 'skipped', reason: 'already-held' });
  assert.deepEqual(calls, [], 'no manifest read, no resource read');
});

test('a resource that fails stops the run before the write, so the store is untouched', async () => {
  // The second resource the run will actually request: the ranked cards decide
  // which resources those are, not the level's first one.
  const planned = planResources(MANIFEST, ranked().ids).resources;
  assert.ok(planned.length >= 2, 'the ranking names at least two resources');
  const target = planned[1].path;
  const { repo, delivery } = setup({
    script: (path) => (path === target ? new Response('missing', { status: 404 }) : 'default'),
  });

  const result = await prefetchOfflineCards(stateOf(), { delivery, repository: repo, now: () => NOW });
  assert.equal(result.status, 'failed');
  if (result.status !== 'failed') return;
  assert.equal(result.reason, 'http');
  assert.equal(await repo.count(), 0, 'nothing was written for a batch that did not complete');
});

test('no network at all is a value, and the store is unchanged', async () => {
  const { repo, delivery } = setup({
    script: (path) =>
      path === MANIFEST_PATH ? new Response('', { status: 503 }) : new Response('', { status: 503 }),
  });
  const before = cardFor(findEntry('en-a1-0001')!, grammarFor('en-a1-0001'));
  assert.ok((await repo.put([before])).ok);

  const result = await prefetchOfflineCards(stateOf(), { delivery, repository: repo, now: () => NOW });
  assert.equal(result.status, 'failed');
  if (result.status !== 'failed') return;
  assert.equal(result.reason, 'http');
  assert.equal(await repo.count(), 1, 'the card the device already had is still there');
});

test('free browser quota below the floor means no resource request', async () => {
  const { repo, delivery, calls } = setup();
  const result = await prefetchOfflineCards(stateOf(), {
    delivery,
    repository: repo,
    now: () => NOW,
    freeBytes: async () => PREFETCH_MIN_FREE_BYTES - 1,
  });
  assert.deepEqual(result, { status: 'skipped', reason: 'quota' });
  assert.deepEqual(
    calls.filter((path) => path !== MANIFEST_PATH),
    [],
    'the manifest is cheap; the resources are not fetched'
  );
  assert.equal(await repo.count(), 0);
});

test('quota that cannot be read at all does not stop a run', async () => {
  const { repo, delivery } = setup();
  const result = await prefetchOfflineCards(stateOf(), {
    delivery,
    repository: repo,
    now: () => NOW,
    freeBytes: async () => {
      throw new Error('no estimate');
    },
  });
  assert.equal(result.status, 'ready');
});

test('a throwing ranking is a value, and nothing is fetched', async () => {
  const { repo, delivery, calls } = setup();
  const result = await prefetchOfflineCards(stateOf(), {
    delivery,
    repository: repo,
    now: () => NOW,
    rank: () => {
      throw new Error('ranking failed');
    },
  });
  assert.deepEqual(result, { status: 'failed', reason: 'rank' });
  assert.deepEqual(calls, []);
});

test('a run cancelled between resources writes nothing and asks for nothing more', async () => {
  const { repo, delivery, calls } = setup();
  let allowed = 1;
  const result = await prefetchOfflineCards(stateOf(), {
    delivery,
    repository: repo,
    now: () => NOW,
    shouldContinue: () => allowed-- > 0,
  });
  assert.deepEqual(result, { status: 'skipped', reason: 'cancelled' });
  assert.equal(calls.filter((path) => path !== MANIFEST_PATH).length, 1);
  assert.equal(await repo.count(), 0);
});

test('a store that refuses the write reports a value and keeps what it had', async () => {
  const { idb, repo, delivery } = setup();
  const card = cardFor(findEntry('en-a1-0001')!, grammarFor('en-a1-0001'));
  assert.ok((await repo.put([card])).ok);
  idb.putError = () => new DOMException('The quota was exceeded.', 'QuotaExceededError');

  const result = await prefetchOfflineCards(stateOf(), { delivery, repository: repo, now: () => NOW });
  assert.deepEqual(result, { status: 'failed', reason: 'store' });
  idb.putError = null;
  assert.equal(await repo.count(), 1);
});

test('the resource plan is rank-ordered and stays inside both budgets', () => {
  const ids = ranked().ids;
  const plan = planResources(MANIFEST, ids);
  // The budget is a ceiling, not a quota: this manifest's ranked ids span fewer
  // resources than the cap allows (WP-11 raised the cap to cover a gap in the
  // order), so the plan is at most the cap and never over it.
  assert.ok(plan.resources.length <= PREFETCH_RESOURCES);
  assert.ok(plan.resources.length >= 1);
  assert.ok(plan.bytes <= PREFETCH_BYTES);
  const levels = MANIFEST.levels.flatMap((level) => level.resources.map((resource) => resource.path));
  for (const resource of plan.resources) assert.ok(levels.includes(resource.path));

  // The first resource of the plan holds the most wanted card.
  const first = resourceFor(MANIFEST, ids[0]);
  assert.ok(first);
  assert.equal(plan.resources[0].path, first.path);
});

test('a byte budget the next resource would break skips it and keeps going', () => {
  const ids = ranked().ids;
  const small = MANIFEST.levels[0].resources[0];
  const plan = planResources(MANIFEST, ids, { resources: 10, bytes: small.bytes + 1 });
  assert.equal(plan.resources.length, 1);
  assert.ok(plan.bytes <= small.bytes + 1);

  const none = planResources(MANIFEST, ids, { bytes: 10 });
  assert.equal(none.resources.length, 0);
  assert.equal(none.bytes, 0);
});

test('an id the manifest does not name is skipped, not fetched', () => {
  assert.equal(resourceFor(MANIFEST, 'en-a1-9999'), null);
  assert.equal(resourceFor(MANIFEST, 'not-an-id'), null);
  const plan = planResources(MANIFEST, ['en-a1-9999']);
  assert.equal(plan.resources.length, 0);
});

test('prefetch leaves every scheduling field of every record byte-identical', async () => {
  const memory: Record<string, EngineRecord> = {};
  for (const word of ALL_WORDS) {
    memory[word.id] = seededRecord(word.id, 1);
  }
  const state = stateOf({ memory });
  const before = JSON.stringify(state);
  const expected = offlinePriority({ state, now: NOW, target: CONTENT_CAPACITY });

  const { repo, delivery } = setup();
  const result = await prefetchOfflineCards(state, { delivery, repository: repo, now: () => NOW });
  assert.equal(result.status, 'ready');

  assert.equal(JSON.stringify(state), before, 'the learning state is untouched');
  const frozen = JSON.parse(before).memory as Record<string, EngineRecord>;
  const fields = ['dueAt', 'state', 'reps', 'lapses'] as const;
  for (const id of expected.ids.slice(0, 20)) {
    for (const field of fields) assert.deepEqual(memory[id][field], frozen[id][field]);
  }
});
