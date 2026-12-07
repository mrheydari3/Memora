# ADR 0004 — Storage: the ledger grows, the root must not

- **Status:** Accepted
- **Date:** 2026-12-06
- **Phase:** 0

## Context

The v4 root is `memory:v4:root` (`services/storage/migrate.ts:38`). Above
512,000 bytes, or once an install is already chunked, memory records and review
rows move into chunks of 100 records and the root keeps a descriptor
(`services/storage/persistence.ts:43-46`). Chunks are content-addressed
(`memory:v4:c:<hash>.<hash>`), so an answer rewrites only the chunks it touched —
this is the batch 9 layout and it is the right direction.

The Phase 0 baseline measured what the current shape actually costs at the
worst case the owner named (see
[../phase-0-baseline.md](../phase-0-baseline.md) and
`phase-0/baselines/storage-baseline.json`):

| Quantity | Measured |
| --- | --- |
| Words / reviews / study days / practice / lessons | 6,080 / 18,250 / 1,825 / 2,000 / 508 |
| Total stored bytes (UTF-8 key + value) | ≈ 4.5 MB |
| Keys / chunk keys | 245 / 244 |
| Root payload | ≈ 511.7 KB |
| **What one answer writes** | **≈ 1.06 MB** |

The last line is the finding. The chunk data an answer writes is small (two
chunks, tens of KB); the cost is the root, which is written twice — once as
`memory:v4:root:tmp`, once as `memory:v4:root` — and which carries every
non-chunked learning field: 508 lesson records, 2,000 practice results, 1,825
study-log rows, mistakes, bookmarks and `newByDay`. At this size one answer
almost doubles the amount of data the browser has to accept, which is why the
earlier performance batch recorded saves failing until the incremental chunk
layout landed.

The engine makes this worse by design: a learning event ledger with skill,
difficulty and mistake evidence adds rows for every answer, forever, and the
programme's honesty rules forbid throwing evidence away to save bytes.

## Decision

1. **The root is a descriptor, not a record store.** As the engine lands, every
   collection that grows with the learner (memory records, ledger rows, mistake
   evidence, practice results, study log) lives in chunks; the root carries only
   what is bounded: versions, prefs, the chunk manifest, the ledger head and the
   projection head.
2. **A per-answer write budget is a test, not an intention.** The target for one
   answer at 6,080 words and five years of history is: the chunks it touched
   plus a root below 64 KB. `npm run baseline:engine` measures it; a phase that
   raises it must say so in its report.
3. **The ledger is append-only and segmented by sequence**, not by wall-clock
   generation and not rewritten whole. Segments are immutable once closed; the
   root names the segment list and the head.
4. **Evidence is not compacted to make numbers smaller.** Retention and
   compaction of raw rows are a separate, explicit decision with its own ADR and
   its own honesty story; until then, history is kept.
5. **Projections are derived and cached, never authoritative.** A projection
   chunk carries the ledger head it was computed from, so a stale projection is
   detectable and rebuildable rather than trusted ([ADR 0005](0005-ledger-as-canonical-evidence.md)).
6. **Storage integrity comes before features.** Quota failure, cross-tab
   conflict, a partially written segment and a corrupt descriptor each have a
   fixture (`F8`, `F9`, `F5`, `F7`) and must keep their current failure
   behaviour: old root stays live, the failure is reported, nothing is
   silently dropped.

## Alternatives rejected

- **Keep one monolithic root and accept 4.5 MB writes.** Measured to fail: at
  that size the browser quota refuses the write (recorded in
  `docs/audit/phase11/performance-batch-7.md` §3). It also cannot absorb a
  ledger.
- **Rewrite all chunks on every save (generation layout, batch 7).** Rejected:
  peak usage is twice the history, which is exactly how the quota failure
  happened. Batch 9 already replaced it.
- **Move everything to IndexedDB now.** Rejected for this programme: it is a
  storage-engine change with its own migration, quota semantics and test story,
  and the current abstraction (`LearningStorage`) is not the bottleneck. It
  remains a legitimate future ADR if the ledger outgrows localStorage.
- **Aggregate old rows into monthly summaries.** Rejected as a default: it
  destroys the evidence the analytics are required to be honest about. A
  retention policy may be proposed later, for raw rows only, with the loss
  stated plainly.
- **Store projections instead of the ledger, to save space.** Rejected: it
  inverts the evidence model and makes later model changes impossible without
  fabrication.
- **Compress chunk payloads.** Rejected for now: localStorage quotas count
  characters, so compression would help only after the encoding is fixed; it
  adds a failure mode (decompress errors) before the size problem is actually
  understood. Measure first.

## Consequences

- Several existing fields must eventually move out of the root. That is a
  storage migration, and it must be verified by hydration comparison like every
  other one — fixtures `F3`, `F4`, `F7` are the regression net.
- The ledger's growth rate becomes a first-class number: rows per answer, bytes
  per row, bytes per year at 10, 20 and 80 reviews a day. Phase 3 must publish
  it.
- The write budget forces chunk locality: evidence for one word's answer should
  land in a bounded number of segments, or an answer starts rewriting segments
  it should not touch.
- Cross-tab merge (`mergeLearningStates`, `store/useLearningStore.ts:157-181`)
  must merge ledger heads, not just record maps; a conflicting append is
  detectable by sequence rather than by content comparison.
- Storage tests gain a quantitative check (`baseline:engine`), so "it still
  works" includes "it still costs what we said".
