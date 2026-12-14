# Memory Engin 7.0 — Phase 3: learning event ledger v1

Status: **implemented, tested and writing.** Every answer path now appends one
ledger row beside the review rows it already wrote, an undo is recorded instead
of disappearing, and the ledger is audited against the review rows on every
fixture. Nothing reads it yet: no statistic, screen or scheduler consults it, so
learner-visible behaviour is unchanged.

## What a row is

One row per graded interaction ([ADR 0005](adr/0005-ledger-as-canonical-evidence.md)):

| field | meaning |
| --- | --- |
| `seq` | monotonic position; never reused, even after an undo |
| `id` | row identity; equals the review row's id for a graded answer |
| `key` | idempotency key: session + card + which appearance of that card |
| `wordId`, `at` | what was answered, and when |
| `kind` | `answer` (one graded interaction) or `undo` (a compensating record) |
| `source` | `lesson` \| `review` \| `practice` |
| `rating` | the grade; `null` for practice, which never reschedules, and for undo |
| `correct` | the outcome; `null` on an undo row, where it is not a property |
| `exercise` | how the word was tested: a step kind, or `rate` |
| `voids` | undo rows only: the `seq` this row reverses |

## Every answer path writes exactly one row

| path | rows | review row too |
| --- | --- | --- |
| lesson answer (choice, spelling, cloze) | 1 | yes, same id |
| scheduled review rating | 1 | yes, same id |
| matching round, lesson | 1 per pair | yes, one per pair |
| matching round, practice | 1 per pair | no |
| any practice answer | 1 | no |

Practice is the case that changes anything at all: it used to leave only an
aggregate (`practice` results) with no per-word, per-instant record. It now
leaves evidence, with `rating: null` — practice is not graded on the FSRS scale,
and inventing a grade for it would be a fabricated number.

A retried frame, a double tap or a merged duplicate carries the same `key` and
appends nothing. The engine already rejected a duplicate answer; the ledger
enforces the same rule independently of timestamps, which is what ADR 0005 §7
asks for.

## Undo: removal plus an explicit compensating row

ADR 0005 §5 allows either a compensating event or a removal with an explicit
record. This is the second: the answer row is removed and an `undo` row is
appended that names the `seq` it voided, with `rating: null` and `correct: null`.

Why this shape rather than marking the row voided in place:

- rows are never edited, so a row's content can never change meaning;
- the two collections stay exactly aligned — an undone answer is absent from
  both, which is what makes the audit a row-for-row comparison;
- the undo is still visible evidence: the compensating row says which sequence
  disappeared, when, and for which word. Silent disappearance was the thing
  ADR 0005 ruled out.

`ledgerHead` is the highest sequence number ever assigned and is stored, so an
undo cannot hand the retired number to the next answer. Verified: rate (1),
undo (2), rate (3).

## History before the ledger is named, not copied

The ledger starts where it is introduced. A store whose review rows predate it
reports those rows as `history`, and the audit requires that they form a
**prefix** — an unledgered row *after* a covered one means an append was missed,
which is divergence and is reported as such.

Two alternatives were rejected:

- **Copy every review row into the ledger on load.** It would meet the exit
  criterion literally, but it duplicates the whole review history in the root:
  measured on F4, the store goes from 4.57 MB to 8.37 MB, past the 5 MiB web
  floor, in a phase that does not own storage. Backfill with replay
  verification is Phase 4's stated job; duplicating rows now would be a copy
  pretending to be evidence.
- **Backfill here.** It is exactly Phase 4, and doing it without the replay
  verification that phase builds would put unverifiable rows in the canonical
  collection.

## Storage: a third chunked part, created by the first answer

The ledger is chunked from its first row ([ADR 0004](adr/0004-storage-and-ledger-growth.md) §1),
not carried in the root: 100 rows per chunk, content-addressed and reused
exactly like memory and review chunks. The descriptor gains an optional `ledger`
part, so:

- an **absent** part means the store predates the ledger;
- an **empty** part means a ledger with no rows yet;
- an unledgered store's root is byte-identical to what it was before this phase.

A root written by this phase validates in the existing schema; a store written
before it validates unchanged.

## Numbers

**Rows per answer:** 1 for lesson, scheduled review and practice; 1 per pair for
matching.

**Bytes per row:** 196 B for a rated review (`at` is 26 of them; `key` 15–30),
198 B for a lesson choice. Compact field names were considered and rejected:
~40 % saving does not change whether a store fits, and the row is meant to be
readable.

**F4 — 6,080 words, 18,250 reviews, one answer:**

| measure | value |
| --- | --- |
| ledger rows written | 1 |
| store bytes before → after | 4,570,293 → 4,570,869 (+576) |
| of which the ledger row | 196 B |
| chunk writes | 3 (memory tail, review tail, ledger tail) |
| chunk bytes written | 36,995 B |
| stored root | 520,599 B (was 520,525 B) |
| save time | 51 ms (plan + 3 writes + root swap) |
| ledger chunks at 18,250 rows | 183 |

F3 (6,080 words, 6,080 reviews) costs the same shape: 3 chunks, 40,555 B, stored
root 169,460 B, +570 B net.

**Audit on the fixtures, untouched and after one rated answer each:**

| fixture | reviews | history | matched after 1 answer | aligned |
| --- | --- | --- | --- | --- |
| F1 Beginner | 12 | 12 | 1 | yes |
| F2 Experienced | 2,400 | 2,400 | 1 | yes |
| F3 Full curriculum | 6,080 | 6,080 | 1 | yes |
| F4 Long history | 18,250 | 18,250 | 1 | yes |
| F5 Interrupted | 3 | 3 | 1 | yes |

`missingFromReviews` and `mismatched` are zero everywhere; the only note on a
real store is the history count that Phase 4 closes. A deliberately tampered row
and a deliberately gapped append are both caught by their own tests.

## Finding: the web headroom at F4 is now about two weeks

The ledger row is new bytes in a store that was already close to the floor:

- F4 under the repo's 5 MiB web floor has **672,011 B** free;
- one answer now costs **576 B** net (196 B of it the ledger row), because the
  memory record and the review chunk grow too;
- that is **≈1,166 answers**, or about **15 days at 80 reviews a day**.

On native (AsyncStorage) there is no such cap. This is not a Phase 3 defect — it
is what "write the evidence alongside" costs — but it makes Phase 7 the gate for
sustained web use at that size, rather than a tidying step.

## Defect found and fixed while testing this phase

`writeChunked` (the async chunked save path) committed a root **without
stamping `writerId`**, while the monolithic writer and the synchronous chunked
twin both stamp it. The save therefore returned a token naming this tab while
the stored root still named the previous writer, so the *next* save by the same
tab failed its swap-time check and fell into the merge-retry path for no reason.
It surfaced as a conflict in the new per-answer test; one line now stamps the
committing writer, and the storage suite plus the concurrency tests stay green.

## Decisions taken

- The ledger is the row shape above; it does not replace `reviews` yet. No
  surface reads it, and no statistic changed.
- Undo is removal plus an explicit compensating row; the head never moves back.
- History is reported, not copied; replay-verified backfill stays in Phase 4.
- The ledger is chunked from day one; its absence is meaningful.
- Practice writes evidence with no rating, and still writes no review row.
- Cross-tab merge unions rows by id and keeps their sequence numbers, reporting
  collisions; ledger heads are Phase 7's ([ADR 0004](adr/0004-storage-and-ledger-growth.md) §3).
- A first Easy answer keeps FSRS-7's 57 days: no clamp, no FSRS-6 branch
  ([ADR 0007](adr/0007-easy-interval-policy.md)).

## Checks for this head

| gate | Phase 1 | Phase 2 | Phase 3 |
| --- | --- | --- | --- |
| `tsc --noEmit` | 0 | 0 | 0 |
| unit (`npm test`) | 479 | 476 + 3 service-worker | 476 + 3 service-worker |
| `test:engine` | 79 | 79 | **101** |
| ledger suite | — | — | **22** |
| `test:surfaces` | 11 | 11 | 11 |
| `test:fixtures` | 13 | 13 | 13 |
| `check:design` | 62 clean | 62 clean | 62 clean |
| boot | 26/26 | 26/26 | 26/26 |
| e2e | 121/121 | 116/121 parallel, 6/6 isolated | **121/121** |
| runtime probe | pass | pass | pass |
| `baseline:engine` | 4,505.0 KB / 511.7 KB / 244 chunks | same | same at the printed precision; the regenerated file records root payload +29 B and writes +58 B, which is the writer-id fix below |
| entry JS | 2,980,864 B | 2,981,389 B | **2,986,180 B** (+4,791) |
| lazy `bootstrap` / `fsrs-7` | 78,349 / 7,983 B | 78,349 / 7,983 B | 78,349 / 7,983 B |
| worker | `c74479217f40` | `9fc84b149d08` | `d67070b34e2e` |

## What this changes in the plan

- **Phase 4 is the only thing that can close the history count** — 18,250 rows on
  F4 — and it now has an exact number to verify against.
- **Phase 7 is a prerequisite for sustained web use at F4**, not tidying: ≈1,166
  answers of headroom remain, and the move of lessons, practice results and the
  study log out of the root is what buys it back. Compacting the ledger is not
  the lever; moving the other collections is.
- **Phase 5 must not add a first-Easy clamp.** ADR 0007 makes the model as
  published the policy, and its goldens come from the pinned package unmodified.
- Practice history before this phase cannot be reconstructed from anything
  stored: `practice` results are aggregates with no per-word or per-instant row.
  The ledger therefore reports 0 practice evidence on an old store rather than
  inventing it.

## Open work

- Nothing reads the ledger yet. Mastery (Phase 9), difficulty (10), mistakes
  (11), skills (12) and analytics (14) are the readers, and each rebuilds from
  the ledger rather than inventing a private derivation.
- `reviews` becomes derived once the ledger is verified against it and the
  scheduler moves (Phases 4–6); until then both are written.
- Ledger heads and segmentation by sequence are Phase 7.
