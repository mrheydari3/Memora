# Memora 4.0 audit and repair — final report

**Branch:** `repair/v4-audit`
**Audit baseline:** `2cca58c2d555d1f900392522d3a01cb380f9a2b6`
**Phase Ten start:** `27c0dec93328ac810d5201a6ba3f8d5ff840ff48`
**Date:** 6 December 2026
**Release identity:** `4.0.0`; Expo SDK 58 (`expo ~58.0.22`), React Native
0.88.1, React 19.3.0.
**Decision:** [GO for merge review, NO-GO for an immediate deploy](release-readiness.md).
No merge, tag or production deploy was performed.

## 1. The mission

Audit and stabilize Memora v4 without redesigning it: preserve Nocturne Focus,
the English UI, Persian RTL content, every word id and user progress, the
local-first architecture and the approved layouts. Fix confirmed defects with
regression evidence; disclose what remains unverified. Do not weaken tests, add
a dependency, change the data shape, or deploy without authorization.

The result is not another rewrite. It is the existing 6,080-word course with one
authoritative engine tree, a checked storage lifecycle, tested session and
statistics rules, a truthful launch layer, a PWA that fails honestly offline, and
a clean final regression.

## 2. What was audited

- **Repository:** routes, components, stores, engines, persistence, PWA, scripts,
  generated archives, prototype/legacy separation and every source of truth.
- **Runtime:** TypeScript, unit/domain tests, route manifest, fixtures, design
  tokens, 119 Chromium e2e tests, the production boot suite, the exported build
  and the deploy bundle.
- **User flows:** fresh install, lesson, review, mid-session reload, Results,
  statistics, settings, cold deep links, offline reload and offline 404/503.
- **Browsers:** Chromium full gate; Firefox and WebKit smoke. No phone.
- **The 36-item backlog:** every entry classified, investigated and closed as
  fixed, intentional, not reproducible or conditional-open.

The audit baseline was treated as a hypothesis. Several findings were stale:
`app/+html.tsx` was shadowed, `scripts/perf.mjs` measured removed v3 routes,
`services/engines/README.md` named the prototype as the source of truth, and
BUG-01/02/34 were still marked `CONFIRMED` after Phase One had fixed them.

## 3. What was found and fixed

### Deployment and startup

- **BUG-01** — Vercel had only a rewrite. `vercel.json` now declares
  `framework: null`, `npm ci`, `npm run build:web`, `dist` and the SPA rewrite;
  `engines.node` is pinned. `f9c844e`.
- **BUG-02** — hydration was scattered across routes. `app/_layout.tsx` owns one
  startup gate for Settings and Learning, with Loading/Ready/Error/Recovery and
  a bounded timeout. `9600f18`.
- **BUG-34** — production HTML had a `navigator.webdriver` bypass. Removed
  with the `?boot=1` escape; automation now waits on the real launch layer.
  `dbef49f`.
- **BUG-33** — the launch screen made timed diagnostic claims (“Neural
  baseline”, “PASSED”, `SYSTEM v3.2.0`). Replaced with neutral copy and a real
  readiness hand-off. Startup fell from **3,476 ms to 1,656.5 ms**. `2dfdde5`.

### Storage and data safety

- **BUG-04** failed migration retry; **BUG-05** concurrent settings writes;
  **BUG-06** backup omitted v4 progress; **BUG-18** reload interrupted a save;
  **BUG-19** quota recovery pruned backups; **BUG-27** corrupt settings silently
  defaulted; **BUG-28** corrupt/newer roots could be migrated over; **BUG-29**
  concurrent tabs overwrote progress.
- The branch now has backup-first migration, corrupt/unsupported root
  preservation, serialized writes, a revision conflict check, generation-scoped
  chunks, explicit quota trimming, a recovery copy before restore and a full v4
  backup round-trip. Commits include `ae39452`, `8c614c0`, `a729b4f`, `89c7ff5`
  and `1f47562`.

### Sessions and learning

- **BUG-03** active sessions could be replaced; **BUG-09** inactive time counted
  as study; **BUG-10** practice changed introduction metrics; **BUG-12** practice
  scope initialized before hydration; **BUG-24** matching timer leaked into the
  next round; **BUG-25** screens painted default state.
- Active sessions now require Resume/Start new/Discard/Cancel. The runner has a
  fixed denominator, reveal-before-rate, one answer per step, exact undo, an
  active-interval clock and a persisted resume. Practice updates exposure and
  mistakes only. `ac297f0`, `9306e8a`.
- **BUG-08/22** — the daily review limit is a day-level allowance, and the
  displayed count, button, built session and served steps all read the same
  `reviewPlan()`. `9306e8a`.
- **BUG-11** — not reproducible. Every `void load()` call site is inside an
  effect; no fix was invented.

### Statistics

- **BUG-30** fixed-millisecond streaks failed across DST; **BUG-31** lesson
  answers counted as scheduled-review achievements; **BUG-32** the forecast
  omitted overdue work.
- Streaks use local calendar keys with protected-day bridging. Review totals,
  accuracy, activity and achievements exclude lessons/practice. Today’s forecast
  is the same `reviewPlan.due` used by Home and Review. `5719dbd`.

### Settings, speech and PWA

- **BUG-07** TTS ignored global preferences; **BUG-21** Settings showed a v3
  ledger; **BUG-23** async audio failures were invisible. One settings-aware TTS
  controller now handles mute, languages, rate, autoplay, whole-card reading,
  cancellation and visible failure. `1303321`.
- **BUG-20** haptics remain intentionally disabled in repair mode and the UI says
  so.
- **BUG-13/14/15/16/17/26/35/36** — one service-worker lifecycle, one build-stamped
  cache pair, owned-cache cleanup, an 80-entry runtime budget, correct install
  detection and UI-driven offline tests. `7ec02b3`.

### UI, accessibility and performance

- Phase Eight fixed 21 real 320–430 px / 150–200% defects: clipped Today badges,
  an app-bar scroll leak, squeezed Learn/Level rows, Profile/Practice/Statistics
  overflow, a fixed 404 frame, and a TTS error that pushed Saved off-screen.
  Keyboard, focus, RTL, safe edges, reduced motion and 44 px targets are covered.
- Phase Nine removed the 23.8 MB tracked zip, the shadowed `app/+html.tsx`, stale
  v3 audit/census/perf scripts, `tests/ui/census-plan.ts`, `data/text.ts` and
  seven unreferenced exports. The prototype remains quarantined, not deleted.
  JS is 991 B smaller; the launch document is 17,966 B smaller.

### The 36-bug tally

| Status | Count |
| --- | ---: |
| FIXED | **34** |
| INTENTIONAL | **1** (BUG-20 haptics repair mode) |
| NOT REPRODUCIBLE | **1** (BUG-11 hydration during render) |
| CONDITIONAL-OPEN | **0** |

Every fixed entry names its commit and regression in
[bug-register.md](bug-register.md). The three baseline `CONFIRMED` entries
(BUG-01/02/34) were re-checked and corrected to `FIXED`; no bug remains
`CONFIRMED` without a Phase Ten re-check.

## 4. Measured result

Production build, fresh Chromium context, 390×844, no throttling. The large
fixture is 1,000 real curriculum words and 2,000 review events (551,704 bytes).

| Measurement | Before | After |
| --- | ---: | ---: |
| Startup to first interactive | 3,476 ms | **1,656.5 ms** (−52.3%) |
| Opening a review session | 61 ms | 59.9 ms |
| Answering a card | 41 ms | 41.2 ms |
| Large history: startup | 3,474 ms | **1,662.5 ms** |
| Large history: Statistics | 32 ms | 33.4 ms |
| Large history: session / answer | 82 / 86 ms | 82.3 / 83 ms |

Pure overview work on the large fixture is **9.2 ms per call**. The measured
waste was the fixed launch hold, not the data path; no stats rewrite or lazy
route split was justified.

| Bundle | Before | After |
| --- | ---: | ---: |
| JS entry | 2,883,804 B | 2,882,813 B |
| JS gzip | 776,534 B | 776,297 B |
| CSS | 12,205 B | 12,205 B |
| `dist/index.html` | 28,003 B | 10,037 B |
| Export / deploy | 90 files, 15,764 KiB / 35 files, 5,264 KiB | 90 files, 15,744 KiB / 35 files, 5,248 KiB |

The JS delta is effectively nil. The win is startup behavior and the smaller
document, not a claimed framework-level bundle optimization.

## 5. Final regression

Clean install, one tree, every gate:

| Gate | Result |
| --- | --- |
| `npm ci` | exit 0; 643 packages |
| `npx tsc --noEmit` | 0 errors |
| `npm test` | **377/377** (374 core + 3 worker) |
| `npm run test:surfaces` | **11/11** |
| `npm run test:fixtures` | **13/13** |
| `npm run check:design` | clean, **61 files** |
| `npm run test:e2e` | **119/119** Chromium |
| `npm run test:boot` | **18/18** exported build |
| Firefox/WebKit smoke | **22/22** (11 each) |
| `npm run build:web` | exit 0; 90 files / 15,744 KiB |
| `npm run deploy:prepare` | exit 0; 35 files / 5,248 KiB |

These are the Phase Ten numbers on `443e903`, the tree that was merged. Two later
tab-bar commits (`3913333` drawn icons, `65d2934` narrower dock) took the same
gates on `main` to e2e **121/121**, design clean (**62 files**), export **90
files / 15,800 KiB** and deploy bundle **35 files / 5,304 KiB**; unit **377/377**
and boot **18/18** are unchanged.

The production-flow spec separately drives the export through fresh install,
lesson, review, reload, Results, Statistics, Settings, cold deep link and offline
cold load: **3/3**. Fifteen screenshots were captured at 390×844 and 1440×900;
they are ignored workspace evidence under `screenshots/phase10/`, not committed
build output.

No test was skipped, weakened or deleted. A full 119-test run against the export
was also attempted: 112 passed, four failures were four-worker contention and
passed individually, and three assert development-only behavior. That is
documented in [regression-report.md](regression-report.md); it is not reported as
a clean production run.

## 6. What was deliberately not done

- **No merge, tag or deploy.** The owner decides. The branch is not on `main`.
- **No visual redesign.** Nocturne Focus palettes, typography, spacing, approved
  session/choice/layout structures and the five-destination navigation are kept.
- **No data-shape or key change.** `memory:v4:root`, the chunk scheme, curriculum
  ids and the v3 migration contract are unchanged.
- **No prototype deletion.** It contains approved wireframes, hand-off documents
  and demo data; it is quarantined by `prototype/README.md`.
- **No legacy v3 data purge.** Modules with tests or migration consumers remain;
  deleting them would delete tests.
- **No performance rewrite.** Stats measured 9.2 ms; a rewrite had no evidence.
- **No lazy route split.** The export is one entry; startup was not chunk-bound.
- **No new dependency.** Playwright and its browsers were already in the
  lockfile/tooling; browser binaries are not npm packages.
- **No force-push or history rewrite.** The tracked zip is removed from the index,
  not from history.

## 7. Honest limitations

- **No phone.** No real iPhone/iPad, Android, standalone iOS PWA, iOS install
  flow, notch safe-area `env()` value or Safari storage eviction. WebKit desktop
  is not iOS Safari.
- **No real screen reader.** Axe, accessible names, focus and keyboard are the
  automated evidence.
- **No throttled network.** The offline test is a real browser network cut, not a
  slow or flaky connection.
- **No Vercel hosted build.** The local export/deploy bundle is verified; the
  hosted build is not.
- **8 npm advisories.** 6 moderate, 1 high (`ws`), 1 critical (`cross-spawn`),
  all transitive Expo/tooling records, not in the exported bundle. The automated
  fix is a breaking Expo 52 change; schedule maintenance instead.
- **PWA cache budget is entry-count, not bytes.** A few large audio files can
  consume more space than many small pages.
- **Audio is not acoustically verified.** The requested utterance, language,
  voice and failure state are.
- **Speed Challenge has no clock.** It is a six-question fluency drill and its
  copy does not claim time pressure.
- **Content is provisional.** The b-amooz glosses will be rewritten separately;
  that is a content task, not a release gate.

## 8. Where the evidence lives

The brief's ten deliverables:

1. [repository-audit.md](repository-audit.md)
2. [bug-register.md](bug-register.md)
3. [repair-plan.md](repair-plan.md)
4. [storage-integrity.md](storage-integrity.md)
5. [learning-engine-validation.md](learning-engine-validation.md)
6. [statistics-validation.md](statistics-validation.md)
7. [pwa-validation.md](pwa-validation.md)
8. [performance-report.md](performance-report.md)
9. [regression-report.md](regression-report.md)
10. [release-readiness.md](release-readiness.md)

This final report replaces the older root `docs/final-report.md`; there is one
current final report, not a second stale copy.
