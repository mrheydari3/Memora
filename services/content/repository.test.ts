/**
 * The bounded card repository: the 100-card invariant, the eviction seam, the
 * version change, and the fallback chain.
 *
 * Node has no IndexedDB, so these tests run against `testSupport/fake-idb.ts`, a
 * double that serialises transactions and rolls back on abort the way a browser
 * does. It is not trusted blindly: one test below proves the double *can* land
 * more than 100 cards when a writer splits count and insert across two
 * transactions, so a green concurrency test here is a real result.
 */

import test from 'node:test';
import assert from 'node:assert/strict';

import { ALL_ENTRIES, findEntry, grammarFor, resolveCards, resolveCardsWithDelivery } from './vocabulary';
import { buildContentPlan, deliveredCard } from '../../scripts/ace-content.mjs';
import { createContentDelivery, type DeliveredCard } from './delivery';
import {
  CARD_SCHEMA,
  CONTENT_CAPACITY,
  CONTENT_DB_NAME,
  CONTENT_DB_VERSION,
  CONTENT_STORE,
  createContentRepository,
  leastRecentlyUsed,
  type EvictionPolicy,
} from './repository';
import { FakeIndexedDB, type FakeConnection } from './testSupport/fake-idb';

const PLAN = buildContentPlan(
  ALL_ENTRIES.map((entry) => deliveredCard(entry, grammarFor(entry.id))),
  { cardSize: 24 }
);
const BODIES = new Map(PLAN.files.map((file) => [file.path, file.body]));

/** The real cards, as Phase 2 delivers them: entry, both examples, both spans. */
const CARDS: DeliveredCard[] = ALL_ENTRIES.slice(0, 200).map((entry) => deliveredCard(entry, grammarFor(entry.id)));

function cardAt(index: number): DeliveredCard {
  const card = CARDS[index];
  assert.ok(card, `card ${index} exists`);
  return card;
}

/** A clock that moves forward on every read, so eviction order is observable. */
function clock(start = 1_000) {
  let value = start;
  return { now: () => (value += 10), read: () => value };
}

function setup(options: { capacity?: number; policy?: EvictionPolicy } = {}) {
  const idb = new FakeIndexedDB();
  const time = clock();
  const repo = createContentRepository({
    indexedDB: idb as unknown as IDBFactory,
    now: time.now,
    capacity: options.capacity,
    policy: options.policy,
  });
  return { idb, repo, time };
}

/** Open the fake directly, to act as another tab or as an older release. */
function rawOpen(idb: FakeIndexedDB, version = CONTENT_DB_VERSION): Promise<FakeConnection> {
  const request = idb.open(CONTENT_DB_NAME, version);
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result as FakeConnection);
    request.onerror = () => reject(request.error);
  });
}

function rawCount(db: FakeConnection): Promise<number> {
  return new Promise((resolve) => {
    const tx = db.transaction(CONTENT_STORE, 'readonly');
    const request = tx.objectStore(CONTENT_STORE).count();
    request.onsuccess = () => resolve(request.result ?? 0);
  });
}

function rawPut(db: FakeConnection, card: DeliveredCard | Record<string, unknown>): Promise<void> {
  return new Promise((resolve) => {
    const tx = db.transaction(CONTENT_STORE, 'readwrite');
    tx.objectStore(CONTENT_STORE).put({ schema: CARD_SCHEMA, lastUsedAt: 1, ...card });
    tx.oncomplete = () => resolve();
  });
}

test('a stored card is the resource card, copied and not recomputed', async () => {
  const { repo } = setup();
  const write = await repo.put([cardAt(0)]);
  assert.deepEqual(write, { ok: true, stored: [cardAt(0).id], evicted: [] });
  assert.deepEqual(await repo.get(cardAt(0).id), cardAt(0));
  assert.equal(cardAt(0).examples.length, 2, 'both examples travel');
  assert.equal(cardAt(0).spans.length, 2, 'both spans travel');
});

test('getMany answers only what is stored, and has and count agree', async () => {
  const { repo } = setup();
  await repo.put([cardAt(0), cardAt(1)]);
  const found = await repo.getMany([cardAt(0).id, cardAt(1).id, cardAt(2).id]);
  assert.deepEqual([...found.keys()], [cardAt(0).id, cardAt(1).id]);
  assert.equal(await repo.has(cardAt(0).id), true);
  assert.equal(await repo.has(cardAt(2).id), false);
  assert.equal(await repo.count(), 2);
  assert.equal(await repo.get(cardAt(2).id), null);
});

test('the store never holds more than 100 cards', async () => {
  const { repo } = setup();
  assert.equal(CONTENT_CAPACITY, 100);
  for (let index = 0; index < 100; index += 1) {
    const write = await repo.put([cardAt(index)]);
    assert.equal(write.ok, true);
    assert.equal(await repo.count(), index + 1);
  }
  const overflow = await repo.put([cardAt(150)]);
  assert.deepEqual(overflow, { ok: true, stored: [cardAt(150).id], evicted: [cardAt(0).id] });
  assert.equal(await repo.count(), 100);
  assert.equal(await repo.get(cardAt(0).id), null, 'the least recently used card left');
  assert.ok(await repo.get(cardAt(150).id));
});

test('concurrent writes can never pass the check together', async () => {
  const { repo } = setup();
  for (let index = 0; index < 60; index += 1) await repo.put([cardAt(index)]);

  const writes = Array.from({ length: 40 }, (_, index) =>
    repo.put([cardAt(60 + index * 2), cardAt(61 + index * 2)]).then(async (result) => {
      assert.equal(await repo.count() <= CONTENT_CAPACITY, true, `count after write ${index}`);
      return result;
    })
  );
  const results = await Promise.all(writes);
  assert.equal(results.every((result) => result.ok), true, 'every write reports a value');
  assert.equal(await repo.count(), CONTENT_CAPACITY);
});

test('a writer that splits count and insert lands 101 — so the test above is not vacuous', async () => {
  const { repo, idb } = setup();
  for (let index = 0; index < 99; index += 1) await repo.put([cardAt(index)]);
  const db = await rawOpen(idb);

  // Every writer reads 99, then every writer inserts: the check passed for all.
  const counts = await Promise.all(Array.from({ length: 8 }, () => rawCount(db)));
  assert.deepEqual(counts, Array(8).fill(99));
  await Promise.all(Array.from({ length: 8 }, (_, index) => rawPut(db, cardAt(120 + index))));

  assert.equal(await rawCount(db), 107, 'the double let 107 cards in, so it can fail');
  db.close();
});

test('least recently used goes first, and touch saves a card', async () => {
  const { repo } = setup();
  await repo.put([cardAt(0)]);
  await repo.put([cardAt(1)]);
  await repo.put([cardAt(2)]);
  await repo.touch([cardAt(0).id]);
  const stored = await repo.list();
  assert.deepEqual(
    stored.map((entry) => entry.id),
    [cardAt(1).id, cardAt(2).id, cardAt(0).id],
    'the touched card moved to the newest end'
  );
  assert.ok(stored[2].lastUsedAt > stored[0].lastUsedAt);
  assert.equal(stored[0].level, cardAt(1).level, 'the summary names the level');
  assert.equal(leastRecentlyUsed.name, 'lru-level');
});

test('the level then the id break a tie, so a preload has a known order', async () => {
  const { repo } = setup({ capacity: 4 });
  await repo.put([cardAt(0), cardAt(1), cardAt(2), cardAt(3)]);
  const write = await repo.put([cardAt(10)]);
  assert.equal(write.ok, true);
  if (!write.ok) return;
  assert.deepEqual(write.evicted, [cardAt(0).id], 'the first id of the batch left first');
});

test('the eviction policy is a seam: another policy evicts another card', async () => {
  const newestFirst: EvictionPolicy = {
    name: 'test-newest-first',
    select: (entries, count) =>
      [...entries]
        .sort((a, b) => b.lastUsedAt - a.lastUsedAt || b.id.localeCompare(a.id))
        .slice(0, count)
        .map((entry) => entry.id),
  };
  const { repo } = setup({ capacity: 3, policy: newestFirst });
  await repo.put([cardAt(0)]);
  await repo.put([cardAt(1)]);
  await repo.put([cardAt(2)]);
  const write = await repo.put([cardAt(3)]);
  assert.equal(write.ok, true);
  if (!write.ok) return;
  // Least-recently-used would have taken card 0; this policy takes card 2, and
  // the card this call wrote is never the one that leaves.
  assert.deepEqual(write.evicted, [cardAt(2).id]);
  assert.deepEqual(
    (await repo.list()).map((entry) => entry.id),
    [cardAt(0).id, cardAt(1).id, cardAt(3).id]
  );
});

test('a policy that returns too few ids cannot break the cap', async () => {
  const lazy: EvictionPolicy = { name: 'test-lazy', select: () => [] };
  const { repo } = setup({ capacity: 5, policy: lazy });
  for (let index = 0; index < 12; index += 1) await repo.put([cardAt(index)]);
  assert.equal(await repo.count(), 5, 'the store finished the eviction itself');
});

test('touch ignores a card that is not stored and does not change the count', async () => {
  const { repo } = setup();
  await repo.put([cardAt(0)]);
  await repo.touch([cardAt(0).id, 'en-a1-0999']);
  assert.equal(await repo.count(), 1);
  assert.ok(await repo.has(cardAt(0).id));
});

test('clear empties the store and a later write still works', async () => {
  const { repo } = setup();
  await repo.put([cardAt(0), cardAt(1)]);
  await repo.clear();
  assert.equal(await repo.count(), 0);
  assert.deepEqual(await repo.list(), []);
  assert.equal((await repo.put([cardAt(2)])).ok, true);
  assert.equal(await repo.count(), 1);
});

test('a version change drops old cards and re-fetches them', async () => {
  const idb = new FakeIndexedDB();
  // An older release left records behind under the old shape.
  idb.seed(CONTENT_DB_NAME, 1, {
    cards: {
      keyPath: 'id',
      records: {
        [cardAt(0).id]: { ...cardAt(0), schema: 0, lastUsedAt: 1 },
        [cardAt(1).id]: { ...cardAt(1), schema: 0, lastUsedAt: 2 },
      },
    },
  });
  const repo = createContentRepository({ indexedDB: idb as unknown as IDBFactory });
  assert.equal(await repo.count(), 0, 'the upgrade recreated the store');
  assert.equal(await repo.get(cardAt(0).id), null);
  assert.equal((await repo.put([cardAt(2)])).ok, true);
  assert.equal(await repo.count(), 1);
});

test('a record of an older schema is never served and is dropped by the next write', async () => {
  const { repo, idb } = setup();
  await repo.put([cardAt(0)]);
  const db = await rawOpen(idb);
  await rawPut(db, { ...cardAt(9), schema: 0 });
  db.close();
  assert.equal(await repo.get(cardAt(9).id), null, 'a stale shape reads as absent');
  await repo.put([cardAt(1)]);
  assert.equal(await repo.has(cardAt(9).id), false, 'the write removed it');
  assert.equal(await repo.count(), 2);
});

test('a failed write keeps the store and reports the failure', async () => {
  const { repo, idb } = setup();
  for (let index = 0; index < 5; index += 1) await repo.put([cardAt(index)]);
  idb.putError = () => new DOMException('The quota was exceeded.', 'QuotaExceededError');
  const failed = await repo.put([cardAt(6)]);
  assert.deepEqual(failed, { ok: false, reason: 'quota' });
  assert.equal(await repo.count(), 5, 'nothing was emptied');
  assert.ok(await repo.get(cardAt(4).id), 'the existing cards are still there');

  idb.putError = null;
  assert.equal((await repo.put([cardAt(6)])).ok, true);
  assert.equal(await repo.count(), 6);
});

test('a transaction that aborts changes nothing', async () => {
  let explode = true;
  const policy: EvictionPolicy = {
    name: 'test-throwing',
    select: (entries, count) => {
      if (explode) throw new Error('policy failed');
      return leastRecentlyUsed.select(entries, count);
    },
  };
  const { repo } = setup({ capacity: 3, policy });
  for (let index = 0; index < 3; index += 1) await repo.put([cardAt(index)]);
  const failed = await repo.put([cardAt(5)]);
  assert.deepEqual(failed, { ok: false, reason: 'aborted' });
  assert.equal(await repo.count(), 3);
  assert.equal(await repo.has(cardAt(5).id), false);
  explode = false;
  assert.equal((await repo.put([cardAt(5)])).ok, true);
  assert.equal(await repo.count(), 3, 'the cap still holds after the failure');
});

test('a blocked upgrade reports a value, then succeeds once the old tab closes', async () => {
  const { repo, idb } = setup();
  // An older release still holds the version 1 database open.
  const old = await rawOpen(idb, 1);
  const blocked = await repo.put([cardAt(0)]);
  assert.deepEqual(blocked, { ok: false, reason: 'blocked' });
  assert.equal(await repo.count(), 0);

  old.close();
  await new Promise((resolve) => setTimeout(resolve, 40));
  assert.equal((await repo.put([cardAt(0)])).ok, true);
  assert.equal(await repo.count(), 1);
});

test('a closed connection is reopened, not thrown into the screen', async () => {
  const { repo, idb } = setup();
  await repo.put([cardAt(0)]);
  for (const connection of idb.connections) connection.close();
  assert.deepEqual(await repo.getMany([cardAt(0).id]), new Map(), 'the read fails to a value');
  assert.equal((await repo.put([cardAt(1)])).ok, true, 'the next write reopens');
  assert.equal(await repo.count(), 2);
});

test('a card that is not a resource card is refused', async () => {
  const { repo } = setup();
  assert.deepEqual(await repo.put([{ ...cardAt(0), examples: [] }]), { ok: false, reason: 'invalid' });
  assert.equal(await repo.count(), 0);
});

test('no IndexedDB is a value, not an exception', async () => {
  const repo = createContentRepository({ indexedDB: null });
  assert.equal(repo.available, false);
  assert.deepEqual(await repo.put([cardAt(0)]), { ok: false, reason: 'unavailable' });
  assert.equal(await repo.get(cardAt(0).id), null);
  assert.equal(await repo.count(), 0);
  assert.deepEqual(await repo.list(), []);
  await repo.touch([cardAt(0).id]);
  await repo.clear();
});

/** Serve the real plan with a scripted failure, as the delivery tests do. */
function deliveryWith(script: (path: string) => Response | 'default') {
  const calls: string[] = [];
  const delivery = createContentDelivery({
    timeoutMs: 50,
    fetch: async (input: string) => {
      const path = input.replace(/^https?:\/\/[^/]+/, '');
      calls.push(path);
      const scripted = script(path);
      if (scripted !== 'default') return scripted;
      const body = BODIES.get(path);
      return body === undefined ? new Response('missing', { status: 404 }) : new Response(body, { status: 200 });
    },
  });
  return { calls, delivery };
}

const memory = { [cardAt(0).id]: { due: '2026-12-10T00:00:00.000Z' } as never };

test('the seam serves a stored card without a request', async () => {
  const { repo } = setup();
  await repo.put([cardAt(0)]);
  const { delivery, calls } = deliveryWith(() => new Response('', { status: 500 }));
  const rows = await resolveCardsWithDelivery([cardAt(0).id], memory, delivery, repo);
  assert.equal(rows[0].source, 'stored');
  assert.deepEqual(rows[0].entry, findEntry(cardAt(0).id));
  assert.deepEqual(rows[0].record, memory[cardAt(0).id]);
  assert.deepEqual(calls, [], 'no manifest, no resource');
});

test('the seam delivers a missing card and stores it on the way out', async () => {
  const { repo } = setup();
  const { delivery } = deliveryWith((path) => (BODIES.has(path) ? 'default' : new Response('', { status: 404 })));
  const ids = [cardAt(0).id, cardAt(1).id];
  const rows = await resolveCardsWithDelivery(ids, memory, delivery, repo);
  assert.deepEqual(
    rows.map((row) => row.source),
    ['delivered', 'delivered']
  );
  assert.equal(await repo.has(cardAt(0).id), true, 'the delivered card was stored');

  const again = await resolveCardsWithDelivery(ids, memory, delivery, repo);
  assert.deepEqual(
    again.map((row) => row.source),
    ['stored', 'stored'],
    'the second read comes from the device'
  );
});

test('every fetch and the store failing gives exactly the bundled result', async () => {
  const { repo } = setup();
  const { delivery } = deliveryWith(() => new Response('', { status: 503 }));
  const ids = [cardAt(0).id, 'en-b1-0009', 'en-z9-0001'];
  const offline = await resolveCardsWithDelivery(ids, memory, delivery, repo);
  const bundled = resolveCards(ids, memory);
  assert.deepEqual(
    offline.map((row) => row.entry),
    bundled.map((row) => row.entry),
    'entry for entry'
  );
  assert.deepEqual(
    offline.map((row) => row.source),
    ['bundle', 'bundle', 'none']
  );
  assert.deepEqual(
    offline.map((row) => row.status),
    ['ready', 'ready', 'unresolved-entry']
  );
});

test('a store that cannot open leaves the chain to the loader and the bundle', async () => {
  const broken = createContentRepository({
    indexedDB: {
      open() {
        throw new Error('IndexedDB is broken');
      },
    } as unknown as IDBFactory,
  });
  const { delivery } = deliveryWith((path) => (BODIES.has(path) ? 'default' : new Response('', { status: 404 })));
  const ids = [cardAt(0).id, 'en-z9-0001'];
  const rows = await resolveCardsWithDelivery(ids, memory, delivery, broken);
  assert.deepEqual(
    rows.map((row) => row.source),
    ['delivered', 'none']
  );
  assert.deepEqual(rows[0].entry, findEntry(cardAt(0).id));
});

test('the object store is versioned, keyed by id and indexed on last use', async () => {
  const { repo, idb } = setup();
  await repo.put([cardAt(0)]);
  const db = idb.database(CONTENT_DB_NAME);
  assert.equal(db.version, CONTENT_DB_VERSION);
  const store = db.stores.get(CONTENT_STORE);
  assert.ok(store, 'the store exists');
  assert.equal(store?.keyPath, 'id');
  assert.equal(store?.indexes.get('lastUsedAt'), 'lastUsedAt', 'the index is on the store');
  assert.equal(store?.records.size, 1);
});

test('evict takes cards in the policy order and reports the bytes', async () => {
  const { repo } = setup({ capacity: 5 });
  await repo.put([cardAt(0), cardAt(1), cardAt(2)]);
  const before = await repo.stats();
  assert.equal(before.cards, 3);
  assert.ok(before.bytes > 0, 'the store measures its own bytes');

  const result = await repo.evict({ count: 2 });
  assert.equal(result.ok, true);
  if (!result.ok) return;
  assert.deepEqual(result.evicted, [cardAt(0).id, cardAt(1).id], 'least recently used first');
  assert.ok(result.bytes > 0);
  assert.ok(result.bytes <= before.bytes);
  assert.equal(await repo.count(), 1);
  assert.equal(await repo.get(cardAt(2).id) !== null, true, 'the newest card stays');
});

test('evict never takes a protected card, even when the policy puts it first', async () => {
  const { repo } = setup({ capacity: 5 });
  await repo.put([cardAt(0), cardAt(1), cardAt(2)]);
  const result = await repo.evict({ count: 3, protect: [cardAt(0).id, cardAt(2).id] });
  assert.equal(result.ok, true);
  if (!result.ok) return;
  // The open lesson's cards are a hard floor: only the unprotected card leaves,
  // because a sweep never takes a card the policy did not choose.
  assert.deepEqual(result.evicted, [cardAt(1).id]);
  assert.equal(await repo.has(cardAt(0).id), true);
  assert.equal(await repo.has(cardAt(2).id), true);
});

test('evict with nothing to take is a success, not a failure', async () => {
  const { repo } = setup();
  assert.deepEqual(await repo.evict({ count: 0 }), { ok: true, evicted: [], bytes: 0 });
  assert.deepEqual(await repo.evict({ count: 5 }), { ok: true, evicted: [], bytes: 0 });
  assert.equal(await repo.count(), 0);
});
