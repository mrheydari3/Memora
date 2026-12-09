# Phase 6 — the service worker

**Status:** implemented. The cache is now three separate jobs with one rule each,
content is served from a cache named by the manifest it belongs to, the duplicate
copy the audit found is gone, and a 404 on a content file can no longer be stored
as a hit.

**Branch:** `feat/ace-6-sw`, from `origin/main` @ `c4bea72` (Phase 5).

---

## 1. Every URL class and its rule

The worker sees one origin. Each class below has exactly one rule
(`public/sw.js`):

| Class | Example | Rule | Store |
| --- | --- | --- | --- |
| Document, app routes | `/`, `/home`, `/session`, `/settings` | network first; a failed fetch answers the shell document | shell cache, written once at install |
| Shell assets | `/assets/entry-<hash>.js`, `/fonts/*`, icons | cache first from the shell; the shell is filled at install | shell cache |
| Content manifest | `/content/v1/manifest.json` | **network first, always**; the stored copy is used only when the fetch fails | `memora-v4-manifest` |
| Content resource | `/content/v1/a1/0001-0024-<hash>.json`, `/content/v1/a1/all-0586-<hash>.json` | **cache first, never revalidated**; a miss fetches once and stores | `memora-v4-content-<pack12>` |
| Other same-origin GET | any other path | network first, bounded cache | `memora-v4-runtime-<version>` |
| Control plane | `/sw.js`, `/sw-meta.json` | not intercepted at all | — |
| Other origins | — | not intercepted at all | — |

A content resource is immutable because its name is its hash. The worker never
sends a revalidating request for one: a stored body answers immediately, and
only a miss reaches the network. The manifest is the one stable URL, so it is
never answered from the store while the network can answer at all.

## 2. Cache names

| Name | Contents | Lifetime |
| --- | --- | --- |
| `memora-v4-shell-<build>` | document, entry bundle, fonts, icons, manifest.json, two markers | until two builds later |
| `memora-v4-runtime-<build>` | responses the shell does not hold; 80 entries, LRU | with its shell |
| `memora-v4-manifest` | the last manifest answer, one entry | until offline is turned off; overwritten on every deploy |
| `memora-v4-content-<pack12>` | the resources of **one content generation**; `pack12` is the first 12 hex of the manifest's `pack` | current and the one before it |

`<build>` is the stamp of the whole export (`scripts/service-worker-build.mjs`,
`buildCacheVersion`). `<pack12>` is content, not code: a deploy that changes only
cards keeps the same shell caches and swaps only the content generation.

Every cache carries `/__memora-cache-owner__`. Turning offline off in Settings
deletes the shell, runtime, manifest and content caches that carry the marker and
nothing else, so a look-alike name from another app on the same origin survives.

## 3. The atomic part: one generation per read

The mechanism is a **generation cache name, chosen by the manifest the read just
answered**. There is no swap at activate and no revalidation at read:

1. `currentContent()` (`public/sw.js`) fetches the manifest with `cache:
   'no-store'`. A 200 that parses (schema 1, a `pack` string, levels with paths)
   replaces both the in-memory state and the stored copy. A failed fetch falls
   back to the stored manifest, which is a complete generation, not a partial
   one.
2. The cache name for every content read is `memora-v4-content-<pack12>` taken
   from that same object.
3. A resource is served from that cache only when the manifest names its path.
   A body the manifest does not name is never returned as a hit and never stored.

So a read cannot see a manifest from generation N and a resource from generation
N+1: the generation is in the cache key, and the key comes from the manifest of
the same read. When a new manifest arrives, its generation starts empty and is
filled on demand; the older generation is kept for a tab still running it, and
the one before that is deleted. The in-memory answer is reused for 5 s
(`MANIFEST_FRESH_MS`) so a session that reads six resources fetches the manifest
once; a navigation always asks the network again, so a deploy is never hidden
longer than one navigation.

The content-addressed names are a second, independent guard: even if a stale
body were somehow under a current name, its SHA-256 would not match the manifest
entry for that path, and `services/content/delivery.ts` refuses it.

## 4. The 404 rule

A content request that the manifest names, when the network answers 404 or any
other 4xx, returns **404 with `Cache-Control: no-store`** and stores nothing. A
network failure returns **503 with `no-store`** and stores nothing. A path the
manifest does not name is never returned as a document or as the shell; the
loader sees a status that is not 200 and reports `http` or `network`. Neither
this cache nor the browser's HTTP cache can keep the answer as a hit.

`scripts/serve-dist.mjs` now answers 404 for a missing file-like path (a path
under `/content/` or with a dot in its last segment), so the case is reachable in
the test build; before, every miss returned `index.html` with 200.

## 5. The duplicate caching the audit found — before and after

Measured with `scripts/sw-cache-measure.mjs` on the same export: install through
Settings → Offline cache, reload, then six full navigations
(`/home`, `/review`, `/practice`, `/settings`, `/profile`, `/statistics`).
Chromium.

| | Before | After | Change |
| --- | --- | --- | --- |
| shell cache | 21 entries · 5,720,241 B | 20 entries · 5,581,388 B | −138,853 B |
| runtime cache | 17 entries · 5,601,645 B | 1 entry · 13,717 B | −5,587,928 B |
| manifest cache | — | 2 entries · 45,869 B | new |
| content cache | — | 2 entries · 139,188 B | new |
| **entries** | **38** | **25** | **−13** |
| **bytes** | **11,321,886** | **5,780,162** | **−5,541,724 (−49%)** |
| stored under two names | 9 URLs · 5,510,501 B | 1 URL · 26 B | −5,510,475 B |

The 26 B that are still stored twice is the owner marker, which is bookkeeping,
not a body. The content pack and the manifest moved out of the shell into caches
of their own, so they are counted once each.

The rule that removes the duplication: `cacheFor` (`public/sw.js`) refuses to
write a navigation, an app route, a content path, or any URL already in the
shell's precache list. The runtime cache now holds only what the shell does not.

`tests/boot/phase7-cache.spec.ts` still pins the 80-entry budget, and now drives
it with a real chunk the shell does not carry (`/_expo/static/js/web/…`), because
a precached URL is no longer stored twice. The assertions are unchanged.

## 6. Entry cost

| | Before | After | Change |
| --- | --- | --- | --- |
| `sw.js`, raw | 19,019 B | 29,850 B | +10,831 B |
| `sw.js`, gzip | — | 9,145 B | — |
| entry chunk, raw | 3,964,889 B | 3,965,211 B | +322 B |
| entry chunk, gzip | 959,679 B | 959,758 B | **+79 B** |

The entry chunk moved only because `services/offline.ts` now claims the manifest
and content caches when offline is turned off (three string comparisons). The
worker is a separate file and is not part of the entry chunk.

## 7. Proof

### 7.1 Two deploys, one origin, no mixed state

`tests/e2e/phase6-deploy.spec.ts` builds a second deploy from the export: the
document changes (so the shell version changes), and the first A1 card changes in
both its 24-card resource and the level pack (so the resource names, the hashes
and the manifest `pack` change). It installs build A through the product path,
then serves build B on the same origin.

Result, Chromium and WebKit: the worker reports B's version, B's shell cache and
B's content generation; the served manifest is B; **every body in every content
cache hashes to an entry one of the two manifests names** (no unknown body), and
**each content cache holds exactly one generation** (no mixed state); the card
the app fetches after the deploy carries B's marker.

### 7.2 Offline deep links

Same file: a real session is started, `/session` and `/settings` are reloaded
with the network off. Both answer 200, both launch, neither shows the offline
page, and the URL stays on the route — Chromium and WebKit.

### 7.3 A cold start with no network

Same file: the first A1 card's `fa` appears in **no** file under
`dist/_expo/static/js/web` (10 files checked, zero matches), so the bundle holds
no card text. With the network off, `/session` reloads, the session resumes, the
step card is found in the precached A1 pack, and its `en` is the heading on
screen. A `fetch` of the pack with the network off answers 200, and the raw
`memory:v4:root` string is byte-identical before and after that read. The
scheduling fields (`due`, `stability`, `difficulty`, `state`, `reps`, `lapses`,
`scheduledDays`, `elapsedDays`) of every memory record are equal across the
offline reload.

### 7.4 The missing content file

Same file: `fetch('/content/v1/a1/0001-0024-0000000000000000.json')` answers
**404**, with `Cache-Control: no-store`, with no HTML from the shell, and
`caches.match` finds nothing for it. The real pack, fetched straight after,
answers 200 and is in the cache. Chromium and WebKit.

### 7.5 Unit and worker tests

`services/offline-sw.test.ts` runs the real worker in `node:vm` (18 tests). The
eleven new ones:

| Test | What it pins |
| --- | --- |
| P6-1 | a named resource is fetched once, then served with **no** second request |
| P6-2 | a 404 is a failure, `no-store`, and nothing is stored for it |
| P6-3 | a path the manifest does not name is never stored, even on a 200 |
| P6-4 | a new manifest selects a new generation; generation A's body is not served under B; A's cache is kept |
| P6-5 | a failed manifest fetch still serves a stored generation from its own cache |
| P6-6 | a document and a precached asset are **not** copied into the runtime cache |
| P6-7 | the content sweep keeps the current generation and one predecessor |
| P6-8 | a content read with no network and no stored copy answers 503 and stores nothing |
| P6-9 | the status message reports the generation and the cache the reads use |
| P6-10 | an indexed previous generation survives activation (the sweep reads the index, not only the markers) |
| P6-11 | a manifest read that fails leaves **no** empty cache behind (a read never creates a cache on this origin) |

`scripts/service-worker-build.test.mjs` now pins the split: the A1 pack is in the
content warm list, never in the shell precache, never critical.

## 8. Lifecycle and failure

Unchanged from the earlier worker: install fills and verifies the shell and never
calls `skipWaiting`; the app activates a waiting worker on the next launch and
reloads once; activation deletes all but this build and the one it replaced and
does not claim tabs still on the old build. Content warming at install fetches
the manifest, then the first level's pack, into the generation cache. It is best
effort: a failure never fails the install, and there is no retry loop — the first
online screen fills what is missing. A content read failure is a value with a
status, never an exception.

## 9. What is not here

- No new dependency.
- No change to the store shape, so still no migration code.
- No UI change; the Settings screen reads the same status message, with three new
  fields it ignores.
- No change to the logo or the Nocturne Focus tokens.
