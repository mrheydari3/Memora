# Phase 4 — Ledger backfill and replay tooling

Status: implemented and measured on `feat/memory-engin-7`. Activation is still
off: nothing in this phase runs on a learner's path, and no store is rewritten
on load.

## What the plan asked for

From `plan-phases-1-16.md` §4:

> Build the replay engine: order rows deterministically, feed them to the
> official scheduler, and produce a model state plus a verification report.
> Backfill a ledger for stores whose `reviews` rows predate it. Fixture `F4`
> (18,250 rows) becomes the determinism test.
>
> **Exit criteria:** same input replays to the same digest twice and across two
> machines; replay cost measured at 6,080 words × 18,250 rows; the report counts
> replayed, unreplayed and failed words with reasons.

Plus the three constraints attached to this phase when it was commissioned:

1. the backfill respects the 5 MiB floor — refused **before** writing, with the
   required and free bytes reported, or done without growing the root;
2. the audit must still prove a strict prefix, and a partial backfill must be
   resumable or cleanly abandoned, never half a history that looks whole;
3. no Phase 7 restructuring to recover headroom.

## What exists now

`services/memory-engin/replay.ts` — the replay engine.

- `orderEvents()` orders per word by instant, then by the row's position in the
  source, then by id. Source position is what separates two answers recorded in
  the same millisecond, which a matching round produces routinely; ordering by
  `at` alone would make the result depend on array iteration.
- `reviewsAsEvents()` and `ledgerAsEvents()` are the two evidence sources. The
  ledger source takes only `kind: 'answer'` rows with a rating: practice rows
  carry `rating: null` because practice never reschedules, and replaying them as
  anything else would be inventing a grade.
- `replayWords()` feeds each word's ordered history to
  `BootedEngine.reschedule()` and returns a `ReplayWord` per stored word:
  `replayed` with the resulting card, `unreplayed` with `no-history`, or
  `failed` with one of `bad-rating`, `bad-timestamp`, `replay-failed`,
  `implausible-state`. A state that is non-finite, negative in stability or
  outside difficulty 1–10 is reported as failed rather than stored: the report is
  the product, so a plausible-looking wrong answer is the one outcome to avoid.
- The digest is `checksumOf` over the sorted word ids, each word's status, event
  count and card fields. It excludes `ms`, the clock and every random id, so it
  is comparable across runs and machines.

`services/memory-engin/backfill.ts` — the planner, pure.

`planLedgerBackfill(state, {limit})` copies the **newest** uncovered review rows
first. That single choice is the whole safety story: coverage stays a suffix
ending at the newest answer, so uncovered rows are always a strict prefix, every
partial step keeps Phase 3's audit invariant, and the count of uncovered rows
*is* the resume position — no progress marker to lose. A planned row is a copy:
`id`, `wordId`, `at`, `rating`, `correct`, `source` come from the review row;
`key` is `history:<reviewId>` (the original answer key was never stored) and
`exercise` is `unknown` (a review row never recorded which exercise produced it).
`backfilled: true` keeps it distinguishable from an observed row. A store whose
ledger does not cover a clean suffix is reported `misaligned` and left alone:
copying more rows would preserve a broken shape rather than fix it.

`services/storage/ledgerBackfill.ts` — the transaction. Read and hydrate the live
root → plan → stop if complete or misaligned → estimate capacity from the exact
plan the save will write and **refuse before any write** → capture the key/value
set → commit through `saveLearningStateToStorage` (chunk planning, unchanged-chunk
reuse, one token-checked root swap) → re-read, hydrate and verify that no review
row moved, coverage advanced by exactly the rows written, the prefix is still a
prefix and — when an engine is supplied and the whole history is covered — the
ledger replays to the same digest as the review rows → restore the captured set
on any failure. A crash between chunk writes needs no journal: the root is
swapped last, so the old root still names the old chunks and the new ones are
unreferenced garbage the next trim collects.

No recovery snapshot is taken. Phase 2 took one because it rewrote memory in
place; the backfill is additive, and the captured key/value set restores it byte
for byte without spending the learner's single recovery slot on a tooling step.

## Numbers

All row counts, bytes and times below are measured in
`tests/memory-engin/backfill.test.ts` and reproduced by `npm run test:engine`.

### Replay cost (the exit criterion)

F4 at 6,080 words × 18,250 events: **152 ms**, 6,080 replayed, 0 unreplayed,
0 failed, digest `5c9bae2d`. A second engine boot (fresh scheduler instance, no
shared state) produces the same digest; changing one rating changes it. That is
the strongest form of "two machines" available here — a second process is the
same code path — and the digest excludes the clock, so a different machine cannot
disagree about it.

152 ms is tooling cost. Nothing on an answer path replays a word.

### Backfill on F1 (12 review rows, monolithic store)

12 rows written, history 0, coverage 0.12 KB, store still monolithic, replay
verified, every review row byte-identical afterwards.

### Backfill on F4 at the 5 MiB floor — the refusal

| | |
| --- | --- |
| rows to write | 18,250 |
| required | **4,439,580 B** (chunk data 3,910,687 B + root 528,893 B) |
| free | **672,587 B** |
| result | `insufficient-capacity`, store byte-identical afterwards |

The refusal is 3.7 MB short, not marginal. This is the number Phase 3 predicted
from 196 B/row and it survived contact: 4.44 MB of requirement against 0.67 MB of
room.

### Backfill on F4 with room (64 MiB budget) — the cost

| | |
| --- | --- |
| rows written | 18,250 |
| mode | chunked |
| chunk writes | 183 |
| chunk data | 3,910,687 B |
| root after | 528,893 B (was ≈520,600 B) |
| store after | **+3,923,940 B → 8.49 MB** (was 4.57 MB) |
| time | 462 ms |
| cost per row | **214 B** (chunk framing included) |

Corrected measurement: the per-row cost is 214 B, not the 196 B/row Phase 3
recorded. The difference is the JSON framing of a 100-row chunk (`{"version":1,
"items":[...]}` plus separators); Phase 3's figure was the row payload alone. The
429 B larger root in the capacity estimate above versus the 520,600 B measured
before is the ledger chunk index: **183 chunk entries cost ≈8.3 KB of root**, or
≈45 B per 100 rows.

So, stated plainly: **the backfill does not grow the root by zero — it grows it
by about 45 B per 100 rows** (the descriptor naming the new chunks), and it grows
the *store* by ~214 B per row. Constraint 1's second branch ("done without
growing the root") cannot be met literally, but the root growth is bounded,
linear and 0.2% of the store growth, so the floor check is a check on the store,
which is what the quota counts. Both facts are reported rather than choosing one
quietly.

### Resumability

F2 (2,400 rows), bounded runs:

| run | wrote | coverage | uncovered (history) | prefix |
| --- | --- | --- | --- | --- |
| 1, limit 500 | 500 | 500 | 1,900 | yes |
| 2, limit 500 | 500 | 1,000 | 1,400 | yes |
| 3, unbounded | 1,400 | 2,400 | 0 | yes |

Uncovered rows stayed a strict prefix after every run, and the audit reported
`aligned` and `historyIsPrefix` at each step.

### Failure behaviour

- aborted before the write: store byte-identical;
- quota failure on the fourth write: store byte-identical (no orphan chunk, no
  half-written root), coverage unchanged;
- a ledger covering only the **oldest** review row (a gap): `unverifiable`,
  nothing written, with the audit's own explanation as the reason.

## Audit numbers

`auditEventLedger` gained `backfilled` (rows carrying the marker). After a full
backfill: `history 0`, `matched == reviews.length`, `backfilled == reviews.length`,
`duplicateSeqs 0`, `aligned true`. After a bounded run: `history` equals exactly
the uncovered count, `historyIsPrefix true`, `aligned true`. The audit never sees
a backfilled row as divergence because its key and id are the review row's own.

## Constraint compliance, line by line

1. **Floor.** Capacity is estimated from the plan the save will actually write
   (including the switch from monolith to chunks when the growth crosses the
   512 KB root limit), compared against `budgetBytes − usedBytes`, and refused
   with `requiredBytes`/`freeBytes` before the first write. F4 on the 5 MiB
   floor: refused, 4,439,580 B required against 672,587 B free.
2. **Prefix and resumability.** Newest-first planning; `auditEventLedger` proves
   the prefix at every step; a failure restores the captured set byte for byte; a
   crash leaves the old root live. A run stopped by the floor is a complete,
   consistent store with a counted remainder — not half a history.
3. **No Phase 7 work.** No new storage part, no segmented ledger, no bounded-root
   change. The measured root index growth (~8.3 KB at F4) is recorded here as
   Phase 7 input, not acted on.

## What this changes for later phases

- Phase 6 (migration of existing installs) can call `backfillLedger` with a
  measured budget and the booted engine; `replay.verified` is its acceptance
  proof. On a device at the 5 MiB floor the honest outcome is the refusal, and
  the phase must decide whether to keep history or wait for Phase 7 — it may not
  truncate.
- Phase 7 has a concrete number to beat: the store grows 214 B per backfilled row
  and the root index 45 B per 100 rows. Any "segmented ledger" claim should be
  measured against those.
- Phases 9–12 (mastery, difficulty, mistake, skill) must treat a backfilled row's
  `exercise: 'unknown'` and `key: history:<id>` as unknown provenance, not as an
  exercise named "unknown" and not as an observed key. Per-exercise analytics
  before the ledger existed are not recoverable, and the data now says so.
- Nothing on an answer path changed, so the Phase 2 activation judgement stands:
  FSRS-7 scheduling still arrives with Phase 5.

## Defects found and fixed while testing this phase

None in the product code. One measurement was corrected (196 → 214 B per row,
above) and one audit message was reworded ("Phase 4 backfills them" → "the Phase 4
backfill covers them newest first") after the planner made the direction
concrete; the Phase 3 test that matched the old wording was updated with it.
