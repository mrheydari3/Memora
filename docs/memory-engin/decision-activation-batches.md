# Decision — batched activation now, or wait for Phase 7's storage rebuild

- **Status:** open, awaiting the owner
- **Date:** 2026-12-06
- **Phase:** 6
- **Blocks:** the Settings confirmation UI (nothing a learner can press is wired
  until this is answered)

## The arithmetic nobody can argue with

Activation is a transactional replay: it rewrites every memory chunk, rewrites
the root, and writes a snapshot of the root before it starts. On a 5 MiB web
origin the peak must fit in free space, so:

```
peak = memory chunk writes + new root + snapshot of the old root
```

F4 (the full curriculum with five years of history) has 4.57 MB used and
**678,946 B free**. Its memory chunks are 46,623 B each.

| batch size | chunk writes | new root | snapshot | peak | fits in 678,946 B? |
| --- | --- | --- | --- | --- | --- |
| all 6,080 words (one pass) | 2,844,016 | 520,579 | 520,405 | **3,884,999** | no |
| 1,000 words | 466,230 | 520,579 | 520,405 | 1,507,214 | no |
| 500 words | 233,115 | 520,579 | 520,405 | 1,274,099 | no |
| **50 words (the smallest batch worth writing)** | 23,311 | 520,579 | 520,405 | **1,064,295** | **no** |

Measured in `tests/memory-engin/install-migration.test.ts`: the 50-word batch
reports `requiredBytes 1,079,702`, `freeBytes 678,946`, and changes nothing.

**The binding constraint is the root, not the words.** The root rewrite plus its
snapshot is 1,040,984 B — 1.5× the free space — before a single word is replayed.
So on F4-at-floor, *no* batching schedule fits today. Batching is not the problem;
the 520 KB root is.

## Option A — batched activation, shipped now

What it does for each store shape (5 MiB floor, measured):

| fixture | used | one pass | batched today | batches |
| --- | --- | --- | --- | --- |
| F6 (20 words) | 55 KB | fits | 1 batch | 1 |
| F2 (600 words) | 489 KB | fits (589,218 B vs 4.75 MB free) | 1 batch | 1 |
| F7 (600 words, chunked, quota-tight) | 563 KB | fits (298,137 B) | 1 batch | 1 |
| F3 (6,080 words, 2.76 MB used) | 2.76 MB | **refused** (3,178,154 B vs 2,484,863 B free) | **works: 7 batches**, 773 ms, +976,820 B | 7 |
| F4 (6,080 words, 4.57 MB used) | 4.57 MB | refused | **refused** — smallest batch needs 1,079,702 B | — |

- **Learner's taps:** one confirmation in Settings; the batches then run
  automatically inside that one action (each batch is atomic, seconds in total).
  If the app closes mid-way, Settings shows *"Switching: 3,000 of 6,080 words
  done"* and one more tap resumes — measured to reach the **same store** as an
  uninterrupted run.
- **Between batches:** the store is a committed, consistent state with the switch
  on. Migrated words schedule on FSRS-7; the rest keep their queue position and
  stay on FSRS-6 (Phase 5's rule). Two engines schedule different words for a few
  seconds; nothing is converted and no date moves on its own.
- **Undoing mid-way:** each batch replaces the single recovery snapshot, so
  Restore returns to the **start of the last batch**. That costs the migration of
  that batch (seconds) and any answer recorded inside its window — not the
  library. Reported as `partially-undone` with both counts, never as "off",
  because earlier batches' words stay switched on.
- **Cost:** 7 sequential commits on F3, 21 at 3-chunk batches; a mixed-engine
  window of a few seconds; undo granularity instead of all-or-nothing.

## Option B — wait for Phase 7's storage rebuild

Phase 7 promises a root under 64 KB and per-answer writes bounded by touched
chunks. Its exit criteria do **not** promise a smaller store, so the model must
not assume one; what it certainly changes is the per-batch peak:

| batch size on F4 | chunk writes | root (<64 KB) | snapshot (<64 KB) | peak | fits in 678,946 B? |
| --- | --- | --- | --- | --- | --- |
| 50 words | 23,311 | ~64,000 | ~64,000 | 151,311 | **yes** |
| 100 words (1 chunk) | 46,623 | ~64,000 | ~64,000 | 174,623 | **yes** |
| 500 words | 233,115 | ~64,000 | ~64,000 | 361,115 | **yes** |
| 1,000 words | 466,230 | ~64,000 | ~64,000 | 594,230 | marginal |
| one pass | 2,844,016 | ~64,000 | ~64,000 | 2,972,016 | no |

So Phase 7 turns F4 from **impossible** into **61 batches of one chunk each** (or
~7 batches of 1,000 words, marginal). It does not make one-pass activation fit,
because 2.84 MB of chunk writes exceed the free space regardless of the root.

- **Cost:** the whole of Phase 7 — a storage restructuring with its own plan,
  measurements and gates — before *any* store switches. Every store that fits
  today (F2, F6, F7, and anything under roughly 2.4 MB used) would wait for a
  store shape that is currently impossible to activate.
- **Gain:** the worst case becomes activatable, at 61 sequential commits.

## Recommendation

**Option A: ship batched activation, and say plainly that a store at the floor
cannot switch until storage is rebuilt.** Batching is required in both options —
Phase 7 does not remove the need for it, it only shrinks each batch — so waiting
buys nothing for the four stores that can switch today and costs a phase for the
one that cannot. The full store's answer is the measured refusal, in plain words,
not a silent failure or a half-switch.

**Its downside, named:** for a store at the floor the learner is told "not yet"
and the app cannot keep that promise without Phase 7; and on a mid-full store the
switch arrives as 7+ commits with a few seconds of mixed-engine scheduling and an
undo that reaches back only to the last batch.

## What the UI does with either answer

Nothing yet — it is gated off. When it is wired it will: confirm in Settings with
the report lines below and the plain-language space refusal, never migrate at
load, take the snapshot before the first batch, offer Restore where recovery
already lives, run entirely offline (the engine is a bundled module; no network
call exists on this path), and change nothing beyond what the migration writes.

## The report it will show, measured on F2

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

Medians and tails behind those words: Good median 0.0 d, p90 +133 d, range
−11…+166 d; Easy p90 +124 d. First Easy 6.0 d → 49.0 d on that run (53.87 d
unfuzzed; fuzz puts it in the low 50s).
