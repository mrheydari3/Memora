# Adaptive Cache Engine — Phase 0 audit and baseline

**Status:** read-only audit. No application file, dependency, config or test changed by this phase.
**Branch:** `docs/ace-audit`, from `origin/main` @ `998b615` ("Session chrome: verdict in the leading slot…").
**Author's machine:** macOS, Apple silicon, Node v26.7.0, `expo` CLI 58.1.23, Chromium 156.0.8078.4, WebKit 27.2 (Playwright builds), network = localhost static server and direct HTTPS to the live Vercel site.

> The live deployment is **not** built from `998b615`. Its entry chunk is
> `entry-1d930d3f….js` (763,528 B brotli); a local build of `998b615` emits
> `entry-97eed607….js` (743,282 B gzip / 578,942 B brotli). Where a number comes
> from the live site it says so; every other number is measured on a local build
> of `998b615`.

---

## 1. What the app is, in the terms this programme needs

| Thing | Where it lives | Size (measured) |
|---|---|---|
| Vocabulary content | `data/englishVocab/{a1,a2,b1,b2,c1}.ts` — 6,080 entries, `id/front/back/example` | 681,823 B JSON → 197,229 B gzip |
| Grammar metadata | `data/englishVocab/grammar.ts` — 6,080 entries, `pos` + example span | 267,453 B JSON → 148 KB raw TS |
| Derived curriculum | `services/engines/curriculum.ts` — 5 levels, 508 lessons, 130 units, 2 index maps | 730,463 B JSON → 200,690 B gzip; ≈13.7 MiB JS heap in Node |
| Learning records | `state.memory` (per word id), `state.reviews`, `state.ledger`, cold record parts | 1,885,356 B root for a full 6,080-word library |
| Everything UI | `app/`, `components/`, `services/engines/*`, `theme/` | 2,153,865 B of JS outside the vocabulary/grammar modules |

The app has no accounts, no backend, no network data path at all today. Every
number about "cards" in the product is derived from the bundled content plus the
local learning records.

---

## 2. Architecture map

### 2.1 Dependency graph (production entry, web)

```
expo-router/entry
└── app/_layout.tsx                       global.css, fonts, splash, store hydration
    ├── store/useSettingsStore.ts         settings via data/repository.ts (AsyncStorage)
    ├── store/useLearningStore.ts         services/engines/session.ts + services/storage/*
    │   ├── services/engines/session.ts   session building, answers, undo
    │   │   ├── services/engines/curriculum.ts   ← VOCABULARY ENTERS HERE (eager)
    │   │   │   └── data/englishVocab/{a1,a2,b1,b2,c1}.ts
    │   │   ├── services/engines/memory.ts, stats.ts, goal.ts, exercises.ts, ledger.ts
    │   │   └── services/engines/persian.ts
    │   ├── services/storage/learning.ts → appMigration → persistence → chunkLayout
    │   │   └── services/storage/backend.ts   splits IndexedDB (chunks) / localStorage (root)
    │   └── services/memory-engin/*        FSRS-7 policy, record, adapter, projections
    ├── services/offline.ts               SW lifecycle (the only registrar)
    ├── services/install.ts               beforeinstallprompt / iOS hint
    ├── services/webFonts.ts              registers the five faces from /fonts
    └── services/memory-engin/diagnostics.ts  read-only window probe
        app/(tabs)/*  →  curriculum + engines (levels, lessons, dictionary, word cards)
        app/settings/* →  storage, backup, engine, offline screens
```

`data/englishVocab/grammar.ts` enters through `services/engines/vocabCard.ts:10`,
which is imported by the word card, dictionary and session screens.

`data/englishVocab/index.ts` (the CEFR deck builder, `buildEnglishCards` at
`data/englishVocab/index.ts:161`) and `data/seed.ts:36` are **not** in the
production graph: `data/seed.ts` is imported only by tests
(`services/storage/migrate.test.ts:6`, `services/storage/stage-b-stress.test.ts:19`,
`tests/ui/fixtures.ts:24`). The bundle measurement in §6.2 confirms this — the
five level modules and the grammar module are present, and no deck module is.

### 2.2 Startup and initialization, in order

1. `public/index.html` paints the static boot document (`#boot-splash`), which
   polls `document.documentElement.dataset.memoraReady`; it has a 12 s ceiling
   (`public/index.html`, script at the end of `<body>`).
2. `app/_layout.tsx` mounts. `useFonts` on web is passed an empty map
   (`WEB_FONTS`), because faces come from `/fonts` via `services/webFonts.ts`.
3. Boot effect `app/_layout.tsx:143-165`, in this order:
   1. `ensureWebFonts()` — `app/_layout.tsx:143`;
   2. web only: `initInstallPromptListener()`, `initOfflineLifecycle()`
      (`app/_layout.tsx:147`), `installEngineDiagnostics()` (`app/_layout.tsx:151`);
   3. `Promise.all([useSettingsStore.load(), useLearningStore.load()])`
      (`app/_layout.tsx:159-160`).
4. `useSettingsStore.load()` (`store/useSettingsStore.ts:65`) reads
   `memory:settings` through `data/repository.ts` (AsyncStorage).
5. `useLearningStore.load()` (`store/useLearningStore.ts:321`) →
   `loadLearningSnapshot()` (`services/storage/learning.ts`), which:
   1. `prepareLearningStorage()` — picks IndexedDB for chunk keys, **verifies a
      copy** and removes the local copy (`services/storage/backend.ts`);
   2. `ensureV4Storage()` — v3→v4 migration when no root exists;
   3. `readStoredV4Root()` — a fresh read, not the migration cache;
   4. `migrateProgressLayout()` — batch-7 generation root → batch-9 keyed root;
   5. `hydrateLearningState()` (`services/storage/persistence.ts:1840`) —
      rebuilds `memory`, `reviews`, `ledger` and the cold record parts from
      chunks, and **refuses** an incomplete chunk set rather than returning empty.
6. `ensureDefaultEngine()` (FSRS-7 default move), then `ensureSchedulingEngine()`;
   a failed scheduler surfaces before the first answer, not after it.
7. `initOfflineLifecycle()` (`services/offline.ts`) subscribes to the settings
   store and reconciles the worker once settings are `loaded`. It does **not**
   register on a first visit: the setting defaults to `false`
   (`store/useSettingsStore.ts:24`).
8. The route body is mounted only when both stores are `loaded` and no load error
   exists (`shellReady`), and is revealed after `AppSplash` sees real body text.

Vocabulary is therefore fully materialized **before the first screen paints**,
twice over: the module-level `LEVELS`/`ALL_WORDS`/index maps
(`services/engines/curriculum.ts:149`, `:159`, `:170`) at bundle-evaluation time,
and the grammar table (`data/englishVocab/grammar.ts`) as soon as a word card
imports `services/engines/vocabCard.ts`.

### 2.3 Production build pipeline

| Step | Command / file | Effect |
|---|---|---|
| Install | `npm ci` (`vercel.json:1-4`) | lockfile-exact |
| Export | `expo export --platform web` (`package.json` `build:web`) | `dist/`, one eager `entry-*.js`, 8 JS chunks, 1 CSS, 5 fonts, icons |
| Stamp worker | `node scripts/stamp-service-worker.mjs` → `scripts/service-worker-build.mjs` | writes `dist/sw.js` + `dist/sw-meta.json`; cache version = sha256 of all dist files except worker and meta |
| Precache list | `localAssetUrls()` + `criticalAssetUrls()` (`scripts/service-worker-build.mjs`) | 18 URLs: `/`, `/index.html`, css, 4 entry scripts, 5 fonts, 5 icons, manifest |
| Deploy | `vercel.json` — `outputDirectory: dist`, SPA rewrite of any extensionless path to `/index.html` | static only, no functions |
| Optional upload bundle | `npm run deploy:prepare` → `scripts/prepare-deploy.mjs` | strips `dist/assets/node_modules`, checks 10 MiB / 1,000 files |

`app.json` sets `experiments.typedRoutes` and `plugins: [["expo-router", {asyncRoutes: false}]]`,
which is why every route ships in one entry chunk.

---

## 3. Code-path map: download → import → initialize → duplicate → cache → persist

Every row below was read in place. "Memory" is what the module holds live;
"writes" is what reaches a browser store.

### 3.1 Vocabulary content

| # | Path | Holds in memory | Writes | Size |
|---|---|---|---|---|
| 1 | `data/englishVocab/a1.ts:1-6` … `c1.ts` (generated; header says do not edit by hand) | 5 arrays of `{id, front, back, example?}` | none | a1 61,648 B / a2 98,353 / b1 163,299 / b2 224,345 / c1 160,142 (source); JSON 681,823 B, gzip 197,229 B |
| 2 | `data/englishVocab/grammar.ts` | `ENGLISH_GRAMMAR`: 6,080 `{pos, start, end}` | none | 297,806 B source; JSON 267,453 B |
| 3 | `data/englishVocab/index.ts:161` `buildEnglishCards` | only if called (tests) | none in production | 5,713 B source, not in the entry chunk |
| 4 | `services/engines/curriculum.ts:149,159,170` | `LEVELS` (5 × `{words, lessons, units}`), `ALL_WORDS` (6,080 `VocabWord`), `WORD_INDEX`, `WORD_LEVEL`, `LESSON_INDEX` | none | ≈13.7 MiB heap (Node, `--expose-gc`); 730,463 B as JSON |
| 5 | `services/engines/vocabCard.ts:10` | joins entry + grammar + `analyzeExample()` per card view | none | — |
| 6 | `data/seed.ts:36` `buildShippedLibrary()` | builds decks + cards at module load | — | test-only; absent from the bundle |
| 7 | `data/englishPack.ts` | starter-pack decision | reads/writes `memory:starterPacks` via repository | test-only in the current graph |

### 3.2 Learning records and storage

| # | Path | Holds in memory | Writes | Size |
|---|---|---|---|---|
| 8 | `services/storage/persistence.ts:1764` `saveLearningStateToStorage` | the whole `AppState` being saved | root swap or chunks | root 512 KB monolith limit (`:47`) |
| 9 | `services/storage/persistence.ts:45` `PROGRESS_CHUNK_SIZE = 100` | — | `memory:v4:c:*` chunks (100 records each) | 6,080 memory rows → 61 chunks |
| 10 | `services/storage/persistence.ts:1840` `hydrateLearningState` | full state | none | re-reads every chunk |
| 11 | `services/storage/persistence.ts:661` `pruneBackups` | — | deletes v3 backup keys | backup = v3 cards |
| 12 | `services/storage/persistence.ts:802` `collectUnreferencedChunks` | — | deletes unreferenced chunks | — |
| 13 | `services/storage/migrate.ts:38-40` `V4_ROOT_KEY`, `V4_BACKUP_KEY`, `V4_BACKUP_CARDS_PREFIX` | — | v3→v4 backup of the whole deck/card library | cards chunked by 100 (`migrate.ts:44`) |
| 14 | `services/storage/recovery.ts:37,131` | recovery snapshot | `memory:v4:snapshot:root` + pinned chunks | a second copy of the library |
| 15 | `services/storage/backend.ts` `prepareLearningStorage` | chosen backend | copies chunk keys to IndexedDB `memora-storage/kv`, verifies, deletes the local copy, writes `memory:v4:backend` | measured: 116 B marker on a full library |
| 16 | `services/storage/schema.ts:42` `SCHEMA_LIMITS` | — | — | caps: memory 20,000, reviews 250,000, backups 12 MiB |
| 17 | `data/repository.ts:69,78` `loadAllCards`/`saveAllCards` | v3 flat card map | `memory:cards:all` (legacy) | migration only |

### 3.3 Cache and service worker

| # | Path | Holds | Writes | Size |
|---|---|---|---|---|
| 18 | `public/sw.js:40,41` | precache + critical manifests (stamped) | shell cache | 20 entries / 4,573,943 B measured |
| 19 | `public/sw.js:274` `precacheShell` | — | `memora-v4-shell-<version>`: 18 URLs + 2 markers | 4,573,943 B |
| 20 | `public/sw.js:442` `cacheFor`, `:455` `handleRequest`, `:506` fetch | — | **every** successful same-origin GET is copied into `memora-v4-runtime-<version>` | +4,601,938 B after one navigation |
| 21 | `public/sw.js:237` `trimRuntime` | — | evicts LRU above `RUNTIME_LIMIT = 80` (`:29`) | bounded by entry count, not bytes |
| 22 | `services/offline.ts` `initOfflineLifecycle` | registration state | registers `/sw.js`, deletes `memora-v4-*` on "off" | — |
| 23 | `services/offline-core.ts:12` `RUNTIME_CACHE_LIMIT = 80` | policy mirror of `:29` | — | two constants must stay in step |
| 24 | `scripts/service-worker-build.mjs:18` `RUNTIME_LIMIT = 80` | stamping | `sw-meta.json` | third copy of the same number |
| 25 | `app/settings/offline.tsx` | reads `useOfflineStore` only | saves the setting | UI only |

### 3.4 What holds vocabulary **as a card**

Only `services/engines/curriculum.ts` (content) and `state.memory` (records,
keyed by word id). There is no card table, no deck row per word, and no cached
card list. That is the single most important architectural fact for Phase 1: a
"card" is the *join* of a curriculum entry and a memory record, and the join key
is the word id.

---

## 4. Where learning state and vocabulary content are coupled today

1. **Same identity.** `state.memory` is keyed by the curriculum id (`en-a1-0001`).
   `services/storage/schema.ts` validates memory keys with `isProgressId`, which
   calls `getWord()`; a curriculum-shaped id that is not in the bundle is
   **refused** (`schema.ts`, `isProgressId`). Because content ships with the app,
   that check is always answerable today. With remote content, a record for a
   word the device has not fetched would fail validation on the next boot.
2. **Same write path.** A save serializes `state.memory` for the whole library
   (6,080 rows) and re-chunks it whenever a chunk changes
   (`persistence.ts:536-620`). Content size and record size are therefore the
   same order of magnitude in one object graph, one heap, one quota.
3. **Same storage domain.** The root (1,885,356 B for a full library) sits in
   `localStorage`, chunks in IndexedDB `memora-storage`, and the recovery
   snapshot in `localStorage`; the service worker duplicates the shell in Cache
   Storage. All of it is one origin quota. Content is not separable from records
   at the storage layer either.
4. **Same refusal rules.** `SCHEMA_LIMITS.memory = 20_000` and the
   `MAX_BACKUP_BYTES = 12 MiB` cap cover records; a content change that invalidates
   an id would look like corrupt learning data.
5. **Same render input.** Home, level, lesson, dictionary, word and session
   screens all call `getWord()`/`ALL_WORDS`. There is no notion of "content not
   downloaded yet", so no screen has a loading state for it.

---

## 5. The offline model as it is today

**Card limit:** none. Nothing in the app limits how many cards may exist or be
"cached". The only bounded number is the worker's **URL** cache:
`RUNTIME_LIMIT = 80` entries (`public/sw.js:29`), mirrored in
`services/offline-core.ts:12` and `scripts/service-worker-build.mjs:18`.

**How cards are chosen:** they are not. The whole 6,080-word curriculum is in the
bundle and in `state.memory`; sessions pick cards from the curriculum by FSRS-7
due dates and daily caps (`services/engines/session.ts`), never from a cache.

**Where they live:** content — the JS bundle (first download) and the JS heap;
records — `localStorage` root + IndexedDB chunks; shell — Cache Storage.

**What the worker precaches** (`dist/sw-meta.json` of this build,
`memora-v4-shell-fec045705bf0`): `/`, `/index.html`, the CSS, 4 entry scripts,
5 fonts, 5 icons, `manifest.json` — 18 URLs, 4,573,943 B measured. Critical set
(registration fails without them): 12 URLs — `/`, `/index.html`, the 3 eager
scripts, 5 icons, 2 favicons.

**What it caches at run time:** every same-origin GET that returns 200 and is not
opaque (`public/sw.js:442`). It stores the response **with a fresh access stamp**,
so the runtime cache is an LRU of URL→bytes, capped at 80 entries. Because the
fetch is network-first, one navigation after activation re-stores the same hashed
scripts and fonts that the shell cache already holds: measured 13 entries /
4,601,938 B **extra**, i.e. the origin holds two copies of the shell.

**What the browser HTTP cache also holds:** nothing durable today. The live site
sends `cache-control: public, max-age=0, must-revalidate` for `/`, `manifest.json`,
the entry chunk, the fonts and `sw.js` (measured with `curl -I` against
`https://memora-hazel-nine.vercel.app`). `vercel.json` sets no `headers`, so every
hashed asset is revalidated on every load; the HTTP cache only saves bytes when it
gets a 304. A per-hashed-file `immutable` policy is available but not used.

**Service-worker lifecycle here:** install caches and verifies, never
`skipWaiting`; `activate` keeps one previous generation and only claims clients
when no previous generation was kept (`public/sw.js:324-345`); the app activates a
waiting worker on the next launch and reloads once (`services/offline.ts`
`activateWaitingOnLaunch`). Registration happens only in a production build and
only when the learner has switched the cache on
(`store/useSettingsStore.ts:24` — default off).

---

## 6. Baselines

### 6.1 Conditions

- **Build measured:** local `npm run build:web` of `998b615`, `CI=1`, in a
  separate worktree with `node_modules` shared from the main checkout (symlinked,
  read-only use). `dist` = 11 MB on disk.
- **Served by:** `node scripts/serve-dist.mjs --port=3111 --root=dist`, which
  sends `cache-control: no-store` — so the browser HTTP cache is deliberately out
  of the picture for the local numbers.
- **Browser:** Playwright WebKit 27.2 (closest stand-in for iOS Safari) and
  Chromium 156.0.8078.4, viewport 393×852, DPR 3, `colorScheme: dark`, no CPU or
  network throttling. **This is a desktop Mac, not an iPhone.**
- **"App ready"** = the moment `document.documentElement.dataset.memoraReady`
  becomes `"true"`, which `app/_layout.tsx` sets after the splash has handed over.
  It is the app's own definition of interactive, and it is stricter than FCP.
- **Byte counts** are decoded response bodies as reported by Playwright
  (`response.body().length`), so they are uncompressed transfer for the local
  server. Brotli/gzip figures in §6.2 are computed from the same files with
  `gzip -9` / `brotli -q 11`, not measured over the wire.
- **Library state for the storage rows:** `tests/e2e/v4.ts` `buildV4Root({introduced: 6080, reviews: 400, todayReviews: 20})`
  seeded into `localStorage` before the first read: 6,080 memory rows, 420 review
  rows, 8 lessons, settings with `offlineCacheEnabled: true`.
- **Measurement script:** a temporary Node script (`/tmp/ace-baseline.mjs`, copied
  into `scripts/` only while it ran, deleted afterwards and never committed). It
  navigates twice per context, records every response body length and
  `fromServiceWorker`, reads `document.dataset.memoraReady`, then dumps
  localStorage keys/bytes, `indexedDB.databases()` with per-store key counts and
  value sizes, `caches.keys()` with per-entry `arrayBuffer().byteLength`, and
  `navigator.storage.estimate()`/`persisted()`.

### 6.2 Bundle, per chunk (local build of `998b615`)

| File | Raw | gzip -9 | brotli -q 11 |
|---|---:|---:|---:|
| `entry-97eed607….js` | 2,957,766 | 743,282 | 578,942 |
| `bootstrap-dbdc34ba….js` | 78,647 | 19,627 | 17,206 |
| `__common-f2cc4b9c….js` | 33,519 | 8,444 | 7,445 |
| `__expo-metro-runtime-bb21d83b….js` | 3,812 | 1,626 | 1,388 |
| `fsrs-7-6c6fe13f….js` | 7,983 | 3,011 | 2,646 |
| `fsrs-5-36ae8194….js` | 5,469 | 2,083 | 1,821 |
| `fsrs-4dot5-bc7b45a8….js` | 4,807 | 1,942 | 1,670 |
| `fsrs-4-2833f0e5….js` | 4,508 | 1,843 | 1,590 |
| `fsrs-3-cb965e6a….js` | 4,522 | 1,825 | 1,561 |
| `fsrs-6-376c40b1….js` | 1,258 | 385 | 275 |
| `web-3b8cb34d….css` | 12,525 | 3,167 | 2,686 |
| `index.html` | 11,061 | 3,742 | 2,994 |
| `sw.js` | 18,975 | 6,459 | 5,386 |
| **All JS** | **3,102,291** | **784,068** | **614,544** |

Per-module sizes inside the entry chunk (split on `__d(function` boundaries,
1,070 modules):

| Module | Raw | gzip | Share of entry |
|---|---:|---:|---:|
| `data/englishVocab/b2.ts` | 259,661 | 66,103 | 8.8 % |
| `data/englishVocab/grammar.ts` | 236,146 | 33,356 | 8.0 % |
| `data/englishVocab/c1.ts` | 187,536 | 48,091 | 6.3 % |
| `data/englishVocab/b1.ts` | 186,727 | 47,510 | 6.3 % |
| `data/englishVocab/a2.ts` | 111,040 | 28,829 | 3.8 % |
| `data/englishVocab/a1.ts` | 68,326 | 17,524 | 2.3 % |
| **Vocabulary + grammar** | **1,049,436** | **241,413** | **35.5 % raw / 32.5 % gzip** |

The remaining 1,908,330 B is the app itself (React, react-native-web, reanimated,
expo-router, phosphor icons, the engines and the four FSRS generations).

Fonts are the second offender: 1,495,756 B raw for five `.ttf` files
(Inter 400/500/600/700 at 342,408 / 342,892 / 343,632 / 344,072 B, Vazirmatn
122,752 B) — 33 % of the uncompressed cold download, larger than the entire
vocabulary. They are served as TTF, not WOFF2: the live deployment sends them
compressed (731,929 B for all five, which is the gzip size, not the brotli size
of 580,962 B). A WOFF2 build would cut this to roughly a third.

### 6.3 Network, timings and storage

| Measure | WebKit 27.2 | Chromium 156 |
|---|---:|---:|
| **Cold first visit** (empty device, no worker) | | |
| requests | 12 | 11 |
| bytes (uncompressed, local server) | 4,529,025 | 4,528,156 |
| — document / css / JS / fonts / icons | 11,061 / 12,525 / 2,995,097 / 1,495,756 / 13,717 | same |
| domContentLoaded | 98 ms | 89 ms |
| load | 100 ms | 106 ms |
| app ready | **1,107 ms** | **1,117 ms** |
| first-contentful-paint | not reported (headless WebKit returns no paint entry) | 44 ms |
| service worker registrations | 0 | 0 |
| **Cold first visit to the live Vercel site** (`curl --compressed`, 14 URLs referenced by the live `index.html`) | | |
| bytes | 1,522,739 (1.45 MiB) — entry 763,528 + 4 Inter faces 663,781 + Vazirmatn 68,148 + css 3,139 + doc 3,740 + icons 9,415 + manifest 869 + 2 runtime chunks 10,119 | — |
| **Full library + cache on** (seeded root, worker active) | | |
| requests, first load | 15 | 13 |
| bytes, first load | 4,634,630 | 4,614,786 |
| app ready | 1,163 ms | 1,181 ms |
| **Warm start** (reload to `/review`, worker controlling) | | |
| requests | 13 | 12 |
| of which served by the worker | 13 | 12 |
| of which to the network | **0** | **0** |
| bytes re-served from cache | 4,601,938 | 4,601,069 |
| domContentLoaded / load | 40 / 43 ms | 68 / 101 ms |
| app ready | **1,082 ms** | **1,136 ms** |
| **Storage after the warm start** | | |
| `localStorage` | 2 keys, 1,885,647 B (`memory:v4:root` 1,885,356 + `memory:settings` 262) | same |
| IndexedDB `memora-storage/kv` | 1 key, 116 B (backend marker only) | 1 key, 116 B |
| IndexedDB `memora-offline-v4/owned-caches` | 2 keys, 26 B | 2 keys, 26 B |
| Cache Storage shell | `memora-v4-shell-fec045705bf0`, 20 entries, 4,573,943 B | same |
| Cache Storage runtime | `memora-v4-runtime-fec045705bf0`, 13 entries, 4,601,938 B | 12 entries, 4,601,069 B |
| `navigator.storage.estimate()` | quota 1,048,576,000 B, usage 9,176,181 B | quota 10,737,491,968 B, usage 14,828,838 B (caches 14,662,407 / indexedDB 147,456 / SW 18,975) |
| `navigator.storage.persisted()` | `false` | `false` |
| cards with a learning record | 6,080 (every word in the pack) | 6,080 |
| review rows | 420 | 420 |
| root layout | monolith in `localStorage` (no chunk part) | same |

Reading these together:

- **The bundle is the product.** A cold visit moves 4.53 MB, of which 2.99 MB is
  three JS files; the live deployment compresses that to 1.45 MiB. Vocabulary and
  grammar are 32.5 % of the entry chunk's gzip weight, and there is no path that
  runs without them.
- **Warm start does zero network but still takes ~1.1 s** to reach app-ready, so
  the remaining cost is parse, execute and hydrate, not transfer. Dropping 240 KB
  of gzip vocabulary from the shell is worth more in cold start than in warm.
- **The origin holds three copies of the shell** once the worker has served one
  navigation: shell cache, runtime cache, and whatever the browser HTTP cache
  keeps. The runtime copy is pure duplication — network-first plus
  cache-everything means a cache hit is turned into a fresh write.

### 6.4 What I could not measure, and why

| Wanted | Why not |
|---|---|
| Real iPhone 15 Pro / iOS Safari numbers | no device in this environment; WebKit 27.2 desktop is the closest available. iOS runs a different network stack and evicts storage under its own rules (§7). |
| FCP on WebKit | headless WebKit reports no `first-contentful-paint` entry. |
| iOS 7-day eviction and quota behaviour | cannot be produced in a desktop browser: it is a WebKit *browser-use* counter plus device storage pressure. |
| `navigator.storage.persist()` as iOS returns it | headless WebKit and Chromium both returned `false`; the iOS answer depends on whether the origin is installed to the Home Screen. |
| Bytes for a throttled 4G profile | no throttling applied; the transfer numbers are localhost/office-link, so they say *how much*, not *how long*. |
| Memory footprint on the phone | the 13.7 MiB figure is Node's heap delta for the curriculum module; the browser figure was not isolated. `performance.memory` exists only in Chromium and would not describe iOS. |
| Live-site warm-start timings | measured cold bytes with `curl` only; timing the live site needs the device under test. |

---

## 7. Risks and hard constraints, per planned phase

House rules that bind every phase: FSRS-7 stays the only scheduler; learning
records for all 6,080 words are never dropped; no accounts, no backend, no
analytics, no paid service; Chromium + WebKit only (no Firefox); nothing may
touch the logo, the Nocturne Focus identity, FSRS parameters or learning
semantics.

### 7.1 iOS Safari and installed-PWA facts that constrain all of it

- **7-day cap.** ITP deletes *all* script-writable storage — IndexedDB,
  localStorage, Cache Storage and the service-worker registration — after seven
  days of Safari use without user interaction on the site. A tap, click or
  keypress resets the clock; page loads and background fetches do not count. A
  Home Screen web app is exempt: it keeps its own counter and its data is
  skipped by ITP's deletion. Sources: the WebKit tracking-prevention policy, MDN
  storage quotas and eviction, and WebKit's `ResourceLoadStatisticsStore`
  exemption for standalone apps.
- **Quota.** Since iOS 17 a browser-app origin may use ~60 % of disk; a Home
  Screen web app gets the same allowance; a WKWebView gets ~15 %. Safari 17 no
  longer prompts for more space. Measured desktop quotas for comparison: WebKit
  1 GiB, Chromium ~10 GiB.
- **`persist()`.** Implemented (Safari 15.2+, behaviour from 17) but never
  prompts; in a normal Safari tab it resolves `false`. Our
  `services/storage/backend.ts` already calls it and stores the answer but no
  screen shows it. A cache budget that assumes persistence will be wrong in a tab.
- **Eviction is per origin, LRU, and can take everything at once** — shell cache,
  runtime cache, IndexedDB chunks and the root together. Content and progress sit
  under the same origin, so an eviction cannot be told to spare records.
- **Service-worker lifecycle:** install/activate as usual, but the worker is
  killed aggressively when the page is backgrounded or the installed app is
  suspended. Long background prefetches will not finish; prefetching must be
  request-driven and resumable, or run while a page is visible.
- **No Background Sync / Periodic Sync**, so "top up the offline pool while idle"
  is not available.
- **Storage pressure and the OS** can terminate a standalone app without warning;
  every write must stay committed before the answer is shown (already true today
  through the root swap).

### 7.2 Per-phase risks

**Phase 1 — vocabulary/state separation.**
*Touches:* `services/engines/curriculum.ts`, `services/engines/vocabCard.ts`,
`services/storage/schema.ts` (`isProgressId`), `services/engines/session.ts`, every
screen that calls `getWord()`/`ALL_WORDS`.
*Risks:* `isProgressId` refuses a record whose word is not in the bundle, so a
separated record store must accept "known id, content not present". The
curriculum's module-level build (13.7 MiB) must become lazy or per-level, or the
bundle keeps paying. A learner's memory rows must never be dropped because
content is missing — the reverse direction (content without records) is fine.
*Could break:* boot validation, backup import (`MAX_BACKUP_BYTES`), engine
migration's word iterations (`settings/index.tsx` counts words from `state` ×
curriculum).

**Phase 2 — remote delivery.**
*Touches:* a new data source, `services/engines/curriculum.ts`, the build
pipeline (stop importing `data/englishVocab/*` into the entry graph), the service
worker (a content cache beside the shell).
*Risks:* first paint currently assumes content is present; every route needs a
"not fetched yet" state. Offline-first means a *cold offline* device shows
nothing unless the shell ships at least the words it claims. Integrity: a
truncated or wrong resource must be rejected, not rendered. CORS, `Cache-Control`
and Vercel rewrite rules must not swallow the content paths (`vercel.json:6-14`
rewrites every extensionless path to `/index.html`).
*Could break:* the "no network" claim in Settings copy, the boot gate, the e2e
fixtures that assume `en-a1-0001` resolves at boot.

**Phase 3 — bounded repository (`MAX_OFFLINE_CARDS = 100`).**
*Touches:* a new content repository, selection, and the storage budget.
*Risks:* 100 is a hard cap *across all levels, decks, practice modes and
storage* — the current model has no such notion and no owner. A card that leaves
the pool must not lose its record; a session must never be planned around content
that is not on the device. The app must decide what is evicted when a 101st card
is needed mid-session.
*Could break:* practice modes that need distractors (`exercises.ts` builds
options from other words), the matching round that shows several pairs, and the
dictionary, which browses the whole pack.

**Phase 4 — predictive selection.**
*Touches:* new selector over FSRS-7 due dates, lesson position, recency.
*Risks:* prediction must not become scheduling. Reading `state.memory` is fine;
writing due dates is Phase 4's hard line — FSRS-7 stays authoritative. A selector
that is wrong only costs a fetch, but a selector that *prunes records* is a data
loss. Also: it must respect the 100 cap counted across tabs.

**Phase 5 — prefetching.**
*Touches:* the fetch layer + worker.
*Risks:* iOS suspends the app; a prefetch started at answer time may not finish.
Network cost on cellular has no budget in the app today. Prefetch must be
idempotent (a second attempt must not duplicate a resource) and must not compete
with a session's first paint.
*Could break:* the "0 network on warm start" property that the offline screen
implies; tests that assert no requests.

**Phase 6 — service worker.**
*Touches:* `public/sw.js`, `scripts/service-worker-build.mjs`,
`services/offline.ts`, `services/offline-core.ts`.
*Risks:* three copies of `RUNTIME_LIMIT = 80` must not drift. The worker is
network-first with cache-everything; a content cache should be cache-first and
immutable, so two policies must live in one file without one copying the other's
entries. `CACHE_ROOT = memora-v4` is embedded in cache names and in the
ownership database; a new cache family needs its own ownership record or the
"turn offline off" path will leave it behind (`services/offline.ts` names only
`memora-v4-*`).
*Could break:* the update story (one previous generation kept), the readiness
check (`/__memora-shell-complete__` plus 12 critical URLs), and the 4,573,943 B
shell — a content cache inside the shell cache would change the version hash on
every content change.

**Phase 7 — storage budget.**
*Touches:* `services/storage/backend.ts` (`LOCAL_BUDGET_BYTES = 5 MiB`,
`IDB_BUDGET_CAP_BYTES = 512 MiB`, `UNESTIMATED_IDB_BUDGET_BYTES = 64 MiB`), a new
content store, and eviction.
*Risks:* records and content share the origin; content growth can push a record
write into the quota path (`persistence.ts` prunes the v3 backup and then fails
quietly with a notice). The root is 1.88 MB of `localStorage` today for the full
library, and localStorage is ~5 MiB per origin in WebKit. Any content cache placed
in the same domain races the root.
*Could break:* the save path's "prune then retry once" policy, the recovery
snapshot (it pins chunks and can double the footprint during a migration).

**Phase 8 — migration.**
*Touches:* `services/storage/migrate.ts`, `appMigration.ts`, `chunkLayout.ts`,
`schema.ts`, `backup.ts`.
*Risks:* this is the only phase that can lose history. Existing installs hold a
v4 root with 6,080 memory rows and a v3 backup; a new schema version must be
refused-not-sanitised (the rule in `schema.ts`), backup bytes stay ≤ 12 MiB, and
an install that already switched backend must migrate without a second copy
(`persistence.ts:536` content-addressed chunks make adoption cheap). Rolling back
must leave the previous root live.
*Could break:* CI's storage suites, interleaving and concurrency tests, a
downgrade to an older build, and the "unreadable schedule is repaired, never
silently rescheduled" notice (`store/useLearningStore.ts` `REPAIR_NOTICE`).

**Phase 9 — offline settings UI.**
*Touches:* `app/settings/offline.tsx`, `store/useOfflineStore.ts`, copy.
*Risks:* the screen's honest-status rule ("a saved setting is not a working
cache": `phase` changes only after inspecting the worker) must survive a second
cache. Copy currently promises the whole course is on device; after Phase 2 that
is a lie unless qualified. Numbers shown must be measured by the worker, not
assumed.
*Could break:* design-token gate, 44 px targets, the cross-browser gate's axe
pass on `/settings/offline`.

**Phase 10 — performance validation.**
*Touches:* `scripts/session-perf.mjs`, `scripts/cross-browser.mjs`,
`scripts/phase9-perf.mjs`, `scripts/stage-c-perf.mjs`, boot tests.
*Risks:* these scripts measure the **dev server** (`session-perf` needs
`BASE_URL=http://localhost:8082`, `cross-browser` defaults to 8081) or a stored
fixture, and the CI `perf` workflow is informational and Chromium-only. A real
before/after needs an export served by `serve-dist.mjs` and WebKit too, plus the
live site, or the numbers will not describe the phone.
*Could break:* nothing directly, but a check that "passes" against the dev server
proves little for a production-only service worker.

---

## 8. Resource shape for remote delivery

### 8.1 The numbers the arithmetic starts from

- 6,080 cards, 508 lessons (12 words each, the tail lesson shorter), 130 units,
  5 CEFR levels (A1 586, A2 884, B1 1,452, B2 1,903, C1 1,255).
- Whole pack as JSON: 681,823 B raw / **197,229 B gzip**; with the `level` field,
  200,690 B gzip. Per card: **112 B raw / 32.4 B gzip**.
- Grammar metadata is 267,453 B raw / ~150 KB gzip for the same 6,080 ids.
- Card ids are sequential and zero-padded per level: `en-<level>-<nnnn>`, 1-based.
  That is a lookup function, not a table: for a resource of *n* consecutive cards
  at 1-based position *p*, `resource = ceil(p / n)` per level.
- One HTTP/2 request adds roughly 200 B of headers on a warm connection (not
  measured here; taken as a planning constant).

### 8.2 Cards per resource

| Resource size | Cards per level | Resources | Bytes raw | Bytes gzip | 100 cards if coherent | 100 cards if uniformly scattered |
|---|---|---:|---:|---:|---:|---:|
| 12 (one lesson) | 49 / 74 / 121 / 159 / 105 | 508 | 1,344 | ~390 B | ≤9 resources ≈ 3.5 KB | ~91 resources ≈ 35 KB |
| **24 (two lessons)** | 25 / 37 / 61 / 80 / 53 | **256** | 2,688 | **~780 B** | **≤5 resources ≈ 4 KB** | ~83 resources ≈ 65 KB |
| 25 (flat) | 24 / 36 / 59 / 77 / 51 | 247 | 2,800 | ~810 B | ≤4 resources ≈ 3.2 KB | ~83 resources ≈ 67 KB |
| 50 | 12 / 18 / 30 / 39 / 26 | 125 | 5,600 | ~1.6 KB | ≤2 resources ≈ 3.2 KB | ~69 resources ≈ 110 KB |
| whole level | 1 | 5 | — | 17.5 / 28.8 / 47.5 / 66.1 / 48.1 KB | 1 request | 1 request |

Download amplification is the whole story here. With **24-card resources**, a
predictive pool that is *coherent* — the next lessons, the overdue cards of one
level — needs at most 5 requests and about 4 KB gzip for the full 100-card cap.
A selector that scatters 100 cards uniformly across 6,080 will touch ~83 distinct
resources: 83 requests, ~65 KB gzip, and at an 80 ms RTT with 6 parallel streams
roughly 1.1 s of extra latency before the pool is complete (arithmetic, not
measured). Compare the whole pack: **one** request, 197 KB gzip.

So the arithmetic says:

1. **24 cards per resource** (two lessons) is the right primary unit. It is
   lesson-aligned, so no lesson ever spans two resources; it keeps a coherent
   100-card pool at ≤5 requests and ≤4 KB; and it makes the lookup a division.
2. **Add one "level pack" resource** (the whole level, 17.5–66.1 KB gzip) as the
   overflow path. If the selector's wanted set touches more than ~20 resources,
   fetching the level pack is the better trade: 66.1 KB and one round trip for B2
   versus 65 KB and 83 round trips for the scattered small fetches.
3. **A batch endpoint is not justified.** Its only advantage over a static
   resource is arbitrary id sets. With 24-card aligned resources, the messy case
   is already covered by 5 requests, and the worst case is covered by one level
   pack. On the Vercel Hobby plan a Function would cost nothing until 1M
   invocations / 4 CPU-hours / 100 GB transfer are consumed, but it would add a
   non-static path, a single-region cold start (default `iad1`), and a surface the
   service worker cannot treat as immutable. Keep the deploy static.
4. If a batch endpoint is ever wanted, the shape that fits the free tier is one
   read-only `GET /pack?ids=…&v=<hash>` route on a Node Function: 1M invocations,
   4 CPU-hours, 360 GB-hrs included per month; a 100-card response is ~3 KB
   gzip, so the transfer budget is not the constraint, the cold start is.

### 8.3 Manifest, ids, versioning, integrity

- **Manifest** (`/content/v1/manifest.json`, fetched once, cached): `schema` (1),
  `pack` (content hash), `generated` (ISO), `levels: [{code, words, resources,
  cardSize}]`, and per resource `{id, level, from, to, cards, bytes, sha256, url}`.
  No per-card ids: the `from`/`to` numbers plus the id grammar give the mapping,
  which keeps the manifest at a few KB instead of 6,080 entries.
- **Stable ids.** `en-<level>-<nnnn>` must never be renumbered or reused: they are
  the keys of `state.memory`, `state.bookmarks`, `state.mistakes` and every
  review row. A content edit changes `front`/`back`/`example`, never the id. The
  parallel `data/englishVocab/` rewrite must keep that property; if it renumbers,
  every learning record in every install is orphaned.
- **CEFR metadata** travels in three places that must agree: the level directory
  in the URL, the `level` field in the payload, and the id prefix. The audit
  recommends the id as the authority and the other two as checks.
- **Card-to-resource lookup** is `level = id.slice(3,5)`, `n = Number(id.slice(6))`,
  `resource = Math.ceil(n / 24)`. The manifest is needed for integrity and
  versioning, not for routing.
- **Versioning.** Immutable, content-hashed file names (`/content/v1/b2/0042-<hash>.json`),
  so `Cache-Control: public, max-age=31536000, immutable` is safe and the worker
  can treat a fetched resource as permanent. Records never reference a content
  version — only ids — so a content release cannot invalidate progress.
- **Integrity.** Compare `sha256` from the manifest with `crypto.subtle.digest`
  after fetch (secure context required — HTTPS and `127.0.0.1` both qualify). SRI
  attributes do not apply to `fetch()`; this is the JSON equivalent. A mismatch
  discards the response and keeps the previous cache entry.
- **Compression.** JSON compresses to 32 % with gzip and 22 % with brotli on this
  data (197,229 / 150,412 B for the pack); the level packs get the same ratio.
  Ship as plain UTF-8 JSON with `Content-Encoding` negotiated by Vercel — a custom
  binary format would buy single-digit percent and cost debuggability. 24-card
  resources are below the point where a per-file format matters.

---

## 9. Phase plan (what each touches, what could break)

| Phase | Scope | Files it will touch | Main risk |
|---|---|---|---|
| 0 | this document | `docs/ace/00-audit.md` | none |
| 1 | vocabulary/state separation | `services/engines/curriculum.ts`, `vocabCard.ts`, `session.ts`, `services/storage/schema.ts` (`isProgressId`), screens that call `getWord()`/`ALL_WORDS` | a record whose word is not loaded is refused by the schema today |
| 2 | remote delivery | new content source, the build graph (drop `data/englishVocab/*` from the entry chunk), `vercel.json` headers, worker content cache | first paint assumes content is present; boot gate; e2e fixtures |
| 3 | bounded repository (100) | new repository + selector, session planning, practice distractor generation | no owner of a cross-mode cap exists today; dictionary browses the whole pack |
| 4 | predictive selection | selector over FSRS-7 due dates, lesson order, recency | must read schedules, never write them; must not prune records |
| 5 | prefetching | fetch layer, worker, session start | iOS suspends the app; cellular cost; must stay idempotent |
| 6 | service worker | `public/sw.js`, `scripts/service-worker-build.mjs`, `services/offline.ts`, `offline-core.ts` | three copies of `RUNTIME_LIMIT`; cache ownership; shell version churn |
| 7 | storage budget | `services/storage/backend.ts`, new content store, eviction | records and content share one origin quota; localStorage root is 1.88 MB |
| 8 | migration | `migrate.ts`, `appMigration.ts`, `chunkLayout.ts`, `schema.ts`, `backup.ts` | the only phase that can lose history; rollback must leave the old root live |
| 9 | offline settings UI | `app/settings/offline.tsx`, `store/useOfflineStore.ts`, copy | honesty of "Cached"; design and a11y gates |
| 10 | performance validation | `scripts/session-perf.mjs`, `cross-browser.mjs`, a new export-based baseline | current scripts measure the dev server or Chromium only |

Sequencing note: Phase 2 depends on Phase 1 (content must be able to be absent
before it can arrive late), and Phase 3 depends on Phase 2 (a cap needs a
repository to bound). Phases 6 and 7 are independent of 4 and 5 and can land in
either order. Phase 8 must land before any release that changes what the root
means.

---

## 10. Open questions for Phase 1

1. **Is the id space frozen?** The parallel `data/englishVocab/` rewrite must keep
   `en-<level>-<nnnn>` stable and dense. If it renumbers, this programme needs an
   id-alias table and a record migration, and the whole resource mapping changes.
2. **What does "cached card" mean for the dictionary and practice?** The cap is
   across "all levels, decks, practice modes and storage"; browsing the dictionary
   currently implies the whole pack. Either the browser is network-backed, or the
   dictionary is bounded too and must say so.
3. **Is a cold-offline install allowed to show fewer than 100 cards?** The first
   visit has no content beyond what the shell carries. Shipping the A1 level
   (586 cards, 21,704 B gzip) inside the shell would make a fresh offline install
   useful; shipping nothing would make it empty.
4. **Does the pool survive an eviction?** iOS can delete everything. The design
   should treat the pool as disposable and the records as precious, and say so in
   the Settings copy.
