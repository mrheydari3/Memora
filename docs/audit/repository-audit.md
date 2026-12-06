# Memora 4.0 repository audit

Audit baseline: `2cca58c2d555d1f900392522d3a01cb380f9a2b6`
Repair branch: `repair/v4-audit`
Audit date: 2026-12-05
Working directory: `/Users/mrh3ydari/Desktop/Memora`

This is the Phase Zero record for the Memora v4 engineering audit. It is a
snapshot of the shipping tree, not a claim that every later repair is complete.
The bug backlog is classified in [bug-register.md](./bug-register.md), and the
sequenced work is in [repair-plan.md](./repair-plan.md).

## 1. Scope and source of truth

The repository is a single-page Expo web application with a local-first
learning engine. There is no application server, account service, cloud
database, telemetry endpoint, or paid dependency in the shipped runtime.

| Area | Source of truth |
| --- | --- |
| HTTP document | `public/index.html` is the only document; it is copied into `dist/index.html` and served by `worker.mjs`. `app/+html.tsx` was removed in Phase Nine after the export hash stayed identical without it. |
| Routes | `app/` and `tests/ui/surfaces.ts` |
| State | `store/useLearningStore.ts`, `store/useSettingsStore.ts`, `store/useInstallStore.ts` |
| Engines | `services/engines/` |
| Persistence | `services/storage/` plus `data/repository.ts` for the legacy v3 adapter |
| Design | `theme/tokens.ts`, `theme/v3.ts`, `components/v4/index.tsx` |
| Delivery | `scripts/prepare-deploy.mjs`, `worker.mjs`, `deploy.slim.json` |
| Tests | `tests/ui/`, `tests/e2e/`, `tests/boot/`, `services/**/*.test.ts` |

`AGENTS.md` requires the Expo SDK 58 documentation; the project uses
`expo ~58.0.22`, React Native `0.88.1`, React `19.3.0`, and React Native Web
`~0.21.4`. That is the SDK 58 line, not SDK 57.

## 2. Production route map

The route manifest reports **54 surfaces across 22 routes**. The route map
includes:

- Entry: `/`, `/library` redirect
- Tabs: `/home`, `/learn`, `/review`, `/practice`, `/profile`
- Course: `/level/[code]`, `/unit/[id]`, `/lesson/[id]`, `/word/[id]`
- Learning: `/session`, `/results`, `/dictionary`, `/saved`, `/difficult`
- Record: `/statistics`, `/achievements`
- Settings: `/settings`, `/settings/tts`, `/settings/offline`
- Fallback: the branded not-found route

There is no production `/offline` route. The only offline surface is
`/settings/offline`. An old boot test still targets `/offline`; that is recorded
as BUG-35.

## 3. Module ownership

### Shipping UI

- `app/` routes
- `components/v4/index.tsx` (primary v4 vocabulary)
- `components/Screen.tsx`, `components/LiquidTabBar.tsx`,
  `components/NavRail.tsx`, `components/Skeleton.tsx`
- `components/v3/` is retained for Settings, page headers, and a few surfaces;
  it is a legacy vocabulary, not a second visual system.

### State and engines

`useLearningStore` hydrates the v4 learning state and exposes session actions.
`useSettingsStore` persists settings through `memory:settings`.
`useInstallStore` holds the PWA prompt. The engines are pure and unit-tested:
curriculum, session, memory/FSRS, exercises, Persian normalization, stats, and
format.

### Persistence

The v4 root is `memory:v4:root`; large learning state moves into
`memory:v4:progress:<generation>:m|r:<n>` chunks. `services/storage/migrate.ts`
performs backup-first v3 migration. `data/repository.ts` remains the legacy v3
collection adapter used by migration/export and Settings.

### Duplicate or conflicting implementations

- `prototype/memora-v4/` contains a parallel set of engines and a parallel
  public asset tree. It is not imported by production, but its duplicate
  `session.ts`, `memory.ts`, `stats.ts`, and other modules are a source of
  drift. **Phase Nine:** quarantined in place with `prototype/README.md`; the
  root TypeScript/test/build graph excludes it and `services/engines/README.md`
  no longer calls it the source of truth. It was not deleted because its
  approved wireframes, hand-off documents and demo data remain reference
  material.
- `app/+html.tsx` did not appear to be the document used by `expo export`; the
  exported `dist/index.html` contained `public/index.html`'s boot markup.
  **Phase Nine:** confirmed and deleted. With it removed, the export produced a
  byte-identical `dist/index.html`.
- The root contained a tracked **23,804,293-byte** `Memora-design-fix.zip`. It
  was generated output, not runtime source. **Phase Nine:** removed from the
  index after dependency/history analysis; `*.zip` is now ignored. History is
  not rewritten.
- Numerous root logs (`e2e*.log`, `unit*.log`, `dev-server*.log`) are local
  artifacts, mostly untracked; they are not production sources. **Phase Nine:**
  confirmed none are tracked and `*.log` is ignored, so they were left in place.

## 4. Dependency and security snapshot

Clean install command:

```bash
npm ci
```

Result: exit 0, **643 packages added**, **8 audit advisories** reported
(6 moderate, 1 high, 1 critical). `npm audit --omit=dev` still reports the same
8 advisory records because Expo's dependency tree is included in that view.
The critical record is transitive `cross-spawn` on Windows; the high record is
transitive `ws`. This is a dependency-maintenance risk, not evidence of a web
runtime exploit. No dependency was changed in Phase Zero.

Environment used for the baseline:

```text
Node.js v26.7.0
npm 11.19.0
Chromium 156.0.8078.4 (Playwright headless shell)
macOS arm64
```

The README requires Node **22.13+**. The baseline used Node 26.7. Phase One
added `engines.node: ">=22.13.0"` to `package.json` (BUG-01); Phase Ten repeated
`npm ci` on Node 26.7.0 and npm 11.19.0.

## 5. Reproducible baseline

The following commands were actually run against the baseline tree. Outputs
were captured before any Phase One source edit.

| Command | Result |
| --- | --- |
| `npm ci` | exit 0; 643 packages; 8 advisories |
| `npx tsc --noEmit` | exit 0; no diagnostics |
| `npm test` | **319 passing**, 0 failing |
| `npm run test:surfaces` | **11/11 passing**; 54 surfaces, 22/22 routes mapped |
| `npm run test:fixtures` | **13/13 passing** |
| `npm run check:design` | clean, **61 files** |
| `npm run build:web` | exit 0; **87 files**, **15,512,433 bytes** |
| JavaScript bundle | **2,813,857 bytes** |
| CSS bundle | **12,205 bytes** |
| `npm run test:e2e` | **85/85 passing**, Chromium, dev server |
| `npm run deploy:prepare` | exit 0; **4.96 MiB**, **32 files** |
| `npm run test:boot` (first attempt) | **1 passed, 4 failed before page load** because the local `playwright-core/.local-browsers` Chromium was missing |
| `npm run test:boot` (after installing that Chromium) | **4 passed, 1 failed**; the failure is a stale v3 copy assertion, not a launch crash |

The boot failure after the browser install is:

```text
Expected pattern: /Your decks|cards due|No decks yet/i
Received: "Good evening · A1 BeginnerContinue your path ... Search 6,080 words ..."
```

The first tab did mount and the splash left. The assertion still describes the
removed v3 deck library. This is a stale test expectation and part of the
startup verification work, not evidence that the v4 app failed to mount.

The first boot attempt is recorded rather than hidden: installing Playwright's
browser was an environment prerequisite, not an application fix.

## 6. Startup and bundle measurements

These are local headless Chromium measurements against the exported build served
by `scripts/serve-dist.mjs` at a 390×844 viewport. They are not device,
throttled-network, battery, or frame-rate claims.

- Navigation `load` event: 34–74 ms across three runs.
- First Contentful Paint: 16–44 ms.
- The static launch layer was removed at **3.156–3.161 s** when the real boot
  path was forced with `?boot=1`.
- The route body was present at **3.169–3.175 s** in those same runs.

The ~3.16 s launch hold matched the static boot timer plus its fade. It was not a
measured readiness signal (BUG-33). **Phase Nine:** the fixed timer and `?boot=1`
path are gone; the final exported build measured **3,476 → 1,656.5 ms** to first
interactive on the same local harness.

The production export is 90 files and 15.7 MB uncompressed. The deploy bundle
strips Metro package assets to 35 files / 5.05 MiB. The old `scripts/perf.mjs`
was replaced by `scripts/phase9-perf.mjs` (`npm run perf`), which measures the
current routes and the 1,000-word/2,000-review fixture. Numbers are in
[`performance-report.md`](performance-report.md).

## 7. Startup path (final)

1. `public/index.html` is served and paints the static launch layer.
2. Its inline script polls `documentElement.dataset.memoraReady`; it has no fixed
   success sequence and no `navigator.webdriver`/`?boot=1` bypass. A 12 s cap
   prevents it covering a broken app forever.
3. React mounts `app/_layout.tsx`; one controller starts Settings and Learning
   together and owns Loading, Ready, Error and Recovery.
4. Routes mount only after both stores are ready. A failed load shows a visible
   “Couldn’t open your library” state with Retry; it never mounts the empty
   writable store.
5. `RootLayout` writes `data-memora-ready="true"` after `AppSplash` hands over to
   real body text, or after a real error is shown.
6. `AppSplash` waits for structural text in `[data-testid="screen-body"]`; an
   error bypasses the wait and is shown directly.

This closes the fragmented-hydration and launch-bypass findings (BUG-02/
BUG-34). The final startup cost is measured at 1,656.5 ms on the local harness,
not the former 3,476 ms.

## 8. Evidence boundaries

- At baseline Chromium was the only automated browser. Phase Ten ran an
  11-test navigation/statistics smoke on Firefox 157 and WebKit 27.2 against the
export: **22/22 pass**. The full 119-test gate remains Chromium-only.
- The boot suite uses the local headless shell; it is not a real iOS Safari or
  Android device test. No phone run was performed.
- `200%` checks are CSS text scaling, not browser pinch zoom.
- No screen reader was driven.
- No production deployment or Vercel build was performed. The local export and
  local static server are the evidence.
- HTTP 200 from the local server is not, by itself, evidence that the React app
  rendered. The boot suite reads structural body text and is the stronger check.

## 9. Baseline verdict (historical)

The baseline is reproducible and green for typecheck, unit, surface, fixture,
design-token, browser, export, and deploy-bundle commands. The boot suite has one
stale assertion and an environment prerequisite that was resolved. The audit
does not accept the green suite as proof that the 36 backlog items are absent:
the register records 28 confirmed, one reproduced, five conditional, one
intentional, and one not-reproducible item at baseline.

## 10. Phase One result on the repair branch

Phase One addressed BUG-01, BUG-02, and BUG-34. The audit documents and the
three fixes are separate commits on `repair/v4-audit`; nothing was merged into
`main`, force-pushed, deployed, or published.

### What changed

- **BUG-01:** `vercel.json` now declares `framework: null`, `npm ci`,
  `npm run build:web`, `dist`, and the SPA rewrite. `package.json` declares the
  supported Node engine. `tests/boot/deployment.spec.ts` checks the contract.
- **BUG-02:** `app/_layout.tsx` now owns both store loads, mounts routes only
  after Settings and Learning are ready, shows the existing launch shell while
  waiting, exposes a bounded failure state with Retry, and stops route bodies
  from calling hydration during render. `tests/e2e/startup.spec.ts` proves the
  route body is absent while the root is still hydrating.
- **BUG-34:** the production document no longer checks `navigator.webdriver` or
  accepts a `?boot=1` bypass. The boot suite uses a normal URL. Browser helpers
  wait for the real launch layer, and the stale v3 copy assertion now checks
  current v4 Home content.

### Final Phase One gates

All commands below were run on the final Phase One source tree, after rebuilding
the export.

| Command | Result |
| --- | --- |
| `npx tsc --noEmit` | exit 0; no diagnostics |
| `npm test` | **319/319 passing** |
| `npm run test:surfaces` | **11/11 passing**; 54 surfaces / 22 routes |
| `npm run test:fixtures` | **13/13 passing** |
| `npm run check:design` | clean, **61 files** |
| `npm run test:e2e` | **86/86 passing** (85 baseline + startup gate) |
| `npm run test:boot` | **6/6 passing** against the production export |
| `npm run build:web` | exit 0; **87 files**, **15,512,906 bytes** |
| JavaScript | **2,814,746 bytes** |
| CSS | **12,205 bytes** |
| `npm run deploy:prepare` | exit 0; **5,198,209 bytes**, 32 files |

The production export was served locally for the boot suite. No Vercel hosted
build was run, so BUG-01 is verified at configuration/local-export level only.

### Remaining limitations from Phase One

- BUG-04 still caches a failed migration promise; the recovery screen can retry
  Settings and non-migration learning failures, but a failed migration may need
  a process-level retry until Phase Two.
- The startup failure state was not exercised against real corrupt storage in a
  browser; the focused test covers the happy-path gate and timeout is source
  reviewed rather than time-elapsed in CI.
- BUG-33 remains: the static document still makes predetermined diagnostic
  claims (including `SYSTEM v3.2.0`). Removing the bypass exposes that behavior;
  it was not silently reclassified as fixed.
- BUG-35 and BUG-36 remain: the boot offline test still targets `/offline` and
  registers the worker directly. It passes, but it does not yet prove the real
  Settings interaction.
- Production deployment and real-device/PWA verification remain out of scope.

BUG-01, BUG-02 and BUG-34 are now `FIXED` in the final register. The Phase One
text above is kept as the historical record of what that phase changed; the
final verification is in section 11 and [regression-report.md](regression-report.md).

## 11. Phase Ten final state

Final tree: `repair/v4-audit` at `27c0dec` plus the Phase Ten commits. The
branch is not merged and nothing is deployed.

- **Register:** 34 fixed, 1 intentional, 1 not reproducible, 0
  conditional-open. Every fixed entry names its commit.
- **Clean install:** `npm ci` exit 0, 643 packages, 8 advisories (6 moderate,
  1 high, 1 critical; all transitive Expo/tooling records, no project runtime
dependency added or changed).
- **Gates:** `tsc` 0; unit 377; surfaces 11; fixtures 13; design 61 files; e2e
  119; boot 18; production flow 3; Firefox/WebKit smoke 22; build and deploy
  preparation pass.
- **Production build:** one JS entry (2,882,813 B), CSS 12,205 B, 90 files /
  15,744 KiB export; 35 files / 5,248 KiB deploy bundle.
- **Proven:** Chromium web, Firefox/WebKit navigation smoke, offline cold load
  on Chromium, local export/deep links, all 36 register entries reconciled.
- **Not proven:** a real iPhone/iPad or standalone iOS PWA, a screen reader, a
  throttled network, Vercel's hosted build, and any production deploy.

The decision is [release-readiness.md](release-readiness.md).
