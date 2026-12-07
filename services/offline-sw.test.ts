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

function stamped(precache: string[], critical: string[]): string {
  return TEMPLATE.replace("'__MEMORA_BUILD__'", JSON.stringify(VERSION))
    .replace("['__MEMORA_PRECACHE__']", JSON.stringify(precache))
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

function load(options: {
  fetch?: (request: Request) => Promise<Response>;
  putThrows?: boolean;
  seed?: Record<string, Record<string, Response>>;
  critical?: string[];
  precache?: string[];
}) {
  const store = new Map<string, Entries>();
  for (const [name, entries] of Object.entries(options.seed ?? {})) {
    store.set(
      name,
      new Map(Object.entries(entries).map(([url, response]) => [keyOf(url), response]))
    );
  }
  const handlers = new Map<string, Handler[]>();
  const context: Record<string, unknown> = {
    console,
    Response,
    Request,
    Headers,
    URL,
    Date,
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
    indexedDB: undefined,
    self: {
      location: { origin: BASE },
      clients: { claim: async () => undefined },
      skipWaiting: async () => undefined,
      addEventListener: (type: string, handler: Handler) => {
        handlers.set(type, [...(handlers.get(type) ?? []), handler]);
      },
    },
  };
  context.globalThis = context;
  vm.runInNewContext(
    stamped(options.precache ?? options.critical ?? [], options.critical ?? []),
    context
  );
  return { context, store, handlers };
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

test('D-3.6 an offline navigation to a deep route is served by the cached shell', async () => {
  const { context } = load({
    critical: ['/', '/index.html'],
    fetch: async () => {
      throw new Error('network down');
    },
    seed: {
      [SHELL]: {
        '/': new Response('<!doctype html><title>Memora shell</title>', {
          status: 200,
          headers: { 'content-type': 'text/html' },
        }),
      },
    },
  });

  const handle = context.handleRequest as (request: Request, event: unknown) => Promise<Response>;

  for (const route of ['/home', '/review', '/settings']) {
    const response = await handle(navigation(`${BASE}${route}`), event());
    assert.equal(response.status, 200, `${route} must boot offline, not show the 503 page`);
    assert.match(await response.text(), /Memora shell/);
  }

  const unknown = await handle(navigation(`${BASE}/index.html`), event());
  assert.equal(unknown.status, 200);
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
