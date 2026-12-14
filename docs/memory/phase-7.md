# Phase 7 — Storage integrity: cold partition, bounded root

Status: implemented and measured on `feat/memory-engin-7`. The layout of a store
changes; nothing a learner sees does. No activation UI, nothing merged, nothing
deployed, FSRS-7 placement and the scheduler untouched.

## What the plan asked for

From `plan-phases-1-16.md` §7:

> Move every growing collection out of the root; segment the ledger by sequence;
> keep the per-answer write budget. Cross-tab merge works on ledger heads.
>
> **Exit criteria:** one answer at worst case writes ≤ touched chunks + a root
> under 64 KB, measured by `npm run baseline:engine`; total bytes at 6,080 words
> and five years published; F7/F8/F9 still hold; recovery path still pins
> generations.

The owner's decision, taken before the phase started: **Option B — no activation
UI yet, Phase 7 first** ([decision-activation-batches.md](decision-activation-batches.md)).
The batch path stays built and gated off as the fallback and as this phase's worst
case.

## The partition in plain words

A store's root used to carry everything a learner accumulates: memory and reviews
were already in chunks, but lessons, practice results, the study log, `newByDay`,
mistakes, bookmarks and streak skips sat in the root's own `learning` object. At
F4 that was 520 KB re-serialised on every save.

Now there are two halves:

- **The root** keeps what a save always reads and writes: the descriptor, prefs,
  daily counters, the open session, `lastResult`, the engine marker, the ledger
  head and a shell of the cold fields (empty).
- **The records part** (`progress.records`) holds one content-addressed chunk set
  per collection, in a fixed order: `lessons`, `practice`, `studyLog`, `newByDay`,
  `mistakes`, `bookmarks`, `streakSkips`. Each set is chunked at 100 items and
  keyed by its content, exactly like memory and review chunks.

Consequences that matter:

- An answer rewrites the memory chunk it touched, the review chunk, and a 15 KB
  root. It no longer serialises a history to keep a bookmark.
- A wrong answer rewrites only the `mistakes` chunks; a finished session rewrites
  `practice` and `studyLog`; a new word rewrites `newByDay`. Nothing rewrites a
  collection it did not change.
- An absent `records` part means the root predates Phase 7 and still carries the
  collections; a present one is authoritative and the shell is ignored. So an old
  store opens unchanged and **converts on its next ordinary save** — no migration
  step, no second copy of the history, no prompt.
- Every chunked writer builds the shell through one function (`shellStateOf`),
  including the chunk-layout migration, the engine migration and the ledger
  backfill, so a shell cannot be built two ways.
- The ledger was already segmented (100-row content-addressed chunks); this phase
  did not add a second index over it. Segmenting "by sequence" would duplicate
  addressing that already exists, and the binding constraint was the root.

## The numbers, before and after

F4 is the worst case the plan names: 6,080 words, 18,250 reviews, 1,825 study-log
entries, 2,000 practice results, 508 lessons — five years of use. Floor = 5 MiB
(5,242,880 B). Measured in `tests/memory-engin/partition.test.ts` against a store
built in the pre-Phase-7 shape (collections inlined, no records chunks), then
converted by one ordinary save.

| | before | after |
| --- | --- | --- |
| root | 520,422 B | **14,963 B** (2.9%) |
| store | 4,570,310 B | 4,576,593 B (**+6,283**) |
| free bytes | 672,570 B | **666,287 B** |
| root payload per answer | 520,422 B | **14,963 B** (34.8×) |
| bytes written per answer | root + chunks | 14,963 B root + ~37,374 B of chunks it touched |
| net growth per answer (no ledger) | — | 134 B |
| headroom, no ledger (80 reviews/day) | — | 4,972 answers ≈ **62.1 days** |
| net growth per answer, with a ledger | — | 329 B |
| headroom, with a ledger (80 reviews/day) | — | 2,027 answers ≈ **25.3 days** |

Published by `npm run baseline:engine` (worst case): root **14.5 KB**, 244 memory
+ review chunks, 295 chunk keys total, store **4,511.3 KB**, 65.5 KB and 2 chunks
written per answer. Before this phase the same baseline reported a 524 KB root.

**The honest reading:** the root is 35× smaller and bounded under 64 KB, which is
the exit criterion. The **store barely moves** (+6,283 B of framing), so the
partition does not free space and does not buy answer-count headroom: what grows
per answer is the ledger row and the review row, and those are untouched. It buys
write cost, not room.

## Does one-pass activation fit now?

**No, and the partition cannot make it fit.** Activation must rewrite every memory
chunk; the root is not what stands in its way.

| | required | free at F4 | verdict |
| --- | --- | --- | --- |
| one pass, before Phase 7 | 3,884,999 B | 678,946 B | refused |
| one pass, after Phase 7 | **2,874,108 B** | **673,947 B** | refused, short by **2,200,161 B** |

The batch path is where the phase shows up:

| | before Phase 7 | after Phase 7 |
| --- | --- | --- |
| 50-word batch | needs 1,079,702 B, refused before writing | first batches fit |
| F4 batched at the floor | 0 of 6,080 words, refused at batch 1 | **3,061 of 6,080 words in 13 batches**, then stops: the next 50-word batch needs 109,423 B with 78,548 B free |
| `migrateStoredEngine` at the floor | 3,884,999 B required | 2,874,014 B required, still refused |

So Phase 7 changes activation's behaviour in one way the plan did not anticipate:
at the floor, batching now leaves a **partially switched store** where it used to
write nothing. Every switched word works, the remainder stays on FSRS-6, the run
resumes when space frees, and the snapshot's restore is the way back — but the
report copy must say "partly switched" instead of "nothing was changed". That is
recorded in the decision document and is the one place this phase changes a
learner-visible outcome (the message, not the scheduling).

What would actually add room is a bigger budget, i.e. a different storage engine
(see below), not a smaller root.

## Durability

Every guarantee the plan lists was re-proved on the new part, not assumed:

| guarantee | evidence |
| --- | --- |
| chunked atomic writes, one root swap | `partition.test.ts` converts at F4 and hydrates byte-equal; `persistence.test.ts` (chunk writes, lease, swap) still green |
| quota failure leaves the old state live | failing the root swap after the records chunks land: the live root is byte-identical, the learner still sees the old study log, and the next save commits the new one |
| cross-tab writer identity | a second tab hydrates what the first committed (bookmarks), then its own save keeps both tabs' changes; `writerId` stamping is unchanged |
| export/import round-trip | `createV4Backup` hydrates the store and drops `progress`, so the file carries every cold collection; `restoreV4Backup` hydrates them back, compared field by field |
| old stores, data intact | a pre-Phase-7 F4 opens with every field equal, converts on its first save, and hydrates back to the identical state; the root's shell is empty afterwards and cannot win |
| recovery pins generations | `progressChunkKeys` now includes the records chunks, so a snapshot and a lease pin them too; `recovery.test.ts` and `concurrency.test.ts` green |
| counts cannot drift | hydration refuses a records part whose chunk counts disagree with the descriptor, exactly as it does for memory and reviews |

No history is invented, and no value changes shape: the chunk payload is
`{ items }` like every other part, and `hydration` is `deepEqual` to the state
that was saved.

## IndexedDB vs `localStorage`, against the real budget

Considered and rejected for this phase, recorded so the decision is not re-litigated
from memory:

- The floor is the 5 MiB `localStorage` quota. At F4 the store is 4.58 MB of it.
  IndexedDB's quota is orders of magnitude larger, so a store of this shape would
  have room to activate in one pass.
- But the storage layer is `AsyncStorage` on web and native, and the guarantees
  this project has built on it are not free: a single atomic root swap, a token
  checked at swap time, a lease that tells a concurrent trim what is in flight,
  content-addressed chunks and a snapshot that pins generations. Moving to
  IndexedDB means re-implementing that model against a transaction API with
  different failure and multi-tab semantics, plus a one-way migration of every
  existing store — a much larger change with new failure modes, for room only the
  synthetic worst case needs.
- Decision: keep `localStorage`/`AsyncStorage`; the partition removes the root as
  a growth vector. IndexedDB is the recorded option if a real device ever hits the
  floor, and it is the only path that would make F4-shaped one-pass activation fit.

## What Phase 7 actually buys, in one line

A root that no longer grows with a learner's history (520 KB → 15 KB at the worst
case, writes per answer down 34.8×), activation that starts on a full store instead
of refusing outright, and every existing guarantee intact — but **not** free space,
**not** more days of headroom, and **not** one-pass activation.

## Gates

`tsc` clean; unit 476 + 3; `test:engine` 142 (7 new in `partition.test.ts`);
surfaces 11; fixtures 13; design tokens clean (62 files); baseline refreshed (root
14.5 KB, store 4,511.3 KB, 65.5 KB/answer); boot and e2e as recorded in the
phase report.
