# Release readiness

Decision: **merged and deployed**. `repair/v4-audit` was merged into `main` as
`d8ec884` on 2026-12-06, pushed, built by Vercel and checked on the public
origin. This document records the audit evidence, what was executed after it,
and what is still not proven.

Risk statement: **The web app is verified on Chromium, smokes on Firefox and
WebKit, and passed an eight-point check on the live origin, but a real
iPhone/Safari standalone-PWA install and a real screen-reader pass remain
unverified. iOS launch, install and offline behaviour is still carried by
inference from WebKit, not by a device run.**

## What happened after this record was first written

- **Merge.** `git merge --no-ff repair/v4-audit` into `main` at `bed4670`
  produced **`d8ec884`** (audit head `443e903`). One conflict, in `README.md`
  only: `main` had rewritten that file while the branch retargeted its
  `docs/final-report.md` links to `docs/audit/final-report.md`. Resolved by
  keeping the rewrite and applying the branch's path and count corrections; no
  other hunk was touched.
- **Gates on the merged tree, from a clean `npm ci`.** `tsc` 0 errors; unit
  **377/377**; surfaces **11/11**; fixtures **13/13**; design clean
  (**62 files**); e2e **121/121**; boot **18/18**; export 90 files /
  15,800 KiB; deploy bundle 35 files / 5,304 KiB. Firefox 157 and WebKit 27.2
  each pass the 11-test navigation/statistics smoke (**22/22**).
- **Deploy.** The push triggered production deployment
  `dpl_8bquR5aFQsYZLgocjjmfY96pPEeD` on project `memora` (team
  `whosthehadi-3484`), built from `d8ec884` with the project's own `npm ci` and
  `npm run build:web`, reaching `READY` / `PROMOTED` in 62.8 s and aliased to
  <https://memora-hazel-nine.vercel.app>.
- **Live smoke on the deployed origin: 8/8.** Home rendered the five-tab shell
  with the 6,080-word course; a lesson opened; a session started and an answer
  graded; a 4-word review ran to Results; Statistics rendered the v4 ledger (32
  scheduled reviews from the review log); Settings loaded; a cold
  `/word/en-a1-0001` in a fresh context rendered the `hi` / `سلام` card; the
  service worker registered and owned its caches. No console errors, no failed
  requests. Every route and deep link returned the SPA document, and
  `/assets/not-real.js` returned a real 404.
- **Two later commits, also live.** `3913333` replaced the tab icon-font glyphs
  with drawn SVG line icons (`components/TabIcon.tsx`, 24-unit grid, stroke
  1.75, `currentColor`); `65d2934` narrowed the phone dock to a 28px inset with
  a 340px ceiling (334px at 390, 264px at 320, height unchanged at 70). Each
  passed the full gate and deployed:
  `dpl_7fVz8f1M5aVSL5DNPuFuqCLgRtRD` and
  `dpl_EJ5Mdi38YiBuooPQKWVjvkRtLTAL`, both `READY` / `PROMOTED` from `main`.

## What is proven

- Clean install from the committed lockfile: `npm ci` exit 0, 643 packages.
- `tsc` 0 errors; `npm test` 377/377; surfaces 11/11; fixtures 13/13; design
  clean (62 files); e2e 121/121; boot and production flow 18/18.
- A separate production-flow spec drives the exported build through fresh
  install, lesson, mid-session reload, review, Results, Statistics, Settings,
  cold deep link, offline reload and the honest offline 503.
- Firefox 157 and WebKit 27.2 each pass an 11-test navigation/statistics smoke
  against the export (22/22 total).
- The public origin serves this build and passed the eight live checks above.
- Storage, migration, backup/restore, quota, concurrent tabs, FSRS, statistics,
  TTS and service-worker lifecycles have named regression tests; the 36-bug
  register is 34 fixed, 1 intentional, 1 not reproducible, 0 conditional-open.
- One JS entry, no server, no account, no secret, no new dependency.

## What is not proven

- **Real iPhone / iPad Safari and standalone PWA.** WebKit is the desktop build;
  it does not exercise the iOS install flow, notch/home-indicator safe areas,
  Safari storage eviction, iOS speech voices or background suspension. A LAN dev
  server was made available for that check and has not been reported back.
- **A real screen reader.** Axe, accessible names, focus and keyboard are
  automated evidence; VoiceOver/TalkBack/NVDA were not driven.
- **A throttled or unstable network.** Offline is a real browser network cut, not
  a slow 3G profile or a flaky physical connection.
- **Native Android/iOS packaging.** Out of scope for this web/PWA release.

## Merge and deploy, as performed

```bash
git fetch origin
git switch main && git pull --ff-only   # bed4670
git merge --no-ff repair/v4-audit       # d8ec884
npm ci && npx tsc --noEmit && npm test
npm run test:surfaces && npm run test:fixtures && npm run check:design
npm run test:e2e && npm run build:web && npm run test:boot
npm run deploy:prepare
git push origin main
```

Vercel builds `main` on push with the project's own settings (`npm ci`,
`npm run build:web`, output `dist`), so no manual upload step was used. Nothing
was tagged: this record is a deploy of `main`, not a versioned release.

Full evidence: [final-report.md](final-report.md),
[regression-report.md](regression-report.md),
[performance-report.md](performance-report.md),
[bug-register.md](bug-register.md).

## Rollback

Hosting rollback restores the previous static deployment and does not touch a
visitor's local data. Do not pair a hosting rollback with a storage rollback
unless the previous build cannot read `memory:v4:root`: the migration is
backup-first, and a root written by 4.0 is intentionally not merged back into
v3. See [../storage-v4-migration.md](../storage-v4-migration.md).

## Open limitations to hand to the owner

- A real iPhone/Safari check (install, launch, session reload, offline reload,
  Persian voice availability, safe areas).
- A screen-reader pass if accessibility sign-off is required.
- A throttled-network pass if performance on slow mobile data is a release
  criterion.
- The 8 npm advisories (transitive Expo/tooling; critical `cross-spawn` is
  Windows tooling, high `ws` is the dev server). Schedule a dependency update;
  do not force an Expo 52 downgrade on this branch.
