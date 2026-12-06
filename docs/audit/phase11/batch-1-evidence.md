# Batch 1 — storage concurrency fixes, evidence

**Branch:** `repair/v4-production-hardening`, from `72dd7d2`. **Commit:** `837f1bb`.

## What changed

| File | Change |
| --- | --- |
| `services/storage/writer.ts` | Per-page writer id, `setWriterIdForTests`, `RESTORE_WRITER_ID`. |
| `services/storage/persistence.ts` | `RootToken`, `rootToken`, `sameToken`, `canCommit` (the invariant), swap-time re-check, root + generation leases, recovery re-validated after both prunes, Web Lock around the swap. |
| `services/storage/migrate.ts` | `writerId?: string` on the root. Key names and user data unchanged. |
| `services/storage/merge.ts` | Conflict merge: memory by last review, collections by id, lessons, newByDay, study log. |
| `services/storage/learning.ts` | Snapshots carry the token; save passes it through. |
| `store/useLearningStore.ts` | Saves carry the token; conflict re-reads, merges, retries 3×, then a quiet banner. |
| `services/storage/backup.ts` | Export flushes, verifies the token after hydration, retries; restore drains the queue and stamps a restore writer id. |

## The invariant

A root is `{ revision, writerId }`. Only the committing writer advances `revision`
and sets `writerId`. A save commits only when the stored token is the one its snapshot was
built on, or a later revision from the same writer (its own queue), or — for legacy callers
— an exactly equal bare revision. Anything else is a foreign commit. It is checked twice:
once when the payload is prepared, and again inside the swap, after the temp write.

## Abandoned writer

A chunked save writes a lease (`memory:v4:lease:<generation>`) before its first chunk and a
swap writes `memory:v4:lease:root`; both are removed when the swap finishes. A trim deletes
a generation only when the root does not reference it **and** no lease is live, and it
deletes `root:tmp` only when no lease is live at all. A tab closed mid-write stops
refreshing its lease; after `PROGRESS_LEASE_TTL_MS` (60 s) that generation becomes
collectable. That cannot lose committed data: a root points at a generation only after its
swap, so an uncommitted generation is by definition not readable.

## Tests

Ten in `services/storage/concurrency.test.ts` and `services/storage/backup-consistency.test.ts`,
all passing:

- `D-1.1` recovery after quota / commit during the prune / two writers computing the same next revision
- `D-1.9` save expecting revision 12 against a root at 3
- `D-1.2` foreign trim over a live generation / foreign trim over a live swap (`root:tmp`)
- `D-1.3` restore versus an in-flight save / foreign commit inside the swap window
- `D-1.4` export during a foreign save
- the swap runs inside `memora-v4-root`

Two assertions in the Batch 0 files changed and the reason is recorded rather than hidden:
`D-1.2`'s `removed > 0` precondition became "nothing live was deleted" (a correct trim now
removes nothing there), and `D-1.4`'s fixed revision 4 became "revision 4 or 5, each with its
own matching counts" because a retried export returns a complete newer snapshot. Both still
fail against the pre-fix source.

## Gates on `837f1bb`

| Gate | Result |
| --- | --- |
| `npx tsc --noEmit` | 0 |
| `npm test` | 384 pass, 0 fail, plus 3 worker tests |
| `npm run test:surfaces` | 11/11 |
| `npm run test:fixtures` | 13/13 |
| `npm run check:design` | clean, 62 files |
| `npm run test:e2e` | 121/121 |
| `npm run test:boot` | 18/18 |
| `npm run build:web` | exit 0, SW `8252e39c4a78`, 15 precached paths |

## Still open in storage

`D-1.5` (rollback copy never read) and `D-2.4` (goal gates nothing) are untouched, waiting on
Hadi. `D-1.6` (restore leaves the old chunk generation), `D-1.7` (settings lost updates),
`D-1.8` (no backoff after failure), `D-1.10` (temp left after a failed sync swap) and
`D-1.11` (restore compensating write can throw) are unchanged and still code-confirmed only.

One residual limitation is documented in the code: without `navigator.locks` the gap between
the swap-time check and the root write is one `await`, so a foreign write landing inside that
single window is still uncatchable by any revision scheme — storage offers no compare-and-swap.
