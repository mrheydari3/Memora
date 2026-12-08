# 11 — Stage C summary

## What the stage was for

Stages A and B made the core loop and the stored data trustworthy. Stage C
closes the remaining registry: eleven P2 and eight P3 entries, a three-width UI
sweep, the PWA and speech guarantees, a measured performance baseline, a
security and accessibility pass, and the programme documents 04–11.

## The defects, and what each one became

Severity order, as the brief asks. Every entry names the regression that holds
it shut.

| ID | Before | After | Regression |
| --- | --- | --- | --- |
| STAB-014 (P2) | every adapter failure read "reopen Memora" | the scheduler's own code travels to the notice | `services/engines/stage-c.test.ts` — "an adapter refusal keeps its own code" |
| STAB-015 (P2) | a refused schedule credited an introduction and wrote a graded row | no introduction, no graded row, no allowance spent | "a refused schedule introduces nothing…" + its control |
| STAB-016 (P2) | a fresh install was said to schedule on FSRS-6 until the next launch | **already fixed in #18**; verified on the code path | "a new library is on FSRS-7 before it has a marker" |
| STAB-017 (P2) | a suppressed delivery armed the cooldown | the key is recorded only when a channel dispatched | "a delivery no channel could cue does not arm the cooldown" |
| STAB-018 (P2) | open events grew for the life of the tab | bounded at 64, oldest dropped | "open events stay bounded when nothing settles them" |
| STAB-019 (P2) | one tap reported `accepted: 2` | the press-in is not acceptance | "a still-down press is not an accepted interaction" |
| STAB-020 (P2) | a caller's per-word verdict scheduled every word Good | the round is replayed from the joins; the verdict shape is rejected | "a round is replayed…" / "a summary of per-word flags is not accepted" |
| STAB-021 (P2) | a 404 beat bytes the tab held | a non-2xx same-origin GET yields to the cache | boot: `phase7-cache.spec.ts` |
| STAB-022 (P2) | Listening opened with a disabled speaker | blocked with a reason and "Needs Speech" | sweep + `aria-disabled` |
| STAB-023 (P2) | `prepareSession` counted an intro as 1 | `stepWeight`, which counts it 0 | "a repaired session does not credit an introduction step" |
| STAB-024 (P2) | a fixed port could test another checkout's build | a port derived from the worktree, reuse disabled | `scripts/dev-port.test.ts` |
| STAB-030 (P3) | the key listener rebound every render | assigned to a ref, attached once | inspection; no behaviour change |
| STAB-031 (P3) | a refused Review press did nothing | opens `/review`, which says why | sweep |
| STAB-032 (P3) | the footer paid the bottom inset twice | `edges` drops `bottom` | boot standalone geometry |
| STAB-033 (P3) | the served copy said FSRS-6 | served copy says FSRS-7 | `tests/ui/served-copy.test.ts` |
| STAB-034 (P3) | a 512 icon declared 1280×640 | declares 512×512, `summary` card | same |
| STAB-035 (P3) | an empty replay threw | returns a New card | "an empty replay returns a new card" |
| STAB-036 (P3) | a reset record kept FSRS-7 fields | model fields cleared with the state | "a record forced back to New drops its FSRS-7 fields" |
| STAB-038 (P3) | a fixed 30 s wait for the preview cleanup | the app publishes a readiness marker | `phase7.spec.ts` waits on it |

STAB-016 is the one entry this stage did **not** change: `fab93d1` (#18) had
already made a marker-less, empty library schedule on FSRS-7 and write its marker
on the first save. The registry was written before that merge. It is recorded as
verified-and-closed with the test above, not claimed as new work.

## Identity and data

- The logo, the Nocturne Focus palette, the type scale and every layout are
  untouched. The only visual changes are the "Needs Speech" tag on a tile that
  could not be used, and the removal of a double inset.
- Memory Engine 7.0.0, the FSRS-7 weights, the policy id and every stored
  schedule are unchanged. No schema field was added, removed or renamed. No
  migration runs differently.
- Existing review rows, sessions and lesson history are never rewritten.

## Test changes, and one corrected assertion

No test was deleted, skipped or weakened. Two assertions were corrected because
their premise *was* the defect, the same way Stage B corrected the ledger row for
STAB-010:

- `boundary.test.ts` — "a complete round credits the pairs that were matched"
  asserted that a two-pair round could have one correct and one wrong pair. With
  correctness derived from the joins, one wrong join confuses *both* words, so
  that state cannot exist. The test now asserts a clean round, and a new test
  ("a wrong join is a miss for both words it joined") keeps the mixed-round
  coverage.
- The session, ledger and boundary suites now install the scheduler in a
  `test.before`, the way hydration does. They build a brand-new library, which
  is FSRS-7, and without an engine the answer is deliberately unscheduled —
  that is STAB-015's contract, not a test workaround.

## Documents in this programme

| # | Document |
| --- | --- |
| 01 | `01-repository-baseline.md` |
| 02 | `02-global-audit.md` |
| 03 | `03-defect-registry.md` |
| 04 | `04-ui-sweep.md` |
| 05 | `05-pwa-offline.md` |
| 06 | `06-speech.md` |
| 07 | `07-performance.md` |
| 08 | `08-security-accessibility.md` |
| 09 | `09-test-coverage.md` |
| 10 | `10-release-readiness.md` |
| 11 | this file |
| 12 | `12-release-report.md` |
