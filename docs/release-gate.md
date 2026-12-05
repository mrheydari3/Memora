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

## Phase 4 e2e on web

The four legacy specs now test the shipping v4 screens. On 2026-12-05, against
`npm run web -- --port 8082`:

| Spec | Result |
| --- | --- |
| `flows.spec.ts` | 5/5 — review resume → Results, lesson 1 of 12, tabs/deep links, practice start/resume, dictionary bookmark |
| `home-experience.spec.ts` | 10/10 — overdue, singular, resume, offline, returning, next lesson, complete, 320/1280 |
| `quiz-result.spec.ts` | 3/3 — direct Results, completion, empty state |
| `statistics.spec.ts` | 4/4 — totals/activity/forecast, post-session update, empty, responsive |

The shared `tests/e2e/v4.ts` seed uses bundled curriculum ids only. The old
deck/folder/quiz assertions were removed because those flows no longer ship
from Home or Review.

## Required before release

- Rollback exercised on a device, not only in unit tests.
- Accessibility (axe, focus order, 200% text) checks on the new
  Learn/Practice/Dictionary/word/lesson routes; responsive behaviour has been
  reviewed visually at 390/768/1440 but not audited with axe.
- A session write is asynchronous. A reload in the first moment after a rating
  can beat the storage write; the web flow uses a short settle before reload.
  Confirm the write window on a slow device and tighten it if resume ever loses
  the last answer in normal use.
