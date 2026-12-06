# Release readiness

Decision: **GO for merge review**. The `repair/v4-audit` branch is ready to be
reviewed and merged into `main` on the evidence below.

Decision: **NO-GO for an immediate production deploy**. No merge, deploy or tag
was performed by this audit; those are the owner's decisions. One real iPhone /
Safari / standalone-PWA check is still missing, and the deploy has not been
authorized.

Risk statement: **The web app is verified on Chromium and smokes on Firefox and
WebKit, but a real iPhone/Safari/PWA deployment remains unverified, so a merge is
justified while a public deploy still carries device-specific launch, install and
offline risk.**

## What is proven

- Clean install from the committed lockfile: `npm ci` exit 0, 643 packages.
- `tsc` 0 errors; `npm test` 377/377; surfaces 11/11; fixtures 13/13; design
  clean (61 files); e2e 119/119; boot and production flow 18/18.
- A separate production-flow spec drives the exported build through fresh
  install, lesson, mid-session reload, review, Results, Statistics, Settings,
  cold deep link, offline reload and the honest offline 503.
- Firefox 157 and WebKit 27.2 each pass an 11-test navigation/statistics smoke
  against the export (22/22 total).
- Storage, migration, backup/restore, quota, concurrent tabs, FSRS, statistics,
  TTS and service-worker lifecycles have named regression tests; the 36-bug
  register is 34 fixed, 1 intentional, 1 not reproducible, 0 conditional-open.
- The export is 90 files / 15,744 KiB; the deploy bundle is 35 files / 5,248 KiB.
  One JS entry, no server, no account, no secret, no new dependency.
- The launch layer no longer makes timed diagnostic claims; startup measured
  3,476 → 1,656.5 ms on the exported build.

Full evidence: [final-report.md](final-report.md),
[regression-report.md](regression-report.md),
[performance-report.md](performance-report.md),
[bug-register.md](bug-register.md).

## What is not proven

- **Real iPhone / iPad Safari and standalone PWA.** WebKit is the desktop build;
  it does not exercise the iOS install flow, notch/home-indicator safe areas,
  Safari storage eviction, iOS speech voices or background suspension.
- **A real screen reader.** Axe, accessible names, focus and keyboard are
  automated evidence; VoiceOver/TalkBack/NVDA were not driven.
- **A throttled or unstable network.** Offline is a real browser network cut, not
  a slow 3G profile or a flaky physical connection.
- **Vercel's hosted build.** The local export and `deploy:prepare` pass; no
  hosted Vercel build was run.
- **Any production deployment or post-deploy smoke on a public origin.**
- **Native Android/iOS packaging.** It is out of scope for this web/PWA release.

## Exact merge steps (owner-run; not performed)

```bash
git fetch origin
git switch main
git pull --ff-only
git merge --no-ff repair/v4-audit
npm ci
npx tsc --noEmit
npm test
npm run test:surfaces
npm run test:fixtures
npm run check:design
npm run test:e2e
npm run build:web
npm run test:boot
npm run deploy:prepare
```

Only after those pass:

```bash
git push origin main
```

Do not tag a release in this step. The merge is a review decision, not a deploy
authorization.

## Exact deploy steps (separate owner approval)

1. Start from the merged `main` and repeat the merge-block gates above.
2. `npm run build:web`; confirm `dist/sw-meta.json` exists and
   `dist/sw.js` is stamped.
3. `npm run deploy:prepare`; upload only `dist-deploy/` and `worker.mjs` using
   `deploy.slim.json`. Never upload source, `node_modules`, maps, env files or
   the repository root.
4. On the deployed origin, run the eight-point smoke check in
   [deployment.md](../deployment.md): `/` and `/home`, deep-link refresh, a
   real 404 asset, no failed chunk/font/manifest, session reload, cache names,
   offline reload plus never-visited 503, and turning the cache off.
5. Record build `4.0.0` and the cache version from `dist/sw-meta.json`.
6. Do not pair a hosting rollback with a storage rollback unless the previous
   build cannot read `memory:v4:root`.

## Open limitations to hand to the owner

- A real iPhone/Safari check (install, launch, session reload, offline reload,
  Persian voice availability, safe areas).
- A screen-reader pass if accessibility sign-off is required.
- A throttled-network pass if performance on slow mobile data is a release
  criterion.
- The 8 npm advisories (transitive Expo/tooling; critical `cross-spawn` is
  Windows tooling, high `ws` is the dev server). Schedule a dependency update;
  do not force an Expo 52 downgrade on this branch.
