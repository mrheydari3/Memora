/**
 * Service-worker regressions (Phase 11, area 3).
 *
 * The worker is a classic script, so it can be run in a `node:vm` context with
 * a fake CacheStorage, fetch and self. That lets the install/fetch/status paths
 * be driven without a browser, which is the only way to reproduce quota
 * failures and interrupted installs deterministically.
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const TEMPLATE = readFileSync('public/sw.js', 'utf8');
const VERSION = 'feedfacecafe';
const BASE = 'https://memora.test';
const SHELL = `memora-v4-shell-${VERSION}`;
const RUNTIME = `memora-v4-runtime-${VERSION}`;

type Handler = (event: Record<string, unknown>) => void;

/** A clock the tests can move: the manifest answer is reused for a few seconds. */
let clock = Date.now();
class TestDate extends Date {
  static override now(): number {
    return clock;
  }
}

function stamped(precache: string[], critical: string[], content: string[] = []): string {
  return TEMPLATE.replace("'__MEMORA_BUILD__'", JSON.stringify(VERSION))
    .replace("['__MEMORA_PRECACHE__']", JSON.stringify(precache))
    .replace("['__MEMORA_CONTENT__']", JSON.stringify(content))
    .replace("['__MEMORA_CRITICAL__']", JSON.stringify(critical));
}

function keyOf(request: Request | string): string {
  return new URL(typeof request === 'string' ? request : request.url, BASE).href;
}

type Entries = Map<string, Response>;

function cacheApi(entries: Entries, putThrows: boolean) {
  return {
    async put(request: Request | string, response: Response) {
      if (putThrows) throw new Error('QuotaExceededError');
      entries.set(keyOf(request), response.clone());
    },
    async match(request: Request | string) {
      const hit = entries.get(keyOf(request));
      return hit ? hit.clone() : undefined;
    },
    async keys() {
      return [...entries.keys()].map((url) => new Request(url));
    },
    async delete(request: Request | string) {
      return entries.delete(keyOf(request));
    },
    async addAll(requests: (Request | string)[]) {
      for (const request of requests) entries.set(keyOf(request), new Response('ok'));
    },
  };
}

function fakeCaches(store: Map<string, Entries>, putThrows: boolean) {
  return {
    async has(name: string) {
      return store.has(name);
    },
    async keys() {
      return [...store.keys()];
    },
    async delete(name: string) {
      return store.delete(name);
    },
    async open(name: string) {
      if (!store.has(name)) store.set(name, new Map());
      return cacheApi(store.get(name)!, putThrows);
    },
    async match(request: Request | string) {
      for (const entries of store.values()) {
        const hit = entries.get(keyOf(request));
        if (hit) return hit.clone();
      }
      return undefined;
    },
  };
}

/**
 * The ownership index, as the worker reads it: one cursor over the recorded
 * names. Only the shape the worker uses is implemented.
 */
function fakeIndexedDb(names: string[]) {
  return {
    open() {
      const request: Record<string, unknown> = {};
      const store = {
        openCursor() {
          const cursor: Record<string, unknown> = {};
          let index = 0;
          const step = () => {
            if (index >= names.length) {
              cursor.result = null;
              (cursor.onsuccess as (() => void) | undefined)?.();
              return;
            }
            const name = names[index];
            index += 1;
            cursor.result = { key: name, value: 1, continue: step };
            (cursor.onsuccess as (() => void) | undefined)?.();
          };
          setTimeout(step, 0);
          return cursor;
        },
      };
      const database = {
        objectStoreNames: { contains: () => true },
        transaction: () => ({ objectStore: () => store }),
        close: () => undefined,
      };
      setTimeout(() => {
        request.result = database;
        (request.onsuccess as (() => void) | undefined)?.();
      }, 0);
      return request;
    },
  };
}

function load(options: {
  fetch?: (request: Request) => Promise<Response>;
  putThrows?: boolean;
  seed?: Record<string, Record<string, Response>>;
  critical?: string[];
  precache?: string[];
  content?: string[];
  indexed?: string[];
}) {
  const store = new Map<string, Entries>();
  for (const [name, entries] of Object.entries(options.seed ?? {})) {
    store.set(
      name,
      new Map(Object.entries(entries).map(([url, response]) => [keyOf(url), response]))
    );
  }
  const handlers = new Map<string, Handler[]>();
  const messages: unknown[] = [];
  const context: Record<string, unknown> = {
    console,
    Response,
    Request,
    Headers,
    URL,
    Date: TestDate,
    Promise,
    JSON,
    Number,
    String,
    Boolean,
    Array,
    Object,
    Set,
    Map,
    Error,
    Math,
    RegExp,
    caches: fakeCaches(store, options.putThrows ?? false),
    fetch: options.fetch ?? (async () => new Response('network')),
    indexedDB: options.indexed ? fakeIndexedDb(options.indexed) : undefined,
    self: {
      location: { origin: BASE },
      clients: {
        claim: async () => undefined,
        matchAll: async () => [{ postMessage: (data: unknown) => messages.push(data) }],
      },
      skipWaiting: async () => undefined,
      addEventListener: (type: string, handler: Handler) => {
        handlers.set(type, [...(handlers.get(type) ?? []), handler]);
      },
    },
  };
  context.globalThis = context;
  vm.runInNewContext(
    stamped(
      options.precache ?? options.critical ?? [],
      options.critical ?? [],
      options.content ?? []
    ),
    context
  );
  return { context, store, handlers, messages };
}

function event() {
  const promises: Promise<unknown>[] = [];
  return {
    promises,
    waitUntil: (promise: Promise<unknown>) => {
      promises.push(promise);
    },
  };
}

function navigation(url: string): Request {
  const request = new Request(url);
  Object.defineProperty(request, 'mode', { value: 'navigate' });
  return request;
}

function port() {
  let deliver: (value: unknown) => void = () => undefined;
  const received = new Promise<unknown>((resolve) => {
    deliver = resolve;
  });
  return { received, port: { postMessage: (data: unknown) => deliver(data) } };
}

test('D-3.1 a cache-write failure still returns the network response', async () => {
  const { context } = load({
    putThrows: true,
    fetch: async () =>
      new Response('<!doctype html><title>Home</title>', {
        status: 200,
        headers: { 'content-type': 'text/html' },
      }),
  });

  const pending = event();
  const response = await (context.handleRequest as (request: Request, event: unknown) => Promise<Response>)(
    navigation(`${BASE}/home`),
    pending
  );

  assert.equal(response.status, 200, 'a quota error must not become an offline 503');
  assert.match(await response.text(), /Home/);
  const settled = await Promise.allSettled(pending.promises);
  assert.ok(
    settled.every((entry) => entry.status === 'fulfilled'),
    'the cache failure is contained, not thrown at the browser'
  );
});

test('D-3.2 install rejects when a critical entry point is missing', async () => {
  const critical = ['/', '/index.html', '/manifest.json', '/assets/app.js'];
  const { handlers } = load({
    critical,
    fetch: async (request) =>
      request.url.endsWith('/assets/app.js')
        ? new Response('missing', { status: 404 })
        : new Response('ok', { status: 200 }),
  });

  const install = handlers.get('install')?.[0];
  assert.ok(install, 'the worker registers an install handler');
  const pending = event();
  install!(pending);

  await assert.rejects(
    () => Promise.all(pending.promises),
    /assets\/app\.js/,
    'a missing JS entry point must fail the install'
  );
});

test('D-3.3 readiness requires every critical asset to be a real response', async () => {
  const critical = ['/', '/index.html', '/assets/app.js'];
  const { handlers } = load({
    critical,
    seed: {
      [SHELL]: {
        '/': new Response('<!doctype html>ok'),
        '/index.html': new Response(''),
      },
    },
  });

  const message = handlers.get('message')?.[0];
  assert.ok(message, 'the worker registers a message handler');
  const { received, port: channel } = port();
  message!({
    data: { type: 'MEMORA_STATUS' },
    ports: [channel],
    waitUntil: () => undefined,
  });

  const status = (await received) as { ready?: boolean; missing?: number };
  assert.equal(status.ready, false, 'a short or empty shell is not ready');
  assert.ok((status.missing ?? 0) >= 2, 'the empty document and the missing script are reported');
});

test('D-3.4 an interrupted precache leaves no cache and the retry rebuilds', async () => {
  const critical = ['/', '/index.html', '/assets/app.js'];
  let offline = true;
  const { handlers, store } = load({
    critical,
    fetch: async (request) => {
      if (offline && request.url.endsWith('/assets/app.js')) throw new Error('network down');
      return new Response('ok', { status: 200 });
    },
  });

  const install = handlers.get('install')?.[0];
  assert.ok(install);
  const first = event();
  install!(first);
  await assert.rejects(() => Promise.all(first.promises));
  assert.equal(store.has(SHELL), false, 'a failed install leaves no half-filled build cache');

  offline = false;
  const second = event();
  install!(second);
  await Promise.all(second.promises);
  const shell = store.get(SHELL);
  assert.ok(shell, 'the retry creates the cache');
  assert.ok(
    [...shell!.keys()].some((key) => key.endsWith('/__memora-shell-complete__')),
    'the completion marker is written only after every critical asset'
  );
});

test('D-3.5 ownership survives losing IndexedDB', async () => {
  const { handlers, store } = load({
    critical: ['/'],
    seed: {
      // The marker is the ownership proof that survives a lost IndexedDB.
      'memora-v4-shell-previous': {
        '/': new Response('previous'),
        '/__memora-cache-owner__': new Response('2000'),
      },
      'memora-v4-runtime-previous': { '/old': new Response('previous') },
      'memora-v4-shell-older': {
        '/': new Response('older'),
        '/__memora-cache-owner__': new Response('1000'),
      },
      'memora-v4-runtime--another-app': { '/foreign': new Response('not ours') },
    },
  });

  const activate = handlers.get('activate')?.[0];
  assert.ok(activate);
  const pending = event();
  activate!(pending);
  await Promise.all(pending.promises);

  assert.equal(
    store.has('memora-v4-shell-older'),
    false,
    'a marked generation beyond the previous one is swept without any IndexedDB'
  );
  assert.equal(store.has('memora-v4-runtime-previous'), true, 'the previous generation is kept');
  assert.equal(
    store.has('memora-v4-runtime--another-app'),
    true,
    'a cache that only looks like ours has no marker and is left alone'
  );
});

test('a completed update keeps exactly one previous generation', async () => {
  const { handlers, store } = load({
    critical: ['/'],
    seed: {
      // The immediately previous build: kept for tabs that are still on it.
      'memora-v4-shell-previous': {
        '/': new Response('previous'),
        '/__memora-cache-owner__': new Response('2000'),
      },
      'memora-v4-runtime-previous': {
        '/old': new Response('previous'),
        '/__memora-cache-owner__': new Response('2001'),
      },
      // Two builds back: removed, so storage stays bounded.
      'memora-v4-shell-older': {
        '/': new Response('older'),
        '/__memora-cache-owner__': new Response('1000'),
      },
    },
  });

  const activate = handlers.get('activate')?.[0];
  assert.ok(activate);
  const pending = event();
  activate!(pending);
  await Promise.all(pending.promises);

  assert.equal(store.has('memora-v4-shell-previous'), true, 'the previous build survives one activation');
  assert.equal(store.has('memora-v4-runtime-previous'), true);
  assert.equal(store.has('memora-v4-shell-older'), false, 'older generations are swept');
});

test('D-3.6 eviction removes the least recently used entry, not the oldest inserted', async () => {
  const entries: Record<string, Response> = {
    // Inserted first, used last: FIFO would delete it.
    '/asset-favourite': new Response('x', { headers: { 'x-memora-access': '10000' } }),
  };
  for (let index = 0; index < 80; index += 1) {
    entries[`/asset-${index}`] = new Response('x', {
      headers: { 'x-memora-access': String(index + 1) },
    });
  }
  const { context, store } = load({ critical: ['/'], seed: { [RUNTIME]: entries } });

  const cache = await (context.caches as { open: (name: string) => Promise<unknown> }).open(RUNTIME);
  await (context.trimRuntime as (cache: unknown) => Promise<void>)(cache);

  const keys = [...store.get(RUNTIME)!.keys()];
  assert.equal(keys.length, 80, 'the cache is trimmed to its budget');
  assert.ok(
    keys.some((key) => key.endsWith('/asset-favourite')),
    'the recently used entry survives'
  );
  assert.equal(
    keys.some((key) => key.endsWith('/asset-0')),
    false,
    'the least recently used entry is the one evicted'
  );
});

/* ------------------------------------------------------------------ */
/* Phase 6: URL classes, one content generation, no duplicate caching  */
/* ------------------------------------------------------------------ */

const MANIFEST = '/content/v1/manifest.json';
const MANIFEST_CACHE = 'memora-v4-manifest';
const RESOURCE_A = '/content/v1/a1/0001-0024-aaaa1111.json';
const RESOURCE_B = '/content/v1/a1/0001-0024-bbbb2222.json';

function manifestBody(pack: string, paths: string[]): string {
  return JSON.stringify({
    schema: 1,
    cardSize: 24,
    pack,
    levels: [
      {
        code: 'a1',
        cards: paths.length * 24,
        resources: paths.map((path, index) => ({
          path,
          from: index * 24 + 1,
          to: index * 24 + 24,
          cards: 24,
          bytes: 10,
          sha256: 'a'.repeat(64),
        })),
        pack: { path: paths[0], from: 1, to: 24, cards: 24, bytes: 10, sha256: 'b'.repeat(64) },
      },
    ],
  });
}

function network(handler: (url: string) => Response | null) {
  const calls: string[] = [];
  return {
    calls,
    fetch: async (request: Request) => {
      calls.push(request.url);
      const answer = handler(request.url);
      if (!answer) throw new Error('offline');
      return answer;
    },
  };
}

function contentRequest(url: string): Request {
  return new Request(url);
}

function storedKeys(store: Map<string, Map<string, Response>>, cache: string): string[] {
  // The owner marker is bookkeeping, not content.
  return [...(store.get(cache)?.keys() ?? [])].filter((key) => !key.endsWith('/__memora-cache-owner__'));
}

test('P6-1 a named resource is fetched once and then served without revalidation', async () => {
  const body = '{"cards":[{"id":"a1-0001"}]}';
  const net = network((url) =>
    url.endsWith(MANIFEST) ? new Response(manifestBody('packA', [RESOURCE_A])) : new Response(body)
  );
  const { context, store } = load({ critical: ['/'], fetch: net.fetch });
  const handle = context.handleRequest as (request: Request, event: unknown) => Promise<Response>;

  const first = await handle(contentRequest(`${BASE}${RESOURCE_A}`), event());
  assert.equal(first.status, 200);
  assert.equal(await first.text(), body);
  const afterFirst = net.calls.length;

  const second = await handle(contentRequest(`${BASE}${RESOURCE_A}`), event());
  assert.equal(await second.text(), body, 'the stored body answers the second read');
  assert.equal(net.calls.length, afterFirst, 'an immutable resource is never revalidated');
  assert.deepEqual(storedKeys(store, 'memora-v4-content-packA'), [`${BASE}${RESOURCE_A}`]);
});

test('P6-2 a 404 on a content file fails and is never cached as a hit', async () => {
  const net = network((url) =>
    url.endsWith(MANIFEST)
      ? new Response(manifestBody('packA', [RESOURCE_A]))
      : new Response('missing', { status: 404 })
  );
  const { context, store } = load({ critical: ['/'], fetch: net.fetch });
  const handle = context.handleRequest as (request: Request, event: unknown) => Promise<Response>;

  const missing = await handle(contentRequest(`${BASE}${RESOURCE_B}`), event());
  assert.notEqual(missing.status, 200, 'a path the manifest does not name is not content');
  const absent = await handle(contentRequest(`${BASE}/content/v1/a1/9999-9999-dead.json`), event());
  assert.equal(absent.status, 404, 'a missing file is a failure, not a body');
  assert.equal(absent.headers.get('cache-control'), 'no-store');

  for (const [name, entries] of store.entries()) {
    if (!name.startsWith('memora-v4-content-')) continue;
    assert.equal(
      [...entries.keys()].some((key) => key.includes('dead')),
      false,
      `nothing is stored for the missing file in ${name}`
    );
  }
});

test('P6-3 an unnamed resource is never stored, even when the network returns one', async () => {
  const net = network((url) =>
    url.endsWith(MANIFEST) ? new Response(manifestBody('packA', [RESOURCE_A])) : new Response('x')
  );
  const { context, store } = load({ critical: ['/'], fetch: net.fetch });
  const handle = context.handleRequest as (request: Request, event: unknown) => Promise<Response>;

  const response = await handle(contentRequest(`${BASE}${RESOURCE_B}`), event());
  assert.notEqual(response.status, 200, 'the current generation does not claim this body');
  assert.deepEqual(storedKeys(store, 'memora-v4-content-packA'), []);
});

test('P6-4 a new manifest selects its own generation and the old body is not served', async () => {
  clock = Date.now();
  let pack = 'packA';
  let paths = [RESOURCE_A];
  const net = network((url) => {
    if (url.endsWith(MANIFEST)) return new Response(manifestBody(pack, paths));
    return url.endsWith(RESOURCE_A) || url.endsWith(RESOURCE_B)
      ? new Response(`body-${pack}`)
      : null;
  });
  const { context, store } = load({ critical: ['/'], fetch: net.fetch });
  const handle = context.handleRequest as (request: Request, event: unknown) => Promise<Response>;

  assert.equal(await (await handle(contentRequest(`${BASE}${RESOURCE_A}`), event())).text(), 'body-packA');

  clock += 6_000;
  pack = 'packB';
  paths = [RESOURCE_B];

  const oldPath = await handle(contentRequest(`${BASE}${RESOURCE_A}`), event());
  assert.notEqual(oldPath.status, 200, 'generation A is not read under generation B');
  const held = storedKeys(store, 'memora-v4-content-packA');
  assert.equal(held.length, 1, 'the previous generation is kept for a tab still on it');

  const fresh = await handle(contentRequest(`${BASE}${RESOURCE_B}`), event());
  assert.equal(await fresh.text(), 'body-packB');
  assert.equal(storedKeys(store, 'memora-v4-content-packB').length, 1);
});

test('P6-5 a failed manifest fetch still serves a stored generation from its own cache', async () => {
  const net = network(() => null);
  const { context } = load({
    critical: ['/'],
    fetch: net.fetch,
    seed: {
      [MANIFEST_CACHE]: { [MANIFEST]: new Response(manifestBody('packA', [RESOURCE_A])) },
      'memora-v4-content-packA': { [RESOURCE_A]: new Response('stored-body') },
    },
  });
  const handle = context.handleRequest as (request: Request, event: unknown) => Promise<Response>;

  const response = await handle(contentRequest(`${BASE}${RESOURCE_A}`), event());
  assert.equal(response.status, 200);
  assert.equal(await response.text(), 'stored-body');
  assert.equal(net.calls.length > 0, true, 'the manifest was asked for first');
});

test('P6-6 a document and a precached asset are not copied into the runtime cache', async () => {
  const net = network(() => new Response('<!doctype html><title>Home</title>'));
  const { context, store } = load({
    critical: ['/', '/index.html', '/assets/app.js'],
    precache: ['/', '/index.html', '/assets/app.js'],
    fetch: net.fetch,
  });
  const handle = context.handleRequest as (request: Request, event: unknown) => Promise<Response>;

  await handle(navigation(`${BASE}/home`), event());
  await handle(navigation(`${BASE}/session`), event());
  await handle(new Request(`${BASE}/assets/app.js`), event());

  assert.equal(
    (store.get(`memora-v4-runtime-${VERSION}`)?.size ?? 0),
    0,
    'the shell already holds these; a second copy is the duplication the audit found'
  );
});

test('P6-7 the content sweep keeps the current generation and one predecessor', async () => {
  const net = network((url) =>
    url.endsWith(MANIFEST)
      ? new Response(manifestBody('gennew', [RESOURCE_A]))
      : new Response('body')
  );
  const { context, store } = load({
    critical: ['/'],
    fetch: net.fetch,
    seed: {
      'memora-v4-content-gen1000': { '/__memora-cache-owner__': new Response('1000') },
      'memora-v4-content-gen2000': { '/__memora-cache-owner__': new Response('2000') },
      'memora-v4-content-gen3000': { '/__memora-cache-owner__': new Response('3000') },
    },
  });
  const handle = context.handleRequest as (request: Request, event: unknown) => Promise<Response>;

  const pending = event();
  await handle(contentRequest(`${BASE}${RESOURCE_A}`), pending);
  await Promise.allSettled(pending.promises);

  assert.ok(store.has('memora-v4-content-gennew'), 'the generation in use is kept');
  assert.ok(store.has('memora-v4-content-gen3000'), 'the one before it is kept');
  assert.equal(store.has('memora-v4-content-gen2000'), false, 'older generations are swept');
  assert.equal(store.has('memora-v4-content-gen1000'), false);
});

test('P6-8 a content read with no network and no stored copy answers 503 and stores nothing', async () => {
  const net = network((url) => (url.endsWith(MANIFEST) ? new Response(manifestBody('packA', [RESOURCE_A])) : null));
  const { context, store } = load({ critical: ['/'], fetch: net.fetch });
  const handle = context.handleRequest as (request: Request, event: unknown) => Promise<Response>;

  const response = await handle(contentRequest(`${BASE}${RESOURCE_A}`), event());
  assert.equal(response.status, 503);
  assert.equal(response.headers.get('cache-control'), 'no-store');
  assert.deepEqual(storedKeys(store, 'memora-v4-content-packA'), []);
});

test('P6-9 the status message reports the generation the reads use', async () => {
  const net = network((url) =>
    url.endsWith(MANIFEST) ? new Response(manifestBody('packA', [RESOURCE_A])) : new Response('body')
  );
  const { context, handlers } = load({ critical: ['/'], fetch: net.fetch });
  const handle = context.handleRequest as (request: Request, event: unknown) => Promise<Response>;
  await handle(contentRequest(`${BASE}${RESOURCE_A}`), event());

  const message = handlers.get('message')?.[0];
  assert.ok(message);
  const { received, port: channel } = port();
  message!({ data: { type: 'MEMORA_STATUS' }, ports: [channel], waitUntil: () => undefined });
  const status = (await received) as { generation?: string; contentCache?: string; contentEntries?: number };
  assert.equal(status.generation, 'packA');
  assert.equal(status.contentCache, 'memora-v4-content-packA');
  assert.equal(status.contentEntries, 1);
});

test('P6-10 an indexed previous generation is kept, not swept as unmarked', async () => {
  const { handlers, store } = load({
    critical: ['/'],
    indexed: [SHELL, 'memora-v4-shell-previous'],
    seed: {
      [SHELL]: { '/': new Response('current'), '/__memora-cache-owner__': new Response('3000') },
      'memora-v4-shell-previous': {
        '/': new Response('previous'),
        '/__memora-cache-owner__': new Response('2000'),
      },
      'memora-v4-runtime-previous': { '/old': new Response('previous') },
    },
  });

  const activate = handlers.get('activate')?.[0];
  assert.ok(activate);
  const pending = event();
  activate!(pending);
  await Promise.all(pending.promises);

  assert.equal(
    store.has('memora-v4-shell-previous'),
    true,
    'the generation a tab is still running survives activation'
  );
  assert.equal(store.has('memora-v4-runtime-previous'), true);
});

test('P6-11 a manifest read that fails leaves no empty cache behind', async () => {
  // In a dev preview the manifest path answers the app document. Nothing may be
  // stored, and the read must not create a cache that then looks like ours.
  const net = network(() => new Response('<!doctype html><title>preview</title>'));
  const { context, store } = load({ critical: ['/'], fetch: net.fetch });
  const handle = context.handleRequest as (request: Request, event: unknown) => Promise<Response>;

  const response = await handle(contentRequest(`${BASE}${RESOURCE_A}`), event());
  assert.notEqual(response.status, 200, 'no body is served without a manifest');
  assert.equal(store.has(MANIFEST_CACHE), false, 'no empty manifest cache is created');
  assert.equal(
    [...store.keys()].some((name) => name.startsWith('memora-v4-content-')),
    false
  );
});

test('P7-20 a stored content resource tells the page, so the budget can check', async () => {
  const net = network((url) =>
    url.endsWith(MANIFEST) ? new Response(manifestBody('packA', [RESOURCE_A])) : new Response('body')
  );
  const { context, messages } = load({ critical: ['/'], fetch: net.fetch });
  const handle = context.handleRequest as (request: Request, event: unknown) => Promise<Response>;

  assert.equal((await handle(contentRequest(`${BASE}${RESOURCE_A}`), event())).status, 200);
  // Let the fire-and-forget post settle.
  await new Promise((resolve) => setTimeout(resolve, 0));
  // The message crossed the vm boundary, so compare its data, not its prototype.
  assert.deepEqual(JSON.parse(JSON.stringify(messages)), [
    { type: 'MEMORA_CONTENT_WRITTEN', cache: 'memora-v4-content-packA' },
  ]);

  // A second read is a hit: no new write, so no new message.
  await handle(contentRequest(`${BASE}${RESOURCE_A}`), event());
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.equal(messages.length, 1, 'a cache hit writes nothing and tells nobody');
});

test('P7-21 a 404 or an unnamed resource tells the page nothing', async () => {
  const net = network((url) =>
    url.endsWith(MANIFEST) ? new Response(manifestBody('packA', [RESOURCE_A])) : new Response('missing', { status: 404 })
  );
  const { context, messages } = load({ critical: ['/'], fetch: net.fetch });
  const handle = context.handleRequest as (request: Request, event: unknown) => Promise<Response>;

  await handle(contentRequest(`${BASE}/content/v1/a1/9999-9999-dead.json`), event());
  await handle(contentRequest(`${BASE}${RESOURCE_B}`), event());
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.deepEqual(JSON.parse(JSON.stringify(messages)), []);
});
