# Batch 3 — PWA and offline engine

Branch `repair/v4-production-hardening`, from `5df7ae9`. All six area-3 defects, `D-3.1` first, plus
the quiet `actionError` line. No dependency added, no route or style changed, `sw.js` keeps its name
and scope, and the cache-versioning mechanism is the same content stamp — extended, not replaced.

## Readiness

`MEMORA_STATUS` now answers `ready`, `missing` and `critical` alongside the entry counts.

`ready` is true only when both hold:

1. the shell cache contains the completion marker, which is written after the last critical asset; and
2. every URL in the stamped critical manifest resolves to a cached `Response` with status 200, type
   not `opaque`, and a non-empty body.

The critical manifest is derived at build time (`criticalAssetUrls`): the document, `/index.html`,
`/manifest.json`, the icons the manifest declares and the document links, and every script the
document loads. A document script the export does not serve fails `build:web`. Everything else in the
precache — CSS, fonts, extra images — is best effort.

The app's phase comes from that verdict; the detail line names `missing of critical`. The entry count
is display-only now.

## Network versus cache

`handleRequest` returns the network response after a guarded `cacheFor`; a cache throw is logged and
discarded. Only a failed `fetch` reaches the runtime cache, the shell document or the offline page.
There is no path from a storage error to a 503 for a request that reached the server.

## Versions across tabs

- install never calls `skipWaiting`;
- the previous generation's caches are retained at activation, so a tab still on the old build keeps
  every asset it already has;
- activation does **not** claim clients when it kept a previous generation, so an open tab keeps its
  controller and its assets;
- its next navigation is served by the new worker from the new shell — one coherent build, never a
  mix;
- `MEMORA_ACTIVATE_UPDATE` (the next-launch path) still activates explicitly and reloads once.

A tab opened before an update and reloaded after it, and a tab that never reloads, are both covered by
`tests/boot/phase11-offline.spec.ts`, which marks the new document with a meta tag and asserts both
tabs see it after their own reload.

## Old caches after this change

| Situation | What happens |
| --- | --- |
| Fresh install | One shell cache and one runtime cache for this build |
| Normal update | Current build plus the one it replaced are kept (bounded at two generations) |
| Next activation | The older of those two is deleted |
| Any activation | `memory-v8` and `memory-runtime` are deleted |
| Similarly named foreign cache | Never touched: ownership needs the in-cache marker |
| IndexedDB blocked or cleared | Ownership is read from the markers, so sweeping still works |
| Cache created before markers existed | Removable through the ownership index only |

## Red then green

Six reproductions in `services/offline-sw.test.ts`, first run against the pre-batch worker: **6 tests,
0 pass, 6 fail** — 503 for a 200 on a cache-throw, install resolving with a 404 JS entry, readiness
`undefined`, a half cache left after a failed install, old caches surviving a blocked IndexedDB, and
FIFO evicting the entry used last. After the worker change: **7/7 green** (the seventh pins the
two-generation bound).

The two browser specs were written after the worker change; their first failures were test-authoring
errors (an ambiguous `Failed` locator, and a build marker appended after `</html>`, which the parser
drops). Two real regressions were caught by the existing boot suite and fixed before the final run:

- storing the owner marker inside the runtime cache made the budget test see 81 entries;
- a prefix-only ownership sweep deleted `memora-v4-runtime--another-app`, which the offline spec
  requires to survive.

Both are why ownership is marker-proof and the marker lives only in the shell cache.

## Existing tests changed

`tests/boot/phase7-upgrade.spec.ts` previously asserted that only the new build's caches remain after
activation. That is the behaviour this batch deliberately replaces: the previous generation is kept so
an open tab is not left uncached, and is removed by the next activation. The assertion now expects
both generations, and the bound itself is proven in the vm harness.

`scripts/service-worker-build.test.mjs` gained assertions for the critical manifest; none were
weakened.

## actionError

One line under the feedback banner in `app/session.tsx`, `AppText variant="caption" tone="tertiary"
align="center"` — the same tokens the screen already uses, no new style, no layout change. It is
cleared when the card changes, so a refusal never outlives the attempt. `StepView` now passes only
the option id, which finishes the Batch 2 signature change.

## Gates

| Gate | Result |
| --- | --- |
| `npx tsc --noEmit` | exit 0, no output |
| `npm test` | 402 pass, 0 fail (+3 worker) |
| `test:surfaces` | 11 pass |
| `test:fixtures` | 13 pass |
| `check:design` | clean, 62 files |
| `test:e2e` | 121 passed |
| `test:boot` | 21 passed (existing 18 + 3 new) |
| `build:web` | exit 0, SW `memora-v4-shell-c75c89c8001a`, 17 precached, 10 critical |

Built artifacts inspected directly: `dist/sw-meta.json` carries `critical` with the document, the
manifest, five icons and `/_expo/static/js/web/entry-*.js`; `dist/sw.js` contains no placeholders; the
boot spec `the stamped worker names one build cache and precaches existing paths only` re-fetches
every precached path, and `the built shell boots offline after a reload` boots the export with the
network cut and asserts the offline page was not served.

## Open in area 3

- None of the six. Residual, by design: a completed update holds two builds of caches (bounded, and
  halved by the next activation); install fails hard when a critical asset is missing, which is a
  refused update rather than a ready broken shell; caches created before this change have no marker
  and need the ownership index to be swept.
- Real iOS/Safari behaviour remains unverified on this machine (`G-2`).
