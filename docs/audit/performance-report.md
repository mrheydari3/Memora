# Performance and architecture report

Branch: `repair/v4-audit`. Phase Nine started at
`5b99786b09075d539d26e5c52d0d0d1135637dd7`; Phase Ten verified the same numbers
and cleanup on the final pushed tree. Measured 2026-12-06 on the exported
production build.

## Method

`scripts/phase9-perf.mjs` (run with `npm run perf`) serves `dist/` with
`no-store`, opens a fresh browser context for every sample, and installs the
same v4 root the e2e suite uses before bundle code runs. It uses bundled
curriculum ids, not invented words.

- Browser: local headless Chromium through Playwright, 390 × 844, one device
  scale factor, no CPU or network throttling.
- Small fixture: 40 introduced words, 4 due, 28 scheduled reviews (18,317 bytes).
- Large fixture: **1,000 introduced words** (the first 1,000 real curriculum
  ids) and **2,000 scheduled review events**, 80 due, daily limit 80
  (551,704 bytes).
- **Startup**: navigation start (`performance.timeOrigin`) to the first tab
  being visible and both the static document layer and `AppSplash` gone.
- **Opening a session**: Home → Review tab → `Review N words` → the first
  `Show answer` is visible.
- **Answering a card**: `Show answer` → rating controls → `Good` → the next
  `Show answer` is visible.
- **Large-history statistics**: after a reload from the chunked save,
  Home → `Open statistics` → `Your record` is visible.
- The baseline was taken before any Phase Nine edit with 2 runs (3,473–3,478 ms
  startup); the final table is the median of 3 runs. Session/answer figures are
  short DOM interactions and move by a few milliseconds between runs.

This is a local desktop-browser measurement. It is not a phone, throttled
network, battery, frame-rate or cold-disk claim.

## Measurements

| Measurement | Before | After | Change |
| --- | ---: | ---: | ---: |
| Startup to first interactive (small) | 3,476 ms | 1,656.5 ms | **−1,819.5 ms (−52.3%)** |
| Opening a review session | 61 ms | 59.9 ms | −1.1 ms (noise) |
| Answering a card | 41 ms | 41.2 ms | +0.2 ms (unchanged) |
| Large history: startup | 3,474 ms | 1,662.5 ms | **−1,811.5 ms (−52.1%)** |
| Large history: Statistics | 32 ms | 33.4 ms | +1.4 ms (noise) |
| Large history: opening 80-card session | 82 ms | 82.3 ms | +0.3 ms (unchanged) |
| Large history: answering a card | 86 ms | 83 ms | −3 ms (noise) |

The pure overview engine over the large fixture is **9.2 ms per call** (100
calls after warm-up, Node 26 on the same machine). That is the work Home,
Review, Statistics and Profile each request; it is not an O(n²) result, and the
large fixture did not expose a scan worth rewriting. The statistics screen was
already ~32–33 ms end to end.

## Bundle

| Artifact | Before | After |
| --- | ---: | ---: |
| Web JS entry (uncompressed) | 2,883,804 B | 2,882,813 B (−991 B) |
| Web JS entry (gzip) | 776,534 B | 776,297 B (−237 B) |
| Web CSS | 12,205 B | 12,205 B |
| `dist/index.html` | 28,003 B | 10,037 B (−17,966 B) |
| Export (`dist/`) | 90 files, 15,764 KiB | 90 files, 15,744 KiB |
| Deploy bundle (`dist-deploy/`) | 35 files, 5,264 KiB | 35 files, 5,248 KiB |

No lazy boundary was added. The export is one JS entry; the measurements show a
route-chunk split would not fix the startup cost, which was the fixed launch
hold. The JS delta is the removed dead exports, not a restructure.

## What changed

1. **Truthful, readiness-driven launch layer.** `public/index.html` no longer
   contains the fixed 280/720/1120/1580/2600 ms sequence, `PASSED`, “Neural
   baseline”, “21-Param Matrix”, “On-device · 0ms” or `SYSTEM v3.2.0`. It shows
   neutral copy and leaves when `RootLayout` writes
   `documentElement.dataset.memoraReady="true"` after `AppSplash` hands over
   (or when the app has a real error). A 12 s cap prevents the layer from
   covering a broken app forever; there is no automation bypass.
2. **One document source.** `app/+html.tsx` was deleted. With it removed,
   `expo export` produced a byte-identical `dist/index.html` (SHA-256
   `4882fbed…e81243`), proving the public document was the one used. All head
   metadata is in `public/index.html`.
3. **Prototype quarantined.** `prototype/README.md` now states that the tree is
   frozen reference, excluded from the root TypeScript/test/build graph, and
   that `services/engines/` is the behavioural source of truth. The false line
   in `services/engines/README.md` that named the prototype as the source was
   corrected.
4. **Dead code removed.** Only symbols with no references outside their own
   declaration were deleted.

## Cleanup evidence

Every path below was checked with `git grep` (root + tests + scripts), package
scripts, and a typecheck/build where relevant.

| Removed | Evidence it was unused |
| --- | --- |
| `Memora-design-fix.zip` (23,804,293 B) | Only the audit named it; `unzip -l` shows local attachments, logs and screenshots; one preservation commit; no import or build reference. `*.zip` is now ignored. |
| `app/+html.tsx` | `expo-router/html` appeared only in that file; deleting it left the exported index hash identical. |
| `scripts/audit.mjs`, `audit-ui.mjs`, `audit-sheets.mjs` | Target removed v3 routes (`/deck/…`, `/study/…`, `/quiz/…`, `/add-deck`, `/mass-import`); no package script or import after cleanup; the `audit` script entry and the skill reference were updated. |
| `scripts/census.mjs`, `responsive.mjs`, `tests/ui/census-plan.ts` | The two scripts imported the v3 census plan; `census-plan.ts` was imported only by them. `test:surfaces` still uses `tests/ui/surfaces.ts` and passes. |
| `scripts/perf.mjs` | The audit itself called it stale; it measured `/deck`, `/study` and `/quiz`. Replaced by `scripts/phase9-perf.mjs` behind `npm run perf`. |
| `scripts/smoke-folders.mjs` | Drives the removed `/deck/deck-en-a1` v3 library; only historical changelog references. |
| `scripts/verify-list-surface.mjs`, `verify-tab-bar.mjs`, `phase4-shots.mjs` | No package script, import, test or living-document reference; search found only their own comments. |
| `data/text.ts` | No import in app, components, services, store, hooks, data, scripts or tests; only its own `textDirection` export. |
| `overdueCount` in `services/engines/session.ts` | No reference outside its declaration; `isOverdue` remains used by `reviewPlan`. |
| `loadLearningState` in `services/storage/learning.ts` | No caller; `loadLearningSnapshot` is the used API. |
| `writeV4Root` in `services/storage/persistence.ts` | No caller; the save path uses `saveLearningStateToStorage`. |
| `canInstallPWA` in `services/install.ts` | No caller; the install store reads its own state. |
| `useChangeReveal`, `useAnimatedNumber` in `motion/index.ts` | No import outside the module; `useReveal` and `usePressFeedback` remain in use. |
| `dueNow` in `data/session.ts` | No caller outside its declaration. |

## Audit findings checked

- **Confirmed:** `app/+html.tsx` was shadowed by the public document.
- **Confirmed:** `scripts/perf.mjs` still measured removed v3 routes.
- **Stale/wrong:** `services/engines/README.md` called the prototype the source
  of truth. Production is the source; the prototype is frozen reference.
- **Confirmed but not deleted:** `prototype/memora-v4/` has a parallel engine
  and asset tree and no production import (`tsconfig` excludes it). It is
  quarantined by `prototype/README.md`; its approved wireframes, hand-off docs
  and 720-word demo data are still reference material. Deleting it would discard
  approved artifacts without owner sign-off.
- **Confirmed and removed:** the tracked generated zip is gone from the index
  and ignored; history is untouched.
- **Confirmed but left alone:** root `*.log` files are untracked and already
  ignored. They are local artifacts, not repository sources, so they were not
  deleted.
- **Not a performance defect:** the legacy v3 data modules (`data/library.ts`,
  `data/quiz.ts`, `data/session.ts`, the intelligence tree) still have unit
  tests and/or migration consumers. Removing them would delete tests, so they
  remain during Phase Nine.

## Deliberate omissions

- No stats memoisation or shape change: the large fixture showed 9.2 ms of pure
  engine work and 32–33 ms for the screen.
- No route lazy loading: the export is a single entry and startup was dominated
  by the launch hold.
- No change to storage keys, v4 state shape, curriculum, Nocturne Focus tokens
  or approved layouts.
- No prototype deletion; it is quarantined instead.
- Chromium is the measured browser; Phase Ten added a Firefox/WebKit
  navigation smoke but did not repeat these timings there.
- No phone and no real throttled-network run. The 4× CPU boot checks use CDP
  emulation, not a physical device.

## Verification on the final tree

Phase Ten repeated the clean install and every gate; the bundle is unchanged
because Phase Ten added only a test spec, a Playwright config and documents.

- `npm ci`: exit 0; 643 packages.
- `npx tsc --noEmit`: 0 errors.
- `npm test`: **374 + 3 service-worker = 377 pass, 0 fail** (same as the Phase
  Eight baseline).
- `npm run test:surfaces`: **11/11**; `npm run test:fixtures`: **13/13**.
- `npm run check:design`: clean, **61 files** (was 62; the removed unused HTML
  document was the one fewer file).
- `npm run test:e2e`: **119/119** (118 before; the large-history regression is
  the one addition).
- `npm run test:boot`: **18/18** (15 boot tests plus the 3 production-flow
  tests).
- `npm run build:web` and `npm run deploy:prepare`: pass; 90 files / 15,744 KiB
  and 35 files / 5,248 KiB.
- `node --check scripts/phase9-perf.mjs` and `git diff --check`: pass.

## Phase Ten production-flow verification

`tests/boot/production-flow.spec.ts` drives the export, not the dev server:
fresh-install Home, lesson session, mid-session reload, review, Results,
Statistics, Settings, cold deep link, offline reload and the honest 503 for a
never-visited offline route. It passes **3/3** and captured 15 screenshots at
390×844 and 1440×900 under `screenshots/phase10/` (ignored build evidence, not
committed). The visual check showed no clipping, blank frame or layout change.

The full 119-test suite was also attempted against the export. 112 passed; four
failures were 4-worker contention and passed individually, and three assert
development-only behavior. That run is evidence about test portability, not a
product regression; see [regression-report.md](regression-report.md).

## Release boundary

Phase Nine and Phase Ten do not authorize a deployment. The local export and
deploy-preparation check are the maximum without the owner's explicit approval.
