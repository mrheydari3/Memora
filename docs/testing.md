# Testing

Memora has six verification layers: TypeScript, Node domain tests, route
manifest checks, the design-token guard, Playwright against the Expo web
build, and the production boot suite. The numbers below
were produced by the commands shown; there is no separate “expected” table to
keep in sync.

## Quick gate

```bash
npx tsc --noEmit
npm test -- --run
npm run test:e2e
npm run build:web
npm run check:design
```

Measured on the 4.2.0 tree:

| Gate | Command | Result |
| --- | --- | ---: |
| Types | `npx tsc --noEmit` | 0 errors |
| Unit/domain | `npm test` | **824 passing** (+ 5 service-worker) |
| Surfaces | `npm run test:surfaces` | 56 surfaces / 24 routes, 11 assertions passing |
| Fixtures | `npm run test:fixtures` | 13 passing |
| Engine suite | `npm run test:engine` | 169 passing |
| Browser | `npm run test:e2e` | **259 passed, 1 failed** (dev server: `phase7.spec.ts:11` under four workers, passes alone — see below) |
| Browser (export) | `npm run test:e2e` on `dist/` | **256 passed, 0 failed, 10 skipped** |
| Production boot + flow | `npm run test:boot` | **37 passing** |
| Export | `npm run build:web` | exit 0 |
| Design tokens | `npm run check:design` | clean (79 files) |
| Chromium / WebKit smoke | cross-browser config | 26/26 (shell + statistics) |
| Cross-browser audit | `node scripts/cross-browser.mjs` | Chromium + WebKit, 24 route-widths each: 0 axe, 0 tiny targets, 0 overflow, 0 focus misses, 0 console errors |

**The one dev-server failure is contention, not a regression.**
`phase7.spec.ts:11` waits for the preview to unregister a worker it was made to
register; under four workers the cleanup arrived after its 45 s wait. Alone with
`--workers=1` it passes in 3.9 s, and the same job is green in CI. The gate that
counts is the production export, which is 256/0. The classes are recorded in
[`docs/e2e-known-red.md`](e2e-known-red.md).

`test:e2e` starts Expo on `http://localhost:8081` when `BASE_URL` is unset and
reuses an already-running server. In CI, set `BASE_URL` to the reserved preview
origin so Playwright does not launch a second server.

## 1. TypeScript

`tsconfig.json` uses Expo’s base config with `strict: true`. `npx tsc --noEmit`
is the first gate; a type error is not waived to ship a UI change.

## 2. Domain tests

`npm test` runs Node’s test runner with `scripts/ts-resolve.mjs`:

```bash
node --import ./scripts/ts-resolve.mjs --test "data/**/*.test.ts" "services/**/*.test.ts"
node --test scripts/service-worker-build.test.mjs
```

The tree contains the shipping engine suites and retained data-contract suites.
The ones that protect this release:

| Suite | Covers |
| --- | --- |
| `services/engines/session.test.ts` | fixed denominator, double-answer rejection, practice non-scheduling, reveal-before-rate, undo, reload/resume, matching and Results |
| `services/engines/memory.test.ts` | the FSRS-6 record path: 0.90/`1m`+`10m` preset, previews against actual grades, New first intervals, overdue retention, corrupt-record sanitisation |
| `tests/memory-engin/*.test.ts` | the FSRS-7 scheduler: adapter, replay migration, ledger, mastery, partition, policy and projections |
| `services/storage/defaultEngine.test.ts` | FSRS-7 is the default: a stored library moves at launch, a second launch is a no-op, a refusal writes nothing, a brand-new install schedules its first card on FSRS-7 and writes the marker with that answer, and an explicit return survives the next launch |
| `services/engines/persian.test.ts` | Arabic/Persian letter, ZWNJ, tatweel, digit and diacritic pairs; genuinely different words stay different |
| `services/engines/curriculum.test.ts` | 5,746 cards, 481 lessons, 122 units, unique ids, valid lesson/unit links |
| `data/englishVocab/freeze.test.ts` | the frozen id fingerprint, the shipped pack hash, the per-level counts (929/884/856/1,536/1,541), 481 lessons and 122 units |
| `data/englishVocab/grammarPack.test.ts` | the packed span format: one letter per role, a corrupt token throws, and all 5,746 shipped entries survive pack → unpack → pack |
| `services/engines/insights.test.ts` | overview, level progress, forecast and derived values |
| `services/engines/stats.test.ts` | local calendar-day streaks across DST and time zones, protected-day bridging, review-only totals/activity/achievements, overdue-inclusive forecast |
| `services/tts-core.test.ts` | mute gating, installed-voice matching, missing Persian voice, cancellation, async/sync speech failure, whole-card order, synchronous start from a warmed catalogue |
| `services/tts-web.test.ts` | browser engine: same-turn speech, catalogue waited for on `voiceschanged`, resume before speaking, cancel only when queued, interruption vs error, blank text, mute |
| `services/sfx.test.ts` | refused play/seek and released-player safety for answer cues |
| `services/offline-core.test.ts` | build-namespaced cache names, iOS Safari detection, standalone display, honest install modes, preview/unsupported classification |
| `scripts/service-worker-build.test.mjs` | worker stamping, placeholders removed, cache version changes with any build file, repeatable output and untouched template |
| `data/englishPack.test.ts` | bundled word shape, level ranges and examples |
| `data/session.test.ts` | progression/session data contracts still used by the course |
| `data/library.test.ts` | migration/export collection shapes retained in the root |
| `services/storage/migrate.test.ts` | backup-first migration, FSRS/review preservation, rollback, chunk limits |
| `services/storage/appMigration.test.ts` | failed migration retry into a usable v4 root, reset hook |
| `services/storage/persistence.test.ts` | full-size chunked write/hydration, synchronous answer durability, revision conflict, quota detail, explicit stale-chunk/backup policy, atomic old-root preservation, failed-chunk cleanup, incomplete chunks |
| `services/storage/backup.test.ts` | complete v4 round-trip, chunk hydration, recovery copy, import of an older backup |
| `services/storage/serialQueue.test.ts` | settings writes serialize and continue after a failure |
| `data/settingsValue.test.ts` | missing vs corrupt settings JSON |

Run one suite while developing:

```bash
node --import ./scripts/ts-resolve.mjs --test services/engines/session.test.ts
```

## 3. Route and fixture checks

```bash
npm run test:surfaces   # tests/ui/route-parity.test.ts
npm run test:fixtures   # tests/ui/fixtures.test.ts
```

`test:surfaces` asserts the manifest has **56 surfaces / 24 routes**, that every
surface points at a known route and that no removed `/deck`, `/study`, `/quiz`,
`/discover`, `/library` shelf or `/streak` surface has returned.

`test:fixtures` validates the seeded browser fixture used by Playwright: bundled
word ids only, a v4 root with the expected counts, and no data outside the
course.

## 4. Playwright

```bash
npm run test:e2e
npm run test:e2e -- --grep "200%"
npm run test:flows
```

Config:

- Chromium for the full gate, viewport 390×844, dark scheme.
- `playwright.cross-browser.config.ts` adds Chromium and WebKit for the
  navigation/statistics smoke; it is separate so the full gate stays one browser.
  Firefox is out of scope for this project.
- `fullyParallel`, 4 workers by default (`PLAYWRIGHT_WORKERS`).
- 90s per test, 10s expect timeout.
- Screenshot diff threshold 2% for the committed statistics baselines.
- Each test owns its browser context and seeds `localStorage`; tests do not
  depend on order.

### Specs

| Spec | Tests | Protects |
| --- | ---: | --- |
| `a11y.spec.ts` | 58 | axe on 18 routes, accessible names, selected states, 44px targets, keyboard focus ring, 200% text |
| `flows.spec.ts` | 6 | Home → review → Results, reload resume, lesson denominator, practice, dictionary persistence, quota-failure session completion |
| `home-experience.spec.ts` | 10 | recommendation states and 320/1280 layout |
| `shell.spec.ts` | 9 | five tabs, Settings drill-down, deep links, refresh, back, 1440 rail, drawn tab icons, dock width/height contract |
| `tab-bar-gestures.spec.ts` | 5 | drag, cancel, release outside, RTL origin |
| `phase13.spec.ts` | 7 | session-write/reload race and post-session state; one responsive test per width |
| `quiz-result.spec.ts` | 3 | Results route, direct reload, empty state |
| `statistics.spec.ts` | 4 | stored totals, post-session update, empty and responsive |
| `skeleton.spec.ts` | 3 | launch skeleton variants, busy/decorative state and reduced motion |
| `practice.spec.ts` | 23 | all nine modes: full session, wrong/unanswered/leave paths, score, persistence, axe, full-width choice rows and badge containment, feedback deduplication, matching timer ownership, unseen-word introduction firewall |
| `lifecycle.spec.ts` | 2 | same-card reload with mode/scope/mistakes/score; Resume/Start new/Discard/Cancel replacement matrix |
| `startup.spec.ts` | 2 | both stores hydrate before a route mounts; five cold-load progress routes |
| `phase4.spec.ts` | 1 | day-level review allowance: 8 offered, 8 served, then the 20/20 limit panel |
| `phase5.spec.ts` | 2 | 16 overdue plus 8 due today reads 24 on Home, Review and the Today forecast; lesson answers earn no scheduled-review figures |
| `phase6.spec.ts` | 8 | v4 Settings ledger, persisted sound/TTS/whole-card/autoplay switches, Persian fallback, mute, autoplay-off silence, answer sounds and visible async failure |
| `tts-iphone.spec.ts` | 4 | speech on an iPhone: the utterance is issued inside the tap, a paused engine is resumed first, the settings preview reads front then back, and a muted profile still says nothing — under a modelled WebKit speech engine |
| `phase7.spec.ts` | 1 | a Metro preview removes a stale service worker and leaves no owned cache behind |
| `phase8.spec.ts` | 15 | 22-route axe/44px at 390 and 1440, 320/200% first-paint text, history and cold deep links, sheet focus/Escape/restore, RTL isolation, reduced motion, safe-area meta and landscape, corrupt root, empty states and keyboard rings |
| `phase9.spec.ts` | 1 | 1,000-word / 2,000-review history renders without rewriting it |
| `phase9-activation.spec.ts` | 5 | fresh install and stored library on FSRS-7, opt-out that survives reload, an incomplete switch, and the refusal copy |
| `phase9-scale.spec.ts` | 3 | IndexedDB writes and reads back 10,000 / 50,000 / 100,000 records |
| `phase9-storage.spec.ts` | 2 | chunks move to IndexedDB and read back after reload |
| `haptics-lab.spec.ts` | 10 | the interaction lab: switch states, previews and persistence |
| `haptics-preference.spec.ts` | 2 | the persisted haptics preference reaches the app |
| `interaction-navigation.spec.ts` | 2 | interaction settings survive navigation and the shell keeps its destinations |
| `practice-feedback.spec.ts` | 2 | the outcome is written in the option row; a wrong answer names the correct row |
| `review-start.spec.ts` | 4 | closing a practice run unblocks Review, an older build's run cannot swallow it, lesson replacement asks first, and nothing due is said plainly |
| **Total** | **194** | |

`tests/e2e/v4.ts` is the only seeding helper. It writes a valid v4 root with
reviewed/learning/due words so a test never depends on a previous test’s run.
Its `lessonReviews` option seeds lesson-source events without inflating
scheduled-review figures.

### Production boot and offline

`npm run test:boot` runs **34 tests against `dist/`**. Besides the launch and
deep link checks, it drives the real Settings → Offline switch, reloads while
online, cold-loads under a browser offline context, reloads `/home`, `/review`
and `/settings` from the cached shell with the network cut, checks that a non-app
file URL still gets the honest 503, turns the cache off and checks
registration/cache cleanup, bounds the runtime cache at 80 entries, checks
stale/standalone/iOS install states, and runs a two-build waiting-update flow
that removes the previous cache set. Its
`production-flow.spec.ts` adds three tests against the export: fresh install,
lesson/review/reload/Results/Statistics/Settings, a cold deep link and an offline
cold load. The full 194-test suite remains the dev-server gate because a few
specs use the development-only hydration seam and the dev-preview worker path.

### Practice modes

`practice.spec.ts` plays every mode in the 4.0 practice centre through the real
runner and bundled curriculum: Quick Recall, Reverse Recall, Spelling,
Listening, Word Matching, Fill in the Blank, Speed Challenge, Difficult Words
and Mixed Practice.

- Each mode completes every generated item and checks the Results score against
  the fixed denominator and the answers given.
- A second run checks a wrong first answer, an unanswered step that cannot be
  skipped, leaving/returning, a browser reload, and a manual Results visit
  before the last item.
- The v4 root must gain one practice summary and the expected mistake events;
  it must not gain review events, lesson completions or a changed scheduling
  field for any practiced word. Results survive a reload.
- One full-size test crosses the 512 KB root threshold and repeats the answer,
  reload and completion checks through the chunked save path. It reloads as
  soon as the next step is visible (no settle delay), so a deferred save fails
  the test.
- The choice-layout test now also asserts every option row spans the content
  column, each number badge stays inside its row at 100/150/200% text, and a
  correct answer is not printed twice in the feedback line.
- Spelling and Fill in the Blank are completed with the keyboard only. Matching
  asserts the English-column then Persian-column focus order. Axe runs on every
  practice session and every practice Results screen, not only `/practice`.
- The choice-layout spec starts Quick Recall, asserts the prompt and answer text
  are centered, the four option rows share the available height equally, and the
  phone session does not scroll. It then rechecks the same four options at
  844×390 landscape and at 200% text for horizontal clipping and 44px targets.

### Session lifecycle

`lifecycle.spec.ts` proves the resume behaviour by hand, not only in the engine:
it starts a B2 Quick Recall, answers one card wrong, reloads immediately after
the next card appears, and asserts the same card, mode, scope, index, answer
count, mistake list and running score come back with the Resumed marker. The
second test starts a scheduled review, leaves it, opens Practice, checks all
four replacement choices, resumes the review, then starts a new practice mode
and verifies the review produced no extra review event.

The matching test triggers a wrong pair and completes the round inside the old
520 ms error window, then selects a cell in the next round and waits past the
timer. The selection must remain active, proving the timer was cancelled.

### Accessibility checks

The suite is not only axe:

- `phase8.spec.ts` repeats axe and the 44×44 measurement on all 22 routes at
  both 390 and 1440, not only on the primary surfaces;
- every interactive control is measured for a 44×44 CSS px box;
- visible labels and accessible names are compared on Learn, Practice,
  Dictionary and Lesson;
- a keyboard run goes Home → review → Results → Home and asserts a 2px
  `rgb(124, 187, 255)` outline at every focus stop;
- 200% text is applied on six surfaces and checked for clipping/overflow;
- responsive widths 320/390/768/1024/1440 are checked on the primary surfaces.

The exhaustive Phase Eight geometry sweep is separate from Playwright because
it is too slow for every run:

```bash
node --import ./scripts/ts-resolve.mjs scripts/phase8-audit.mjs \
  --base=http://127.0.0.1:3107 --workers=8
```

It drives the exported production build through **22 routes × 8 widths × 3 text
scales = 528 cells**, setting the root font size before first paint and seeding
the real v4 root. It reports horizontal overflow, text clipped by a fixed box,
overlapping controls, undersized targets, and routes whose output is not
scrollable. The final Phase Eight run was **528/528, 0 failures**; the JSON
evidence is written under `audit/phase8/` (gitignored).

`npm run check:design` checks the token boundary: **clean (72 files)**, zero
violations. The former 45 route-level reports were fixed in the routes and v4
primitives rather than allowlisted. The guard's §10 component exceptions remain limited to the
documented shared focus/rim/sheet primitives; no route exception list exists.

`npm run perf` is the Phase Nine production-build harness. It serves `dist/`,
seeds a 1,000-word / 2,000-review history before the bundle runs, and records
startup, session, answer and statistics medians in
`audit/phase9-performance.json` (gitignored). The method, before/after table and
bundle numbers are in [`audit/performance-report.md`](audit/performance-report.md).

## 5. Build verification

```bash
npm run build:web
npm run deploy:prepare
npm run serve:dist
```

`build:web` writes `dist/` and stamps `dist/sw.js` plus `dist/sw-meta.json` with
a content-derived cache version and the exact precache list. `deploy:prepare`
copies the tree and rejects an unstamped worker; it no longer injects a version.
`serve:dist` serves it with the SPA fallback for a local production check. The
release report’s JS/CSS/file counts come from `stat` and `find` on this output,
not from a bundler estimate.

## 6. What is not covered

- **Chromium and WebKit** ran a 13-test navigation/statistics smoke against the
  export (26/26), not the full suite. WebKit desktop is not iOS Safari.
- **Native Android/iOS** apps are not part of the web/PWA release and are not
  run in this repository. The migration test uses a Node storage double and
  validates the web path.
- **A real screen reader** (VoiceOver/TalkBack/NVDA) was not driven. Axe,
  accessible-name checks and keyboard navigation are the automated evidence.
- **Browser pinch zoom** is not simulated; 200% is CSS text scaling.
- **Practice audio output** is not acoustically verified in headless Chromium.
  The Listening route, play control, scoring and persistence are covered.
- **Persian free-text comparison** is table-tested at the engine boundary;
  browser choice and matching items compare stable ids, so no browser IME test
  is claimed. `answerMatches()` is the single dispatch point and the table
  covers Arabic-keyboard letters, ZWNJ, tatweel, digits and diacritics.
- **Mid-round Matching selections** are local to the screen. Leaving or
  reloading before the round submits preserves the v4 session, but resets the
  selected/matched pairs; no answer record exists until the round submits.
- **Speed Challenge** is a six-question fluency drill and its copy makes no
  clock claim. Time pressure is not implemented, so it is neither promised nor
  claimed as verified.
- **Service-worker offline** is covered in Chromium production boot, including a
  genuine browser network cut. Real iOS Safari installation was not performed;
  its guidance is tested with an iPhone Safari user agent. The runtime cache is
  bounded by entry count, and fonts or pronunciation audio are cached only
  after a page uses them.
- **Performance** is compared by exported bytes, not by device runtime. See
  [audit/final-report.md](audit/final-report.md).
