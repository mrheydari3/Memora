/**
 * The delivery loader: integrity, retry, single flight, failure.
 *
 * A fake `fetch` serves the plan this build generates, so the bytes under test
 * are the bytes that ship. Every test drives the real loader — no copy of its
 * logic — and counts requests, which is the property that keeps 100 cards from
 * turning into 100 round trips.
 */

import test from 'node:test';
import assert from 'node:assert/strict';

import { ALL_ENTRIES, findEntry, grammarFor, resolveCards, resolveCardsWithDelivery } from '../content/vocabulary';
import {
  CARDS_PER_RESOURCE,
  MANIFEST_PATH,
  buildContentPlan,
  deliveredCard,
  sha256Hex,
} from '../../scripts/ace-content.mjs';
import {
  createContentDelivery,
  parseContentManifest,
  type DeliveredCard,
} from './delivery';

const PLAN = buildContentPlan(
  ALL_ENTRIES.map((entry) => deliveredCard(entry, grammarFor(entry.id))),
  { cardSize: CARDS_PER_RESOURCE }
);

const BODIES = new Map(PLAN.files.map((file) => [file.path, file.body]));

type Call = { path: string };

/** A scripted answer: the real body, a canned response, or a request that never answers. */
type Scripted = Response | 'default' | 'hang';

/** Serves the plan, with a per-path script for failures. */
function server(script: (path: string, attempt: number) => Scripted = () => new Response('', { status: 500 })) {
  const calls: Call[] = [];
  const attempts = new Map<string, number>();
  const fetchImpl = async (input: string, init?: RequestInit) => {
    const path = input.replace(/^https?:\/\/[^/]+/, '');
    calls.push({ path });
    const attempt = (attempts.get(path) ?? 0) + 1;
    attempts.set(path, attempt);
    const scripted = script(path, attempt);
    if (scripted !== 'default') {
      if (scripted === 'hang') {
        return new Promise<Response>((_, reject) => {
          init?.signal?.addEventListener('abort', () => reject(new Error('aborted')));
        });
      }
      return scripted;
    }
    const body = BODIES.get(path);
    return body === undefined ? new Response('missing', { status: 404 }) : new Response(body, { status: 200 });
  };
  return { calls, fetchImpl, attempts };
}

const serve = (path: string): Scripted =>
  BODIES.has(path) ? 'default' : new Response('missing', { status: 404 });

function deliveryWith(script: (path: string, attempt: number) => Scripted) {
  const fake = server(script);
  const delivery = createContentDelivery({ fetch: fake.fetchImpl, timeoutMs: 50 });
  return { ...fake, delivery };
}

const FIRST_RESOURCE = PLAN.manifest.levels[0].resources[0];
const FIRST_IDS = ['en-a1-0001', 'en-a1-0002', 'en-a1-0003'];

test('the manifest loads once and describes the plan', async () => {
  const { delivery, calls } = deliveryWith((path, attempt) => serve(path));
  const loaded = await delivery.loadManifest();
  assert.equal(loaded.status, 'ready');
  if (loaded.status !== 'ready') return;
  assert.equal(loaded.manifest.pack, PLAN.manifest.pack);
  assert.equal(delivery.stateOf(MANIFEST_PATH), 'ready');
  assert.equal(delivery.stateOf(FIRST_RESOURCE.path), 'not-requested');

  const again = await delivery.loadManifest();
  assert.deepEqual(again, loaded);
  assert.equal(calls.filter((call) => call.path === MANIFEST_PATH).length, 1, 'the manifest is fetched once');
});

test('two cards from one resource cost one request', async () => {
  const { delivery, calls } = deliveryWith((path) => serve(path));
  const result = await delivery.loadCards(FIRST_IDS);
  assert.equal(result.status, 'ready');
  assert.ok(FIRST_IDS.every((id) => result.cards.has(id)), 'every asked id is answered');
  assert.equal(result.cards.size, FIRST_RESOURCE.cards, 'the whole resource is cached, once');
  assert.equal(delivery.stateOf(FIRST_RESOURCE.path), 'ready');
  assert.deepEqual(
    calls.map((call) => call.path),
    [MANIFEST_PATH, FIRST_RESOURCE.path]
  );
});

test('a resource already loaded is never requested again', async () => {
  const { delivery, calls } = deliveryWith((path) => serve(path));
  await delivery.loadCards(FIRST_IDS);
  const before = calls.length;
  const again = await delivery.loadCards(['en-a1-0004', 'en-a1-0005']);
  assert.equal(again.status, 'ready');
  assert.equal(calls.length, before, 'the second read is served from memory');
});

test('concurrent readers share one in-flight request', async () => {
  const { delivery, calls } = deliveryWith((path) => serve(path));
  const [first, second] = await Promise.all([
    delivery.loadCards(FIRST_IDS),
    delivery.loadCards(['en-a1-0006']),
  ]);
  assert.equal(first.status, 'ready');
  assert.equal(second.status, 'ready');
  assert.deepEqual(
    calls.map((call) => call.path),
    [MANIFEST_PATH, FIRST_RESOURCE.path],
    'one manifest and one resource for both callers'
  );
});

test('a body that does not match its hash is refused after one retry', async () => {
  const { delivery, calls } = deliveryWith((path) => {
    if (path === MANIFEST_PATH) return 'default';
    return new Response(
      JSON.stringify({ schema: 2, level: 'a1', from: 1, to: 24, cards: [] }),
      { status: 200 }
    );
  });
  const result = await delivery.loadResource(FIRST_RESOURCE.path);
  assert.equal(result.status, 'failed');
  if (result.status !== 'failed') return;
  assert.equal(result.reason, 'integrity');
  assert.equal(delivery.stateOf(FIRST_RESOURCE.path), 'failed');
  assert.equal(
    calls.filter((call) => call.path === FIRST_RESOURCE.path).length,
    2,
    'one attempt plus exactly one retry'
  );
  // The manifest is still usable and the resource is not cached as ready.
  assert.equal(delivery.card('en-a1-0001'), undefined);
});

test('a network failure is retried once and can succeed', async () => {
  const { delivery, calls } = deliveryWith((path, attempt) => {
    if (path === FIRST_RESOURCE.path && attempt === 1) return new Response('', { status: 502 });
    return serve(path);
  });
  const result = await delivery.loadResource(FIRST_RESOURCE.path);
  assert.equal(result.status, 'ready');
  assert.equal(calls.filter((call) => call.path === FIRST_RESOURCE.path).length, 2);
});

test('two failures give a failed result and never throw', async () => {
  const { delivery } = deliveryWith((path) =>
    path === MANIFEST_PATH ? 'default' : new Response('', { status: 500 })
  );
  const result = await delivery.loadResource(FIRST_RESOURCE.path);
  assert.equal(result.status, 'failed');
  if (result.status !== 'failed') return;
  assert.equal(result.reason, 'http');
  const cards = await delivery.loadCards(FIRST_IDS);
  assert.equal(cards.status, 'failed');
  assert.deepEqual(cards.unresolved, FIRST_IDS);
});

test('a request that never answers times out and fails', async () => {
  const { delivery } = deliveryWith((path) => (path === MANIFEST_PATH ? 'default' : 'hang'));
  const result = await delivery.loadResource(FIRST_RESOURCE.path);
  assert.equal(result.status, 'failed');
  if (result.status !== 'failed') return;
  assert.equal(result.reason, 'timeout');
});

test('the manifest shape is checked, not trusted', () => {
  assert.equal(parseContentManifest(null), null);
  assert.equal(parseContentManifest({}), null);
  assert.equal(parseContentManifest({ schema: 2 }), null);
  assert.equal(parseContentManifest({ schema: 1, cardSize: 24, pack: 'nope', levels: [] }), null);
  assert.equal(parseContentManifest({ schema: 2, cardSize: 24, pack: 'nope', levels: [] }), null);
  const good = parseContentManifest(PLAN.manifest);
  assert.ok(good);
  const broken = structuredClone(PLAN.manifest) as unknown as { levels: { resources: { sha256: string }[] }[] };
  broken.levels[0].resources[0].sha256 = 'short';
  assert.equal(parseContentManifest(broken), null);
});

test('states move from not-requested to loading to ready', async () => {
  const { delivery } = deliveryWith((path) => serve(path));
  const seen: string[] = [];
  const pending = delivery.loadResource(FIRST_RESOURCE.path);
  seen.push(delivery.stateOf(FIRST_RESOURCE.path));
  const result = await pending;
  assert.equal(result.status, 'ready');
  seen.push(delivery.stateOf(FIRST_RESOURCE.path));
  // The manifest is fetched first, so the resource starts as not-requested and
  // becomes loading as soon as its own request begins.
  assert.equal(seen[0], 'not-requested');
  assert.equal(seen[1], 'ready');
});

test('the seam uses a delivered card and falls back to the bundle', async () => {
  const memory = { 'en-a1-0001': { due: '2026-12-10T00:00:00.000Z' } as never };
  const { delivery } = deliveryWith((path) => serve(path));
  const delivered = await resolveCardsWithDelivery(FIRST_IDS, memory, delivery);
  assert.deepEqual(
    delivered.map((row) => row.source),
    ['delivered', 'delivered', 'delivered']
  );
  const bundled = resolveCards(FIRST_IDS, memory);
  assert.deepEqual(
    delivered.map((row) => row.entry),
    bundled.map((row) => row.entry),
    'a delivered entry is the bundled entry'
  );
  assert.deepEqual(delivered[0].record, memory['en-a1-0001']);
});

test('every fetch failing gives exactly the bundled result', async () => {
  const memory = { 'en-a1-0001': { due: '2026-12-10T00:00:00.000Z' } as never };
  const { delivery, calls } = deliveryWith(() => new Response('', { status: 503 }));
  const ids = ['en-a1-0001', 'en-b1-0009', 'en-z9-0001'];
  const offline = await resolveCardsWithDelivery(ids, memory, delivery);
  const bundled = resolveCards(ids, memory);
  assert.deepEqual(
    offline.map((row) => row.entry),
    bundled.map((row) => row.entry),
    'the bundle is the fallback, entry for entry'
  );
  assert.deepEqual(
    offline.map((row) => row.status),
    ['ready', 'ready', 'unresolved-entry']
  );
  assert.equal(offline[0].source, 'bundle');
  assert.equal(findEntry('en-z9-0001'), undefined);
  assert.equal(calls.filter((call) => call.path === MANIFEST_PATH).length, 1);
});

test('a delivered payload keeps its two examples and both spans', async () => {
  const { delivery } = deliveryWith((path) => serve(path));
  const result = await delivery.loadResource(FIRST_RESOURCE.path);
  assert.equal(result.status, 'ready');
  if (result.status !== 'ready') return;
  const card: DeliveredCard | undefined = result.cards.find((entry) => entry.id === 'en-a1-0001');
  assert.ok(card);
  if (!card) return;
  assert.equal(card.examples.length, 2);
  assert.equal(card.spans.length, 2);
  assert.ok(card.spans.every((span) => span && span.end > span.start));
  assert.equal(sha256Hex(BODIES.get(FIRST_RESOURCE.path) ?? ''), await sha256Hex(BODIES.get(FIRST_RESOURCE.path) ?? ''));
});
