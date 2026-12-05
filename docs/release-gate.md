# Release gate

**Status: no unresolved blockers.** Memora 4.0 ships as a web/PWA app; native
Android/iOS packaging is out of scope, not deferred. Nothing in this file blocks
public release.

The gate is the measured Chromium-web evidence below. Items that are merely
unverified are listed separately and are not conditions for publishing.

## Verified web evidence (2026-12-05)

| Gate | Result |
| --- | --- |
| `npx tsc --noEmit` | 0 errors |
| `npm test -- --run` | 319/319 |
| `npm run test:surfaces` | 54 surfaces / 22 routes |
| `npm run test:e2e` | 85/85 |
| axe | 0 violations across 18 routes |
| Targets | every measured control ≥ 44×44 CSS px |
| Keyboard | Home → review → Results → Home, visible 2px `rgb(124, 187, 255)` ring on every stop |
| 200% text | six surfaces, no clipping/overflow/overlap |
| Responsive | 320 / 390 / 768 / 1024 / 1440 clean |
| Storage | quota failure, chunked full-size write, prune-and-retry and in-memory completion covered |
| Practice | nine modes complete with score, failure, persistence and axe checks |
| `npm run build:web` | exit 0 |

The 23 controls renamed in the accessibility pass, the Dictionary/Profile target
fixes and the 200% defects are recorded in [final-report.md](final-report.md).

## Platform

- Verified target: **Chromium web / installable PWA**.
- No Android device, emulator, native package or store submission is required for
  4.0. The configured Expo platform is web.
- The web build is served as a static export; there is no application server.

## Unverified, not release gates

- **Firefox and WebKit** are not in the Playwright projects.
- **No real screen reader run.** Axe, accessible names and keyboard are the
  automated evidence; VoiceOver/TalkBack/NVDA were not driven.
- **Browser pinch zoom** is not simulated; 200% is CSS text scaling.
- **Session writes are asynchronous.** A reload in the same instant as the last
  rating can beat the storage write; the suite waits for the commit before
  reload. This was not observed to lose a normal answer on Chromium.
- **Quota recovery can prune the v3 backup.** If a save has to free space, the
  backup and its chunks are removed, `backupPrunedAt` is recorded, and rollback
  is no longer available. The current root and card key are never pruned.
- **Practice audio output** is not acoustically verified; Listening controls,
  scoring and persistence are covered.
- **Speed Challenge** is a six-question fluency drill; its copy makes no clock
  claim. Time pressure is not implemented and is not claimed.
- **Optional offline/install** is implemented but not part of the 85-test suite.
  The release makes no verified offline-install claim.
- **Settings persistence is split.** Toggles still write `memory:settings` while
  learning state writes the v4 root. Migration/export preserves both.

## Content status

The current glosses and example sentences come from the bundled b-amooz pack.
The curriculum content is provisional and will be rewritten and edited; that is
a content task, not a release condition.
