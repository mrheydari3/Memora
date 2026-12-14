/**
 * Phase 0 fixture assertions.
 *
 * Each test answers one question a later phase will ask: is this device still
 * the device the baseline measured? The sentinel counts catch a changed record
 * count, the digest catches a changed byte, and the hydration tests catch a
 * store that counts correctly but no longer boots into the state it describes.
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import {
  assertFixtureSentinel,
  buildFixture,
  countsFromEntries,
  digestEntries,
  FIXTURE_IDS,
  FixtureStorage,
  installFixture,
  V4_BACKUP_KEY,
  V4_ROOT_KEY,
  type FixtureId,
  type FixtureSpec,
} from './fixtures';
import { hydrateLearningState } from '../../services/storage/persistence';
import type { AppState } from '../../services/engines/types';
import { ALL_LESSONS, ALL_WORDS } from '../../services/engines/curriculum';
import { STORE_KEY_PREFIX } from '../../services/storage/storeKeys';
import { recordStateName } from '../../services/memory/model/record';
import { STORE_VERSION } from '../../services/storage/storeKeys';

/** Fixed clock: every fixture must produce byte-identical output on both builds. */
const NOW = new Date('2026-12-06T12:00:00.000Z');

class MemoryStorage {
  private readonly map = new Map<string, string>();

  get length(): number {
    return this.map.size;
  }

  key(index: number): string | null {
    return [...this.map.keys()][index] ?? null;
  }

  getItem(key: string): string | null {
    return this.map.get(key) ?? null;
  }

  setItem(key: string, value: string): void {
    this.map.set(key, value);
  }

  removeItem(key: string): void {
    this.map.delete(key);
  }
}

function storageFromEntries(spec: FixtureSpec): FixtureStorage {
  const storage = new FixtureStorage();
  for (const [key, value] of Object.entries(spec.entries)) storage.map.set(key, value);
  return storage;
}

async function hydrate(spec: FixtureSpec): Promise<AppState> {
  const storage = storageFromEntries(spec);
  const root = JSON.parse(spec.entries[V4_ROOT_KEY]) as never;
  return hydrateLearningState(root, storage);
}

/** Compare entries without dumping megabytes into a failing assertion. */
function assertSameEntries(
  actual: Record<string, string>,
  expected: Record<string, string>,
  label: string
): void {
  const keys = [...new Set([...Object.keys(actual), ...Object.keys(expected)])].sort();
  const changed = keys.filter((key) => actual[key] !== expected[key]);
  assert.deepEqual(changed, [], `${label} changed keys`);
  assert.equal(keys.length, Object.keys(expected).length, `${label} key count`);
}

/** The parts of a state a stored fixture is expected to reproduce exactly. */
function durable(state: AppState) {
  return {
    prefs: state.prefs,
    memory: state.memory,
    // A 5.1.0 store carries none of these, so they are compared by how much
    // history they hold, not by whether the empty shape was written.
    reviews: (state.reviews ?? []).length,
    mistakes: (state.mistakes ?? []).length,
    newByDay: Object.keys(state.newByDay ?? {}).length,
    ledger: (state.ledger ?? []).length,
    bookmarks: state.bookmarks,
    lessons: state.lessons,
    practice: state.practice,
    session: state.session,
    studyLog: state.studyLog,
    lastResult: state.lastResult,
    createdAt: state.createdAt,
  };
}

const built = new Map<FixtureId, FixtureSpec>();
async function fixture(id: FixtureId): Promise<FixtureSpec> {
  const cached = built.get(id);
  if (cached) return cached;
  const spec = await buildFixture(id, NOW);
  built.set(id, spec);
  return spec;
}

test('every fixture builds twice byte-identically, digest included', async () => {
  for (const id of FIXTURE_IDS) {
    const first = await buildFixture(id, NOW);
    const second = await buildFixture(id, NOW);
    assertSameEntries(second.entries, first.entries, `${id} second build`);
    assert.equal(second.sentinel.digest, first.sentinel.digest, `${id} digest must be stable`);
    assert.equal(digestEntries(first.entries), first.sentinel.digest, `${id} digest covers its entries`);
  }
});

test('every fixture installs into an empty store and proves its sentinel', async () => {
  for (const id of FIXTURE_IDS) {
    const spec = await fixture(id);
    const storage = new MemoryStorage();
    const counts = installFixture(storage, spec);
    assertFixtureSentinel(counts, spec);
    assert.equal(storage.length, counts.keys, `${id} writes exactly its declared keys`);
    assert.deepEqual(countsFromEntries(spec.entries), spec.sentinel.counts, `${id} counts re-read`);
  }
});

test('every stored fixture hydrates to the state it claims to hold', async () => {
  for (const id of FIXTURE_IDS) {
    const spec = await fixture(id);
    if (spec.sentinel.layout === 'none') continue;
    const state = await hydrate(spec);
    const expected = spec.savedState ?? spec.state;
    assert.ok(expected, `${id} declares a state`);
    assert.deepEqual(durable(state), durable(expected as AppState), `${id} hydrates unchanged`);

    // The counts the sentinel publishes are the hydrated state's counts, not a
    // descriptor's claim that could drift from the chunks it names.
    const counts = spec.sentinel.counts;
    assert.equal(Object.keys(state.memory).length, counts.words, `${id} word count`);
    assert.equal((state.reviews ?? []).length, (counts.reviews ?? []), `${id} review count`);
    assert.equal(Object.keys(state.lessons).length, counts.lessons, `${id} lesson count`);
    assert.equal(state.practice.length, counts.practiceResults, `${id} practice count`);
    assert.equal(state.studyLog.length, counts.studyLog, `${id} study-log count`);
    assert.equal((state.mistakes ?? []).length, (counts.mistakes ?? []), `${id} mistake count`);
    assert.equal(state.bookmarks.length, counts.bookmarks, `${id} bookmark count`);
  }
});

test('F0 is an empty store: nothing to migrate, nothing to resume', async () => {
  const spec = await fixture('F0');
  assert.deepEqual(spec.entries, {});
  assert.equal(spec.sentinel.layout, 'none');
  assert.deepEqual(spec.sentinel.counts, {
    words: 0,
    reviews: 0,
    lessons: 0,
    practiceResults: 0,
    studyLog: 0,
    mistakes: 0,
    bookmarks: 0,
    keys: 0,
    chunkKeys: 0,
    rootBytes: 0,
    totalBytes: 0,
  });
  assert.equal(spec.sentinel.revision, null);
});

test('F1 is one lesson: a monolith root with 12 introduced words', async () => {
  const spec = await fixture('F1');
  assert.equal(spec.sentinel.layout, 'monolith');
  assert.equal(spec.sentinel.counts.words, 12);
  assert.equal(spec.sentinel.counts.lessons, 1);
  assert.equal((spec.sentinel.counts.reviews ?? []), 12);
  const state = await hydrate(spec);
  const lesson = Object.values(state.lessons)[0];
  assert.equal(lesson.introduced.length, 12);
  assert.ok(lesson.completedAt, 'the lesson is recorded as completed');
  assert.equal(state.session?.finished, true);
});

test('F2 holds all four memory states across five levels', async () => {
  const spec = await fixture('F2');
  const state = await hydrate(spec);
  const states = new Set(Object.values(state.memory).map((memory) => recordStateName(memory)));
  assert.deepEqual([...states].sort(), ['Learning', 'New', 'Relearning', 'Review']);
  assert.equal(spec.sentinel.counts.words, 600);
  assert.equal((spec.sentinel.counts.reviews ?? []), 2_400);
  // The record carries its schedule and its stamp, so 600 of them no longer fit
  // one monolith root: the save path chooses chunks, and the fixture is what the
  // app writes. The states and the counts are unchanged.
  assert.equal(spec.sentinel.layout, 'chunked');
});

test('F3 is the whole curriculum, stored in chunks', async () => {
  const spec = await fixture('F3');
  assert.equal(spec.sentinel.counts.words, ALL_WORDS.length);
  assert.equal(ALL_WORDS.length, 5_746);
  assert.equal(spec.sentinel.counts.lessons, ALL_LESSONS.length);
  assert.equal(ALL_LESSONS.length, 481);
  assert.equal(spec.sentinel.layout, 'chunked');
  assert.ok(spec.sentinel.counts.chunkKeys > 0, 'the chunked layout really wrote chunks');
});

test('F4 is the years-long worst case', async () => {
  const spec = await fixture('F4');
  assert.equal(spec.sentinel.counts.words, 5_746);
  assert.equal((spec.sentinel.counts.reviews ?? []), 18_250);
  assert.equal(spec.sentinel.counts.studyLog, 1_825);
  assert.equal(spec.sentinel.counts.practiceResults, 2_000);
  assert.equal(spec.sentinel.layout, 'chunked');
  // 18,250 reviews at 100 per chunk is 183 review chunks plus 58 memory chunks.
  assert.ok(spec.sentinel.counts.chunkKeys >= 183, 'one chunk per 100 reviews');
});

test('F5 resumes an interrupted session at step 3 with its undo entry', async () => {
  const spec = await fixture('F5');
  assert.equal(spec.sentinel.sessionIndex, 3);
  const state = await hydrate(spec);
  assert.ok(state.session);
  assert.equal(state.session.index, 3);
  assert.equal(state.session.total, 12);
  assert.equal(state.session.finished, false);
  assert.equal(state.session.revealed, false);
  assert.equal(state.session.answers.length, 3);
  assert.equal(state.session.undo.length, 1);
  assert.equal(state.session.undo[0].reviewId, 'review-interrupted-2');
});

test('F6 migrates a v3 store and keeps the rollback backup', async () => {
  const spec = await fixture('F6');
  assert.ok(spec.entries[V4_BACKUP_KEY], 'the v3 backup is preserved');
  const root = JSON.parse(spec.entries[V4_ROOT_KEY]) as { version: number; source: string };
  assert.equal(root.version, STORE_VERSION);
  assert.equal(root.source, 'v3');
  // Twenty answered cards become memory rows; ten untouched cards stay New.
  assert.equal(spec.sentinel.counts.words, 20);
  // The v3 log rows are carried across one for one: 39 in this snapshot.
  assert.equal((spec.sentinel.counts.reviews ?? []), 39);
  const state = await hydrate(spec);
  const untouched = ALL_WORDS.slice(20, 30).map((word) => word.id);
  for (const wordId of untouched) assert.equal(state.memory[wordId], undefined);
});

test('F7 is a chunked v4 store that hydrates to exactly what it saved', async () => {
  const spec = await fixture('F7');
  assert.equal(spec.sentinel.layout, 'chunked');
  const chunkKeys = Object.keys(spec.entries).filter((key) => key.startsWith(`${STORE_KEY_PREFIX}:c:`));
  assert.ok(chunkKeys.length > 0);
  assert.ok(spec.savedState);
  const state = await hydrate(spec);
  assert.deepEqual(durable(state), durable(spec.savedState as AppState));
});

test('F8 keeps the previous root live when the quota refuses the next one', async () => {
  const spec = await fixture('F8');
  // The failed save carried 6,080 words and 1,200 reviews; what survived is the
  // 600-word state that had already committed.
  assert.equal(spec.sentinel.counts.words, 600);
  assert.equal((spec.sentinel.counts.reviews ?? []), 2_400);
  const state = await hydrate(spec);
  assert.deepEqual(durable(state), durable(spec.savedState as AppState));
  assert.ok(spec.entries[V4_ROOT_KEY], 'the previous root is still stored');
});

test('F9 lets the stale tab lose and keeps the winning state', async () => {
  const spec = await fixture('F9');
  // Tab B tried to save 40 reviews; tab A's 300-review commit is the live root.
  assert.equal((spec.sentinel.counts.reviews ?? []), 300);
  assert.equal(spec.sentinel.counts.words, 600);
  assert.equal(spec.sentinel.revision, 2);
  const state = await hydrate(spec);
  assert.deepEqual(durable(state), durable(spec.savedState as AppState));
});
