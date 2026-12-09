# Phase 5 — prefetch

**Status:** implemented. An idle first screen now fills the on-device store from
the CDN, and a cold start with the network off opens a session with the stored
cards. The bundle is still complete, so a device that never prefetches behaves
exactly as it did.

**Branch:** `feat/ace-5-prefetch`, from `origin/main` @ `4c4fc45` (Phase 4),
rebased on `d1386d6` (vocabulary R1) before merge. R1 keeps every id and level, so
nothing in this phase needed to change for it.

---

## 1. What is fetched

`/content/v1/manifest.json` first, then the **24-card resources** that cover the
cards the ranking wants:

- the ranking is the Phase 4 one, unchanged: `rankOfflineCards({ state, now,
  target: 100 })` (`services/content/offlineSelection.ts:102`);
- each ranked id maps to its resource by the manifest's own `from`/`to` ranges
  (`services/content/prefetch.ts:87`, `resourceFor`);
- the resources are taken **in rank order** (`prefetch.ts:108`, `planResources`),
  so the first request brings the cards closest to the top of the list.

Nothing else is fetched: no level pack, no other level, no audio, no manifest
poll. One run costs **1 manifest request + at most 5 resource requests** = 6
requests, and each body may be retried once by the Phase 2 loader, so the hard
worst case is 12 requests per page life.

Ids the manifest does not name (a rebuilt pack, a removed card) are skipped, never
requested. Nothing in this path knows how long the curriculum is: the size comes
from the ranking and the ranges from the manifest.

## 2. When it runs

`useContentPrefetch` (`services/content/useContentPrefetch.ts:61`), called on Home
(`app/(tabs)/home.tsx:74`).

| Condition | Effect |
|---|---|
| no learning state loaded yet | wait |
| a session is active when scheduling **or** when the run starts | no run |
| `navigator.onLine === false` | no run |
| `connection.saveData === true`, or `effectiveType` is `slow-2g` / `2g` | no run |
| otherwise | `requestIdleCallback(run, { timeout: 2000 })`; a plain 1.5 s timer where that API is missing (Safari, native) |
| unmount | the scheduled callback is cancelled, and the run stops between resources |

The run is not in the first paint: it starts after an idle callback, and never
while a session exists. It is also not repeated in a page life: one attempt.
The session path still seeds the store from the bundle (Phase 4) and makes no
request at all.

## 3. What it writes, and by which rule

Prefetch is a **caller** of the Phase 3 store, never a second writer:

- one `contentRepository.put(cards)` (`prefetch.ts:193`), so one read-write
  transaction, so Phase 3's cap and clamp hold exactly as before;
- the same installed policy: prefetch never calls `setContentPolicy`, so the
  predictive policy Phase 4 installs decides what leaves. The store keeps the cap;
- only cards the ranking keeps are put: a resource may run past the target, and
  writing those would evict a wanted card for an unwanted one;
- **nothing is written until the whole batch is ready** — a resource that fails
  stops the run before the `put`, so a partial batch never replaces a store the
  learner already has.

Prefetch reads the store once (`list()`) and fetches only for ranked cards it does
**not** hold. A device that already holds the ranked 100 spends one read and zero
requests.

## 4. The ceiling

Every number is in `services/content/prefetch.ts:45-49` and enforced there:

| Ceiling | Value | Where it is measured |
|---|---|---|
| resources per run | **5** (`PREFETCH_RESOURCES`) | plan length, `prefetch.ts:108` |
| declared bytes per run | **65,536 B** (`PREFETCH_BYTES`) | sum of `resource.bytes` from the manifest, before any request |
| free browser quota to start | **33,554,432 B** (`PREFETCH_MIN_FREE_BYTES`) | `navigator.storage.estimate()` → `quota − usage`, once per run, before the first resource request |
| store cards | **100** (unchanged, Phase 3) | the store's own transaction |

Five resources are 120 cards. The shipped A1 resources are 5,670 to 6,072 B, so
five are ~29 KB raw, and the manifest the run reads first is 45,856 B raw: one
run moves ~75 KB before compression, ~23 KB gzip. The byte ceiling matters for
the future, not today — if a level's resources grow, the plan stops instead of
turning one run into a megabyte.

The store holds 100 cards at ~250 B raw each, about 25 KB. A run therefore adds
at most 25 KB to a store that is already capped, and it needs 32 MiB of free quota
before it starts, so prefetch cannot be what pushes either the store or the
browser into eviction.

## 5. Failure and backoff

Failure is silent and harmless: every branch returns a value
(`PrefetchResult`, `prefetch.ts:57`), nothing throws, nothing renders, nothing is
reported to the learner.

| Case | Result | Store |
|---|---|---|
| offline / DNS / 503 on the manifest | `failed: network` or `http` | unchanged |
| 404 on a resource | `failed: http` | unchanged (no partial batch) |
| body fails integrity, shape or timeout | `failed: integrity` / `shape` / `timeout` | unchanged |
| quota below the floor | `skipped: quota` | unchanged, no resource request |
| `navigator.storage.estimate()` unavailable or throwing | the run continues | — |
| the store refuses the write (quota, abort, blocked) | `failed: store` | unchanged |
| everything already held | `skipped: already-held` | unchanged, no request |

**Backoff is one attempt per page life.** There is no timer, no queue and no
polling in this path: one idle callback, at most five resource requests, then the
hook's flag is set and nothing is scheduled again. A failed run is not retried
until the next cold start, which starts from a fresh budget. The only retry
anywhere is the Phase 2 loader's single retry of a body, which prefetch inherits
and does not multiply.

## 6. Cold offline start, measured

`tests/e2e/offline-prefetch.spec.ts` runs against the built export (it starts its
own `dist` server), in Chromium and in WebKit, with the real service worker and
the real switch:

1. the shell is cached through Settings → Offline & install, then the page is
   reloaded so the worker controls it;
2. Home is left idle: the store fills to 100 cards from the CDN;
3. the stored card's `en`/`fa` are asserted equal to the bundle's for the same id;
4. a scheduled review starts, the browser goes **offline**, and `/session` is
   reloaded;
5. the session heading is the stored card's word, the store still holds 100, and
   the learning-record count is unchanged.

| | Chromium | WebKit |
|---|---:|---:|
| idle Home → 100 cards in the store | 1,706 ms | 1,821 ms |
| offline reload → session word on screen | 1,688 ms | 1,592 ms |

(Both include Playwright's document load and `waitForLaunch`; the second number is
the whole cold offline start, network off.) Six requests produced the store; the
second working state — the session — read everything from the device.

## 7. Read-only contract

Prefetch takes the learning state as an argument, passes it to the ranking and
never writes it. It imports no scheduler and no `ts-fsrs`. The test
`services/content/prefetch.test.ts:270` builds a state with every curriculum
record introduced, serialises it, runs a full prefetch, and asserts the state is
**byte-identical** and that `due`, `state`, `stability`, `difficulty`, `reps` and
`lapses` are unchanged on the ranked records.

The browser spec adds the product-level check: the learning-record count before
the offline reload equals the count after it.

## 8. Storage shape and migration

Nothing changed in the store's shape: database `memora-content`, version `2`,
store `cards`, schema `1`, cap `100`. A prefetched card is the Phase 2 delivered
card, byte for byte, so the Phase 3 version-change rule still applies — a schema
change drops the store and refills it, and no user data is migrated. Per Hadi's
rule, nothing here assumes a migration path for user data, and nothing here
assumes today's ids or count.

## 9. Cost

Entry chunk: **3,964,889 B raw / 959,679 B gzip** (local `--clear` export of this
branch), against `main` at `d1386d6` with the same toolchain, **3,961,201 B raw /
958,583 B gzip** — **+1,096 B gzip** for the prefetch module and its hook.
`prefetch.test.ts` is not in the bundle.

## 10. Tests

New, 13 unit tests in `services/content/prefetch.test.ts`:

| Test | What it pins |
|---|---|
| a first run fetches and writes | one `put`, ≤ 5 resources, ≤ the byte ceiling, only wanted cards, the top card held |
| a filled store costs nothing | `skipped: already-held`, zero requests of any kind |
| a failing resource | `failed: http`, the store untouched (no partial batch) |
| no network | `failed`, the card the device had is still there |
| free quota below the floor | `skipped: quota`, manifest only, no resource request |
| quota unreadable | the run still happens |
| a throwing ranking | `failed: rank`, zero requests |
| a cancelled run | `skipped: cancelled` after one request, nothing written |
| a store that refuses the write | `failed: store`, the previous card still there |
| the plan | rank order, both budgets, real paths |
| a byte budget the next resource would break | the resource is skipped, the plan continues |
| ids the manifest does not name | skipped, not fetched |
| the read-only contract | learning state byte-identical |

New e2e, 2 specs × 2 engines = 4 passing:

| Spec | What it pins |
|---|---|
| idle first screen fills the store, cold offline start shows those cards | prefetch from the CDN, `en`/`fa` equal to the bundle, offline reload, records intact |
| the session path asks the network for nothing | zero `/content/v1/` requests with a session running, store at 100 |

Suite: **765 node tests** (752 + 13) plus 5 service-worker tests, and 264 e2e
specs (was 260). `tsc` clean, design tokens clean.

The prefetch spec needs the export, so it is excluded from the dev-server project
and runs in the export project — the same split the audit suite already uses for
specs that only exist in the shipped app.

## 11. What this phase does not do

- It does not stop rendering from the bundle, and it does not remove content from
  the entry chunk. That is Phase 6.
- It adds no UI, no copy, no settings row and no counter: the "what is on the
  device" surface is Phase 9.
- It does not add a cache of its own. The immutable `Cache-Control` from Phase 2
  does the caching; the service worker's existing runtime cache is unchanged.
- It does not schedule itself more than once per page life, and it does not retry
  a failed run.
