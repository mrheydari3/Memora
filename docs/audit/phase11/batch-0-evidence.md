# Batch 0 — harness and reproduction evidence

**Branch:** `repair/v4-production-hardening`, from `a5c1475` (register) on baseline `e71ae3b`.
**Scope of this batch:** test-only. No production file changed, so every failure below is the current
behaviour of the shipping source.

## What was added

| File | Purpose |
| --- | --- |
| `services/storage/testSupport/interleaving.ts` | Deterministic storage double: intercepts get/set/remove, runs a callback before an operation, throws a chosen error, and pauses an operation on a gate the test releases. No timers. |
| `services/storage/testSupport/fixtures.ts` | Monolithic and chunked root builders, a seed helper, and "foreign tab" writers that reproduce the on-disk shape a second context produces. |
| `services/storage/concurrency.test.ts` | `D-1.1`, `D-1.9`, `D-1.2`, `D-1.3`. |
| `services/storage/backup-consistency.test.ts` | `D-1.4`. |

Both `testSupport` files are imported only by tests. The export was rebuilt and contains neither:
`grep -rl "createInterleavingStorage\|testSupport/interleaving" dist/` returns nothing, and the service
worker build id is `9ff4f9ecebc0` with 15 precached paths — identical to the deployed build.

## Current output (all five fail)

`node --import ./scripts/ts-resolve.mjs --test services/storage/concurrency.test.ts services/storage/backup-consistency.test.ts`

```
✖ D-1.4 an export taken while another tab saves must not be torn
  Error: Saved memory chunk memory:v4:progress:g1:m:1 is missing.
      at readChunk (services/storage/persistence.ts:860:19)
      at async hydrateLearningState (services/storage/persistence.ts:895:19)
      at async createV4Backup (services/storage/backup.ts:97:7)

✖ D-1.1 a save that recovers from quota does not overwrite a newer tab
  AssertionError: the newer tab must survive the stale recovery save
  + actual   [ 'tab-a-stale' ]
  - expected [ 'tab-b' ]

✖ D-1.9 a save expecting a later revision must not write over a reset root
  AssertionError: a root at revision 3 is not the root this save was based on
  + actual   [ 'stale' ]
  - expected [ 'restored' ]

✖ D-1.2 a trim from another tab must not delete chunks a save is still writing
  Error: Saved memory chunk memory:v4:progress:mxbomisf-fnw9zeq:m:0 is missing.
      at readChunk (services/storage/persistence.ts:860:19)
      at async hydrateLearningState (services/storage/persistence.ts:895:19)

✖ D-1.3 a restore must not be undone by a save that was already in flight
  AssertionError: the restore must survive the save that was queued before it
  + actual   [ 'in-flight' ]
  - expected [ 'restored' ]

ℹ tests 5 · pass 0 · fail 5
```

Each failure is the register's stated symptom: a stale save wins, a reset-root write wins, a restore is
undone, and two hydrations cannot read the generation their root points at.

## Gates on this commit

| Gate | Result |
| --- | --- |
| `npx tsc --noEmit` | exit 0, no diagnostics |
| `npm test` | **exit 1 by design**: 379 tests, **374 pass, 5 fail** — the five above, no existing test touched |
| `npm run check:design` | clean, 62 files |
| `npm run build:web` | exit 0, exported, SW `9ff4f9ecebc0`, 15 precached paths, harness absent from `dist/` |
| e2e | not run — see below |

`npm test` is red until Batch 1 fixes the defects. The worker test file is skipped by the `&&` in the
script when the first command fails, so the 3 worker tests are not in the 379.

e2e was not run: no file the app imports changed, and the rebuild produced the same service-worker id
and precache list as the build the 121-test suite last passed against, which means the client bundle is
unchanged. That is evidence the suite is unaffected, not evidence it passes today.

## What the harness revealed that the register did not state

1. **The stale window in D-1.1 is wider than "the retry".** The recovery branch re-reads the root once,
   then awaits `trimStaleProgress` (a full key scan and multi-remove), then writes with the object it
   read *before* the trim. A newer tab that commits during the trim is overwritten too, so the exposure
   spans the whole prune-and-retry, not just the instant of the quota error.
2. **Revision numbers collide, so equality alone will not fix D-1.9/D-1.3.** In the D-1.3 test both the
   restore and the in-flight save derive revision 8 from the same base of 7. An equality check would
   accept the stale write as current. The fix needs writer identity (a per-writer token or a monotonic
   counter seeded beyond every observed value), not just a stricter comparison.
3. **`trimStaleProgress` also deletes `memory:v4:root:tmp`, not only chunk generations.** During a
   paused swap that temp holds the only on-disk copy of the incoming root; a trim from another tab
   removes it. The in-memory payload still completes today, but the crash-recovery copy is gone in that
   window — an addition to D-1.2's blast radius.

## Harness limits, stated plainly

- One process, one thread. A "second tab" is a direct map write in the same process; it models the
  bytes another context would leave, not a second context's scheduling.
- Browser storage quirks (iOS eviction, private-mode zero quota) are not modelled — the double throws a
  quota-shaped error on request instead.
- The synchronous `localStorage` path is unreachable under Node (`window` is undefined), so every test
  here exercises the async path. In a browser an ordinary answer save takes the synchronous path and
  cannot interleave with a save in the same tab; these tests model cross-tab interference, which the
  synchronous path does not prevent.
- No wall-clock behaviour is tested: no debounce timers, no expiry.
