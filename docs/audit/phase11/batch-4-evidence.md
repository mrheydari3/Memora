# Batch 4 evidence — D-1.5 backup recovery and D-2.4 advisory goal

Branch `repair/v4-production-hardening`. Both items were product decisions from Hadi; this batch
implements them. Nothing in the visual language, routes, dock or dependencies changed.

## D-1.5 — a restore now has a real way back

### The snapshot

`services/storage/recovery.ts` stores the pre-restore root under `memory:v4:snapshot:root` and pins
the chunk generation it points at with `memory:v4:lease:snap:<generation>`.

- One snapshot only. A successful restore replaces it and releases the older lease; a successful
  recovery removes the pointer and its lease because the live root now references those chunks.
- The lease is the Batch 1 generation lease with `snapshot: true`. No parallel mechanism:
  `trimStaleProgress` counts the pinned generation as live and never expires it, and
  `removeGeneration` refuses to collect a pinned generation.
- This is why the snapshot is exact and cheap: it is the root the restore replaces, not a second copy
  of a multi-megabyte learning state.
- `session` and `lastResult` are stripped when the snapshot is taken, so recovery can never resurrect
  a session that ran after the restore.

### Restore order

1. Validate the file (`resolveBackup`), refuse anything unsupported or unusable.
2. Snapshot the current root and hydrate it to prove it works. If the write or the hydration fails,
   **the restore is refused** and nothing is replaced.
3. Replace the root in one atomic swap through `replaceRootAtomically` (the existing
   `writeRootAtomically` discipline: temp key, lease, token re-check at swap time, writer id
   `writer:restore`).

`V4_RESTORE_BACKUP_KEY` is no longer written; the old copy was never readable.

### Failure paths

| Situation | Result | Data |
| --- | --- | --- |
| Snapshot write fails (quota) | restore refused, reason shown | current root untouched |
| Snapshot cannot hydrate | restore refused, broken pointer removed | current root untouched |
| Snapshot unreadable JSON | recovery refused, reason shown | snapshot left in place |
| Snapshot missing a chunk | recovery refused, reason shown | snapshot left in place |
| Root write fails during recovery | recovery refused | current root byte-identical, snapshot kept |
| Foreign save lands mid-recovery | conflict reported | foreign commit wins, snapshot kept |
| Recovery succeeds | root swapped, reload/rehydrate | snapshot consumed |

### Settings

The Data chapter reuses `Chapter`, `SettingsLine`, `AppText` and the existing tokens. Changes:

- "Restore backup" now only picks and validates the file. It never applies anything.
- An inline confirmation chapter names the file's word and review counts, says the current progress
  is saved as a recovery snapshot first, and names the snapshot being replaced with its timestamp.
- "Recover previous progress" appears only while a snapshot exists, with its timestamp and word
  count. Its confirmation names the snapshot time and what is replaced.
- The old `window.confirm` (web-only, no snapshot date) is gone; the same confirmation works on native.
- Native has no reload, so the store is rehydrated after a successful apply instead of keeping the
  pre-restore state.

## D-2.4 — the daily new-word goal is advisory

No new cap was added. Four statements are now true, documented as intentional in
`docs/learning-engine.md` section 2 and `docs/phase4-screen-specs.md` section 1:

1. Learning continues after the goal: `recommend()` always offers the next lesson when one exists,
   with "Keep learning" and "Goal met · N new words today" once the target is reached.
2. The display is accurate: Home reads "25 new words today · goal met" rather than "25 of 20", and
   adds "The goal is a target, not a limit".
3. An active lesson is never interrupted: nothing in the session build or answer path reads the goal.
4. The review limit is independent: `reviewPlan` returns the same limit, size and allowance at goal 1
   and goal 200.

"Done for today" now requires that the course has no next lesson, instead of the goal being met.

## Red then green

| Defect | Red evidence | Green |
| --- | --- | --- |
| D-1.5 pinning | With `isSnapshotPinned` and the trim `snapshot` branch disabled, "a chunked snapshot is pinned through saves, a trim and a reload" fails (10 pass, 1 fail) | 11/11 in `recovery.test.ts` |
| D-1.5 recovery paths | New suite initially failed 3 assertions while the tests themselves were wrong (backup direction, chunked hydrate, race injected too early); corrected tests then passed | 11/11 |
| D-2.4 advisory goal | With the old `!view.goalComplete &&` gate restored, 2 of 5 cases fail ("keeps offering the next lesson", "reaching the goal does not end the day") | 5/5 in `goal.test.ts` |

The e2e case "a completed day says so instead of inventing more work" asserted the old behaviour and
was rewritten to the decided behaviour ("a met goal stays honest and still offers more learning").

## Gates

| Gate | Result |
| --- | --- |
| `npx tsc --noEmit` | 0 |
| `npm test` | 418 domain + 3 service-worker, fail 0 |
| `npm run test:surfaces` | 11 |
| `npm run test:fixtures` | 13 |
| `npm run check:design` | clean, 62 files |
| `npm run test:e2e` | 121 passed, 0 failed (rerun alone) |
| `npm run test:boot` | 21 passed |
| `npm run build:web` | exported, worker `memora-v4-shell-1cd1b4a2d71c`, 17 precached |

First e2e attempt ran while `test:boot` and `build:web` were executing in the same checkout; three
failures were `browserContext.close: ENOENT` trace-artifact errors and the fourth was the rewritten
Home case. The suite was rerun alone, which is the result recorded above.

## Still open

- Real iPhone/Safari/PWA validation (`G-2`): unavailable on this host.
- No UI automation clicks the inline confirmations; they are covered by unit tests at the storage
  layer and by the e2e Settings render check, not by a click-through.
