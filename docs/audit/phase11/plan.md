# Phase 11 — fix plan

**Baseline:** `e71ae3b` · **Branch:** `repair/v4-production-hardening` · **Register:**
[`defect-register.md`](./defect-register.md) (33 defects + 2 gate gaps).

This plan covers steps 3–9 of the brief. Step 1 (audit) and step 2 (register) are done and committed on
this branch. No fix is started here; the branch currently carries audit documents only.

## Ordering principle

Fix in the order that stops silent data loss first, then restores broken guarantees, then reduces cost.
Concretely, three rules decide the order:

1. **A defect that can destroy history outranks one that shows a wrong number.** `D-1.1`, `D-1.2`,
   `D-1.3` and `D-1.4` can lose or corrupt a learner's progress without an error message. Nothing else
   in the register has that property.
2. **A defect that is the cause of another defect is fixed before its symptom.** The revision
   comparison (`D-1.9`) is fixed before restore is reworked (`D-1.3`), and the schema gate (`D-5.1`)
   before restore's failure paths (`D-1.11`), because both symptoms disappear once the cause is gone.
3. **A defect whose fix changes an interface waits until the tests that call that interface exist.**
   The engine boundary work (`D-2.1`, `D-2.2`) changes `submitAnswer`'s signature; it goes before the
   statistics work (`D-2.3`) so the latter is written against the new boundary, and after the
   concurrency harness so the same deterministic storage double can drive both.

Within a batch, the cheapest fix goes first so the branch stays green between commits.

## Batches

Each batch is one to three commits, followed by the full gate suite before the next batch starts. A
batch is not "done" until its new tests fail without the fix and pass with it — the test is written
first, run red, then made green.

### Batch 0 — Reproduction harness (no production change)

- A deterministic storage double with **interleaving hooks**: a scripted queue that can pause a write
  between "chunks written" and "root swapped", force a quota error at a chosen call, and observe what
  another writer did in the gap. `services/storage/testSupport/interleaving.ts`, test-only.
- A clock and a two-store helper for the settings race.
- A perf harness extension that counts `JSON.stringify` and `JSON.parse` calls per save, so `D-4.1` and
  `D-4.2` can be measured before and after rather than asserted.
- A `tests/boot` fixture that can fail a chosen asset and a `cache.put` that rejects, for `D-3.1`–`D-3.4`.

Why first: eleven of the thirty-three defects are races that the existing in-memory doubles cannot
express, so without this every later test would be theatre. This is the batch that makes the rest
falsifiable.

### Batch 1 — Storage consistency (Critical + High)

`D-1.1` → `D-1.9` → `D-1.2` → `D-1.3` → `D-1.4` → `D-1.6` → `D-1.10` → `D-1.11` → `D-1.5`.

- `D-1.1`: re-check the expected revision at every write attempt in the recovery branch; return the
  existing `conflictResult` on mismatch.
- `D-1.9`: change the guard to equality (or make revisions monotonic) *before* touching restore, so the
  restore fix can rely on it.
- `D-1.2`: generation claim records plus a write lease (`navigator.locks` where available, timestamp
  claim otherwise). This is the largest single change in the phase and the one most worth reviewing.
- `D-1.3`: restore goes through one entry point that flushes, takes the lease, bumps the revision past
  any in-flight expectation, and makes other tabs adopt.
- `D-1.4`: flush, read revision, hydrate, re-read revision, retry once; put the revision and chunk
  manifest in the envelope.
- `D-1.5`: decide the rollback question with Hadi — offer "undo last restore" or remove the key and say
  so. The register records the decision; the code follows it. **This is the one product decision in the
  batch and it is flagged, not assumed.**
- `D-1.6`, `D-1.10`, `D-1.11`: cleanup and failure-path hardening.

Tests: `services/storage/concurrency.test.ts` (new), additions to `persistence.test.ts` and
`backup.test.ts`, `tests/e2e/two-tab-restore.spec.ts` (two browser contexts).

Why now: it is the only batch where a bug silently deletes months of study, and every later batch writes
state through this layer — fixing it later would mean re-testing everything after it.

### Batch 2 — Engine boundary (High)

`D-2.1` → `D-2.2` → `D-2.7` → `D-2.5` → `D-2.3` → `D-2.4` → `D-2.6`.

- `D-2.1`/`D-2.2`/`D-2.7`: one boundary. `submitAnswer` derives correctness from the step; match rounds
  are validated as a permutation of `step.pairs`; `done` counts accepted pairs. The store stops passing
  booleans.
- `D-2.5`: unknown steps are dropped at hydration with a recomputed total.
- `D-2.3`: undo either refuses a finished session or reverses the finishing effects by session id.
- `D-2.4`: cap new-word introduction by the remaining goal — **semantics flagged for Hadi**: lesson as
  the unit (cap inside the lesson) versus advisory goal (keep behaviour, fix the copy). The plan
  defaults to the cap, because "20 of 20" next to a lesson teaching 12 more is the kind of thing a
  learner reports as a bug.
- `D-2.6`: pick session-level or rolling-window semantics and test the midnight boundary.

Tests: `services/engines/session.test.ts` additions (forged ids, forged correctness, duplicate ids,
short rounds, unknown word at hydration, finish→undo→finish, midnight clock).

Why second: the fixes are small and local, they remove the credibility problem in the ledger, and they
are the cheapest high-severity work in the register. They also make Batch 4's perf measurements
meaningful, because `done` and the review rows stop disagreeing.

### Batch 3 — Offline engine (Critical + High)

`D-3.1` → `D-3.2` → `D-3.3` → `D-3.4` → `D-3.5` → `D-3.6`.

- `D-3.1`: return the network response unconditionally; caching moves to a guarded, detached step.
- `D-3.2`: stamp the critical manifest (entry JS and its chunk imports, CSS, required fonts) and fail
  install when any is missing.
- `D-3.3`: `MEMORA_STATUS` compares the cache against that manifest and verifies the document's script
  references resolve in-cache; `offline.ts` reports `ready` only on a full match, with the missing count
  in the detail. Application code changes here are limited to the status line's wording — the dock, the
  icons, the design tokens and the navigation are untouched, per the brief.
- `D-3.4`: completion marker plus partial-install cleanup.
- `D-3.5`: ownership marker inside the cache so IDB loss cannot orphan a build.
- `D-3.6`: touch-on-hit eviction.

Tests: boot/offline specs (asset failure, rejecting `cache.put`, interrupted install, IDB blocked,
eviction order) run against the exported build, not the dev server.

Why third: it is the last Critical, it is independent of Batching 1–2, and it needs the export pipeline
that Batch 0's fixtures already exercise.

### Batch 4 — Security and dependencies

`D-5.1` → `D-5.2` → `D-5.4` → `D-5.3` → `D-5.5`.

- `D-5.1`: the real schema gate, normalising every field and rejecting before the live root is touched;
  `sanitizeMemory` reused per record; collection caps.
- `D-5.2`: file-size cap before `text()`, record caps after parse.
- `D-5.4`: remove `services/nace.ts`, its test and `nace-sdk`; then correct the release record's "no new
  dependency" line.
- `D-5.3`: five in-range transitive bumps, with `npm ls` paths printed before and after to prove they are
  build-only; the three Expo-tree advisories recorded as accepted (fix = `expo@52`, forbidden by the
  brief). No Expo upgrade and no downgrade as part of this phase; if a bump forces one, it is reverted
  and the advisory stays open with a note.
- `D-5.5`: canonical/og:url to the live origin, image shipped as an asset.

Tests: `backup-schema.test.ts` (table of malformed roots), oversized-file test, build assertion on
`index.html`, plus a captured `npm audit` before/after pair.

Why fourth: the schema gate protects Batch 1's restore rewrite, but it is written after restore so it
validates the final shape; the advisory bumps are mechanical but need the full suite green to prove
nothing in the Expo tree moved.

### Batch 5 — Performance (measure, then fix)

`D-4.1` → `D-4.2` → `D-4.3` → `D-4.4`.

- Measure first with the Batch 0 instrumentation: p50/p95 answer-to-save on a 2,000-word history, cold
  start, 10× navigation, a 40-minute session, and a throttled profile. Record numbers in
  `docs/audit/phase11/performance.md` *before* any fix.
- `D-4.1`: one serialisation per save, length derived from it.
- `D-4.2`: cache the last committed root and re-parse only on a revision change.
- `D-4.3`: one grouped pass for mistakes.
- `D-4.4`: debounce adoption and check the stored revision before hydrating.
- Record the after numbers in the same file, same method. No speedup is claimed without both columns.

Why fifth: it needs correct semantics from Batches 1–2 to measure the real save path, and it is the area
where a premature "optimisation" is most likely to reintroduce a race.

### Batch 6 — CI, then the review

- `.github/workflows/quality.yml`: typecheck, unit, engine integrity, storage concurrency, design,
  build, boot/offline, e2e, cross-browser (Firefox + WebKit, subset with `BASE_URL` set, as the existing
  config requires). Export built once and shared between jobs.
- Full gate suite on the branch: `tsc`, 377 unit (plus new), surfaces 11/11, fixtures 13/13, design
  clean, e2e (121 plus new), boot 18, export, cross-browser 22/22, plus the new adversarial and
  concurrency suites.
- A regression review of every diff hunk for unintended visual change: the design guard, the dock
  contract spec and the shell spec are the anchors, and the final report says explicitly that the
  palette, dock, icons, animations, navigation and curriculum were preserved — verified by those gates,
  not by assertion.
- `docs/audit/phase11/final-report.md`: per-defect severity, reproduction, root cause, files, fix, test
  evidence and — for anything not closed — "open", with the reason. Real-device results go in Hadi's
  section when his report arrives, separately marked.

Why last: CI is only worth wiring once the concurrency suites exist, and the review must see every fix.

## What stays out of this phase

- **No merge to `main`, no deploy.** The branch is pushed for review only; the final report is the
  trigger for Hadi's decision.
- **No Expo upgrade or downgrade.** Advisories that require either stay open with a written reason.
- **No design, palette, dock, icon, animation, navigation or curriculum change.** Any fix that would
  require one is stopped and raised instead — `D-2.4`'s copy question is the only place a user-visible
  string may change, and it is flagged before it is written.
- **No test weakened, skipped or deleted.** Every existing test is a gate; a fix that makes an existing
  test fail is a fix that is wrong until proven otherwise.
- **No simulated iOS.** `G-2` stays unverified until a real device runs it.

## Risks and how they are held

| Risk | Mitigation |
| --- | --- |
| The generation-lease change (`D-1.2`) introduces a deadlock or a stuck write | Lease has a timeout, every acquisition is a `try/finally`, and the no-locks fallback is timestamp-only; a test covers "lease holder dies". |
| Revision equality (`D-1.9`) breaks the cross-tab adopt path | Adopt path is exercised by the new two-tab e2e before Batch 1 closes. |
| Schema gate rejects a legitimate older backup | The gate is tested against every fixture the current tests produce (v3 export, v4 envelope, chunked root) as well as malformed ones. |
| Advisory bumps disturb the Expo toolchain | Bumps limited to five packages, one commit each, full suite after each; revert on any failure. |
| Performance work regresses durability | Perf changes land only after the concurrency suite is green, and it must stay green in the same run. |
| The scope grows | The register is the scope; anything new found during fixes is added to it as an open defect with severity, not fixed silently. |

## Definition of done for the phase

1. Every defect is either closed with a failing-then-passing test, or still listed as open with its
   reason — never silently dropped.
2. The full gate suite passes on the branch, and CI shows the same green on a pushed commit.
3. `docs/audit/phase11/` contains the register, this plan, per-batch test evidence, before/after
   performance numbers and the final report.
4. The design guard, dock contract and shell specs pass unchanged, proving the approved look and
   navigation survived.
5. The final report names every remaining unverified item, with real-device validation as the headline.
