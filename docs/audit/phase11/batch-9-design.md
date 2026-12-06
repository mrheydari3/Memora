# Batch 9 design — an answer saves at any history size

Status: written before the storage path was touched. Ratified by the
measurements in `performance-batch-9.md`.

## The problem the design answers

Today a save with a chunked root writes a *new generation*: every memory chunk,
every review chunk, then the root. At 6,080 words and 18,250 reviews that is
4.4 MB written to add one 200-byte review, and the peak is two generations at
once (~8.8 MB), so the browser's quota refuses the write and the answer is lost.
Incremental writing means a save writes the chunks its change touched and
nothing else.

## Storage layout

| Key | Content | Mutability |
| --- | --- | --- |
| `memory:v4:root` | `StorageV4` with `learning` shell and `progress` descriptor | rewritten on every commit (one key) |
| `memory:v4:root:tmp` | the exact root being swapped in | rewritten per commit, removed after |
| `memory:v4:c:<hash>` | `{"items":[…]}` — up to 100 memory entries or 100 reviews | **immutable**: written once, never edited |
| `memory:v4:progress:<gen>:m:<i>` / `:r:<i>` | the batch 7 generation chunks | immutable, legacy only |
| `memory:v4:lease:<save>` | `{writerId, at, keys:[…]}` — a save in progress and the chunks it wrote | rewritten per save, TTL 60 s |
| `memory:v4:lease:snap:<id>` | `{snapshot:true, at, takenAt, keys:[…]}` — a recovery snapshot | written once per snapshot |

A chunk is addressed by the FNV-1a 64-bit digest of its own items, base36, so
identical content always has the same key and a key is never rewritten. The
digest is computed from per-record digests kept in a `WeakMap`, so serialising a
chunk costs its own bytes and a record that did not change is never serialised
twice.

## How the root names chunks

`progress` gains a second shape. `version: 1` is what batch 7 wrote and stays
readable; `version: 2` is what this batch writes:

```jsonc
{ "version": 2, "id": "<gen>",
  "memory":  { "keys": ["memory:v4:c:<hash>", …], "hashes": ["<hash>", …], "count": 6080 },
  "reviews": { "keys": [ … ], "hashes": [ … ], "count": 18250 } }
```

`keys[i]` is the exact chunk key for records `[i·100, i·100+100)`, `hashes[i]`
is that chunk's digest, and `count` is the total record count the hydration
verifier already checks. Keys are explicit, not derived from a prefix, because a
chunk from an older save is reused under its old key; a prefix cannot express
"these 244 chunks, of which 2 are new".

## Which chunks a save writes

1. Split `Object.entries(state.memory)` and `state.reviews` into 100-record
   chunks — the same boundaries as batch 7, so a legacy chunk maps to the same
   index.
2. Digest each chunk. If it equals the digest the live descriptor already
   records for that index, its key is reused and nothing is written.
3. Otherwise, if that digest's key already exists among the live descriptor's
   keys (a record reverted, a review that duplicates an earlier chunk), it is
   reused and nothing is written.
4. Otherwise the chunk is written to `memory:v4:c:<hash>`. That is the whole
   dirty set: one memory chunk and, once per 100 reviews, one review chunk.

The root payload is the descriptor (~10 KB at full curriculum) plus the
learning shell, so a save writes that twice (temp, then swap) and the dirty
chunks once.

## What a reader sees during a swap

Nothing changes about the swap. The root is written to the temp key, the base
token is re-checked under `navigator.locks`, the root key is written, the temp
is removed. A reader either sees the old root (old keys, all still present) or
the new root (new keys, written before the swap). Chunk keys are never deleted
before the swap, so no reader can ever see a root that names a missing chunk.
The recovery snapshot pins keys, not generations: its lease lists the `keys` of
the root it captured, and both the trim and the save-time collection skip any
key a snapshot lease lists.

## Collection, leases and the crash window

After a commit, and in `trimStaleProgress`, a chunk key is collectable when it
is absent from the live root's key lists, absent from every snapshot lease's
`keys`, and absent from every save lease younger than `PROGRESS_LEASE_TTL_MS`.
A tab that dies mid-chunk leaves its lease to expire; its chunks are then
garbage that no root names, which is exactly what a trim should collect.
Cleanup never fails a save: deleting a chunk a committed root names is data
loss, so if a deletion throws it is left for the next trim.

## Migration of an existing install

At boot, before hydration leaves `loadLearningSnapshot`, a root whose
`progress.version` is 1 (or a monolith that grows past the limit on its first
save) is migrated once:

1. `takeRecoverySnapshot` stores the whole current root and a lease that pins
   every chunk key it names, and hydrates it as proof;
2. each legacy chunk is read and compared with the chunk the hydrated state
   would write: equal chunks adopt their legacy key unchanged, so a migration
   writes no chunk data and doubles nothing; changed chunks (possible only when
   the in-memory state was edited before the first save) are written to their
   content key;
3. the v2 root is swapped in under the same token, lease and temp discipline as
   any save, and verified by hydrating the swapped root and comparing counts
   and the full memory/review sets;
4. only then are the legacy keys the new root does not name collected. A
   failure at any step leaves the v1 root live and the tab continues on it.

## What is preserved

Writer token and compare-and-swap (`canCommit`, unchanged), the root lease,
lease expiry for dead writers, `navigator.locks` around the swap, temp-then-swap
ordering, the recovery snapshot and its pinning, cross-tab trim, the monotone
revision sequence, and the stored record shapes (`items` arrays, `Memory` and
`ReviewEvent` objects unchanged). The root's own `version` stays 1; only the
descriptor under `progress` gains a version.

## What happens at the wall

A chunk write that fails raises through the existing `StorageStepError`, the
save returns `ok: false` with `stage: 'write-memory-chunk' | 'write-review-chunk'
| 'swap-root'` and `quotaExceeded`, the committed root is untouched, the chunks
this save wrote are collected where nothing references them, the store keeps the
in-memory answer and shows its existing quiet notice. There is no fallback to a
different storage engine: a full localStorage area is reported, not routed
around.
