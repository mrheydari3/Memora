/**
 * Memora Service Worker — production only.
 *
 * `scripts/stamp-service-worker.mjs` replaces the four placeholders below from
 * the exported build: the content version, the shell precache list, the content
 * to warm, and the critical manifest (document, manifest, icons and JS entry
 * points). Cache names change whenever the build changes.
 *
 * URL classes and the rule each one gets:
 *
 * | class | example | rule |
 * | --- | --- | --- |
 * | document and app routes | `/`, `/session`, `/settings` | network first, shell on failure, never a per-route copy |
 * | shell assets | `/assets/entry-<hash>.js`, `/fonts/*`, icons | cache first from the shell, filled once at install |
 * | content manifest | `/content/v2/manifest.json` | network first, stored copy only when the network fails |
 * | content resource | `/content/v2/a1/0001-0024-<hash>.json` | cache first per content generation, never revalidated |
 * | other same-origin GET | anything else | network first, bounded runtime cache |
 * | control plane | `/sw.js`, `/sw-meta.json` | not intercepted at all |
 *
 * Five rules this file exists to keep:
 *
 * 1. A content resource is immutable: its name is its hash. It is served from
 *    the cache and never revalidated. A missing or malformed one is a failure,
 *    never a stored hit.
 * 2. The manifest and the resources it names are one generation. The content
 *    cache name is the manifest's `pack`, and a read only looks in the cache of
 *    the manifest it just answered, so no read can pair a manifest from one
 *    deploy with a resource from another.
 * 3. Network success and cache-write success are independent. A response that
 *    arrived is returned with its real status even if storing it fails; only a
 *    failed fetch may reach the offline page.
 * 4. Readiness is integrity, not a count. A build is ready only when every
 *    critical URL is present under the complete marker and still answers as a
 *    200 with a non-empty body.
 * 5. Versions never mix. A build installs its whole shell before it may
 *    activate; the previous generation's caches are kept for tabs that are
 *    still running it, and activation does not claim those tabs. Control moves
 *    on their next navigation, which then loads one coherent shell.
 *
 * Lifecycle: install caches and verifies; it never calls skipWaiting. The
 * client activates a waiting worker on the next launch, then reloads once.
 */

const BUILD_VERSION = '__MEMORA_BUILD__';
const SHELL_CACHE = `memora-v4-shell-${BUILD_VERSION}`;
const RUNTIME_CACHE = `memora-v4-runtime-${BUILD_VERSION}`;
const RUNTIME_LIMIT = 80;
const CACHE_ROOT = 'memora-v4';
const CONTENT_PREFIX = `${CACHE_ROOT}-content-`;
const MANIFEST_CACHE = `${CACHE_ROOT}-manifest`;
const CONTENT_MANIFEST_PATH = '/content/v2/manifest.json';
const CONTENT_PATH = '/content/';
// A manifest answer is reused for this long inside one page life, so a session
// that reads six resources fetches the manifest once. A navigation always asks
// again, and a deploy is never hidden longer than one navigation.
const MANIFEST_FRESH_MS = 5_000;
const LEGACY_CACHES = ['memory-v8', 'memory-runtime'];
const OWNERSHIP_DB = 'memora-offline-v4';
const OWNERSHIP_STORE = 'owned-caches';
const SHELL_MARKER = '/__memora-shell-complete__';
const OWNER_MARKER = '/__memora-cache-owner__';
const ACCESS_HEADER = 'x-memora-access';

// Stamped with every existing build path. The template values are never used to
// install anything because the app refuses to register a worker in dev.
const PRECACHE_URLS = ['__MEMORA_PRECACHE__'];
const CONTENT_WARM_URLS = ['__MEMORA_CONTENT__'];
const CRITICAL_URLS = ['__MEMORA_CRITICAL__'];
const PRECACHE_INDEX = new Set(PRECACHE_URLS);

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

function readOwned(database) {
  return new Promise((resolve) => {
    const entries = [];
    try {
      const request = database
        .transaction(OWNERSHIP_STORE, 'readonly')
        .objectStore(OWNERSHIP_STORE)
        .openCursor();
      request.onsuccess = () => {
        const cursor = request.result;
        if (!cursor) {
          resolve(entries);
          return;
        }
        entries.push({ name: String(cursor.key), at: Number(cursor.value) || 0 });
        cursor.continue();
      };
      request.onerror = () => resolve(entries);
    } catch {
      resolve(entries);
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
        .put(Date.now(), name);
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

function cacheGeneration(name) {
  const match = /^memora-v4-(?:shell|runtime)-(.+)$/.exec(name);
  return match ? match[1] : null;
}

async function ownCacheNamesFromCaches() {
  try {
    const names = await caches.keys();
    return names.filter(
      (name) => cacheGeneration(name) !== null || name.startsWith(CONTENT_PREFIX)
    );
  } catch {
    return [];
  }
}

/**
 * Ownership survives losing IndexedDB and is never inferred from a name alone:
 * every cache the worker creates carries an owner marker with its creation
 * time, and the runtime cache belongs to its own shell generation. A cache that
 * only looks like ours (another app on this origin using a similar name) has no
 * marker and is left alone.
 */
async function ownedCacheEntries() {
  const names = await ownCacheNamesFromCaches();
  const indexed = new Set();
  const database = await openOwnership();
  if (database) {
    for (const entry of await readOwned(database)) indexed.add(entry.name);
    database.close();
  }

  // Keyed by cache name: the shell cache of a generation carries the marker,
  // and a content generation or the manifest slot carries its own.
  const marked = new Map();
  for (const name of names) {
    if (
      !name.startsWith(`${CACHE_ROOT}-shell-`) &&
      !name.startsWith(CONTENT_PREFIX) &&
      name !== MANIFEST_CACHE
    ) {
      continue;
    }
    try {
      const cache = await caches.open(name);
      const marker = await cache.match(OWNER_MARKER);
      if (marker) marked.set(name, Number(await marker.text()) || 0);
    } catch {
      // An unreadable cache is not proof of ownership.
    }
  }

  const entries = [];
  for (const name of names) {
    const generation = cacheGeneration(name);
    if (!generation) {
      if (marked.has(name)) entries.push({ name, at: marked.get(name) ?? 0 });
      continue;
    }
    const shellName = `${CACHE_ROOT}-shell-${generation}`;
    const at = marked.get(name) ?? marked.get(shellName) ?? 0;
    if (indexed.has(name) || marked.has(shellName)) entries.push({ name, at });
  }
  return entries;
}

async function ownedCacheNames() {
  return (await ownedCacheEntries()).map((entry) => entry.name);
}

function accessStamp(response) {
  const headers = new Headers(response.headers);
  headers.set(ACCESS_HEADER, String(Date.now()));
  return response.arrayBuffer().then(
    (body) =>
      new Response(body, {
        status: response.status,
        statusText: response.statusText,
        headers,
      })
  );
}

function isMarkerKey(key) {
  try {
    const pathname = new URL(key.url).pathname;
    return pathname === SHELL_MARKER || pathname === OWNER_MARKER;
  } catch {
    return false;
  }
}

/** Evict the least recently used entries, by the stamp every write carries. */
async function trimRuntime(cache) {
  const keys = (await cache.keys()).filter((key) => !isMarkerKey(key));
  const excess = keys.length - RUNTIME_LIMIT;
  if (excess <= 0) return;
  const stamped = [];
  for (const key of keys) {
    const hit = await cache.match(key);
    const at = hit ? Number(hit.headers.get(ACCESS_HEADER)) || 0 : 0;
    stamped.push({ key, at });
  }
  stamped.sort((left, right) => left.at - right.at);
  for (let index = 0; index < excess; index += 1) {
    await cache.delete(stamped[index].key);
  }
}

async function ensureRuntimeCache() {
  // No marker here: the runtime cache belongs to its shell generation, and the
  // budget below counts real entries only.
  return caches.open(RUNTIME_CACHE);
}

function isStorable(response) {
  return Boolean(response) && response.status === 200 && response.type !== 'opaque';
}

async function isUsable(response) {
  if (!response) return false;
  if (response.status !== 200 || response.type === 'opaque') return false;
  try {
    const body = await response.clone().arrayBuffer();
    return body.byteLength > 0;
  } catch {
    return false;
  }
}

function isContentPath(pathname) {
  return pathname.startsWith(CONTENT_PATH);
}

/** One content cache per generation: the name is the manifest's `pack`. */
function contentCacheName(fingerprint) {
  const safe = String(fingerprint ?? '')
    .replace(/[^a-zA-Z0-9]/g, '')
    .slice(0, 12);
  return safe ? `${CONTENT_PREFIX}${safe}` : null;
}

/**
 * The manifest shape the loader already refuses to use when it is wrong:
 * schema 1 or 2, a `pack` fingerprint, and levels whose resources name their
 * paths. Both schemas are accepted because a worker that outlives a deploy must
 * still read the generation its tab was served.
 */
function parseManifest(text) {
  try {
    const manifest = JSON.parse(text);
    if (!manifest || (manifest.schema !== 1 && manifest.schema !== 2)) return null;
    if (typeof manifest.pack !== 'string' || manifest.pack.length === 0) return null;
    if (!Array.isArray(manifest.levels)) return null;
    const paths = new Set([CONTENT_MANIFEST_PATH]);
    for (const level of manifest.levels) {
      if (!level || typeof level !== 'object') continue;
      if (level.pack && typeof level.pack.path === 'string') paths.add(level.pack.path);
      if (!Array.isArray(level.resources)) continue;
      for (const resource of level.resources) {
        if (resource && typeof resource.path === 'string') paths.add(resource.path);
      }
    }
    return { fingerprint: manifest.pack, paths };
  } catch {
    return null;
  }
}

let contentState = { fingerprint: '', paths: new Set(), at: 0 };

/**
 * The manifest, and with it the content generation every read is scoped to.
 *
 * Network first, always: the manifest is the one stable URL, so an answer from
 * the stored copy is allowed only when the network cannot answer. A stored
 * manifest is still a complete generation, and its content cache is on the
 * device, so the pair it selects stays consistent.
 */
async function currentContent() {
  if (contentState.fingerprint && Date.now() - contentState.at < MANIFEST_FRESH_MS) {
    return contentState;
  }
  const target = new URL(CONTENT_MANIFEST_PATH, self.location.origin).href;
  let text = null;
  try {
    const response = await fetch(
      new Request(target, { cache: 'no-store', credentials: 'same-origin' })
    );
    if (isStorable(response)) text = await response.text();
  } catch {
    text = null;
  }

  if (text) {
    const parsed = parseManifest(text);
    if (parsed) {
      try {
        const cache = await caches.open(MANIFEST_CACHE);
        await cache.put(
          target,
          new Response(text, {
            headers: { 'content-type': 'application/json; charset=utf-8' },
          })
        );
        await markContentOwner(cache);
      } catch {
        // The answer is still the network's; only the fallback copy is lost.
      }
      contentState = { fingerprint: parsed.fingerprint, paths: parsed.paths, at: Date.now() };
      return contentState;
    }
  }

  try {
    // Opening a cache creates it. A read must never leave an empty cache
    // behind: on this origin that would be a Memora cache with nothing in it.
    if (!(await caches.has(MANIFEST_CACHE))) return null;
    const cache = await caches.open(MANIFEST_CACHE);
    const held = await cache.match(target);
    if (held) {
      const parsed = parseManifest(await held.text());
      if (parsed) {
        contentState = { fingerprint: parsed.fingerprint, paths: parsed.paths, at: Date.now() };
        return contentState;
      }
    }
  } catch {
    // No usable manifest: content reads fail, they never guess.
  }
  return null;
}

async function markContentOwner(cache) {
  try {
    if (!(await cache.match(OWNER_MARKER))) {
      await cache.put(OWNER_MARKER, new Response(String(Date.now())));
    }
  } catch {
    // Ownership is a best effort marker; a lost write only means the sweep
    // cannot prove the cache, and it is then left alone.
  }
}

/**
 * Keep the generation in use and the one before it, exactly like the shell: a
 * tab that is still on the previous build keeps the resources it already has.
 * A read never uses the previous generation, because a read opens the cache
 * named by the manifest it just answered.
 */
async function sweepContent(keepName) {
  let names = [];
  try {
    names = (await caches.keys()).filter((name) => name.startsWith(CONTENT_PREFIX));
  } catch {
    return;
  }
  if (names.length <= 2) return;
  const stamped = [];
  for (const name of names) {
    const cache = await caches.open(name);
    const marker = await cache.match(OWNER_MARKER);
    // Only a marked cache is ours. Another app on this origin that happens to
    // use a similar name is left alone.
    if (!marker) continue;
    stamped.push({ name, at: Number(await marker.text()) || 0 });
  }
  if (stamped.length <= 2) return;
  stamped.sort((left, right) => right.at - left.at);
  const keep = new Set([keepName]);
  const previous = stamped.find((entry) => entry.name !== keepName);
  if (previous) keep.add(previous.name);
  for (const entry of stamped) {
    if (keep.has(entry.name)) continue;
    await caches.delete(entry.name);
    await forgetOwnedCache(entry.name);
  }
}

function contentGone() {
  return new Response('Not found', {
    status: 404,
    headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' },
  });
}

function contentUnavailable() {
  return new Response('Unavailable', {
    status: 503,
    headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' },
  });
}

/**
 * A content resource, read once and kept under the generation that named it.
 *
 * - A path the manifest names and the generation cache holds is a hit: the name
 *   is the hash, so the body is the body and nothing is revalidated.
 * - A 200 for a named path is stored once, in the same single transaction.
 * - A 404, a 5xx, an unparsable answer, or a path the manifest does not name is
 *   a failure. Nothing is stored for it and the answer itself says `no-store`,
 *   so neither this cache nor the browser's can keep it as a hit.
 */
async function handleContent(request, event) {
  const url = new URL(request.url);
  const content = await currentContent();
  if (!content) return contentUnavailable();

  const name = contentCacheName(content.fingerprint);
  const named = content.paths.has(url.pathname);
  if (named && name) {
    try {
      const cache = await caches.open(name);
      const hit = await cache.match(url.href);
      if (hit) return hit;
    } catch {
      // An unreadable cache is a miss, not an error.
    }
  }

  let response = null;
  try {
    response = await fetch(request);
  } catch {
    response = null;
  }

  if (named && name && response && response.status === 200 && response.type !== 'opaque') {
    try {
      const cache = await caches.open(name);
      await cache.put(url.href, response.clone());
      await markContentOwner(cache);
      event.waitUntil(sweepContent(name));
      // The page's budget manager is the one caller of the sweep; it cannot see
      // this write by itself, so tell it. Best effort: no client, no message.
      notifyContentWritten(name);
    } catch (error) {
      console.warn('Memora content cache write failed:', error);
    }
    return response;
  }

  if (response && response.status >= 400 && response.status < 500) return contentGone();
  return contentUnavailable();
}

/**
 * Tell every open page that a content resource was stored, so the budget manager
 * can check the room it was stored in. Best effort, fire and forget: a page that
 * is not there is not an error, and a failed post never fails the read.
 */
function notifyContentWritten(cache) {
  try {
    const clients = self.clients;
    if (!clients || typeof clients.matchAll !== 'function') return;
    clients.matchAll({ includeUncontrolled: true, type: 'window' }).then(
      (list) => {
        for (const client of list) {
          try {
            client.postMessage({ type: 'MEMORA_CONTENT_WRITTEN', cache });
          } catch {
            // A client that closed between matchAll and post is not an error.
          }
        }
      },
      () => {}
    );
  } catch {
    // No clients API in this worker: nothing to tell.
  }
}

/**
 * The first level's pack, from the manifest, so a cold start with no network
 * still teaches A1. Best effort: a missing pack only means the first online
 * screen fills it, and it never fails an install.
 */
async function warmContent() {
  const content = await currentContent();
  if (!content) return;
  const name = contentCacheName(content.fingerprint);
  if (!name) return;
  try {
    const cache = await caches.open(name);
    for (const url of CONTENT_WARM_URLS) {
      if (!content.paths.has(url)) continue;
      if (await cache.match(url)) continue;
      try {
        const response = await fetch(
          new Request(new URL(url, self.location.origin).href, {
            cache: 'reload',
            credentials: 'same-origin',
          })
        );
        if (isStorable(response)) await cache.put(url, response.clone());
      } catch {
        // Best effort per resource.
      }
    }
    await markContentOwner(cache);
    await sweepContent(name);
  } catch {
    // Content warming never fails an install.
  }
}

async function precacheShell() {
  if (await caches.has(SHELL_CACHE)) {
    const existing = await caches.open(SHELL_CACHE);
    if (await existing.match(SHELL_MARKER)) return;
    // A previous attempt died part way through. Never install on top of it.
    await caches.delete(SHELL_CACHE);
  }

  const cache = await caches.open(SHELL_CACHE);
  const critical = new Set(CRITICAL_URLS);
  try {
    const urls = Array.from(new Set(['/', '/index.html', ...PRECACHE_URLS])).filter(
      (url) => !isContentPath(new URL(url, self.location.origin).pathname)
    );
    for (const url of urls) {
      const required = critical.has(url) || url === '/' || url === '/index.html';
      try {
        const target = new URL(url, self.location.origin).href;
        const response = await fetch(
          new Request(target, { cache: 'reload', credentials: 'same-origin' })
        );
        if (!isStorable(response)) {
          throw new Error(`precache failed: ${url} (${response.status})`);
        }
        await cache.put(url, response.clone());
        if (required && !(await isUsable(await cache.match(url)))) {
          throw new Error(`precache left no usable copy: ${url}`);
        }
      } catch (error) {
        // Only the critical manifest is fatal: a missing icon or an optional
        // font must not stop a shell that can still boot and look right.
        if (required) throw error;
      }
    }
    await cache.put(OWNER_MARKER, new Response(String(Date.now())));
    await cache.put(SHELL_MARKER, new Response(String(Date.now())));
    await ensureRuntimeCache();
    await rememberOwnedCache(SHELL_CACHE);
    await rememberOwnedCache(RUNTIME_CACHE);
    await warmContent();
  } catch (error) {
    // Leave nothing behind, so the next attempt repairs instead of resuming.
    await caches.delete(SHELL_CACHE);
    throw error;
  }
}

/**
 * Delete every generation except this build and the one it replaced, and report
 * whether a previous generation was kept. That pair is the whole version story:
 * a tab that stayed open across the update still has its own assets, and the
 * next activation removes them.
 */
async function deleteSupersededCaches() {
  const entries = await ownedCacheEntries();
  const newest = new Map();
  for (const entry of entries) {
    const generation = cacheGeneration(entry.name);
    if (!generation) continue;
    newest.set(generation, Math.max(newest.get(generation) ?? 0, entry.at));
  }
  newest.set(BUILD_VERSION, Number.MAX_SAFE_INTEGER);

  const ranked = [...newest.entries()].sort((left, right) => right[1] - left[1]);
  const keep = new Set([BUILD_VERSION]);
  const previous = ranked.find(([generation, at]) => generation !== BUILD_VERSION && at > 0);
  if (previous) keep.add(previous[0]);

  for (const entry of entries) {
    const generation = cacheGeneration(entry.name);
    if (generation) {
      if (!generation || keep.has(generation)) continue;
      await caches.delete(entry.name);
      await forgetOwnedCache(entry.name);
    }
  }
  // These exact names were created by Memora before the v4 cache root. No
  // prefix sweep beyond our own names: another app's caches are left alone.
  for (const name of LEGACY_CACHES) {
    await caches.delete(name);
  }
  return Boolean(previous);
}

async function shellReadiness() {
  const cache = await caches.open(SHELL_CACHE);
  const complete = await cache.match(SHELL_MARKER);
  const missing = [];
  for (const url of CRITICAL_URLS) {
    if (!(await isUsable(await cache.match(url)))) missing.push(url);
  }
  return { ready: Boolean(complete) && missing.length === 0, missing };
}

self.addEventListener('install', (event) => {
  event.waitUntil(precacheShell());
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const previousKept = await deleteSupersededCaches();
      // Never claim tabs that are still on the previous build: their next
      // navigation is what moves them onto one coherent shell.
      if (!previousKept) await self.clients.claim();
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
        const generation = contentState.fingerprint;
        const contentName = contentCacheName(generation);
        const content = contentName ? await caches.open(contentName) : null;
        const [shellEntries, runtimeEntries, readiness, contentEntries] = await Promise.all([
          shell.keys().then((keys) => keys.length),
          runtime.keys().then((keys) => keys.filter((key) => !isMarkerKey(key)).length),
          shellReadiness(),
          content
            ? content.keys().then((keys) => keys.filter((key) => !isMarkerKey(key)).length)
            : Promise.resolve(0),
        ]);
        event.ports[0].postMessage({
          version: BUILD_VERSION,
          shellCache: SHELL_CACHE,
          runtimeCache: RUNTIME_CACHE,
          shellEntries,
          runtimeEntries,
          runtimeLimit: RUNTIME_LIMIT,
          ready: readiness.ready,
          missing: readiness.missing.length,
          critical: CRITICAL_URLS.length,
          contentCache: contentName ?? '',
          contentEntries,
          generation,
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

function plainOffline() {
  return new Response('Offline', {
    status: 503,
    headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' },
  });
}

/**
 * A URL the app itself answers with its one document: an SPA route, not a file.
 *
 * Expo Router moves the browser to /home, /review, /settings and so on, and all
 * of them are rendered by the same shell. Only checking `/` and `/index.html`
 * meant a reload of any in-app route offline fell through to the fallback even
 * though the shell, and every bundle it needs, was cached.
 */
function isAppDocumentPath(pathname) {
  const path = pathname.replace(/\/+$/, '');
  if (path === '' || path === '/index.html') return true;
  const last = path.slice(path.lastIndexOf('/') + 1);
  return last.length > 0 && !last.includes('.');
}

/**
 * The runtime cache holds only what the shell does not: one copy of every
 * response, never a second document or a second copy of a precached asset. The
 * audit found the two caches duplicating the document and the entry bundle on
 * every navigation.
 */
async function cacheFor(request, response) {
  if (!isStorable(response)) return;
  if (request.headers.get('range')) return;
  if (request.mode === 'navigate') return;
  const url = new URL(request.url);
  if (isAppDocumentPath(url.pathname)) return;
  if (isContentPath(url.pathname)) return;
  if (PRECACHE_INDEX.has(url.pathname)) return;
  const cache = await ensureRuntimeCache();
  await cache.put(request, await accessStamp(response));
  await trimRuntime(cache);
}

async function touchRuntime(cache, request, response) {
  await cache.put(request, await accessStamp(response));
  await trimRuntime(cache);
}

async function handleRequest(request, event) {
  const url = new URL(request.url);
  const navigation = request.mode === 'navigate';

  if (isContentPath(url.pathname)) return handleContent(request, event);

  let response = null;
  try {
    response = await fetch(request);
  } catch {
    response = null;
  }

  if (response) {
    // The response is the network's, whatever the cache does with it. A quota
    // error is logged and dropped; it is never allowed to become a 503.
    try {
      await cacheFor(request, response.clone());
    } catch (error) {
      console.warn('Memora cache write failed:', error);
    }
    if (!response.ok) {
      // A deployment that dropped a hashed asset, or a transient 5xx, must not
      // beat bytes this tab already holds: a cached copy keeps an open tab on a
      // coherent shell until its next navigation (STAB-021).
      const held = await caches.match(request);
      if (held) return held;
    }
    return response;
  }

  const runtime = await ensureRuntimeCache();
  const exact = await runtime.match(request);
  if (exact) {
    event.waitUntil(touchRuntime(runtime, request, exact.clone()).catch(() => undefined));
    return exact;
  }

  if (navigation) {
    if (isAppDocumentPath(url.pathname)) {
      const shell = await caches.open(SHELL_CACHE);
      const document = await shell.match('/');
      if (document) return document;
    }
    return offlineResponse();
  }

  const shell = await caches.open(SHELL_CACHE);
  const precached = await shell.match(request);
  if (precached) return precached;
  return plainOffline();
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  // The worker and its build metadata are control-plane files. Serving either
  // from a cache would make the next update impossible.
  if (url.pathname === '/sw.js' || url.pathname === '/sw-meta.json') return;

  event.respondWith(handleRequest(request, event));
});
