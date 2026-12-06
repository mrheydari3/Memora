# Storage integrity validation

Status: **validated on Chromium web**, with the limitations listed at the end.
This document records the storage contract and the regression evidence on the
final `repair/v4-audit` tree; it is not a claim that localStorage is
transactional.

## Source of truth

| Concern | Module |
| --- | --- |
| v3 → v4 migration and corrupt/unsupported detection | `services/storage/appMigration.ts`, `services/storage/migrate.ts` |
| root serialization, chunking, quota handling | `services/storage/persistence.ts` |
| backup export and restore | `services/storage/backup.ts` |
| settings serialization | `store/useSettingsStore.ts`, `services/storage/serialQueue.ts` |
| legacy adapter | `data/repository.ts`, `data/storageKeys.ts` |

The live root is `memory:v4:root`. Card bodies stay at `memory:cards:all`; a
large learning root moves its memory and reviews into generation-scoped
`memory:v4:progress:<generation>:m|r:<n>` chunks, referenced by the root. A
migration backup is written before the root and is read back before the root is
trusted.

## Invariants verified

1. A missing root means fresh install; a corrupt root is preserved and shown as
   an error, never treated as fresh or overwritten by v3 data.
2. A newer or unsupported root version is refused and preserved.
3. A failed migration attempt can be retried; a successful attempt is cached.
4. Every backup round-trip carries learning preferences, memory records, review
   and practice history, lessons, bookmarks, mistakes, active session, study
   logs, settings, migration metadata and legacy data needed for rollback.
5. Restore validates the payload, keeps a recovery copy of the previous root,
   and restores field for field.
6. Writes are serialized; a stale tab is rejected by a monotonic revision and
   adopts the newer root instead of overwriting it.
7. A quota failure reports the real cause and leaves the previous root intact.
   Cleanup removes only orphaned progress generations and stale temp values
   first; pruning the v3 backup is explicit and reported.
8. An incomplete chunk generation fails hydration; it never silently restores a
   partial history.
9. A normal answer save is durable before the caller yields. Settings writes
   serialize and continue after one failed write.

## Register resolution

| Bug | Final status | Commit | Evidence |
| --- | --- | --- | --- |
| BUG-04 failed migration promise prevents retry | FIXED | `ae39452` | `appMigration.test.ts`: fail once, retry into a usable root |
| BUG-05 concurrent settings updates overwrite | FIXED | `8c614c0` | `serialQueue.test.ts`: second write starts after the first settles; a failure does not block the next |
| BUG-06 backup excludes v4 progress | FIXED | `a729b4f` | `backup.test.ts`: complete v4 round-trip, chunk hydration, v3 import, recovery copy |
| BUG-18 immediate reload interrupts persistence | FIXED | `89c7ff5` | `persistence.test.ts`: synchronous answer save and chunked durable save |
| BUG-19 quota recovery removes migration backups | FIXED | `89c7ff5` | `persistence.test.ts`: explicit trim order, backup retained unless reported |
| BUG-27 invalid settings JSON silently defaults | FIXED | `8c614c0` | `settingsValue.test.ts`: corrupt JSON preserved and reported, not replaced |
| BUG-28 corrupt/newer root triggers unsafe migration | FIXED | `1f47562` | `migrate.test.ts`: corrupt and version-5 roots preserved, migration refuses them |
| BUG-29 concurrent tabs overwrite progress | FIXED | `89c7ff5` | `persistence.test.ts`: stale revision rejected; storage event adopts newer root |

Supporting suites: `migrate.test.ts` (14 cases including the 6,080-card size),
`persistence.test.ts` (13 cases), `backup.test.ts` (4), `appMigration.test.ts`
(2), `serialQueue.test.ts` (2), `settingsValue.test.ts`.

## Phase Ten gate

`npm test` on the clean install: **374 core + 3 service-worker = 377 pass, 0
fail**. The storage suites above are part of the 374. `tests/e2e/flows.spec.ts`
also drives a quota failure through the real session UI and confirms the session
stays usable and the quiet notice is visible.

## Limits

- localStorage is synchronous and origin-scoped, not transactional. The code
  prevents the known interleavings with serialization and revisions; it cannot
  make a multi-key write atomic if the browser kills the page between keys.
- iOS/Safari storage eviction can remove the root after a long absence. The JSON
  backup/export is the owner-controlled recovery path; no cloud copy exists.
- Quota recovery may prune the v3 backup, and says so. Rollback is then no
  longer available.
- The chunk limit and full-size install are tested in Node with a storage double
  and in Chromium; no physical iOS device was run.
- The 8 npm advisories reported by `npm audit` are dependency maintenance risk,
  not a storage-path result. See [regression-report.md](regression-report.md).
