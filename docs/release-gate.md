# Release gate

Items here block release, not development. Keep this list current; a phase is
not release-ready until every blocking item is checked with evidence.

## Blocking: device-level v3 → v4 migration proof

**Status: outstanding.** This environment has `adb`, but no connected Android
device and no AVD (`adb devices` empty, `emulator -list-avds` empty). iOS
runtimes are installed with no booted simulator. The migration is proven on the
Expo web build and in Node fixtures; that does **not** prove an Android
AsyncStorage write inside the 6 MB database / ~2 MB entry limits.

Run this on a real Android device or emulator with a v3 library (reviews,
learning cards, at least one partially filled deck):

1. Install the previous v3 build and open it. Study at least three cards and
   let one lapse. Note: deck count, card count, review count, current streak.
2. Install the Stage Two build over it (same application id, do not clear data).
3. Open Home once and wait for the library to load.
4. Confirm in the app: the same decks/cards, the same due count, streak and
   review history. Open Statistics and Profile to check counts.
5. Inspect storage (`adb shell run-as <app-id> cat databases/RKStorage` or the
   developer data screen): `memory:v4:root` exists with `"version":4`,
   `memory:v4:backup:v3` exists, and the 100-card backup chunks are present.
6. Kill and reopen the app. It must read the root, not migrate again, and keep
   the same counts.
7. Roll back in a scratch install: restore the backup, remove the root, reopen,
   and confirm the v3 counts return.

Record device, Android version, before/after counts and the rollback result in
this file. If any write fails with "database or disk is full", stop: the root
must not replace v3 as the source of truth until the storage budget is solved.

## Blocking: Persian gloss licensing

The bundled b-amooz glosses and examples have unverified redistribution rights.
Public release and store submission are blocked until written permission or a
replacement source exists. Development and internal builds are not blocked.
See `docs/storage-v4-migration.md`.

## Required before release

- Full e2e parity run on the five-destination shell, including the session and
  results screens from Phase 4.
- Rollback exercised on a device, not only in unit tests.
- Accessibility (axe, focus order, 200% text) and responsive checks on the new
  Learn/Practice/Dictionary/word/lesson routes.
