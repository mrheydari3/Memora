# Batch 9 — an answer saves at any history size

Closed 2026-12-06. Design: `batch-9-design.md`, written before the storage path
was touched. This file records what was measured, what a migration does, and
every way a save can fail.

## The number

History: the full 6,080-word curriculum with five years of reviews (18,250
events, 1,825 ledger entries, 2,000 practice rows, 508 lessons), 4,033,739 bytes
of records stored as 244 chunk keys.

One answer = one card's memory record changes and one review event is appended.

| | Before (`1a63e0d`) | After |
| --- | --- | --- |
| Bytes written by one answer | **4,050,511** | **61,337** |
| Chunk values written | 122 (61 memory + 61 review) | **2** |
| Root payload per write | 1,074 B (no chunk names) | 12,159 B (names 244 chunks) |
| Peak area during a save | ~8.1 MB (two full generations) | ~4.07 MB (history + 2 chunks) |
| Saves at a 5 MiB area | refused (quota) | **commits** |

The 61 KB is 36.8 KB of chunk data (a memory chunk is 100 records at 30.7 KB, a
review chunk 6.1 KB), 24.3 KB of root (temp plus swap, the same 12.2 KB string
twice), and 174 bytes of leases. The remaining 12 KB root on every answer is the
descriptor: 244 keys and their digests. That is the price of naming chunks
explicitly, and it is 66× cheaper than rewriting them.

Measured with `scripts/measure-answer-bytes.mjs`, which seeds the same history,
saves one answer and sums the bytes of every `setItem`; the "before" figure is
the same script run in a worktree of `1a63e0d`.

## What an answer writes now

1. The memory chunk holding the reviewed word (only if a record in it changed).
2. The review chunk the new event landed in — the last one, plus a new chunk key
   once every 100 reviews.
3. A lease naming those chunks.
4. The root, twice: temp, swap. The descriptor carries the new keys and digests.

A save that changes nothing in a chunk (a settings-only save, a bookmark) writes
the root and no chunk at all: `planChunks` compares the descriptor's recorded
digest with the chunk it would write and reuses the key.

## What a migration does to an existing install

A batch 7 generation root is migrated once, at boot, before hydration:

1. the state is read, and a root that cannot hydrate is left alone;
2. the recovery snapshot is taken and proves itself by hydrating; its lease
   names every legacy chunk key;
3. every legacy chunk is read, its digest taken from the stored bytes, and a v2
   descriptor is planned: an unchanged chunk is **adopted under its existing
   key**, so a 4.4 MB install migrates with **zero chunk writes** (measured:
   `chunkKeysWitten` is empty and total bytes are under 20 KB, one root swap);
4. the planned descriptor is hydrated and compared field by field with the
   state read before the swap — a descriptor that does not reproduce the
   history never becomes live;
5. the root is swapped under the writer token and the temp-then-root discipline,
   then the legacy keys the new root does not name are collected.

Revision moves by one (a migration is a commit, stamped
`memora-chunk-migration`), so the token chain stays monotone. A monolith root is
not migrated at boot: its first save after the upgrade writes it as chunks once
(measured 300 KB+ for a 4,000-review monolith), and every save after that is
incremental again.

If any step fails, the v1 root stays live and the tab continues exactly as it
did before the upgrade; the reason is returned and not thrown.

## Every failure path

| Failure | What happens |
| --- | --- |
| Chunk write fails (quota) | `StorageStepError` with stage `write-memory-chunk`/`write-review-chunk`, the committed root is untouched, the lease is removed, unreferenced chunks are collected, `ok: false` with `quotaExceeded: true` |
| Last chunk fails after earlier ones landed | identical: the root was never swapped, so the earlier chunks are garbage and are collected |
| Root temp write fails | stage `write-root-temp`, the live root untouched |
| Root swap fails | stage `swap-root`, temp removed, `ok: false` |
| Another tab committed first | `RootConflictError` → `conflict: true` with the current revision and token; nothing written |
| Tab dies mid-chunk | no root names those chunks and the lease expires after 60 s; the next save or trim collects them |
| Snapshot pinned | its lease names the chunk keys; collection and trim skip every one of them, so the snapshot keeps hydrating |
| Read-only storage | every write throws, the save reports the error, the in-memory answer stays and the store shows its quiet notice |
| Corrupt/missing chunk | hydration refuses with "Saved progress is incomplete"; it never returns an empty history |
| Migration cannot snapshot | migration declined, v1 root preserved |

No path falls back to a different storage engine, and no path drops a review:
the only state that survives a failure is the state the committed root already
names.

## Invariants kept from batch 1

Writer token and `canCommit` (unchanged), the root lease, lease TTL for dead
writers, the `navigator.locks` critical section, temp-then-swap, the recovery
snapshot and its pinning, cross-tab trim, the monotone revision, and the stored
record shapes (`{"items":[…]}` chunks, `Memory` and `ReviewEvent` unchanged).
The root `version` is still 1; only `progress` gained `version: 2`, and v1
descriptors still hydrate, so an install that reaches a save before its
migration still writes correctly.

Downgrade is the one thing that is not supported: a build from before this batch
reads a v2 descriptor as unreadable and refuses to hydrate it rather than
writing over it. The recovery snapshot from the migration is the way back.

## Tests

`services/storage/incremental.test.ts` (9 tests, all driving the real save path
at 6,080/18,250 unless stated):

- an answer persists, reloads with the review present, writes 2 chunks, and
  leaves no unreferenced chunk behind;
- the same answer commits inside a 5 MiB whole-area cap (the case that used to
  fail);
- a second tab at the same revision conflicts, and its merge keeps both answers;
- a write interrupted on the second chunk leaves the committed root readable and
  the review count intact;
- quota failing on the last chunk, on every attempt, fails loudly with the chunk
  stage and keeps the old history;
- a recovery snapshot pinned while chunks are rewritten still hydrates to its own
  review set;
- a migrated generation root (1,200 words / 900 reviews) writes no chunk data,
  keeps every review and collects the old generation;
- a monolith root becomes chunked on its first save, keeps all 4,000 reviews, and
  the next answer is incremental again;
- D-4.1 still holds: the root is serialised once per save.

The existing storage, concurrency, recovery, backup and persistence suites all
still pass (475 + 3 tests), including the batch 1 cases: a trim in another tab
cannot delete chunks a save is writing, a stale tab cannot overwrite a newer
root, and a leftover generation is collected only when no snapshot pins it.

## What changed in the code

- `services/storage/migrate.ts` — descriptor v2 (`keys`, `hashes`), `V4_CHUNK_PREFIX`.
- `services/storage/persistence.ts` — content-addressed chunk planning and the
  incremental writer (async and the one-turn answer path), lease-held chunk
  keys, key-based collection in `trimStaleProgress` and
  `collectUnreferencedChunks`, v2 hydration.
- `services/storage/chunkLayout.ts` (new) — the one-time verified migration.
- `services/storage/learning.ts` — migration runs once at boot before hydration.
- `services/storage/recovery.ts` — snapshot leases pin chunk keys, not a prefix.
- `services/storage/schema.ts` — v2 descriptors are validated field by field.
- `scripts/measure-answer-bytes.mjs` (new) — the measurement above.
