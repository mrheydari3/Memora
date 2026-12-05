# Release gate

These items block public release, not development. Everything else in this
document is evidence that has been run, not a to-do list.

**Status: not cleared for public release.** Two blockers remain.

## Blocking 1 — Android device migration proof

**Outstanding.** The migration is proven on the Expo web build and in Node
fixtures. This host has `adb`, but **no connected Android device and no AVD**
(`adb devices` empty, `emulator -list-avds` empty). Installed iOS runtimes have
**no booted simulator**. None of that proves an Android AsyncStorage write inside
the ~6 MB database / ~2 MB per-entry limits.

What has been proven:

- `services/storage/migrate.test.ts` — **13/13**, including a 6,080-card fixture
  at 100 cards per chunk, backup verification, rollback and failure paths.
- The recorded web migration: 5 decks / 6,080 cards → **61 chunks**, **4.9 KB
  root**, one introduced word and one review row with its original due date.

What a device run must prove:

1. Install the previous v3 build and open it. Study at least three cards and let
   one lapse. Note deck count, card count, review count and current streak.
2. Install the 4.0 build over it with the **same application id**; do not clear
   app data.
3. Open Home once and wait for the learning root to load.
4. Confirm the same decks/cards, due count, streak and review history, and check
   Statistics and Profile counts.
5. Inspect storage (`adb shell run-as <app-id> cat databases/RKStorage` or the
   developer data screen):
   - `memory:v4:root` exists with `"version":4`;
   - `memory:v4:backup:v3` exists;
   - the 100-card backup chunks are present (61 for 6,080 cards);
   - no write reports “database or disk is full”.
6. Kill and reopen. The app must read the root, **not migrate again**, and keep
   the same counts.
7. In a scratch install, run rollback: restore the backup, remove the root,
   reopen, and confirm the v3 counts return.

Record device model, Android version, before/after counts, root size, chunk
count and rollback result in this file. If any write fails, stop: the root must
not become the source of truth until the storage budget is solved.

## Blocking 2 — Persian gloss licensing

**Outstanding.** The bundled b-amooz Persian glosses and examples have
unverified redistribution rights. Public release and store submission are
blocked until **written permission** covers redistribution of the glosses and
example sentences, or a replacement source is shipped.

Development and internal builds are not blocked. Do not alter `LICENSE` or the
data to work around this; resolve the permission or replace the source. See
[storage-v4-migration.md](storage-v4-migration.md).

## Cleared web evidence (2026-12-05)

| Gate | Result |
| --- | --- |
| `npx tsc --noEmit` | 0 errors |
| `npm test -- --run` | 316/316 |
| `npm run test:surfaces` | 54 surfaces / 22 routes |
| `npm run test:e2e` | 65/65 in 1.0 min |
| axe | 0 violations across 18 routes |
| Targets | every measured control ≥ 44×44 CSS px |
| Keyboard | Home → review → Results → Home, visible 2px `rgb(124, 187, 255)` ring on every stop |
| 200% text | six surfaces, no clipping/overflow/overlap |
| Responsive | 320 / 390 / 768 / 1024 / 1440 clean |
| `npm run build:web` | exit 0 |

The 23 controls renamed in the accessibility pass, the Dictionary/Profile target
fixes and the 200% defects are recorded in [final-report.md](final-report.md).

## Known limitations, not release gates

- **Chromium only.** Firefox and WebKit are not in the Playwright projects.
- **No native package.** The configured Expo platform is web; store packaging is
  a separate step.
- **No real screen reader run.** Axe, accessible names and keyboard are the
  automated evidence; VoiceOver/TalkBack/NVDA were not driven.
- **Browser pinch zoom** is not simulated; 200% is CSS text scaling.
- **Session writes are asynchronous.** A reload in the same instant as the last
  rating can beat the storage write; the suite waits for the commit before
  reload. This was not observed to lose a normal answer on web, but it has not
  been stress-tested on a slow device.
- **Quota recovery can prune the v3 backup.** If a save has to free space, the
  backup and its chunks are removed, `backupPrunedAt` is recorded, and rollback
  is no longer available. The current root and card key are never pruned.
- **Optional offline/install** is implemented but not part of the 65-test suite.
  The release makes no verified offline-install claim.
- **Settings persistence is split.** Toggles still write `memory:settings` while
  learning state writes the v4 root. Migration/export preserves both.

## Next action

Clear Blocking 1 on a real Android device, then obtain written b-amooz
permission (or replace the gloss source). Only then publish.
