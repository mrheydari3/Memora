# Phase 0 baseline

Everything in this document was measured on this machine on 2026-12-06, in the
worktree `/Users/mrh3ydari/Desktop/Memora-engine`. Nothing here is estimated; where
a number could not be taken, the section says so.

Raw output: [`phase-0/baselines/storage-baseline.json`](phase-0/baselines/storage-baseline.json),
[`phase-0/baselines/runtime-cold.json`](phase-0/baselines/runtime-cold.json),
[`phase-0/baselines/sw-meta.json`](phase-0/baselines/sw-meta.json).

## 1. Git state

| Fact | Value |
| --- | --- |
| Worktree | `/Users/mrh3ydari/Desktop/Memora-engine` |
| Branch | `feat/memory-engin-7` |
| Base commit | `79c2f3eeb2c2075acdae7ce58131b161e1718e64` |
| Base is | `origin/main` tip at fetch time (identical SHA) |
| Commits on `main` | 356 |

`main` head and the eight commits behind it at the start of this phase:

```
79c2f3e Merge pull request #8 from mrheydari3/fix/ios-app-bar
2550798 Gate the app bar repair branch on its own head
9e01a30 Rebuild the app bar as one painted container with no filtered layer
29a93c5 Merge pull request #7 from mrheydari3/phase11/release-review
f205821 docs: correct the swap re-check line reference
e41f31c docs: record the CI run behind the release review
39de58c ci: gate the release review branch
88ccb09 docs: review phase 11 for release readiness
```

How: `git fetch origin`, `git rev-parse HEAD`, `git rev-list --count origin/main`,
`git log --oneline -8 origin/main`, `git worktree add`.

## 2. Environment and dependency baseline

| Fact | Value | How |
| --- | --- | --- |
| Node | `v26.7.0` | `node -v` |
| npm | `11.19.0` | `npm -v` |
| Platform | `darwin arm64` (Apple silicon) | `process.platform/arch` |
| Declared engine | `node >=22.13.0` | `package.json` `engines` |
| Install | `npm ci` exit 0, lockfile untouched | `npm ci --no-audit --no-fund` |
| Installed tree | **523 MB**, 391 top-level entries, 713 packages in the lockfile (`lockfileVersion` 3) | `du -sh node_modules`; `package-lock.json` |
| App version | `4.0.0` | `package.json` |
| Scheduler | `ts-fsrs@5.4.1`, pinned exactly (no range) | `package.json`, `package-lock.json:9333-9340` |
| `ts-fsrs` runtime dependencies | **none** | installed `node_modules/ts-fsrs/package.json` |
| `ts-fsrs` on disk | 708 KB | `du -sh node_modules/ts-fsrs` |

What the lockfile pins for the scheduler:

```
"node_modules/ts-fsrs": {
  "version": "5.4.1",
  "resolved": "https://registry.npmjs.org/ts-fsrs/-/ts-fsrs-5.4.1.tgz",
  "integrity": "sha512-mOp9+oexJexBTkwjg/jQI1aSUQRLIAvbimeKHLSmVdNJPwObugFNKmZkoggH5d6kZ0uaWLboP1Al1DnXAfIb9w==",
  "license": "MIT"
}
```

The target dependency was verified in a throwaway install
(`/tmp/tsfsrs6`, `npm i ts-fsrs@6.0.1`), not from memory:

- version `6.0.1`, runtime dependency `@open-spaced-repetition/srs-kit@1.0.1`;
- README: *"ts-fsrs v6 supports FSRS-3, FSRS-4, FSRS-4.5, FSRS-5, FSRS-6, and
  FSRS-7. The library version and FSRS model version are independent."*;
- `DefaultScheduler()` returns a **Promise**; omitting `version` selects FSRS-7;
- FSRS-7 memory state is `{ stability, stabilityFast, difficulty }`;
- the 5.x surface (`fsrs`, `generatorParameters`, `next`, `repeat`,
  `retrievability`, `rollback`) still exists but is marked `@deprecated`.

## 3. Bundle and runtime baseline

Built with `npm run build:web` (`expo export --platform web` plus the service
worker stamp). Export exit 0.

| Fact | Value |
| --- | --- |
| Entry JS | **2,977,810 bytes** (`dist/_expo/static/js/web/entry-3c1e480e89aef7618b2e25ee98ef015f.js`) |
| CSS | **12,224 bytes** (`dist/_expo/static/css/web-74206897ee8b533409c4c2172e4390c1.css`) |
| `dist/` on disk | 15 MB |
| Precache manifest | **17 paths**, 10 of them critical |
| Build worker id | **`memora-v4-shell-8401aaff6363`** (runtime cache `memora-v4-runtime-8401aaff6363`, runtime limit 80) |

The precache list, in order: `/`, the entry JS, the CSS, `/index.html`,
`/manifest.json`, `/favicon.ico`, `/favicon-v5.ico`, `/apple-touch-icon-v5.png`,
`/icon-192-v5.png`, `/icon-512-v5.png`, `/icon-maskable-512-v5.png`, and six
fonts (Inter 400/500/600/700, MaterialIcons, Vazirmatn).

**Cold start to usable Home**, production export served from a local static
server (never the dev server), Chromium (Playwright 1.64), viewport 390×844,
dark, a fresh browser context per sample, five runs,
`node --import ./scripts/ts-resolve.mjs scripts/perf-batch7.mjs --runs=5 --only=cold`:

| Sample | p50 | p95 | min / max |
| --- | ---: | ---: | ---: |
| First paint | 28 ms | 84 ms | 28 / 84 |
| First contentful paint | 28 ms | 84 ms | 28 / 84 |
| Fonts ready | 5 ms | 19 ms | 4 / 19 |
| **Usable Home** (body + tabs rendered) | **1,613 ms** | **1,683 ms** | 1,605 / 1,683 |
| Usable Home, worker already installed and controlling | 1,627 ms | 1,632 ms | 1,605 / 1,632 |

"Usable" is the harness's own launch check (the page body and the tab bar are
present), read from `performance.now()` relative to navigation start. The worker
case is not faster: paint is already at ~28 ms and the remaining time is parse,
execute and hydration.

## 4. Storage baseline

Measured through the real save path (`saveLearningStateToStorage`), in memory
storage that records every write, with a fixed clock. Script:
`scripts/memory-engin-baseline.mjs` (`npm run baseline:engine`). Raw:
`phase-0/baselines/storage-baseline.json`.

Worst case as specified: all **6,080 words** introduced, **18,250 reviews**
(ten a day for five years), **1,825 study-log days**, **2,000 practice results**,
507 completed lesson records (the builder creates one per 12 words; the pack has
508 lessons, the last of which holds 8 words).

| Quantity | Value |
| --- | ---: |
| State as one JSON string | 4,580,143 B |
| **Total stored bytes** (UTF-8 key + value) | **4,613,137 B (≈ 4.61 MB)** |
| Root payload (`memory:v4:root`) | 523,969 B |
| Keys | 245 |
| Chunk keys | 244 (61 memory chunks, 183 review chunks) |
| Largest single value | 523,969 B — the root itself |
| Chunk size | 100 records (`PROGRESS_CHUNK_SIZE`, `services/storage/persistence.ts:44`) |
| Chunked threshold | 512,000 B (`ROOT_MONOLITH_LIMIT_BYTES`, `services/storage/persistence.ts:46`) |

**What one answer writes** at that size:

| Write | Bytes |
| --- | ---: |
| 2 content-addressed chunks (`memory:v4:c:*`) | 37,395 |
| `memory:v4:root:tmp` | 523,969 |
| `memory:v4:root` | 523,969 |
| **Total for one answer** | **1,085,333 B (≈ 1.09 MB)** |

The revision advances by exactly 1 and a re-hydration reproduces all 6,080 words
and 18,250 reviews. The chunk data is small, as the content-addressed layout
intends; the cost is the root, which carries the non-chunked collections
(lessons, practice, study log, mistakes, bookmarks, `newByDay`) and is written
twice per save. This is the number [ADR 0004](adr/0004-storage-and-ledger-growth.md)
exists to bring down.

Scaling (same history shape, fewer words; practice and study log held constant):

| Words | Reviews | Stored | Root | Chunks | One answer writes |
| ---: | ---: | ---: | ---: | ---: | ---: |
| 500 | 1,825 | 753,389 B | 379,955 B | 24 | 794,277 B |
| 1,000 | 3,650 | 1,140,813 B | 392,930 B | 47 | 823,204 B |
| 2,000 | 5,475 | 1,696,361 B | 417,728 B | 75 | 875,778 B |
| 4,000 | 12,775 | 3,248,565 B | 469,471 B | 168 | 979,339 B |
| 6,080 | 18,250 | 4,613,137 B | 523,969 B | 244 | 1,085,333 B |

## 5. Gates

Run in the worktree on this machine, after `npm ci`. Each command's own exit
status was captured before its output was filtered.

| Gate | Result |
| --- | --- |
| `npx tsc --noEmit` | exit 0 |
| `npm test` | exit 0 — **476 tests, 476 pass, 0 fail** (`data/**`, `services/**`) then **3 tests, 3 pass** (service-worker build). Total **479**. |
| `npm run test:surfaces` | exit 0 — **11 tests, 11 pass** |
| `npm run test:fixtures` | exit 0 — **13 tests, 13 pass** |
| `npm run check:design` | exit 0 — "Design tokens: clean (62 files checked)" |
| Engine integrity (CI job `engine-integrity`) | exit 0 — **168 tests, 168 pass, 0 fail** (`services/engines/**`, `data/intelligence/**`) |
| `npx playwright test` (dev server) | **121 tests: 115 passed, 6 failed** on the first run — see below |
| `npx playwright test -c playwright.boot.config.ts` | exit 0 — **26 tests, 26 pass** |
| `npm run build:web` | exit 0 — `Exported: dist`, worker `memora-v4-shell-8401aaff6363`, 17 precached, 10 critical |
| `npm run test:engine` (new) | exit 0 — **13 tests, 13 pass** |

### The e2e run, honestly

The first `npx playwright test` run **reused a dev server already listening on
8081** (another checkout's process; the config sets `reuseExistingServer: true`).
It reported 121 tests: **115 passed, 6 failed**:

- `phase6.spec.ts:151` automatic playback off leaves a new card silent
- `phase7.spec.ts:11` a development preview removes a stale worker and never registers one
- `practice.spec.ts:333` "wrong, unanswered, leave and manual Results" (cloze)
- `skeleton.spec.ts:15` the launch skeleton renders after the delay
- `startup.spec.ts:11` the route stays unmounted until both stores finish hydrating
- `startup.spec.ts:27` every progress route waits for learning hydration before painting

Because the brief requires not believing a failure taken against a port this
worktree does not own, those six were re-run **alone, single worker, against a
dev server started from this worktree on port 8090**: **14 tests, 14 passed**
(nine practice modes plus the five other specs), exit 0.

The full suite was then run against that worktree-owned server with the default
four workers: **121 tests, 119 passed, 2 failed** —
`phase7.spec.ts:11` (expected 0 service workers in a development preview,
received 1) and `startup.spec.ts:27` (expected no `screen-body` before
hydration, received 1). Both were re-run solo and failed again; an earlier solo
run of the same two had passed. Both are timing-sensitive on a warm dev server,
and **both are in the repository's own `grep-invert` list for the
export-server run** (`.github/workflows/ci.yml`, job `e2e (production export)`),
so upstream already treats them as dev-server-dependent rather than as product
regressions. This branch changes no application code and modifies no test. The
full log is `phase-0/baselines/e2e-worktree.txt`.

Verdict for the baseline: **119 of 121 pass deterministically on this machine;
two pre-existing specs are non-deterministic against a warm dev server.** Phase
1 must not "fix" them by editing the assertions; if they stay noisy they need a
own investigation with the owner's agreement.

### Boot suite, honestly

The first boot run failed 20 of 26 with
`Executable doesn't exist at node_modules/playwright-core/.local-browsers/...`.
That is an environment gap, not a code failure: `playwright.boot.config.ts` sets
`PLAYWRIGHT_BROWSERS_PATH=0`, so it needs browsers installed inside the new
worktree. After `PLAYWRIGHT_BROWSERS_PATH=0 npx playwright install chromium` the
suite ran **26 passed**, exit 0.

## 6. FSRS-6 behaviour as the code actually is

### Where the scheduler is created

- **Production path:** `services/engines/memory.ts:32-40` creates **one
  module-level scheduler** at import time with `fsrs(generatorParameters({...}))`.
  It is the scheduler the v4 session, statistics and due counts use.
- **Legacy per-deck path:** `data/fsrs-params.ts:171-181` caches a scheduler per
  parameter signature for decks (`getFsrsScheduler`), and
  `data/schedulers/fsrs.ts:127-185` wraps it per deck. The shipping v4 course
  does not use it; `docs/learning-engine.md` says so explicitly ("The older
  per-deck preset module remains for migrated v3 data and tests").
- **Prototype path:** `prototype/memora-v4/src/lib/memory.ts` contains a second
  copy of the same wrapper and its own scheduler, with its own
  `prototype/memora-v4/package.json`.

### Policy values in force

`services/engines/memory.ts:23-30` (`FSRS_PRESET`), passed verbatim at `:32-40`:

| Parameter | Value |
| --- | --- |
| Desired retention | `0.9` |
| Maximum interval | `36500` days (100 years) |
| Fuzz | `true` |
| Short-term scheduling | `true` |
| Learning steps | `['1m', '10m']` |
| Relearning steps | `['10m']` |

Fuzz is deterministic for a fixed review instant (asserted in
`data/schedulers/fsrs.test.ts`). The maximum interval is applied by the library,
including its `Hard < Good < Easy` ordering after the cap
(`data/schedulers/fsrs.test.ts:200-225`). The defaults for per-deck decks that
predate the fields are `data/fsrs-params.ts:36-43`, with retention clamped to
`0.70–0.97` and steps required to be under 24 hours (`:132-150`).

### How ratings map from lesson answers

- A scored lesson answer maps **correct → 3 (Good)**, **incorrect → 1 (Again)**:
  `services/engines/session.ts:377-380` (`recordAnswer`).
- Matching rounds map each pair the same way:
  `services/engines/session.ts:711`.
- A scheduled review passes the learner's own 1–4 rating through:
  `services/engines/session.ts:785` (`attemptRating`).
- Practice is unscored: `recordAnswer(..., scored: false)` returns before any
  scheduler call (`services/engines/session.ts:357-371`), so practice never moves
  a due date.

### What `isMastered` means today

Defined at `services/engines/memory.ts:269-275`:

```ts
export const MASTERY_STABILITY_DAYS = 21;
export const MASTERY_MIN_REPS = 3;

export function isMastered(memory: Memory | undefined): boolean {
  if (!memory) return false;
  return memory.state === 'Review' && memory.stability >= MASTERY_STABILITY_DAYS && memory.reps >= MASTERY_MIN_REPS;
}
```

A word is "mastered" when the scheduler currently holds it in `Review` with at
least 21 days of stability after at least 3 repetitions. It is a statement about
the scheduler's opinion of one word pair, not about demonstrated recall.

Every reader (all confirmed by search):

| Reader | Use |
| --- | --- |
| `services/engines/stats.ts:152` | per-level `mastered` tally |
| `services/engines/stats.ts:286` | overview `mastered` count |
| `components/v4/index.tsx:501` | word-row status label |
| `app/word/[id].tsx:81` | word detail status |
| `app/dictionary.tsx:56-57` | "learning" / "mastered" filters |

### How a review is persisted

1. The engine appends a ledger row to `state.reviews`
   (`ReviewEvent`: `id`, `wordId`, `at`, `rating`, `correct`, `source` —
   `services/engines/types.ts:44-52`) at
   `services/engines/session.ts:801-811`, and stores the new memory record at
   `:813-820`. Lessons write their rows at `:561-570`, matching at `:706-715`.
2. The store commits: `store/useLearningStore.ts:183-200` sets state in memory
   first, then calls `saveWithMerge` (`:157-181`), which retries a bounded number
   of times by re-reading and merging on a revision conflict.
3. `services/storage/learning.ts:130-137` delegates to
   `saveLearningStateToStorage` (`services/storage/persistence.ts:1616-1656`),
   which hydrates/plans chunks and swaps the root atomically
   (`replaceRootAtomically`, `:1103-1148`). The load side is
   `hydrateLearningState` (`:1689-1742`).
4. Storage keys: root `memory:v4:root` (`services/storage/migrate.ts:38`), chunks
   `memory:v4:c:<hash>.<hash>` (`migrate.ts:116`), temporary root
   `memory:v4:root:tmp`, leases `memory:v4:lease:*`. v3 keys are listed in
   `data/storageKeys.ts`.

## 7. Reproducible fixtures

`tests/memory-engin/fixtures.ts` and `fixtures.test.ts`, wired as
`npm run test:engine`. Every fixture is a pure function of `(id, now)`; the fixed
clock is `2026-12-06T12:00:00.000Z`. Each writes into an empty store and declares
its record counts, its storage layout and a SHA-256 digest of its durable entries.

| Fixture | Contents | Layout | Words | Reviews | Lessons | Digest (first 16) |
| --- | --- | --- | ---: | ---: | ---: | --- |
| F0 `fresh-learner` | empty store | none | 0 | 0 | 0 | `e3b0c44298fc1c14` |
| F1 `beginner` | one completed lesson, 12 words, 12 reviews | monolith | 12 | 12 | 1 | `a5ec6be49a74bd09` |
| F2 `experienced` | 600 words, all four states, 2,400 reviews | monolith | 600 | 2,400 | 40 | `abdfdab6356bc48a` |
| F3 `full-curriculum` | all 6,080 words, all 508 lessons | chunked | 6,080 | 6,080 | 508 | `4ff50eccffe12553` |
| F4 `long-review-history` | 6,080 words, 18,250 reviews over 5 years | chunked | 6,080 | 18,250 | 508 | `4609730567d19d4c` |
| F5 `interrupted-session` | review session at index 3, one undo entry | monolith | 12 | 3 | 0 | `29d008fed11df018` |
| F6 `v3-migrated` | v3 keys through `ensureV4Root`, backup present | monolith | 20 | 39 | 0 | `25151b6dab5e2821` |
| F7 `existing-v4` | chunked v2 content-addressed root | chunked | 600 | 3,000 | 40 | `7d72afd1b8c2c5ea` |
| F8 `quota-failure` | refused chunk write after a committed root | monolith | 600 | 2,400 | 40 | `abdfdab6356bc48a` |
| F9 `cross-tab-conflict` | stale writer refused, winner's root intact | monolith | 600 | 300 | 40 | `1682a7180febd469` |

Notes that matter for later phases:

- F8's stored bytes are identical to F2's **on purpose**: the point of the
  fixture is that a refused save leaves the previous root exactly as it was.
- Four volatile root fields (`migratedAt`, `updatedAt`, `writerId`, and a v2
  descriptor's clock-minted `id`) are pinned to the fixture clock, and transient
  lease keys are dropped; without that no fixture built through the real save
  path could be byte-identical twice. The digest excludes those fields and covers
  everything describing the learner.
- F6 has no revision because `ensureV4Root` writes a root without one; revisions
  begin with the first save.
- F5's session resumes at index 3 with three answers, `revealed: false` and one
  undo entry naming `review-interrupted-2`.

## 8. Contradictions and surprises found in the current code

1. **The production scheduler is not the per-deck scheduler.** The v4 app
   schedules from one module-level FSRS instance with a fixed preset
   (`services/engines/memory.ts:23-40`). The deck-level parameters
   (`requestRetention`, `maximumInterval`, `enableFuzz`, learning steps,
   `data/types.ts:105-113`) are persisted and editable but are **not consulted**
   by the shipping session engine. `docs/learning-engine.md` states this; the
   deck-settings UI still presents them as if they were in force.
2. **A stale header comment on production code.** `services/engines/memory.ts:1-10`
   describes the file as "the FSRS-6 scheduler, wrapped for the prototype" and
   says "the memory records live in the prototype's own localStorage namespace".
   It is the production memory engine.
3. **A second implementation of the same engine exists** under
   `prototype/memora-v4/src/lib/memory.ts` with its own dependency tree
   (`prototype/memora-v4/package.json`, `ts-fsrs@5.4.1`). It is not imported by
   the app, but it is a copy that will drift as soon as this programme starts.
4. **The chunked root is not fully chunked.** At the worst case the root payload
   is 523,969 B — larger than the 512,000 B monolith limit it is supposed to
   avoid — because lessons, practice results, the study log, mistakes, bookmarks
   and `newByDay` still live inside it. Chunking applies to memory and reviews
   only.
5. **One answer writes ~1.09 MB at that size**, almost all of it the root written
   twice. This is the largest structural cost in the current design and the main
   input to ADR 0004.
6. **The engine version is not recorded anywhere.** Nothing in the stored root
   says which model or rule set produced its numbers; only the app version and
   the migration marker exist.
7. **`ts-fsrs` 6.x is not a drop-in version bump.** It is a new API (async
   factory, new card/revlog shape, `stabilityFast`); the 5.x entry points remain
   only as deprecated compatibility. Any plan that assumes `npm i ts-fsrs@6.0.1`
   and a type fix is wrong.
8. **The brief's counts are correct:** 6,080 words, 508 lessons, 130 units, 5
   levels (`CURRICULUM_TOTALS`), 54 surfaces over 22 route patterns
   (`tests/ui/surfaces.ts`), app `4.0.0`, root key `memory:v4:root`.

## 9. What could not be measured on this machine

- **Real browser quota behaviour at 4.6 MB.** The baseline measures bytes
  written, not whether Chromium accepts them. The batch 7 record
  (`docs/audit/phase11/performance-batch-7.md` §3) reports that a save of this
  size was refused in the browser; Phase 0 did not re-run that scenario. Doing so
  needs the `large`/`session` sections of `scripts/perf-batch7.mjs` against a real
  browser profile.
- **Native builds.** None exist and none were measured; this is a web/PWA.
- **Firefox and WebKit.** Only Chromium was measured; the repository's own
  verification boundary says the same (`docs/architecture.md`).
- **CI runner timings.** The numbers above are from this Mac, not from
  `ubuntu-latest`.
