# Phase 2 — remote vocabulary delivery

**Status:** implemented. Generated resources are in the build, served from the
Vercel CDN with immutable headers, and the loader that reads them has unit tests
for integrity, retry, single flight and total failure. The bundle is unchanged in
role: it still holds every entry and is still the fallback, so the app behaves
exactly as before if every fetch fails.
**Branch:** `feat/ace-2-delivery`, from `origin/main` @ `8eb0e6d`.

---

## 1. Pre-step: lesson progress is an address too

`services/storage/schema.ts:507-514` no longer resolves a `state.lessons` key
against the curriculum. A key is checked for shape (`isRecordId`), the same rule
Phase 1 applied to word ids, so a lesson that is renamed, removed or not fetched
yet keeps its progress instead of making the whole root look corrupt.

Screens that cannot resolve a lesson already render nothing for it
(`app/lesson/[id].tsx`, `app/unit/[id].tsx`, `app/(tabs)/learn.tsx`); no copy or
layout changed. The row is kept, exported and restored, which is the rule the
later phases need.

Pinned by `services/storage/lesson-progress.test.ts` (4 tests): validation,
chunked save + hydration, backup + restore, and malformed keys still refused.

---

## 2. What the build generates

`npm run build:web` is now:

```
expo export --platform web
  → node --import ./scripts/ts-resolve.mjs scripts/build-vocabulary-resources.mjs
  → node scripts/stamp-service-worker.mjs
```

`scripts/ace-content.mjs` is the planner (pure; no clock, no network, so the same
content gives byte-identical files for ever). `scripts/build-vocabulary-resources.mjs`
is the CLI that writes `dist/content/v1/**`.

One card is the entry, both example sentences and the stored span of each
sentence — copied from the pack and `data/englishVocab/grammar.ts`, never
recomputed:

```json
{
  "id": "en-a1-0001",
  "level": "a1",
  "en": "hi",
  "fa": "سلام",
  "examples": ["Hi, I'm Sara and I live in Tehran.", "Hi Ben, how was your weekend?"],
  "spans": [
    { "pos": "interjection", "start": 0, "end": 2 },
    { "pos": "interjection", "start": 0, "end": 2 }
  ]
}
```

The card files are grouped by level, in curriculum order, at **24 cards per
resource** — two lessons, so no lesson ever spans two requests, and a coherent
100-card pool costs at most 5 requests. This is the audit's shape; the measurement
below confirms it is still the right one with the larger payload (a 24-card
resource is ~6 KB raw, well under the point where a different size would help). A
whole-level **pack** ships beside the resources as the overflow path for a
selector that scatters across a level.

262 files, 3,284,063 B on disk (1,626,054 B of resources + 1,612,153 B of level
packs, which duplicate the same cards + 45,856 B manifest).

---

## 3. The manifest

`/content/v1/manifest.json` is the only stable URL in the family and the only
thing a client needs before it can ask for a resource.

```json
{
  "schema": 1,
  "cardSize": 24,
  "pack": "<sha256 over every level, resource hash and pack hash>",
  "levels": [
    {
      "code": "a1",
      "cards": 586,
      "resources": [
        {
          "path": "/content/v1/a1/0001-0024-<hash12>.json",
          "from": 1, "to": 24, "cards": 24,
          "bytes": 6072, "sha256": "<64 hex>"
        }
      ],
      "pack": { "path": "/content/v1/a1/all-0586-<hash12>.json", "from": 1, "to": 586, "cards": 586, "bytes": 139182, "sha256": "<64 hex>" }
    }
  ]
}
```

No timestamp: the manifest is a function of the content alone. The card-to-resource
lookup is arithmetic (`level = id.slice(3,5)`, `n = +id.slice(6)`, then the
`from`/`to` range), so the manifest is needed for integrity and versioning, not
for routing.

---

## 4. Measured bytes (local build of this branch)

| Level | Cards | Resources | Resource raw min / avg / max | Resource gzip min / avg / max | Pack raw | Pack gzip |
|---|---:|---:|---|---|---:|---:|
| A1 | 586 | 25 | 2,312 / 5,620 / 6,072 | 849 / 1,741 / 1,923 | 139,182 | 31,831 |
| A2 | 884 | 37 | 4,848 / 6,015 / 6,487 | 1,591 / 1,910 / 2,084 | 220,601 | 52,851 |
| B1 | 1,452 | 61 | 3,101 / 6,170 / 6,657 | 1,143 / 1,990 / 2,233 | 373,018 | 90,849 |
| B2 | 1,903 | 80 | 1,830 / 6,489 / 7,103 | 750 / 2,161 / 2,455 | 514,732 | 129,740 |
| C1 | 1,255 | 53 | 1,924 / 6,934 / 7,805 | 789 / 2,366 / 2,701 | 364,620 | 95,148 |
| Manifest | — | 1 | 45,856 | 14,928 | — | — |

**One card costs ~257 B raw and ~83 B gzip**, carried in a request of ~6.2 KB raw
/ ~2.0 KB gzip that brings 24 cards. The smallest resource is the tail of a
level (1,830 B for the last B2 chunk); the A1 pack that the worker precaches is
139,182 B raw / 31,831 B gzip for all 586 beginner cards.

Entry chunk after this phase: **3,925,715 B raw / 949,013 B gzip / 732,933 B
brotli**, against `8eb0e6d`'s 3,919,606 / 946,999 / 731,403 — **+2,014 B gzip**
for the loader and the seam. Nothing was removed from the bundle in this phase.

---

## 5. CDN headers and cache busting

`vercel.json` sets, for the generated files only:

| Path | `Cache-Control` |
|---|---|
| `/content/v1/a1/(.*)` … `/content/v1/c1/(.*)` | `public, max-age=31536000, immutable` |
| `/content/v1/manifest.json` | `public, max-age=0, must-revalidate` |

A content change works like this:

1. the file's bytes change, so its SHA-256 changes, so its **name** changes
   (`0001-0024-<hash12>.json`);
2. the manifest changes (new `sha256`, `bytes` and `pack`), and it is the only URL
   that may be cached stale — `must-revalidate` makes the browser ask;
3. the old file stays valid at its old URL for any client that still holds the old
   manifest, so a deploy never breaks a session that is mid-flight;
4. nothing is ever deleted in place, and no two content versions can collide.

There is no Function, no database and no paid service: the export is still a
static directory.

---

## 6. The loader

`services/content/delivery.ts` — `createContentDelivery()` plus the app's one
instance `contentDelivery`.

| Rule | How |
|---|---|
| Abortable | every request gets an `AbortController` and an 8 s timer; the timer is cleared in `finally` |
| Integrity | SHA-256 of the body must equal the manifest's, or the body is refused |
| One retry | a failed or mismatched attempt is repeated **once**; a second failure is the result |
| Single flight | one promise per path; a second caller joins it, and a loaded path is served from memory |
| No polling | nothing schedules itself; each path is fetched at most twice, ever |
| States | `stateOf(path)` → `not-requested`, `loading`, `ready`, `failed` |
| Failures are values | `{ status: 'failed', reason: 'network' \| 'http' \| 'timeout' \| 'integrity' \| 'shape' \| 'unsupported' }` |

`loadCards(ids)` reads the manifest once, maps each id to its resource, fetches
each needed resource once, and returns `{ status, cards, unresolved }`. A
resource that answers 24 cards caches all 24: the next 23 readers cost nothing.

---

## 7. The seam and the fallback

`services/content/vocabulary.ts` gained `resolveCardsWithDelivery(ids, memory)`
and `deliveredEntry(card)`. It returns the Phase 1 shape plus `source:
'delivered' | 'bundle' | 'none'`, so the record is always returned and the entry
comes from the CDN when it verifies, from the bundle otherwise.

No screen calls it yet: every screen is synchronous and the bundle holds every
entry, so this phase keeps the app identical and adds no boot request. The
manifest read belongs here too — it is implemented (`loadManifest`, single
flight, cached for the life of the page) but it starts on the first real content
read, not at boot, because a boot fetch would add a request on a dev server that
serves no content and would put a 404 in the console of every e2e run. Phase 3
owns that boot read, when the bundle stops carrying content.

**Installed app, cold, offline:** the worker precaches the A1 level pack at
install (`scripts/service-worker-build.mjs` `contentPrecacheUrls`, 19 precached
paths now). It is best effort — never in the critical set — so content can never
block registration, and an installed app can still teach A1 with the network
gone.

---

## 8. Tests

New, 26 tests:

- `services/content/resources.test.ts` (7): ids dense/unique/level-matched in
  bundle order; every card keeps both examples and the stored spans; the manifest
  names each file with its real bytes and hash; resources are lesson aligned and
  ≤ 24 cards; two builds are byte-identical; an edited sentence moves the path and
  the pack hash; a gap, a duplicate or a foreign id stops the build.
- `services/content/delivery.test.ts` (13): manifest loaded once; 3 ids in one
  resource cost one request; a loaded resource is never re-requested; concurrent
  readers share one in-flight request; a mismatched body is refused after exactly
  one retry; a 502 is retried and succeeds; two failures return a failed result
  and never throw; a request that never answers times out; the manifest shape is
  checked; states move `not-requested → loading → ready`; the seam uses a
  delivered card; every fetch failing gives exactly the bundled result; a
  delivered card keeps its two examples and both spans.
- `services/storage/lesson-progress.test.ts` (4): the pre-step.
- `scripts/service-worker-build.test.mjs` (+2): the A1 pack joins the precache
  and never the critical set; no manifest means no content in the precache.

Suite: **713 passing, 0 failing** (was 687). Nothing skipped, nothing weakened.
`docs/e2e-known-red.md` is unchanged and those specs are still pre-existing red.

---

## 9. What this phase does not do

- It does not remove vocabulary from the bundle. The entry chunk grows by 2 KB.
- It does not fetch anything at boot, and it adds no UI state.
- It does not change the service worker's fetch policy: content travels through
  the existing network-first, cache-everything runtime cache. A cache-first,
  immutable content cache is Phase 6.
- It does not add a selector or a 100-card pool (Phases 3 and 4).
