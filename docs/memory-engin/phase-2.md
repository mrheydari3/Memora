# Memory Engin 7.0 — Phase 2: FSRS-6 → FSRS-7 migration

Status: **partial, not activated.** The planner, the transactional apply path,
the migration-taken recovery snapshot, undo and the diagnostics below are
implemented and tested against monolith fixtures. A chunked library — including
the 6,080-word F4 store — is refused explicitly (`failed`) because the
chunk-aware write is not implemented yet. Nothing calls the migration at load,
so no learner's store changes in this phase.

## What the migration does

1. Reads the live root. A root already carrying `learning.engine.id = 'FSRS-7'`
   is reported `already-migrated` and never replayed.
2. Replays each word's rated history through 6.0.1's `Reschedule`. The stored
   FSRS-6 numbers are not inputs, so no FSRS-6 state is copied and no
   `stabilityFast` is invented. Review rows are never rewritten.
3. Writes only the replayed fields — `stability`, `stabilityFast`, `difficulty`,
   `state`, `scheduledDays`, `learningSteps`, `model` — over the existing record.
4. Preserves `due`, `lastReview`, `reps`, `lapses`, exposures/correct/wrong,
   `introducedAt`, `lastRating`, and every non-memory field. The due date is the
   contract: a model-only migration must not make an owed word later or earlier.
5. Takes the recovery snapshot first, then one atomic root swap, then re-reads,
   hydrates and compares every preserved field. A mismatch restores the old root.

## Legacy path

A word lands in legacy when it has no rated history, a rating outside 1–4, an
unreadable timestamp, a replay the scheduler rejects, or an unreadable record.
It keeps its FSRS-6 record and gains `legacy = { reason, at }`, stays readable,
and is counted separately. On F9 (600 words, half never rated) that is 300
legacy words, all `no-history`; the other 300 migrate.

## Undo

Undo is the recovery snapshot, tagged `reason: 'engine-migration'`, so it lives
in Settings → Restore recovery snapshot and never consumes a learner's own
snapshot. It restores the pre-migration root exactly, including due dates. It
cannot replay answers given after the migration, and — following the existing
recovery contract — it restores with no active session.

## Easy on a new card: 9 days → 57 days

FSRS-6 gave a new card rated Easy a 9-day first interval. FSRS-7 keeps two
traces (`stability` and `stabilityFast`), so an Easy answer on a card seen once
now schedules 57 days. The migration does not adopt this as a side effect: it
keeps every due date, and the difference only appears on the next rating after
the engine is switched on. In the first two weeks a learner sees the same queue
as before, then Easy answers push words much further out. If the old feel is
wanted, the options are a lower desired retention, an initial-stability cap
(weights), or keeping Easy out of the first rating set — each a policy change,
not a migration change.

## Decisions taken

- No `memory:*` root is written by this phase; activation is a later, explicit
  switch (the owner's "before the app runs on FSRS-7").
- The planner is pure; storage orchestration is separate (`storage/engineMigration`).
- Concurrency: the root swap is token-checked; there is no outer lock, because
  the swap already takes the root lock (an outer lock deadlocks on it in tests).
- Capacity is estimated from the bytes that change before any write, with a
  2 KB headroom; a refusal leaves the store byte-identical.
- FSRS-7 optional fields are additive in the schema, so an un-migrated v4 store
  still validates unchanged and v3 → v4 is untouched.

## Open work before Phase 3

- Chunk-aware write: hydrate, plan chunks with `planChunkSave`, write chunks,
  swap root, verify; then measure F4 (6,080 words, 18,250 reviews).
- Wire `migrateStoredEngine` into `loadLearningSnapshot` behind the activation
  switch, and boot the FSRS-7 adapter when `learning.engine` is present.
- Per-record engine routing in `services/engines/memory.ts`, so migrated records
  rate on FSRS-7 and legacy records stay on FSRS-6.
