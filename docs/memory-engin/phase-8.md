# Phase 8 — Projections framework and reconciliation

Status: implemented and measured on `feat/memory-engin-7`. Read-only layer; no
storage change, no migration, no network, no UI. Nothing merged or deployed.

## What the plan asked for

From `plan-phases-1-16.md` §8:

> One derivation layer: ledger head → memory state, per-word evidence summaries and
> any cached projection, each stamped with provenance. Rebuild on stale head; report
> on divergence.
>
> **Exit criteria:** deleting projections and reloading reproduces identical
> numbers; a projection from another engine/projection version is refused and
> rebuilt; no surface computes a statistic privately.

The owner's constraints for this phase: it must hold for a store that is **not**
activated and for one that is **partly switched**; the session engine must not
assume a single engine for the library; and it must not repair partial state as a
side effect of learning.

## What it does now

`services/memory-engin/projections.ts` is the one derivation layer:

- **A stamp** (`ProjectionStamp`): projection version, the library's engine marker,
  the ledger head and a checksum of every row's sequence and identity, plus the row
  count. A projection from another version, another engine, or another head is
  refused with the reason and rebuilt — never reinterpreted.
- **Totals** (`libraryTotals`): reviews, correct answers and accuracy, read from the
  ledger **when the existing audit says the ledger covers the review rows**
  (`audit.aligned`). Otherwise they come from the review rows with a note saying
  why. The number is identical either way (the audit proves one row per review);
  what changes is that the provenance is now stated instead of assumed.
- **Per-word evidence** (`wordEvidence`): answers that still stand, undo count, the
  rating distribution, correct/wrong, first and last answer. Undo rows void their
  target and are subtracted.
- **A word's projection** (`projectWord`): replays that word's own graded ledger
  rows on **the engine that word is on**, decided by `schedulingModeFor` — the same
  function the live scheduler uses. Three refusals are first-class: an unactivated
  store derives nothing (`not-activated`), an activated store's unswitched word is
  `legacy-word`, and a missing engine is `unavailable`. No path invents FSRS-7 state.
- **Reconciliation** (`reconcile`): compares stored records with their derivation
  over a deterministic sample (every Nth eligible word, default 250), and reports
  the first disagreements with the field, the stored value and the derived value.
  It writes nothing.
- **Cache**: in memory, keyed by state identity, cleared by `clearProjections()`,
  refused by stamp on any change of head, engine or version. **Not persisted**, on
  purpose: Phase 7 measured what a second copy costs at the 5 MiB floor, and a
  projection has no claim on that room. Rebuilding one is a pass over memory, not a
  replay of every word.

One surface now reads its totals from the layer: `services/engines/stats.ts`
(`totalReviews`, `reviewAccuracy`), which feeds Home, Review, Profile, Statistics and
Achievements. Its existing tests pass unchanged, which is the point — the number did
not move, its provenance did. Level tallies, the forecast, the weakness list and the
activity series remain views over the stored state; they are not claims about the
ledger, and Phase 9/14 are where they get derived. That is stated rather than
pretended complete.

### What a replay may and may not claim

`due` is **not** compared. The migration preserves the learner's due dates (ADR
0003: nothing owed moves later) and every answer since wrote the real next date; a
replay's `dueAt` is what the model would say, not what the store promised. Comparing
it would report every word as diverged and mean nothing. The compared fields are
exactly the ones the migration writes from a replay: `state`, `stability`,
`stabilityFast`, `difficulty`. A test tampers a due date alone and asserts zero
divergence, then tampers a stability and asserts one.

## The numbers

| store | totals source | derivation | reconciliation |
| --- | --- | --- | --- |
| F4, not activated (your phone's shape) | `reviews` — no ledger, note states it | none: `not-activated` for every word | `activated: false`, 0 checked, 6,080 skipped, nothing claimed to the learner |
| F3, backfilled + activated | `ledger` — 6,080 rows, head 6,080 | each word on FSRS-7; stored state matches its own evidence | 380 of 6,080 checked (sample), **0 diverged**, 84 ms |
| F3, partly switched (batch stopped at 3,436 of 6,080) | `ledger` | 3,436 words on FSRS-7, 2,644 on FSRS-6, side by side | 287 checked, 287 replayed, **0 diverged**, 2,644 legacy skipped, 53 ms |
| F3, one tampered stability | `ledger` | 1 of 100 disagrees | first example: `stability` stored 0.5, derived 0.1104; **nothing written** |

Storage digest is compared before and after every projection and reconciliation in
the tests: the layer never writes, so it cannot repair what it measures.

## The mixed-library guarantees

- The session engine never assumes one engine: `schedulingModeFor` is per word, and
  the Phase 8 test runs both kinds in one store — a legacy word answers on FSRS-6 and
  leaves **no** `model` and no `stabilityFast` behind (so a later replay cannot
  mistake FSRS-6 state for its own), while a switched word in the same store answers
  on FSRS-7.
- Reading a projection over a legacy word leaves it legacy and leaves the library's
  engine marker in place.
- `reconcile` on a partly switched store counts the unswitched words as `legacy`
  and skips them; it does not derive them, and it cannot upgrade them.

## Gates

`tsc` clean; unit 476 + 3; `test:engine` 150 (8 new in `projections.test.ts`);
surfaces 11; fixtures 13; design clean (62 files); boot and e2e as recorded in the
phase report.

## What this changes in the plan

Nothing about later phases: Phase 9 (mastery) and Phase 14 (analytics) build their
projections on this layer instead of adding a second derivation. The persisted-cache
idea the plan implied is dropped deliberately — the cache is per process, because
Phase 7 showed there is no room for a second copy and none is needed for
reproducibility.
