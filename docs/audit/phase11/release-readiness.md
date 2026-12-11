# Phase 11 — release readiness

**Head reviewed:** `66a26bb6` (PR #6 merged into `main`) · **Branch:** `phase11/release-review`, cut from
that commit · **Register:** [`defect-register.md`](./defect-register.md) · **Plan:**
[`plan.md`](./plan.md).

## Verdict

**No blocker.** Nothing in this review requires a fix before release. The two Medium performance
defects this review left open are both closed: `D-4.2` in 4.4.3 (a save reuses the root it just
committed) and `D-4.4` in 4.4.4 (cross-tab adoption is coalesced, and the stored token is checked
before any state is hydrated). Neither ever lost data or showed a wrong number.

Everything else in the register is either closed with a test that fails without its fix, accepted with
a written reason, or withdrawn with the evidence that it does not reproduce. The one fix that cannot be
verified on this machine is the iOS standalone app bar (`D-10.1`); it ships as a layer-order correction
and needs Hadi's phone to confirm.

## What this review did

1. Read the register and all ten batch reports in this directory, then checked the claims against the
   source at `66a26bb6` rather than against the reports.
2. Ran the gate set on this branch: `tsc`, unit, surfaces, fixtures, design, e2e alone, boot, build.
3. Broke each of the three critical protections on purpose, ran the suite that should catch it, and
   restored the file (`git status` clean after each). The results are in
   [The critical three](#the-critical-three-end-to-end) and are the only claims here described as
   verified by breaking.
4. Did **not** change application code. The only file this branch adds is this document.

## Register totals

33 defects were raised in the audit (3 Critical, 9 High, 15 Medium, 6 Low) plus 2 process gaps. The
phase also added five entries found while fixing or retesting: `D-2.8` (double-counted answer
counters, Medium), the batch 9 addendum (an answer that could not be saved at full curriculum size,
Critical), and the three real-device defects `D-10.1` (High), `D-10.2` (High) and `D-10.3` (Medium).
Totals as they stand: **38 entries — 4 Critical, 11 High, 17 Medium, 6 Low — plus 2 gaps.**

| Disposition | Count | Entries |
| --- | --- | --- |
| Closed with a test | 33 | all of Area 1 (11), Area 3 (6), Area 2 except its two decisions (5), Area 5's four fixes, D-4.1, D-4.2, D-4.3, D-4.4, the batch 9 addendum, D-10.2, D-10.3 |
| Closed by decision, pinned by tests | 2 | `D-2.4` advisory goal, `D-2.6` calendar-day allowance |
| Withdrawn after reproduction failed | 1 | `D-2.3` |
| Accepted, cannot be fixed in this phase | 1 | `D-5.3` (3 advisories remain) |
| **Open** | **0** | — `D-4.2` closed in 4.4.3, `D-4.4` closed in 4.4.4 |
| Unverified, ships as a correction | 1 | `D-10.1` |
| Process gap closed / open | 1 / 1 | `G-1` closed by CI; `G-2` open |

### Area 1 — storage and concurrency (11 of 11 closed)

| ID | Sev | Disposition | Evidence |
| --- | --- | --- | --- |
| D-1.1 | Critical | Closed | `services/storage/concurrency.test.ts` — three tests; commit `837f1bb` |
| D-1.2 | Critical | Closed | same file — "a trim from another tab must not delete chunks a save is still writing", "a foreign trim must not remove the temp root a swap is using"; `837f1bb` |
| D-1.3 | High | Closed | same file — two tests, including the swap-window commit; `837f1bb` |
| D-1.4 | High | Closed | `services/storage/backup-consistency.test.ts` — export during a foreign save; `837f1bb` |
| D-1.5 | Medium | Closed | `services/storage/recovery.test.ts`, 11 cases, and the Settings row ("Recover previous progress"); batch 4 |
| D-1.6 | Medium | Closed | `services/storage/backup.test.ts` — restore over a chunked root keeps the pinned generation, removes the orphan; batch 5 |
| D-1.7 | Medium | Closed | `services/storage/settingsMerge.test.ts`, 7 cases (field-level merge under a Web Lock); batch 5 |
| D-1.8 | Medium | Closed | `services/storage/persistence.test.ts` — attempts stop growing after the third failure; batch 5 |
| D-1.9 | Medium | Closed | `concurrency.test.ts` — save at expected 12 against a root at revision 3 conflicts; `837f1bb` |
| D-1.10 | Low | Closed | `persistence.test.ts` — failed sync swap leaves no temp key; batch 5 |
| D-1.11 | Low | Closed | `backup.test.ts` — storage that throws on reads returns `failed`, never rejects; batch 5 |

The residual limitation recorded in `837f1bb` stands and is not a defect: without `navigator.locks`
there is a one-`await` window between the swap-time token check and the root write, and localStorage
offers no compare-and-swap. With locks (every current browser) the swap is a critical section.

### Area 2 — learning engine (8 of 8 closed or decided)

| ID | Sev | Disposition | Evidence |
| --- | --- | --- | --- |
| D-2.1 | High | Closed | `services/engines/boundary.test.ts` — permutation rules, four cases; batch 2 |
| D-2.2 | High | Closed | `boundary.test.ts` — forged option and forged boolean; batch 2 |
| D-2.3 | Medium | **Withdrawn** | Does not reproduce: `advance()` ends in `finishSession()`, which nulls the session, so undo after finish is a no-op. The undo keying was hardened anyway; `session.test.ts` pins one `studyLog` row |
| D-2.4 | Medium | Closed by decision (advisory) | `services/engines/goal.test.ts` 5, `goalCopy.test.ts` 4; copy documented in `docs/learning-engine.md` §2; batch 4 |
| D-2.5 | Medium | Closed | `boundary.test.ts` plus `prepareSession` hydration case; batch 2 |
| D-2.6 | Low | Closed as by design | Calendar-day cap recomputed at build; changing it is a product decision, recorded in the register |
| D-2.7 | Low | Closed | Same boundary: choice steps accept option ids only; batch 2 |
| D-2.8 | Medium | Closed (found in batch 2) | `boundary.test.ts` matching case saw `correct: 2` for one answer before the fix |

`actionError`, the reason line Batch 2 left unrendered, is rendered in `app/session.tsx` since batch 3.

### Area 3 — PWA and offline engine (6 of 6 closed)

| ID | Sev | Disposition | Evidence |
| --- | --- | --- | --- |
| D-3.1 | Critical | Closed | `services/offline-sw.test.ts` — "a cache-write failure still returns the network response"; batch 3 |
| D-3.2 | High | Closed | Same file — install rejects on a missing critical entry point; `criticalAssetUrls` derives the manifest, `build:web` fails if the document names a script the export does not serve |
| D-3.3 | High | Closed | Same file — readiness requires every critical URL to be a real, non-opaque, non-empty response |
| D-3.4 | Medium | Closed | Same file — an interrupted precache leaves no cache and the retry rebuilds |
| D-3.5 | Medium | Closed | Same file — ownership survives losing IndexedDB (in-cache marker), and a look-alike foreign cache is never swept |
| D-3.6 | Low | Closed | Same file — eviction removes the least recently used entry; the two-generation bound has its own test |

### Area 4 — performance (all closed; two of them after this review)

| ID | Sev | Disposition | Evidence |
| --- | --- | --- | --- |
| D-4.1 | High | Closed | One serialisation per save: `docs/audit/phase11/performance-batch-7.md`, 4 → 2 serialisations and 1,916,704 → 958,352 bytes per answer, measured with `scripts/perf-batch7.mjs` |
| D-4.2 | Medium | **Closed in 4.4.3** | The sync save path keeps the root it committed with the exact string it wrote and reuses it while that string is still stored; a foreign commit, restore, migration or cleared key forces one parse. `persistence.test.ts`: 0 parses on the second answer, 1 on a foreign commit, which is refused |
| D-4.3 | Medium | Closed | `weakWordIds` builds the mistake count once; overview 203 ms → 159 ms at 6,080 words / 18,250 reviews; batch 7 |
| D-4.4 | Medium | **Closed in 4.4.4** | `subscribeToLearningRoot` now gathers a burst of signals for 50 ms and runs one read; a read in flight gathers the next burst into one more. The read compares the stored `revision` + `writerId` before hydrating, so an adopted root is never adopted twice. Measured against 4.4.3: 20 events → 20 reads became **20 events → 1 read**. `learning-adoption.test.ts` drives the real subscription; both behavioural tests fail on the 4.4.3 code |

No defect in this register is open. D-4.4 was the last one; the concurrency suite stayed green while it
was fixed, which was the plan's rule for touching the adoption path.

### Area 5 — security and dependencies (4 closed, 1 accepted)

| ID | Sev | Disposition | Evidence |
| --- | --- | --- | --- |
| D-5.1 | High | Closed | `services/storage/schema.ts` gate, 32 cases in `schema.test.ts`; wired into boot, import, restore, recovery and settings (batch 6) |
| D-5.2 | Medium | Closed | 12 MiB cap before `text()`/`JSON.parse`; oversized file and string refused; `schema.test.ts` |
| D-5.3 | High | **Accepted, reduced** | 8 advisories → 3, all moderate and all Expo build tooling; see [Numbers](#numbers-on-main). Only fix offered is `expo@52`, a three-major downgrade the brief forbids |
| D-5.4 | Medium | Closed | `services/nace.ts`, its test and `nace-sdk` removed; `npm ls nace-sdk` empty; no `nace` string in the export |
| D-5.5 | Low | Closed | `services/pwaHead.test.ts`, 4 cases — canonical and `og:url` name this origin, share images are local, no third-party head assets |

### Process gaps

| ID | Disposition | Evidence |
| --- | --- | --- |
| G-1 (no CI) | Closed | `.github/workflows/ci.yml`, 11 jobs; first green run `47655140869` fixed the browser path, then `47655544864` complete; every batch since is gated |
| G-2 (no real device) | **Open** | See [What only the phone can answer](#what-only-the-phone-can-answer) |

### Batch 9 and batch 10 entries

| ID | Sev | Disposition | Evidence |
| --- | --- | --- | --- |
| Batch 9 addendum — an answer could not be saved at full size | Critical (data loss) | Closed | `services/storage/incremental.test.ts`, 9 tests; one answer writes 61,337 B instead of 4,050,511 B at 4,033,739 B of history, and commits inside a 5 MiB area |
| D-10.1 — app bar empty in standalone | High (real device) | Fixed, **unverified on iOS** | `tests/boot/phase11-standalone.spec.ts` asserts the bar, its mark and both actions in a standalone window; the empty band did not reproduce in Chromium |
| D-10.2 — dock covered the end of a scroll | High (real device) | Closed | Same spec: all five tabs end above the dock at true end of scroll (30px in the export at 390×844, 18px with a 34px inset) |
| D-10.3 — greeting named the stored level | Medium (real device) | Closed | Same spec: C1 stored over A1 lessons greets `A1 Beginner` |

## The critical three, end to end

Each one below states the original failure, what prevents it now, and what actually happens when the
protection is removed. **All three were verified by breaking them on this branch** — the file was
mutated, the suite run, the file restored.

### D-1.1 — a stale save overwrote a newer tab after quota recovery

- **Original failure.** A save that hit quota re-read the root, pruned, and wrote again with no
  revision comparison, so a tab that had committed during the prune was overwritten with the stale
  snapshot. Batch 0 reproduced it: expected `[ 'tab-b' ]`, got `[ 'tab-a-stale' ]`.
- **What prevents it now.** Two layers, both from batch 1: the recovery branch re-runs `canCommit`
  after the trim and after the backup prune (`services/storage/persistence.ts:1502`, `:1521`), and every
  attempt writes through `stillBase()`, which re-reads the root inside the swap and rejects a foreign
  commit there (`:1424`). `canCommit` compares `{revision, writerId}`, so a root reset to a lower
  revision is a conflict, not a current root.
- **Which test fails when it is removed.** `services/storage/concurrency.test.ts`:
  - removing only the two recovery-branch checks: **9/9 still pass** — the swap-time re-check catches
    the same writes. The layers overlap by design.
  - removing only the swap-time re-check: **8/9**, failing
    "D-1.3 a foreign commit inside the swap window is not overwritten".
  - removing both: **6/9**, failing "D-1.1 a save that recovers from quota does not overwrite a newer
    tab", "D-1.1 a newer tab committing during the prune is not overwritten" and the D-1.3 swap-window
    case.
- **Verified by breaking:** yes, all three mutations above. The claim "this test protects D-1.1" is
  true only of the pair, not of either layer alone.

### D-1.2 — a trim deleted another tab's in-flight chunks

- **Original failure.** `trimStaleProgress` treated "not named by the root I just read" as garbage and
  deleted a generation another tab was still writing, so that tab swapped in a root naming missing
  chunks. Batch 0 reproduced it: `Saved memory chunk … is missing` on the next hydration.
- **What prevents it now.** A save writes a lease before its first chunk
  (`memory:v4:lease:<descriptor id>`) naming the chunk keys it wrote; `readLeases` pins every key a
  live lease names, and a snapshot lease pins forever. Collection and trim skip pinned keys, so a chunk
  is deleted only when no live root names it **and** no lease pins it. The temp root is protected the
  same way by the root lease. A tab that dies stops refreshing its lease and its chunks become
  collectable after `PROGRESS_LEASE_TTL_MS` (60 s) — safe because an uncommitted generation is by
  definition unreadable.
- **Which test fails when it is removed.** With the live-lease pin disabled in `readLeases`
  (`if (lease && now - lease.at <= PROGRESS_LEASE_TTL_MS)` → never), `concurrency.test.ts` gives
  **7/9**, failing "D-1.2 a trim from another tab must not delete chunks a save is still writing" and
  "D-1.2 a foreign trim must not remove the temp root a swap is using".
- **Verified by breaking:** yes.

### D-3.1 — a cache-write failure turned a 200 into an offline page

- **Original failure.** Network fetch and `cache.put` shared one `try`; with the quota full the catch
  returned the 503 offline page for a request that had reached the server. Reproduced in the vm worker
  harness before the fix.
- **What prevents it now.** `handleRequest` (`public/sw.js:440`) fetches first; on a response it runs
  `cacheFor` inside a `try` that only warns, then returns the network response unconditionally. Only a
  thrown `fetch` reaches the runtime cache, the shell document or the offline page.
- **Which test fails when it is removed.** With the guaranteed `try/catch` replaced by a bare
  `await cacheFor(...)`, `services/offline-sw.test.ts` gives **6/7**, failing exactly "D-3.1 a
  cache-write failure still returns the network response".
- **Verified by breaking:** yes.

## What is still open, deferred or withdrawn

- **`D-4.2` closed in 4.4.3.** A save reuses the root it just committed, while the bytes it wrote are
  still stored; a foreign commit, restore or cleared key forces one parse.
- **`D-4.4` closed in 4.4.4.** Cross-tab adoption is coalesced into one read per burst, and the token
  is compared before the state is hydrated.
- **`D-2.3` withdrawn.** It could not be reproduced; the register says so instead of claiming a fix.
- **`D-2.6` by design.** A calendar-day cap, not a bypass; changing it is a product decision.
- **`D-5.3` accepted in part.** Three moderate advisories remain; see the numbers section.
- **`G-2` open.** No real iPhone, Safari or installed PWA has run the gates on this machine.

## What only the phone can answer

One line each: what would confirm it.

1. **The iOS standalone render (`D-10.1`).** Install, open from the home screen: the band must show the
   mark, search and sparkles. Chromium's app window reports standalone and draws the bar, so only WebKit
   on iOS can show whether the layer-order correction was the cause.
2. **Notch and home-indicator insets (`D-10.2`).** Scroll every tab to the bottom on the notched phone:
   the last card must sit clear of the dock with a visible gap. Chromium emulates neither
   `env(safe-area-inset-*)` value.
3. **A real screen reader.** VoiceOver through Home, a lesson, a review and Settings: the reading order,
   the card announcement and the dock labels are only exercised by a real iOS screen reader; axe and
   the DOM assertions are not that test.
4. **Throttled network.** A cold load on Slow 3G or worse: `performance-batch-7.md` records 60 s to a
   usable Home on emulated 400 kbps because the bundle is 2.8 MB. A real phone would say whether that
   figure holds over a real radio, and whether the splash hand-off survives it.
5. **The storage wall on a real device.** Fill a large history on iOS and keep answering: the 61 KB
   answer save and the 5 MiB area are modelled here, but Safari's own quota, eviction policy and
   private-mode zero quota are the conditions the fix exists for.

## Numbers on main (`66a26bb6`)

| Item | Value |
| --- | --- |
| Unit tests (`npm test`) | **476** passed, plus **3** service-worker build tests = 479 |
| Route parity (`test:surfaces`) | **11** tests over **54** declared surfaces and **22** route patterns |
| Fixtures (`test:fixtures`) | **13** tests, **6** fixtures |
| Design tokens (`check:design`) | clean, 62 files |
| e2e (`test:e2e`, dev server) | **121** passed |
| e2e (production export, CI) | the same suite with six dev-only specs inverted by title |
| Boot and offline (`test:boot`, export) | **24** passed (21 + 3 standalone) |
| Cross-browser (CI) | 12 routes × 2 widths × 3 engines: axe WCAG 2.2 AA, overflow, 44 px targets, focus, 200% zoom, console/network errors |
| Build | worker `memora-v4-shell-171600e4dbfa`, 17 precached paths, 10 critical |
| Bundle | entry JS **2.8 MB**, CSS **12 KB**; `dist/` 15 MB on disk with fonts, icons and the worker |
| Advisories | **3**, all moderate |

The three advisories, and why each is accepted:

| Package | Why it is accepted |
| --- | --- |
| `minimatch` 10.2.6 | Reached only through `expo → @expo/fingerprint`; an Expo CLI build dependency, absent from the exported bundle. Fix requires `expo@52` |
| `@expo/fingerprint` | Carries the `minimatch` advisory only; same path, same remedy |
| `expo` 58.0.26 | Reported via its own `@expo/fingerprint`; npm's only fix is the three-major downgrade the brief forbids. The SDK 58 line is required by the project |

`npm ls minimatch` prints exactly one path: `memora → expo@58.0.26 → @expo/fingerprint@0.21.10 →
minimatch@10.2.6`. Nothing in `app/`, `components/`, `services/` or `data/` imports it.

## What a future engineer will trip over

### The return path from a v2 storage descriptor

The root's `progress` descriptor is `version: 2` since batch 9: explicit chunk keys plus digests, instead
of a generation prefix. Batch 7 and earlier builds validate that field with
`isProgressDescriptor` from `1a63e0d`, which returns `false` for anything but `version: 1`. So a build
from before batch 9 reads a v2 root as `corrupt`, refuses to hydrate it, and leaves it in place with
"This library root is corrupt. It has been preserved; restore a compatible backup instead of migrating
it." It does not overwrite the history — but that tab cannot use it either. There is no automatic
downgrade and there should not be one.

The way back is data, not code:

1. keep a backup file exported from a v2 build (Settings → Export backup); importing it into a v1 build
   writes a v1 root, or
2. stay on a v2 build and use **Recover previous progress** in Settings while the migration's snapshot
   exists. That snapshot holds the pre-migration v1 root, and a v2 build can hydrate a v1 root, so it
   is a genuine way back to the old layout.

Both are time-limited by the next restore: a restore replaces the snapshot.

### What happens if the migration's snapshot is lost

`migrateProgressLayout` refuses to migrate without a snapshot, so a lost snapshot never leaves a
half-migrated install at migration time. The snapshot is two keys: the record
(`memory:v4:snapshot:root`) and a lease (`memory:v4:lease:snap:<id>`) naming every chunk the old root
held.

- **Record lost, lease kept:** the old chunks stay pinned and can never be collected — a leak of the
  pre-migration history's size (up to ~4 MB) until a newer snapshot replaces the lease or a restore
  clears it. The live v2 root is unaffected.
- **Lease lost, record kept:** the next trim may collect the chunks the record names. Recovery then
  refuses with a reason ("the snapshot could not be read") instead of restoring a broken root. The
  live history is still intact; only the way back is gone.
- **Both lost after a successful migration:** the legacy chunks were already collected after the swap,
  so the v1 layout is unrecoverable. Nothing about the learner's current progress depends on it.

### The storage invariant

**Chunks are immutable and content-addressed; the root names every chunk.** Concretely, and in the
order the code depends on it:

1. A chunk key (`memory:v4:c:<digest>`) is derived from its own items and is written once. Never
   rewrite a chunk value, and never reuse a key for different content.
2. The root's descriptor names every chunk key it needs and its digest, with `keys[i]`, `hashes[i]` and
   the 100-record range kept aligned. A reader must be able to hydrate exactly what the root names.
3. A save writes its chunks first, then the root (temp, then swap, under the token check). No chunk is
   deleted before the swap lands.
4. A chunk is collectable only when no live root names it **and** no lease (save lease younger than
   60 s, or snapshot lease) pins it.
5. A chunked root never goes back to a monolith.

Breaking any of these loses history silently, which is the one failure mode this phase exists to
prevent. `services/storage/incremental.test.ts` and `concurrency.test.ts` are the two suites to run
before touching the save path.

## Gates on this branch

Run on `phase11/release-review` at `66a26bb6` plus this document.

| Gate | Result |
| --- | --- |
| `npx tsc --noEmit` | 0 |
| `npm test` | 476 + 3, 0 failed |
| `npm run test:surfaces` | 11 passed |
| `npm run test:fixtures` | 13 passed |
| `npm run check:design` | clean, 62 files |
| `npm run test:e2e` (alone) | 121 passed, 4.5 min |
| `npm run test:boot` | 24 passed, 1.1 min |
| `npm run build:web` | exported, worker `memora-v4-shell-171600e4dbfa`, 17 precached, 10 critical |

CI: run **47665234474**, 11 of 11 jobs green, on `39de58c`, which carries the content of this
document. The commit that added this line changes only this sentence and is gated by the same
workflow.

Two operational notes from this run, both environment rather than code:

- **A stale static server on 8081 makes the e2e suite lie.** `playwright.config.ts` sets
  `reuseExistingServer: true`, so a leftover `scripts/serve-dist.mjs --port=8081` is reused as if it
  were the dev server and exactly the six export-only specs fail (`phase7` dev-preview, two `startup`
  hydration, three `phase6` sound/speech). Kill it and rerun: 121 pass. Check the port before believing
  an e2e failure.
- **Two real-device defects have desktop-only tests.** `phase11-standalone.spec.ts` opens a real
  Chromium app window locally and falls back to the emulated standalone media query in headless CI; its
  own stdout says which path ran.
