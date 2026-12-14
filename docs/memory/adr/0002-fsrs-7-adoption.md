# ADR 0002 — Adopt FSRS-7 through `ts-fsrs` 6.0.1, and do not convert FSRS-6 state

- **Status:** Accepted
- **Date:** 2026-12-06
- **Phase:** 0

## Context

The app schedules with **FSRS-6** through `ts-fsrs@5.4.1`
(`package.json`, pinned exactly). The scheduler is created once at module load
in `services/engines/memory.ts:32-40` with a fixed preset
(`services/engines/memory.ts:23-30`): 90% desired retention, 36,500-day maximum
interval, fuzz on, short-term scheduling on, learning steps `1m`/`10m`,
relearning step `10m`.

The programme target is **FSRS-7** through `ts-fsrs@6.0.1`. The version and its
API were verified from the installed package and its type declarations, not from
memory, in a throwaway install on this machine:

- `ts-fsrs@6.0.1` depends on `@open-spaced-repetition/srs-kit@1.0.1`.
- Its README states: *"ts-fsrs v6 supports FSRS-3, FSRS-4, FSRS-4.5, FSRS-5,
  FSRS-6, and FSRS-7. The library version and FSRS model version are
  independent."*
- `DefaultScheduler()` is a **Promise-returning factory**; omitting `version`
  selects **FSRS-7** (`dist/index.d.mts:734-742`).
- The FSRS-7 memory state is
  `{ stability, stabilityFast, difficulty }`
  (`dist/schema-BN57P7O0.d.mts:15-31`). FSRS-6 has no `stabilityFast` field at
  all.
- The scheduler surface is now `newCard`, `review`, `preview`, `nextInterval`,
  `rollback`, `forget`, plus `model.forgettingCurve(memoryState, elapsedDays)`
  (`dist/index-bgqyU04U-BpEPdWMD.d.mts:304-330`). The v5 surface the app uses
  today — `fsrs()`, `generatorParameters()`, `next()`, `repeat()`,
  `retrievability()`, `rollback()` — still exists but every entry is marked
  `@deprecated` (`dist/index.d.mts:341-374`).

Two facts follow and both matter more than the version number:

1. **FSRS-6 records cannot be converted into FSRS-7 records.** The FSRS-7 model
   needs two stabilities — a fast and a slow trace — because it separates
   short-term from long-term forgetting. A FSRS-6 card recorded one stability.
   Any `stabilityFast` value derived from it (equal to `stability`, a fraction of
   it, a constant) is invented: the resulting interval would look measured while
   being fabricated, and every downstream number (retention estimate, mastery,
   difficulty, planner priority) would inherit that fabrication.
2. **The deprecated surface still works but is not FSRS-7.** Selecting FSRS-6
   explicitly through it would mean shipping a new dependency version without
   the model the programme is for.

## Decision

1. Pin `ts-fsrs` **exactly** to `6.0.1` (no range), so a patch release cannot
   change the model underneath stored evidence.
2. Run **FSRS-7** through `DefaultScheduler` and its new card/revlog shape. The
   legacy `fsrs()` wrapper is not used for new scheduling.
3. Store the full FSRS-7 memory state, including `stabilityFast`, as the model's
   own record. It is model state, not a derived convenience, and it is never
   synthesised from FSRS-6 data.
4. **Refuse conversion.** An existing FSRS-6 card is not "upgraded" field by
   field. Its history is replayed through the official scheduler instead
   ([ADR 0003](0003-replay-migration.md)); where no history exists it starts as a
   New card, honestly, rather than as a fabricated Review card.
5. Desired retention, maximum interval, fuzz, learning/relearning steps and
   short-term scheduling remain product policy configured by the app, not
   hard-coded defaults: they are passed to the scheduler explicitly and recorded
   with the engine version.

## Alternatives rejected

- **Synthesise `stabilityFast = stability` from the FSRS-6 record.** Rejected:
  it is a fabricated memory trace. It also biases the model in a specific
  direction (no fast-decay component), which would show up as systematically
  over-confident intervals rather than as an obvious error.
- **Fit `stabilityFast` with a heuristic from `reps`/`lapses`/`elapsedDays`.**
  Rejected for the same reason, plus it is unverifiable: there is no ground truth
  to fit against, and the error would be invisible in the UI.
- **Keep FSRS-6 and call the release 7.0.0 anyway.** Rejected: the version would
  describe nothing. FSRS-7's differences are the point of the adoption.
- **Stay on `ts-fsrs@5.4.1` and use its FSRS-6 path.** Rejected: the pinned
  dependency would not contain the model, and the deprecated surface is a
  migration hazard with no benefit.
- **Use a different FSRS implementation.** Rejected: no additional dependency is
  justified for an offline PWA, and `ts-fsrs` is the reference implementation the
  review-log format is defined against.
- **Let `ts-fsrs` float on `^6`.** Rejected: stored memory state is evidence; the
  model that produced it must be pinned bit-for-bit by version.

## Consequences

- The scheduler adapter is rewritten against an async factory. Every call site
  that assumed a synchronous, module-level scheduler has to change; the current
  one is `services/engines/memory.ts:32` plus the per-deck cache in
  `data/fsrs-params.ts:171-181`.
- There is exactly one place to change when the model updates: the adapter. All
  callers keep the app's own `Rating`/`Memory` shapes.
- The engine gains fields FSRS-6 never stored. Storage schema, fixtures,
  migration and every projection that reads stability must be updated in the
  same phase as the model switch, not after it.
- Due dates and intervals for a migrated learner will differ from what FSRS-6
  would have produced. That is expected and must be reported, not smoothed over.
- Bundle size grows: `5.4.1` is 708 KB on disk in `node_modules`; `6.0.1` adds
  `srs-kit`. The web entry bundle is measured in the baseline (2.98 MB today) and
  must be re-measured after the upgrade.
- FSRS-6 remains available in the library but not as a fallback path in this app:
  two models writing one ledger would make the evidence ambiguous.
