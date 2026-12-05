/**
 * Memora Service Worker — production only.
 *
 * `scripts/stamp-service-worker.mjs` replaces the two placeholders below from
 * the exported build. The cache names therefore change whenever the build
 * changes, and an update installs a complete new shell before it may activate.
 *
 * Lifecycle:
 * - install caches the new shell under new names and records their ownership;
 * - it never calls skipWaiting on install, so a page is never a half-old,
 *   half-new mix;
 * - the client activates a waiting worker only on the next launch, then reloads
 *   once onto the new shell;
 * - activation deletes only cache names recorded as this worker's own, plus the
 *   two exact names shipped before v4.
 *
 * Runtime caching is bounded. Navigation responses are cached by exact URL, so
 * a route never visited (or since evicted) fails with an honest offline page
 * instead of being handed a shell for a different build.
 */

const BUILD_VERSION = '__MEMORA_BUILD__';
const SHELL_CACHE = `memora-v4-shell-${BUILD_VERSION}`;
const RUNTIME_CACHE = `memora-v4-runtime-${BUILD_VERSION}`;
const RUNTIME_LIMIT = 80;
const LEGACY_CACHES = ['memory-v8', 'memory-runtime'];
const OWNERSHIP_DB = 'memora-offline-v4';
const OWNERSHIP_STORE = 'owned-caches';

// Stamped with every existing build path. The template value is never used to
// install anything because the app refuses to register a worker in dev.
const PRECACHE_URLS = ['__MEMORA_PRECACHE__'];

const OFFLINE_DOCUMENT = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <meta name="color-scheme" content="dark" />
    <title>Not available offline — Memora</title>
    <style>
      :root { color-scheme: dark; background: #07090e; color: #dce2eb; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Inter, sans-serif; }
      * { box-sizing: border-box; }
      body { min-height: 100vh; margin: 0; display: grid; place-items: center; padding: 28px; background:
        radial-gradient(110% 60% at 50% -10%, rgba(52,126,236,.22), transparent 62%),
        linear-gradient(180deg, #080d15 0%, #07090e 56%, #05070b 100%); }
      main { width: min(100%, 420px); padding: 24px; border: 1px solid rgba(146,176,214,.14); border-radius: 20px; background: rgba(20,26,36,.94); box-shadow: 0 24px 60px rgba(0,0,0,.32); }
      .eyebrow { margin: 0 0 12px; color: #7cbbff; font-size: 10px; font-weight: 700; letter-spacing: .12em; text-transform: uppercase; }
      h1 { margin: 0 0 10px; color: #f4f8ff; font-family: "Iowan Old Style", Palatino, Georgia, serif; font-size: 36px; font-weight: 400; letter-spacing: -.04em; }
      p { margin: 0 0 10px; color: #a2acbc; font-size: 14px; line-height: 1.55; }
      .hint { margin-top: 18px; padding-top: 14px; border-top: 1px solid rgba(146,176,214,.12); color: #8b97a9; font-size: 12px; }
      a { display: inline-flex; min-height: 44px; align-items: center; margin-top: 14px; padding: 0 16px; border-radius: 999px; background: #7cbbff; color: #06101c; font-weight: 700; text-decoration: none; }
    </style>
  </head>
  <body>
    <main data-offline-page="1">
      <p class="eyebrow">Memora · Offline</p>
      <h1>This page isn’t available offline.</h1>
      <p>It hasn’t been opened since the offline cache was turned on, or it has aged out of the bounded cache.</p>
      <p class="hint">Reconnect once to open it. Pages you have already opened reopen without a connection.</p>
      <a href="/">Open the cached app</a>
    </main>
  </body>
</html>`;

function openOwnership() {
  return new Promise((resolve) => {
    try {
      const request = indexedDB.open(OWNERSHIP_DB, 1);
      request.onupgradeneeded = () => {
        if (!request.result.objectStoreNames.contains(OWNERSHIP_STORE)) {
          request.result.createObjectStore(OWNERSHIP_STORE);
        }
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => resolve(null);
      request.onblocked = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function ownedCacheNames() {
  const database = await openOwnership();
  if (!database) return [];
  return new Promise((resolve) => {
    try {
      const request = database
        .transaction(OWNERSHIP_STORE, 'readonly')
        .objectStore(OWNERSHIP_STORE)
        .getAllKeys();
      request.onsuccess = () =>
        resolve(
          (request.result || []).filter((value) => typeof value === 'string' && value.length > 0)
        );
      request.onerror = () => resolve([]);
    } catch {
      resolve([]);
    } finally {
      database.close();
    }
  });
}

async function rememberOwnedCache(name) {
  const database = await openOwnership();
  if (!database) return;
  await new Promise((resolve) => {
    try {
      const request = database
        .transaction(OWNERSHIP_STORE, 'readwrite')
        .objectStore(OWNERSHIP_STORE)
        .put(true, name);
      request.onsuccess = () => resolve();
      request.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
  database.close();
}

async function forgetOwnedCache(name) {
  const database = await openOwnership();
  if (!database) return;
  await new Promise((resolve) => {
    try {
      const request = database
        .transaction(OWNERSHIP_STORE, 'readwrite')
        .objectStore(OWNERSHIP_STORE)
        .delete(name);
      request.onsuccess = () => resolve();
      request.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
  database.close();
}

async function trimRuntime(cache) {
  const keys = await cache.keys();
  const excess = keys.length - RUNTIME_LIMIT;
  if (excess <= 0) return;
  for (let index = 0; index < excess; index += 1) {
    await cache.delete(keys[index]);
  }
}

async function precacheShell() {
  await rememberOwnedCache(SHELL_CACHE);
  await rememberOwnedCache(RUNTIME_CACHE);

  const cache = await caches.open(SHELL_CACHE);
  const urls = Array.from(new Set(['/', '/index.html', ...PRECACHE_URLS]));
  for (const url of urls) {
    const critical = url === '/' || url === '/index.html';
    try {
      const response = await fetch(new Request(url, { cache: 'reload', credentials: 'same-origin' }));
      if (!response.ok || response.type === 'opaque') throw new Error(`precache failed: ${url}`);
      await cache.put(url, response.clone());
    } catch (error) {
      // The document is mandatory. An icon or optional font failing must not
      // prevent a fresh shell from installing, but a missing document would
      // leave a damaged offline app.
      if (critical) throw error;
    }
  }
}

async function deleteSupersededCaches() {
  const keep = new Set([SHELL_CACHE, RUNTIME_CACHE]);
  const owned = await ownedCacheNames();
  for (const name of owned) {
    if (keep.has(name)) continue;
    await caches.delete(name);
    await forgetOwnedCache(name);
  }
  // These exact names were created by Memora before the v4 ownership index.
  // No prefix sweep: similarly named caches from another app are left alone.
  for (const name of LEGACY_CACHES) {
    if (keep.has(name)) continue;
    await caches.delete(name);
  }
}

self.addEventListener('install', (event) => {
  event.waitUntil(precacheShell());
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      await deleteSupersededCaches();
      await self.clients.claim();
    })()
  );
});

self.addEventListener('message', (event) => {
  const data = event.data || {};
  if (data.type === 'MEMORA_ACTIVATE_UPDATE') {
    event.waitUntil(self.skipWaiting());
    return;
  }
  if (data.type === 'MEMORA_STATUS' && event.ports && event.ports[0]) {
    event.waitUntil(
      (async () => {
        const shell = await caches.open(SHELL_CACHE);
        const runtime = await caches.open(RUNTIME_CACHE);
        const [shellEntries, runtimeEntries] = await Promise.all([
          shell.keys().then((keys) => keys.length),
          runtime.keys().then((keys) => keys.length),
        ]);
        event.ports[0].postMessage({
          version: BUILD_VERSION,
          shellCache: SHELL_CACHE,
          runtimeCache: RUNTIME_CACHE,
          shellEntries,
          runtimeEntries,
          runtimeLimit: RUNTIME_LIMIT,
        });
      })()
    );
  }
});

function offlineResponse() {
  return new Response(OFFLINE_DOCUMENT, {
    status: 503,
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'no-store',
    },
  });
}

async function cacheFor(request, response) {
  if (response.status !== 200 || response.type === 'opaque') return;
  if (request.headers.get('range')) return;
  const cache = await caches.open(RUNTIME_CACHE);
  await cache.put(request, response.clone());
  await trimRuntime(cache);
}

async function handleRequest(request) {
  const url = new URL(request.url);
  const navigation = request.mode === 'navigate';

  try {
    const response = await fetch(request);
    await cacheFor(request, response);
    return response;
  } catch {
    const runtime = await caches.open(RUNTIME_CACHE);
    const exact = await runtime.match(request);
    if (exact) return exact;

    if (navigation) {
      if (url.pathname === '/' || url.pathname === '/index.html') {
        const shell = await caches.open(SHELL_CACHE);
        const document = await shell.match('/');
        if (document) return document;
      }
      return offlineResponse();
    }

    const shell = await caches.open(SHELL_CACHE);
    const precached = await shell.match(request);
    if (precached) return precached;
    return new Response('Offline', {
      status: 503,
      headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' },
    });
  }
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  // The worker and its build metadata are control-plane files. Serving either
  // from a cache would make the next update impossible.
  if (url.pathname === '/sw.js' || url.pathname === '/sw-meta.json') return;

  event.respondWith(handleRequest(request));
});
