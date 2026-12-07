# Phase 6 — Migration of existing installs

Status: the machinery is implemented and measured on `feat/memory-engin-7`;
**nothing a learner can press is wired**. The activation UI is gated off until
the owner answers [decision-activation-batches.md](decision-activation-batches.md).
No store is activated, nothing merged, nothing deployed.

## What the plan asked for

From `plan-phases-1-16.md` §6:

> Apply [ADR 0003](adr/0003-replay-migration.md) to real stores: snapshot,
> replay, verify, swap, report. Due dates preserved as "nothing owed moves
> later"; unreplayed cards keep their queue position and earn state on the next
> answer.
>
> **Exit criteria:** fixtures F2, F3, F4, F6, F7 migrate idempotently; a quota
> failure mid-migration (F8 shape) leaves the old root live; a second run is a
> no-op; the learner-visible report exists and is honest about moved numbers.

Plus the two decisions the owner reserved, and the five hard requirements for the
UI when it is wired (no silent migration at load, explicit Settings confirmation,
backup-safe snapshot with a findable way back, offline throughout, no stored-data
change beyond the migration, and a plain-language space refusal with numbers).

## What exists now

**Batching, behind the same transaction.** `planEngineMigration` takes an optional
`wordIds` slice; every word outside the slice is copied unchanged and counted as
`deferred`, so a batch is the same plan applied to a part of the store rather than
a second code path. `activateStoredEngineInBatches` runs those slices in order,
halving the batch size when one does not fit, and stops with the numbers when even
the smallest batch does not. Each batch is atomic: capacity check → snapshot →
commit → re-read → verify (due dates, counters, review rows) → roll back on
failure.

**Honest partial states.** A batched activation's snapshot is the start of its
last batch, so a restore can land on a store that is still switched on for its
earlier batches. That is reported as `partially-undone` with both counts, never
as "off".

**The learner-facing report.** `services/memory-engin/migration-report.ts`
measures a specific library: how many words migrate, how many have no history to
replay, how far the Good and Easy buttons move their next date (counts at a day,
a week, a month; sooner vs later; median, p90, range), and what a first Easy now
does. `reportLines` turns it into plain sentences; `spaceRefusalLines` does the
same for a refusal.

**The activation design, documented and unbuilt:** the decision page's "what the
UI does" section fixes the shape — confirm in Settings, never at load, snapshot
first, Restore where recovery already lives, offline (the engine is a bundled
module; this path has no network call), and no stored-data change beyond the
migration.

## Numbers (measured, 5 MiB floor unless stated)

### One pass vs batches

| fixture | used | one pass | batched | batches |
| --- | --- | --- | --- | --- |
| F6 (20 words) | 55 KB | fits | 1 | 1 |
| F2 (600 words) | 489 KB | fits (589,218 B) | 1 | 1 |
| F7 (600 words) | 563 KB | fits (298,137 B) | 1 | 1 |
| F3 (6,080 words) | 2.76 MB | **refused**: 3,178,154 B vs 2,484,863 B free | **7 batches**, 1,000 words each (157 KB per batch), **+976,820 B, 773 ms** | 7 |
| F4 (6,080 words) | 4.57 MB | refused | **refused**: a 50-word batch needs 1,079,702 B, 678,946 B free | — |

The correction that decides the question: the **snapshot is part of the peak**.
Phase 2 and Phase 5 estimated `chunks + new root`; the snapshot is another copy of
the root written before the commit, so the real F4 one-pass need is
**3,884,999 B**, not 3,364,595 B. On F4 the root plus its snapshot (1,040,984 B)
is 1.5× the free space before a single word is replayed — which is why no batch
size makes F4 work today, and why Phase 7's <64 KB root is the thing that changes
it.

### Behaviour

- **Interruption:** aborting after the first committed batch leaves a valid store
  with exactly that batch's words migrated; resuming migrates the remainder and
  reaches a store **deep-equal** to an uninterrupted run (tested).
- **Quota failure between batches:** every committed batch is whole, no word is
  lost, the store hydrates, and the count of migrated words equals what the
  caller was told.
- **Undo mid-way:** F3 at 3,000-word batches (3 commits) → `partially-undone`,
  the two counts summing to 6,080, restored to the start of the last batch.
- **Due dates:** 0 moved in every activation route, batched included.
- **Review rows:** byte-identical after every route.

### The report on a realistic library (F2)

```
600 of 600 words will move to the new scheduler. Your review dates do not change
today — every word stays due exactly when it is due.
From the next answer onwards, the date a word comes back changes for most words.
Rating Good: 449 words move by a day or more, 349 by a week or more, 184 by a
month or more — 312 come back sooner, 287 later, typically less than a day and at
most 6 months. Rating Easy: 600, 392 and 299 words by a day, a week and a month
or more.
A word you rate Easy the first time you see it comes back in about 49 days
instead of 6. That is the new scheduler as published, not a setting.
```

Behind it: Good p90 +133 d, range −11…+166 d; Easy p90 +124 d; first Easy
6.0 d → 49.0 d on that run (53.87 d unfuzzed). The report refuses to quote F4:
its history is uniformly Good and its stored state is seeded, so F4's movement
(median +624 d on Good) answers a different question.

## What a learner can see

Nothing yet, deliberately: there is no Settings row, no banner and no automatic
migration at load. What exists is the copy that will be shown — the report lines
and the space refusal — exercised by tests, plus the `partially-undone` status
that keeps a restore from claiming more than it did.

## Exit criteria, checked

| criterion | result |
| --- | --- |
| F2, F3, F4, F6, F7 migrate idempotently | yes — F2/F6/F7 in one pass, F3 in 7 batches, F4 with room in 4; a second run is `already-active`/no-op |
| quota failure mid-migration leaves the old root live | yes — tested between batches; inside a batch the captured key/value set is restored byte-for-byte (Phase 2's path) |
| a second run is a no-op | `already-active`, zero writes |
| learner-visible report exists and is honest | `migrationReport`/`reportLines` on the learner's own store; F4 explicitly excluded as unrepresentative |
| no silent migration at load | nothing calls activation; the UI is gated off |
| offline | the engine is a bundled module; no network call on this path (Phase 2 test boots with a throwing `fetch`) |
| space refusal in plain words with numbers | `spaceRefusalLines`, and `not-enough-room` carries `requiredBytes`/`freeBytes` |

## Defects found and fixed while testing this phase

1. **The capacity estimate omitted the snapshot.** Both Phase 2 and Phase 5
   compared `chunks + new root` against free space, but the snapshot is a second
   copy of the root written before the commit. On a tight device that is a
   false-fit: F4's one-pass need is 3,884,999 B, not 3,364,595 B. Fixed in
   `migrateStoredEngine`; the earlier phases' numbers are corrected where they
   report.
2. **`migratedAt` was rewritten by every batch,** which would have made a
   restore's discarded-answer count start at the last batch instead of at the
   switch. Fixed: a batched run keeps the instant the first batch wrote.
3. **`deactivateStoredEngine` would have said "deactivated" for a batched
   store** whose earlier batches were still switched on. Fixed with the
   `partially-undone` status and counts.

## What this changes for later phases

- **Phase 7 now has a second, sharper number to justify itself with:** on F4 the
  root plus snapshot (1,040,984 B) exceeds free space by 1.5×, so *no* batch size
  fits until the root is small. Phase 7 stays the whole answer for a full store.
- **Phase 7 must not promise one-pass activation.** Even at a <64 KB root, F4's
  2.84 MB of chunk writes do not fit in 0.68 MB; it becomes ~61 batches of one
  chunk, which is a real improvement (impossible → possible) and a different
  claim from "fast".
- **Phase 16's release audit** should treat "store at the floor" as a supported
  state with an honest refusal, not as a bug: the numbers are in the decision
  page.
