# Phase 9 — the storage ceiling, removed, and a library-wide switch to FSRS-7

Status: built on `feat/memory-engin-7`. Nothing merged, nothing deployed.

This page replaces the earlier, narrower Phase 9 (which was the mastery model, now
[phase-9.md](phase-9.md) and still in the tree). The decision this page records was
taken by the owner: fix the storage limitation properly, now, and never leave a
learner on a permanently half-switched library.

## The root cause, in one sentence

The 5 MiB localStorage ceiling is not about the library's *root* — it is about the
content-addressed **chunks** (7.4 MB for a 6,080-word store after switching to
FSRS-7, 33.9 MB at 100,000 words), and the whole store — root and chunks — shared
that one 5 MiB budget, so a full activation was refused on the web.

Two numbers make it concrete. F4 (his library) stores 4,576,598 B today and needs
2,869,587 B more to hold FSRS-7 state for all 6,080 words: a peak of 7,446,185 B.
Against a 5 MiB (5,242,880 B) origin limit that is impossible; against the
IndexedDB quota measured below (10 GB) it is comfortable.

## The design: split the store by the kind of key

One store cannot fix this without losing a guarantee. Two can:

| what | where | why |
| --- | --- | --- |
| the root (`memory:v4:root`), the snapshot, leases, small metadata | **localStorage** | its write *is* the commit. Phase 7 proved atomicity by a single root write guarded by a token, and `pagehide` flushing only works because that write is synchronous. |
| content-addressed chunks and generation chunks (`memory:v4:c:*`, `memory:v4:progress:*`) | **IndexedDB** | this is where the bytes are, and where the room is. |

This is [the "A" route from the earlier decision page](decision-storage-room-for-activation.md),
built as it was costed, with one improvement that costing did not assume: the root
did **not** move. Moving it was the tempting version, and it is the one that breaks
things — IndexedDB cannot be written synchronously, so a reload during a save would
lose the commit. Keeping the root local means the atomic save, the write token, the
in-progress lease, snapshot pinning and the cross-tab `storage` event all keep
working exactly as they did. Chunks are written *before* the root references them,
so an interrupted save leaves the previous root — and every chunk it names — intact.

Platform choice:

- **web**: the split store, when the browser offers IndexedDB; the whole store in
  localStorage if it refuses or the database will not open (the app still runs, at
  the old ceiling, and the reason is recorded in `learningBackend().reason`);
- **iOS/Android native builds**: AsyncStorage for everything, unchanged — there is
  no IndexedDB there, and the web build is the one with the ceiling.

## The move of an existing library

On the first load after this build, the app copies every chunk key into IndexedDB:

1. read the keys from the current store; only bulk keys are copied (root untouched);
2. write them in batches of 250 keys in one transaction each — chunk keys are
   content-addressed, so repeating a batch cannot duplicate anything;
3. **verify**: every key present, and a checksum over every copied key/value pair
   equal to the source's;
4. **hydrate through the split store** — the same read path the app will use — before
   the move counts as done;
5. write a marker into IndexedDB (`memory:v4:backend`) recording keys, bytes and the
   digest;
6. only then delete the local chunk copies, because a second live copy is exactly
   the ceiling the move exists to remove;
7. ask the browser for persistent storage (`navigator.storage.persist()`).

Failure at any step before (6) leaves the library readable where it was: the local
store was never written, and no marker exists, so the next start tries again. A
crash halfway is the same case — the batches are idempotent and the marker is
absent. Nothing is written to the old store at any point.

## The switch: every word, or none

`activateStoredEngineAllOrNothing` runs the batched activation with splitting
disabled: one batch, the whole library, capacity checked **before** any write. On a
store with no room it returns a refusal with the required and free bytes and writes
nothing — the old model keeps running. On success it re-reads the store and reports
the counts it found, so "all 6,080" is measured, not intended. A store whose marker
says FSRS-7 while words still lack FSRS-7 state is reported as **failed**, not as
active.

There is no surface that calls the partial path, so no learner can reach a split
store. Wiring a visible one-time switch is the remaining step (see *What is not
done*).

## Migration results — his library (F4, 6,080 words, 18,250 reviews)

| | before | after |
| --- | --- | --- |
| store bytes | 4,576,598 | 7,446,185 |
| words with FSRS-7 state | 0 | **6,080** |
| words without | 6,080 | **0** |
| due dates moved | — | **0** |
| review rows changed | — | **0** |
| activation time | — | 353 ms (Node, M3) |
| repeated run | — | `already-active`, 0 bytes written, store byte-identical |

The refusal path is measured too: at the 5 MiB budget the same store is refused
whole, with 4.33 MB required against ~0.64 MB free and the store byte-identical
afterwards.

## Storage benchmarks

### Our layout, real code (`scripts/bench-storage.ts`)

Node v26.7.0 · darwin 27.2.0 · arm64 · Apple M3 · 16 GB RAM. Save and hydrate go
through `saveLearningStateToStorage`/`hydrateLearningState`; "needs room" is the
planner's own refusal figure at a zero budget (nothing written).

| entries | store bytes | root bytes | chunk sets | save ms | hydrate ms | activation needs | plan ms |
| ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 10,000 | 5.50 MB | 0.02 MB | 100 memory / 8 sets | 83 | 16 | 4.12 MB | 330 |
| 50,000 | 17.13 MB | 0.03 MB | 500 memory / 8 sets | 267 | 45 | 18.24 MB | 712 |
| 100,000 | 31.66 MB | 0.06 MB | 1,000 memory / 8 sets | 516 | 75 | 35.88 MB | 1,298 |

Timings vary by a few per cent between runs; the bytes are deterministic.

Two things to read from it: the root stays tiny (60 KB at 100,000 words) — that is
why it can stay in localStorage — and the chunk bytes are what IndexedDB is for.

### The IndexedDB backend itself, in Chromium (`tests/e2e/phase9-scale.spec.ts`)

Real browser writes of 600-byte records in 500-key transactions, then a count.

| records | write | count | reported quota |
| ---: | ---: | ---: | ---: |
| 10,000 | 256 ms | 1 ms | 10.00 GB |
| 50,000 | 1,075 ms | 2 ms | 10.01 GB |
| 100,000 | 1,817 ms | 2 ms | 10.03 GB |

These two tables measure different things on purpose: the first is our layout's
cost, the second is the room and throughput the browser actually gives the backend.
Both were run at all three sizes; no extrapolation is used.

## Regression results

- e2e: **126 passed** (Chromium, `BASE_URL` on a dedicated dev server) — includes
  the new split-store tests and the existing 6,080-word flows, i.e. every completed
  Phase 0–8 behaviour that the suite covers.
- unit (`npm test`): 476 + 3 pass; engine: 158 pass; surfaces: 11; fixtures: 13;
  design tokens clean (62 files); `tsc` clean.
- new storage/activation suite (`tests/storage/phase9-storage.test.ts`): 7 pass —
  move verified and idempotent, failed verification marks nothing, refusal writes
  nothing, global activation 6,080/6,080 with 0 legacy after a re-read, second run
  idempotent.
- boot (`npm run test:boot`, fresh `expo export` + service-worker stamp): see the
  phase report line for the count.
- entry size: 3,000,985 → 3,011,807 B (**+10,822 B, +0.36%**).

## What is a risk, stated as a risk

1. **Eviction.** Chunks now live only in IndexedDB. The app asks for persistent
   storage, but a browser may refuse, and Safari clears origin storage after seven
   days of non-use in some configurations. The export path carries everything and
   restore puts it back; that is the durable backup. Mitigation not built: an
   automatic periodic export.
2. **No device test.** iOS PWA behaviour was not exercised on hardware or in Safari;
   "installed iOS PWA" persistence here means the web build's storage paths, not a
   tested installed session. Chromium is the only browser run.
3. **Quota estimate.** The budget is `navigator.storage.estimate()` (capped at
   512 MiB, floor 5 MiB). If a browser does not estimate, a conservative 64 MiB is
   assumed; that is a policy number, not a measurement.
4. **Deactivation is still a snapshot restore** taken before activation, and answers
   given after activation are not in it. Unchanged from Phase 5, and it is stated to
   the learner at the point of switching.
5. **Native builds keep the 5 MiB-shaped problem in principle** (AsyncStorage); they
   were not moved because IndexedDB does not exist there and a full native library is
   not at the ceiling in practice. Not measured on device.

## What is not done, and why

- **No visible switch.** *(Done after this page: see
  [phase-9-activation-ui.md](phase-9-activation-ui.md) — Settings → Memory engine,
  with the copy and the device test script.)* Activation was a verified storage
  operation with no screen.
  Adding a learner-facing one-time switch is a surface change (and a new user-visible
  decision) that this phase did not include; until it exists, his library stays on
  FSRS-6 and nothing is silently migrated.
- **No automatic activation at boot.** A silent model change is exactly what Phase 5
  forbade.
- **The optimizer** (plan §15) stays not built, for the reasons in
  [decision-local-optimizer.md](decision-local-optimizer.md).

## What changes in the plan

The storage decision page said "B now, A only if a real device fills". The owner
chose A now, and this page is its record: the split backend is built, the ceiling on
the web is the browser's quota rather than 5 MiB, and activation is all-or-nothing.
The next phase that needs a switch gets a UI row, not a storage change.
