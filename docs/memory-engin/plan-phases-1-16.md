# Implementation plan for phases 1–16

The phases are ordered by dependency, not by appeal. A phase starts only when
the phase it depends on is committed and green, because each one changes what
stored evidence means.

Every phase follows the same rules: app version stays 4.0.0 (the engine version
moves per [ADR 0001](adr/0001-engine-versioning-independence.md)); no visual
redesign, no route change, no curriculum change; no existing test is weakened;
the ten fixtures in `tests/memory-engin/` stay green; measured numbers are
published for anything a phase claims to improve.

| Phase | Name | Depends on | Engine version |
| --- | --- | --- | --- |
| 1 | Engine manifest and compatibility surface | 0 | 7.0.0 (declared) |
| 2 | `ts-fsrs` 6.0.1 on an adapter, FSRS-6 retained | 1 | 7.0.0 |
| 3 | Learning event ledger v1 | 2 | 7.0.0 |
| 4 | Ledger backfill and replay tooling | 3 | 7.0.0 |
| 5 | FSRS-7 scheduling | 4 | 7.0.0 |
| 6 | Migration of existing installs | 5 | 7.0.0 |
| 7 | Storage integrity: segmented ledger, bounded root | 6 | 7.0.x |
| 8 | Projections framework and reconciliation | 7 | 7.1.0 |
| 9 | Mastery model | 8 | 7.1.0 |
| 10 | Difficulty intelligence | 9 | 7.2.0 |
| 11 | Mistake intelligence | 10 | 7.2.0 |
| 12 | Skill intelligence | 11 | 7.3.0 |
| 13 | Adaptive planner | 12 | 7.4.0 |
| 14 | Honest analytics v2 | 13 | 7.5.0 |
| 15 | Optional local optimizer | 14 | 7.6.0 |
| 16 | Release: integrity audit and 7.0.0 stamp | 15 | 7.6.0 |

---

## 1 — Engine manifest and compatibility surface

Declare the engine: a version constant, a manifest that names the model, weights
identity and projection version, and a read-only diagnostic surface (no UI
redesign; Settings may show a line, as it already reports the v4 course).
Nothing schedules differently.

**Exit criteria:** engine version is a single exported constant; the manifest
type and its serialisation are unit-tested; `npm test`, `tsc`, surfaces,
fixtures, design, e2e and boot gates are unchanged and green.

## 2 — `ts-fsrs` 6.0.1 behind an adapter, FSRS-6 retained

Pin `6.0.1` exactly. Introduce one adapter module that owns the async
`DefaultScheduler` factory, the card/revlog conversion and the parameter object.
The app keeps running the FSRS-6 model (explicitly selected) so no stored
behaviour changes yet; the old `fsrs()` call sites (`services/engines/memory.ts:32`,
`data/fsrs-params.ts:176`) move behind it.

**Exit criteria:** all existing scheduler tests still pass with their golden
numbers ([`data/schedulers/fsrs.test.ts`](../../data/schedulers/fsrs.test.ts) is
the reference); entry-bundle size measured before/after; no change in due dates
for the fixtures.

## 3 — Learning event ledger v1

Introduce the ledger as the canonical evidence
([ADR 0005](adr/0005-ledger-as-canonical-evidence.md)): one row per graded
answer, sequence-numbered, idempotent by key, with source and rating. Write it
alongside the current `reviews` rows and prove equivalence on every fixture
before `reviews` becomes derived.

**Exit criteria:** every answer path (lesson, review, matching, practice) writes
exactly one row; duplicate/retry produces one row; undo semantics chosen and
documented; ledger audit compares old and new rows with zero divergence on
fixtures F1–F5; publish rows/answer and bytes/row.

## 4 — Ledger backfill and replay tooling

Build the replay engine: order rows deterministically, feed them to the official
scheduler, and produce a model state plus a verification report. Backfill a
ledger for stores whose `reviews` rows predate it. Fixture `F4` (18,250 rows)
becomes the determinism test.

**Exit criteria:** same input replays to the same digest twice and across two
machines; replay cost measured at 6,080 words × 18,250 rows; the report counts
replayed, unreplayed and failed words with reasons.

## 5 — FSRS-7 scheduling

Switch live scheduling to FSRS-7 through the adapter. Store the full model state
including `stabilityFast`. No conversion of FSRS-6 state
([ADR 0002](adr/0002-fsrs-7-adoption.md)). Interval previews, retrievability and
rollback are re-derived from the new model and their labels keep their current
format. The policy is FSRS-7 as published, including a 57-day first Easy: no
clamp and no FSRS-6 branch ([ADR 0007](adr/0007-easy-interval-policy.md)).

**Exit criteria:** golden-number tests for FSRS-7 replace the FSRS-6 goldens with
values generated from the pinned package and reviewed; every surface that reads
`stability`, `due`, `state` or retrievability is updated; no surface reads a field
the new model does not produce.

The switch is built ([phase-5.md](phase-5.md)): one store field, one reader
(`services/memory-engin/live.ts`), and a restore as the way back. Measured on F4:
activation moves **0 of 6,080 due dates**, costs +981,390 B, and is refused
before writing at the 5 MiB floor (3,364,595 B needed, 678,946 B free). The
first Easy on a new card is **53.87 days** unfuzzed — the 57 in ADR 0007 was a
fuzzed draw, so goldens here must pin the unfuzzed value.

## 6 — Migration of existing installs

Apply [ADR 0003](adr/0003-replay-migration.md) to real stores: snapshot, replay,
verify, swap, report. Due dates preserved as "nothing owed moves later";
unreplayed cards keep their queue position and earn state on the next answer.

**Exit criteria:** fixtures F2, F3, F4, F6, F7 migrate idempotently; a quota
failure mid-migration (F8 shape) leaves the old root live; a second run is a
no-op; the learner-visible report exists and is honest about moved numbers.

The backfill half is built ([phase-4.md](phase-4.md)): call `backfillLedger` with
a measured budget and the booted engine, and `replay.verified` is the acceptance
proof. Its honest answer on a device at the 5 MiB floor is a refusal — F4 needs
4,439,580 B with 672,587 B free — so this phase has to decide what a full store
does about history (keep it, or wait for Phase 7). It may not truncate it.

The activation half is built too ([phase-5.md](phase-5.md)): `activateStoredEngine`
is the transactional replay plus the switch, `deactivateStoredEngine` is the
restore with its cost counted. Two constraints it hands this phase: a full web
store cannot activate in one pass, and a learner-facing report must measure
due-date movement on realistic spacing, not on F4, whose reviews are uniformly
Good and whose stored state is seeded.

Batching is built and measured ([phase-6.md](phase-6.md)): F3 activates in **7
batches** at the floor, F4 does not activate at all because a 50-word batch still
needs 1,079,702 B against 678,946 B free. The peak includes the **snapshot**,
which Phases 2 and 5 left out: F4's true one-pass need is 3,884,999 B, not
3,364,595 B. The owner decided **Option B**: no activation UI yet, Phase 7 first, batch path
kept as the gated fallback ([decision-activation-batches.md](decision-activation-batches.md)).
The Settings UI stays gated off.

## 7 — Storage integrity: segmented ledger, bounded root

Move every growing collection out of the root; segment the ledger by sequence;
keep the per-answer write budget ([ADR 0004](adr/0004-storage-and-ledger-growth.md)).
Cross-tab merge works on ledger heads. This is the gate for sustained web use
at the worst case, not tidying: Phase 3 measured one answer adding 576 B net at
6,080 words and 18,250 reviews, which leaves ≈1,166 answers under the 5 MiB
floor, and the root collections (lessons, practice results, study log) are what
have to move to buy it back. Phase 4 added the two numbers a segmented ledger
has to be measured against: a backfilled row costs 214 B of store, and the chunk
index costs ≈45 B of root per 100 rows (8.3 KB of root for F4's 183 chunks).

**Exit criteria:** one answer at worst case writes ≤ touched chunks + a root
under 64 KB, measured by `npm run baseline:engine`; total bytes at 6,080 words
and five years published; F7/F8/F9 still hold; recovery path still pins
generations.

**Done** ([phase-7.md](phase-7.md)). The cold collections (lessons, practice,
study log, `newByDay`, mistakes, bookmarks, streak skips) moved into a
content-addressed `progress.records` part, one chunk set each; an old store
converts on its next ordinary save. Worst case: root **520,422 → 14,963 B**,
root payload per answer **34.8×** smaller, store **+6,283 B** of framing, free
bytes **672,570 → 666,287 B**, headroom **≈25 days** with a ledger and **≈62
days** without (the ledger row is the growth, not the root). One-pass activation
is **still refused**: 2,874,108 B needed against 673,947 B free. Batching now
starts on a full store and stops at **3,061/6,080 words**, which is the one
learner-visible change Phase 7 makes (the refusal copy, not the scheduling). The
ledger needed no further segmentation: it was already 100-row content-addressed
chunks, and the binding constraint was the root. IndexedDB was considered and
rejected against the real budget; it is the recorded option if the floor ever
binds on a real device, and the only path to F4-shaped one-pass activation.

## 8 — Projections framework and reconciliation

One derivation layer: ledger head → memory state, per-word evidence summaries and
any cached projection, each stamped with provenance. Rebuild on stale head;
report on divergence.

**Exit criteria:** deleting projections and reloading reproduces identical
numbers; a projection from another engine/projection version is refused and
rebuilt; no surface computes a statistic privately.

**Done** ([phase-8.md](phase-8.md)). One read-only layer in
`services/memory-engin/projections.ts`: a stamp (projection version, engine
marker, ledger head, row checksum), ledger-backed totals with a stated fallback,
per-word evidence, a per-word projection on **that word's** engine (so a partly
switched library works), and reconciliation that reports divergences and writes
nothing. Projections are cached in memory only, keyed by the stamp — Phase 7
measured what a second copy costs at the floor. `stats.ts` totals now read from
the layer; the numbers did not move. `due` is not compared, because the migration
preserves due dates by policy; the compared fields are exactly the ones a replay
writes.

## 9 — Mastery model

Replace "Review state + 21 days stability + 3 reps"
(`services/engines/memory.ts:269-275`) with an evidence-based definition: recalled
at expanding intervals, with a stated uncertainty rule, derived from the ledger.
`isMastered` keeps its name for call-site stability, but its meaning is defined in
one place and every reader is listed in the phase report.

**Exit criteria:** the four current readers (`services/engines/stats.ts:152`,
`:286`, `app/word/[id].tsx:81`, `app/dictionary.tsx:56-57`,
`components/v4/index.tsx:501`) resolve to the new definition; the fixture counts
change only where the report says they should; no surface invents a percentage.

**Done** ([phase-9.md](phase-9.md)). The owner later redefined Phase 9 as the
storage work, recorded in
[phase-9-storage-and-fsrs7.md](phase-9-storage-and-fsrs7.md); the mastery model
below stands, under that record.

Mastered = three successful recalls, the
last one after at least 21 days, with no failure since, read from the ledger and
falling back to the stored record only when a word has no ledger rows at all.
`masteryOf` in the Phase 8 projection layer; every reader listed in the report
resolves to it, and `WordRow` takes the verdict as a prop so a row cannot
disagree with its filter. Counts: F4 without a ledger 909 → 909 (unchanged),
F4 backfilled 909 → 6,080, F3 with one recall per word 909 → 0. Entry +2,230 B.

## 10 — Difficulty intelligence

Per-word difficulty from the model plus demonstrated failures, with an explicit
distinction between "the model finds this hard" and "this learner missed it".
Feeds the weak-word queue without replacing its current scoring silently.

**Exit criteria:** difficulty is reproducible from the ledger; the Difficult
Words queue's membership changes are reported with before/after counts; a word
with no evidence has no difficulty, not a default.

## 11 — Mistake intelligence

A mistake taxonomy (recall failure, confusion pair, spelling, listening,
encoding) built from ledger and mistake rows, exposing confusion pairs and
repeated errors. No new UI surface beyond what the product already has.

**Exit criteria:** every mistake is classified or explicitly unclassified;
confusion pairs are derived, not hand-written; the existing
`lapses × 2 + wrong + mistakes × 1.5` score is either preserved and documented or
replaced with a measured justification.

## 12 — Skill intelligence

Map words to skills (vocabulary domain, not invented CEFR claims), estimate
per-skill strength from evidence, and expose coverage. The mapping is data, with
provenance; no generated topic labels presented as curriculum truth.

**Exit criteria:** every word maps to at least one skill or is explicitly
unspecified; skill estimates rebuild from the ledger; no skill is claimed without
evidence.

## 13 — Adaptive planner

Compose the daily queue from due work, mastery gaps, difficulty and skills,
inside the existing fixed-denominator session contract
(`docs/learning-engine.md` §2). The advisory new-word goal stays advisory; the
review limit stays the only enforced cap.

**Exit criteria:** planner output is deterministic for a given state and clock;
session invariants (fixed total, one answer per step, reveal-before-rate,
practice-does-not-schedule, exact undo) still hold; the goal tests still pass.

## 14 — Honest analytics v2

Every displayed statistic names its evidence: retention curve, calibration
(predicted vs observed recall), workload, forecast, mastery distribution. No
placeholder numbers; empty states stay.

**Exit criteria:** each metric has a test that recomputes it from the ledger and
compares; `auditLedger` is clean on all fixtures; a metric with no evidence
renders an empty state.

## 15 — Optional local optimizer

Opt-in parameter fitting on the learner's own device, with bounded cost, no
network, and stored provenance for the weights it produces. Off by default; the
default weights stay the shipped ones.

**Exit criteria:** optimizer runs in a bounded time on the worst-case fixture and
is cancellable; output is reproducible; a store without optimiser output behaves
exactly as before; no data leaves the device (asserted, not promised).

**Decided not to build** ([decision-local-optimizer.md](decision-local-optimizer.md)).
No network means the reference Rust/WASM optimiser must ship in the bundle, and a
worker moves execution off boot but not bytes off the download; that is material,
permanent cost for a feature most learners never use, to gain a personal fit that
can be worse than the published weights on a small history. Eligibility and
evidence rules (1,000 graded rows, 200 words, 90 days, one row per word per day)
and the conditions that would reopen it are recorded. Entry delta: 0 B.

## 16 — Release: integrity audit and 7.0.0 stamp

Full integrity pass: storage invariants, ledger/projection reconciliation,
migration idempotency, quota and conflict behaviour, performance at worst case,
accessibility unchanged, every gate green. Stamp engine 7.0.0 with the evidence
behind it.

**Exit criteria:** every gate listed in the Phase 0 baseline is green on the
release head; the integrity audit reports zero unexplained divergences; the
release report names every number that moved and why; rollback path documented.
