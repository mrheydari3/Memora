# Memora v4 repair plan

Baseline: `2cca58c2d555d1f900392522d3a01cb380f9a2b6`
Branch: `repair/v4-audit`
Plan owner: audit/repair pass
Production policy: **no production deployment or publish in this pass**. A local
production export and, at most, an explicitly authorized preview are the limit.

The register is the authority for individual bug evidence:
[bug-register.md](./bug-register.md). This plan sequences the work, records
dependencies, and states what will count as done. Gate counts inside a phase
outcome are historical at that phase's commit; the final Phase Ten table is the
current result.

## Principles

1. Preserve Nocturne Focus, English UI, Persian RTL content, word ids, user
   progress, and local-first behavior.
2. Do not remove functionality or weaken assertions to obtain green tests.
3. Reproduce or establish control-flow evidence before changing behavior.
4. Make the smallest reliable change; add a regression test where practical.
5. Separate audit facts from inferred risks and from device/browser boundaries.
6. Do not deploy to production. A preview is optional and requires explicit
   authorization.

## Priority model

| Priority | Meaning | Examples |
| --- | --- | --- |
| P0 | Data loss, unsafe migration, or production startup cannot be trusted | BUG-01, 02, 06, 18, 28, 29, 34 |
| P1 | Learning/session behavior or stated recovery behavior is wrong | BUG-03, 04, 08, 09, 12, 13, 15, 25, 32 |
| P2 | Trust, settings, accessibility, or PWA correctness | BUG-05, 07, 10, 14, 16, 17, 19, 21, 22, 23, 26, 27, 30, 31, 33 |
| P3 | Cleanup, documentation, low-risk test debt | BUG-11, 20, 24, 35, 36 |

## Phase One — Deployment and production startup

**Scope:** BUG-01, BUG-02, BUG-34. Remove the Phase One test-environment
failure where it is a stale assertion (the boot spec), not an application
defect.

### Work

1. **BUG-01 — explicit Vercel contract**
   - Pin install (`npm ci`), build (`npm run build:web`), and output (`dist`) in
     `vercel.json`.
   - Keep extensionless SPA rewrites; do not rewrite asset paths.
   - Declare the supported Node engine range in `package.json`.
   - Validate the production export and deployed-bundle file set locally.
2. **BUG-02 — centralized startup**
   - Load Settings and Learning once from the root startup controller.
   - Mount routes only after both are loaded; never expose the writable default
     learning store as a recovery path.
   - Expose Loading, Ready, Error, and Recovery. Add a bounded startup timeout.
   - Retry both stores from the recovery action.
   - Remove render-body hydration calls from course-detail routes while the gate
     is introduced.
   - Keep the existing launch skeleton visual and the real content hand-off.
3. **BUG-34 — real automated startup**
   - Remove the `navigator.webdriver` bypass and the `?boot=1` escape hatch from
     `public/index.html`.
   - Make the boot test exercise `/home` normally.
   - Update browser helpers to wait for the real launch layer before interacting.
   - Update the stale boot assertion to current v4 Home copy.
   - Do not replace the production static boot with a test-only remove call.

### Dependencies

- BUG-01 is independent.
- BUG-02 depends on understanding the existing Settings and Learning errors; it
  must not claim to fix BUG-04 (cached migration retry).
- BUG-34 must land with test-helper updates or the e2e suite will interact with
  the launch layer.

### Risks

- Root hydration increases startup work on every route, including Settings. It
  is the correct safety trade-off but must be measured.
- The real launch hold will slow automation by roughly three seconds per load;
  tests must wait on state, not hard-coded sleeps.
- A failed migration remains retry-cached until Phase Two; the recovery screen
  must not promise a retry that cannot work.
- Removing the bypass exposes the fake boot claims (BUG-33); do not silently
  reinterpret that fix as solving BUG-33.

### Acceptance

- `vercel.json` declares install, build, output, and SPA behavior; `package.json`
  declares the supported Node engine.
- Cold load waits for both Settings and Learning; no route renders default
  learning state on a cold load.
- Startup failure shows a visible error with actionable recovery and does not
  mount the app.
- Startup timeout ends in the error state rather than indefinite skeleton.
- Boot suite passes against the production export without a webdriver/query
  bypass.
- Full Chromium e2e still passes; no test-only storage bypass was added.
- Local production export and `deploy:prepare` pass.
- No production deploy or publish.

### Outcome (completed)

| Work | Commit | Evidence |
| --- | --- | --- |
| Audit docs | `def81a5` | `repository-audit.md`, `bug-register.md`, this plan |
| BUG-01 | `f9c844e` | deployment spec passes; build and `deploy:prepare` pass |
| BUG-02 | `9600f18` | `startup.spec.ts` passes; full e2e 86/86; boot 6/6 |
| BUG-34 | `dbef49f` | normal boot URL, no webdriver/query bypass, 6/6 boot |

Final Phase One gates: `tsc` exit 0; unit 319/319; surfaces 11/11;
fixtures 13/13; design clean (61 files); e2e 86/86; boot 6/6; build 87 files /
15,512,906 bytes (JS 2,814,746; CSS 12,205); `deploy:prepare` 5,198,209 bytes /
32 files. These are local results; no Vercel hosted build was run, so BUG-01’s
hosted outcome remains explicitly unverified.

BUG-04 is not fixed by the retry action: a failed migration promise remains
cached. The startup screen therefore does not claim that Retry repairs migration
state. BUG-33, BUG-35, and BUG-36 remain outside Phase One.

## Phase Two — Storage, migration, and data integrity

**Scope:** BUG-04, 05, 06, 18, 19, 27, 28, 29.

1. Make failed migration attempts retryable without racing a second migration.
2. Serialize settings writes and merge concurrent partial updates.
3. Add a versioned backup that includes every v4 learning field and migration
   metadata; add validated restore with confirmation.
4. Add a durable write/flush path for answer-triggered saves and test immediate
   reload.
5. Replace silent backup pruning with an explicit, safe quota policy; preserve
   recovery data where possible.
6. Distinguish missing, corrupt, unsupported, and valid settings/root data.
7. Reject newer/unsupported roots with a recovery state; never migrate over
   them.
8. Add cross-tab coordination (`storage` event, lock, or revision token) and
   test two tabs.

**Dependencies:** Phase One startup gate; backup/restore design before changing
migration behavior.

**Risks:** any storage change can destroy user progress. Every migration/restore
path needs a fixture and rollback test. Do not delete legacy keys.

**Acceptance:** backup round-trip includes all required fields; corrupt and
unsupported roots remain untouched; failed migration retry is bounded and
recoverable; immediate reload test passes; two-tab conflict test fails the
unsafe path and passes the chosen strategy; quota path is visible and tested.

### Outcome (completed)

| Work | Commit | Evidence |
| --- | --- | --- |
| BUG-04 | `ae39452` | failed attempt is cleared; retry reaches a usable v4 root |
| BUG-05 / corrupt settings | `8c614c0` | serialized settings writes; corrupt JSON preserved and warned |
| BUG-06 / BUG-27 backup | `a729b4f` | v4 backup round-trip, chunk hydration, v3 import, restore recovery copy |
| BUG-18 / BUG-19 / BUG-29 | `89c7ff5` | synchronous answer save, explicit quota trim order with notice, revision conflict + storage-event adoption |
| BUG-28 | `1f47562` | corrupt and version-5 roots preserved; migration refuses them |

Final Phase Two gates: `tsc` exit 0; unit **334/334** (was 319); surfaces
**11/11**; fixtures **13/13**; design clean (**61 files**); e2e **86/86**; boot
**6/6** after a fresh `build:web`; `build:web` exit 0. No production deploy or
publish was performed.

The register describes BUG-27 as corrupt-settings handling while this plan
groups it with backup integrity; both were required, so both were implemented.
The quota policy trims only orphaned progress generations and the stale temp
root first, then prunes the v3 backup and reports that trim. Cross-tab
coordination uses a revision on the root plus the `storage` event; no
BroadcastChannel or new dependency was added.

## Phase Three — Session lifecycle

**Scope:** BUG-03, 09, 11, 12, 24, 25.

- Implement explicit IDLE → INITIALIZING → ACTIVE → PAUSED → RESUMING →
  COMPLETED states.
- Protect active sessions from replacement; offer Resume/Start New/Discard/
  Cancel.
- Track active duration, not wall-clock duration.
- Restore index, answers, feedback, matching state, and timers safely.
- Cancel matching timers on step changes.
- Add route-level loading guards and tests for cold-start routes.
- Preserve the current centered full-height choice layout.

**Acceptance:** replacement test, paused-duration test, fast matching round test,
cold-load route tests, duplicate answer/rate tests, and reload/resume tests all
pass.

### Outcome (completed)

| Work | Commit | Evidence |
| --- | --- | --- |
| BUG-03 / BUG-12 / BUG-25 | `ac297f0` | active sessions cannot be replaced; Resume/Start new/Discard/Cancel on every entry point; hydrated practice scope; route-level guards |
| BUG-09 / BUG-24 | `ac297f0` | active-interval clock, local-day study entries, matching timer ownership |

Final Phase Three gates: `tsc` exit 0; unit **336/336** (was 334); surfaces
**11/11**; fixtures **13/13**; design clean (**62 files**); e2e **91/91** (was
87); boot **6/6**; `build:web` exit 0.

The new browser coverage is `lifecycle.spec.ts` (resume of the same card with
mode, B2 scope, position, mistake list and score; and the replacement-choice
matrix) plus the rapid matching timer test and the five-route cold-load test.

BUG-11 is **not** reopened. All three named course-detail routes already call
`load()` from `useEffect`; a Phase Three audit of every `void load()` call site
found all of them inside effects, so no fix was invented. BUG-24 was conditional
because it required a wrong pair and a new round/selection inside the 520 ms
error window; that exact sequence is now the browser regression test.

## Phase Four — Learning engine and FSRS

**Scope:** BUG-08, 10, 22.

- Make the daily review limit a day-level allowance.
- Keep practice exposure separate from introduction and scheduled review.
- Use one count for Review UI and session size.
- Audit FSRS interval previews against actual outcomes, overdue handling, empty
  pools, invalid ids, and Persian normalization.
- Preserve all word ids and historical memory parameters.

**Acceptance:** multi-session limit, practice-on-unseen-word, display/session
size, FSRS interval, empty-pool, and malformed-session tests pass.

### Phase Four outcome

**BUG-08 is fixed.** `reviewPlan()` now counts scheduled `review` events on the
local day, subtracts them from `dailyReviewLimit`, and returns the due total,
the allowance, the session size and the exact ids. `buildReviewSession()`,
`overview()`, Home and the Review screen consume that one plan. With 24 due and
12 done at a limit of 20, the screen offers 8, the built session has 8 steps,
and the runner serves 8; a second visit at 20/20 shows the limit-reached panel
with the remaining 16 still queued.

**BUG-10 is fixed.** Unscored practice answers now update only exposure and
mistake counters. They do not assign `introducedAt`, do not report a first
introduction, do not increment `newByDay`, and do not call FSRS. An unseen word
keeps a `New` record with no reps, stability or difficulty. The browser test
runs Quick Recall from an empty root and proves the persisted introduction and
new-word state stay empty while exposure increments.

**BUG-22 is fixed.** The displayed count, primary button, due-queue meta and
session builder all read the same `reviewPlan().sessionSize`. The scheduler was
also audited: at one instant every preview due equals the due produced by that
grade; a New card gives `1m`/`6m`/`10m`/`7d`; an overdue Review card keeps its
introduced date and history; unknown ids are excluded from the queue; an empty
pool returns no session; and corrupt states, dates, stability or difficulty are
sanitised instead of throwing. Retention remains **0.90** and the learning
steps remain **`1m`/`10m`**; no scheduler parameter was retuned.

**Persian normalization is fixed at the answer boundary.** `answerMatches()` is
the single dispatch point: Persian-script answers use `normalizeFa()`, and the
choice fallback uses the same comparison. The table proves equality for `ي/ی`,
`ى/ی`, `ك/ک`, `أ/ا`, `إ/ا`, `آ/ا`, `ة/ه`, `ۀ/ه`, ZWNJ insertion/removal,
tatweel, Arabic-Indic/Persian digits and harakat/superscript alef. It keeps
`ک/گ`, `ب/پ`, `ز/ژ`, `ع/غ`, `ه/ح`, different vowels, different digits,
singular/plural and English words distinct. Word ids and stored text are
untouched.

**Already correct at baseline:** the FSRS-6 preset was already 0.90 with
`1m`/`10m` and `10m` relearning; preview-to-actual due dates already matched at
one instant; the choice and matching distractors already used the shared
Persian/English normalizers; and the review queue already excluded `New` cards.
The gap was the separate count derivation, practice's shared introduction path,
and unguarded corrupt records — not the FSRS parameters.

Final Phase Four gates: `tsc` exit 0; unit **351/351** (was 336); surfaces
**11/11**; fixtures **13/13**; design clean (**62 files**); e2e **93/93** (was
91); boot **6/6**; `build:web` exit 0. New browser coverage is `phase4.spec.ts`
(the 8-of-20, then 0-at-20 allowance) and the unseen-word practice test.

## Phase Five — Statistics and intelligence

**Scope:** BUG-30, 31, 32.

- Replace fixed-millisecond streak arithmetic with calendar-day keys.
- Separate scheduled-review accuracy/achievements from lesson answers.
- Include overdue work in the actionable forecast.
- Test Europe/Berlin DST transitions and other zones.
- Preserve the existing stats UI except where copy must match corrected data.

**Acceptance:** DST tests pass in both directions; lesson-only events do not earn
scheduled-review achievements; overdue forecast test passes; existing stats e2e
still passes.

**Outcome (5719dbd):** BUG-30, BUG-31 and BUG-32 are fixed. Streaks use local
date keys with `addLocalDays`; a studied day increments, a missing day breaks
the run, and a normalized `streakSkips` day bridges the gap without adding to
the count. Lesson and practice answers still make a study day but never enter
scheduled-review totals, accuracy, activity or achievements. The Today forecast
bucket is `reviewPlan.due`, the same call behind Home and Review, so 16 overdue
plus 8 due today reads 24 in all three places.

Final Phase Five gates: `tsc` exit 0; unit **358/358** (was 351); surfaces
**11/11**; fixtures **13/13**; design clean (**62 files**); e2e **95/95** (was
93); boot **6/6**; `build:web` exit 0. New coverage is `phase5.spec.ts` and the
expanded engine statistics suite. Phase Six still owns the obsolete Settings
ledger and TTS/audio/haptics work.

## Phase Six — Settings, TTS, audio, haptics

**Scope:** BUG-07, 20, 21, 23.

- Wire every TTS control through one settings-aware controller.
- Respect rate, language, autoplay, mute, and whole-card preference.
- Surface async audio failures without unhandled rejections.
- Replace obsolete v3 Settings statistics with truthful v4 facts.
- Keep haptics repair mode documented and disabled until platform verification.

**Acceptance:** functional TTS settings test, async failure test, accurate
Settings ledger test, and no regression to accessibility.

**Outcome (1303321):** BUG-07, BUG-21 and BUG-23 are fixed; BUG-20 remains
intentional. Every production speaker uses one settings-aware TTS controller.
TTS off means no utterance, the front/back language selects the matching
installed voice, whole-card and auto-play follow their switches, and a missing
Persian voice is shown rather than replaced with English. Answer cues use the
existing `assets/sfx` files and do nothing when sound is off. Settings now
reports v4 Words, Lessons and Due instead of the v3 Cards/Decks/Scheduler
ledger. The haptics switch stays visibly locked in repair mode with the saved
preference intact; no Settings line claims it is active.

Final Phase Six gates: `tsc` exit 0; unit **368/368** (was 358); surfaces
**11/11**; fixtures **13/13**; design clean (**62 files**); e2e **102/102** (was
95); boot **6/6**; `build:web` exit 0. New coverage is `phase6.spec.ts`, the
TTS controller suite and the sound-effect safety suite. Phase Seven subsequently
delivered the service-worker lifecycle, cache policy, install detection and
UI-driven offline controls.

## Phase Seven — PWA and offline

**Scope:** BUG-13, 14, 15, 16, 17, 26, 35, 36.

- Centralize service-worker lifecycle and expose registration/cache state.
- Remove duplicate registration.
- Restrict cache/registration deletion to Memora ownership.
- Bound runtime cache with an eviction policy.
- Derive cache identity from the build and test upgrade.
- Correct install detection and Safari guidance.
- Drive the real `/settings/offline` controls in tests.

**Acceptance:** registration failure UI, foreign-cache preservation, bounded
cache, shell upgrade/offline, install-status, and UI-driven offline tests pass.

**Outcome (7ec02b3):** all eight entries are fixed. One boot-level lifecycle
owner observes the saved switch; the Offline screen reports only an observed
worker and shell cache. Registration is scoped to `/sw.js`, cache ownership is
recorded in IndexedDB, the runtime cache is capped at 80 entries, and only
superseded owned names plus the two exact pre-v4 names are removed. The build
stamps a content-derived cache version and full precache list; a new worker
installs completely and waits until the next launch, then the app reloads once.
Install state comes from the current display mode, a prompt appears only for a
live `beforeinstallprompt`, and Safari’s Share-sheet hint appears only on iOS
Safari and remembers dismissal. Offline navigation by exact URL means an
unvisited route returns a styled 503 instead of an unrelated shell.

The baseline BUG-35 entry was wrong to claim that Phase One had already moved
the boot test off `/offline`; the file still used that nonexistent route. It was
corrected here rather than inventing a separate defect.

Final Phase Seven gates: `tsc` exit 0; unit **377/377** (was 368); surfaces
**11/11**; fixtures **13/13**; design clean (**62 files**); e2e **103/103** (was
102); boot **15/15** (was 6); `build:web` exit 0. New coverage includes
`offline-core.test.ts`, the worker build tests, three boot specs and the
development-preview e2e. Remaining limits are Chromium-only verification, no
real iOS Safari install, and an entry-count rather than byte-count cache budget.

## Phase Eight — UI/UX and accessibility

- Audit every route at 320/375/390/430/768/1024/1440/1920 and 100/150/200% text.
- Verify navigation/history, deep links, sheets, focus, RTL, reduced motion,
  safe areas, keyboard, and empty/error/recovery states.
- Preserve the approved centered choice layout, typing layout, and matching grid.
- Keep 44px targets and zero axe violations.

**Acceptance:** route matrix, zoom/clipping checks, keyboard flow, and axe suite
pass without weakened assertions.

**Outcome:** the exported production build was driven through the complete
matrix: 22 routes × 8 widths (320–1920) × 3 text scales (100/150/200%) = **528
cells**. A purpose-built harness seeds the real v4 root and sets the root font
size before first paint. The first pass reported **20 failures**, but its
pre-paint scale application was not reliable. After making that deterministic,
a targeted Home run added **10 failing cells** (the app-bar scroll leak and the
overdue chip) and the full sweep found **21 more** on six other surfaces at
320/375/390/430 and 150/200%. All were fixed; the final run is **528/528, 0
failures**.

Real defects fixed rather than waived:

- the Today goal badge and the 320px overdue chip could sit outside the phone
  viewport at large text;
- the hidden large-text page heading leaked its scroll height into the app bar;
- Learn and Level unit rows squeezed due/complete badges and split metadata
  mid-word; they now stack at large text;
- the Profile greeting and the Practice/Statistics long tags overflowed;
- Statistics labels broke inside words at 200%; they use one full-width row
  per statistic when text is large;
- the 404 page was a fixed, non-scrollable frame that clipped at 200%;
- a TTS failure widened the session action row and pushed Saved off-screen.
  Session, Home and Word now put the message in an in-flow alert below the
  action row; header-only controls keep a compact icon-attached notice;
- axe found two accessible-name/content mismatches (Word of the day and
  Profile “See all”), both corrected without hiding visible text;
- the exported document now opts into `viewport-fit=cover`, screens carry
  left/right safe edges and fixed footers carry the bottom inset.

Navigation/history, cold deep links (lesson, word, session, Settings
subpage), tab restoration, sheet focus trap/initial focus/Escape/return and
background scroll lock, Persian RTL isolation and punctuation, reduced motion,
44px targets on all 22 routes at 390 and 1440, zero axe violations at both
widths, and corrupt-root preservation with a retry were verified in
`tests/e2e/phase8.spec.ts`. The approved choice rows, typing layout, matching
grid, centered session cards and Nocturne Focus palette/type/tab bar were not
changed.

Final Phase Eight gates: `tsc` exit 0; unit **377/377**; surfaces **11/11**;
fixtures **13/13**; design clean (**62 files**); e2e **118/118** (was 103);
boot **15/15**; `build:web` exit 0. Chromium cannot emulate a real iOS notch or
home-indicator `env()` value, so safe-area evidence is the exported meta tag,
the inset code path, and a no-overflow 844×390 landscape check; real-device
safe areas remain unverified. The floating tab bar intentionally overlays
mid-scroll content; end-of-scroll clearance keeps every control reachable.

## Phase Nine — Performance and architecture cleanup

**Scope:** BUG-33 plus the repository audit findings.

- Replace predetermined boot success claims with neutral copy or measured state.
- Reconcile `public/index.html` with `app/+html.tsx`.
- Resolve the duplicate prototype engine tree and stale v3 audit scripts.
- Remove the tracked generated zip only after dependency/history analysis.
- Measure current startup, parsing, session responsiveness, and large-history
  statistics before claiming a speedup.
- Set budgets from measurements, not estimates.

**Acceptance:** boot copy is truthful; one document source is documented; large
history performance has current numbers; no generated archive remains in the
source tree; no production behavior removed.

**Outcome (2026-12-06):** met. Boot copy is neutral and readiness-driven;
`app/+html.tsx` was deleted after an identical export hash proved it unused;
startup measured 3,476 → 1,656.5 ms and the large 1,000-word/2,000-review
fixture stayed at 33–83 ms for Statistics/session/answer; `Memora-design-fix.zip`
is removed and ignored. The prototype is quarantined rather than deleted. Full
method, bundle numbers and per-file deadness evidence are in
[`performance-report.md`](performance-report.md).

## Phase Ten — Comprehensive regression

Run, on the final tree:

```bash
npm ci
npx tsc --noEmit
npm test
npm run test:surfaces
npm run test:fixtures
npm run check:design
npm run build:web
npm run test:e2e
npm run test:boot
```

Browser tests should cover the exported production build. The normal e2e gate
drives the dev server (two specs require its hydration seam);
`tests/boot/production-flow.spec.ts` drives the export through the real flows.
Firefox and WebKit are installed locally and run a navigation/statistics smoke.
A real iOS Safari/PWA run is still unavailable. Every confirmed bug needs a
regression test or a documented reason why one is impractical.

**Acceptance:** all runnable gates pass; failures are reported with their exact
blocker; no test is skipped to hide a defect; no success is claimed for an
unrun browser/device; no deploy.

### Outcome (2026-12-06)

`npm ci` was run from the committed lockfile on the pushed tree, then every gate
was run on that install. Playwright's browser binaries are not npm dependencies;
they were installed into the config's local path before the boot suite. The
first boot attempt failed only because those binaries were absent; after the
install it passed 18/18.

| Gate | Result |
| --- | --- |
| `npm ci` | exit 0; 643 packages |
| `npx tsc --noEmit` | exit 0 |
| `npm test` | 374 core + 3 service-worker = **377/377** |
| `npm run test:surfaces` | **11/11** |
| `npm run test:fixtures` | **13/13** |
| `npm run check:design` | clean, **61 files** |
| `npm run test:e2e` | **119/119** on Chromium |
| `npm run test:boot` | **18/18** on the exported build |
| `npm run build:web` | exit 0; 90 files, 15,744 KiB |
| `npm run deploy:prepare` | exit 0; 35 files, 5,248 KiB |
| Firefox/WebKit smoke | **22/22** (11 each) |
| Production flow spec | **3/3** |

The full production e2e run was also attempted for evidence: 112/119 passed.
Four failures were 4-worker contention against the static server and passed
individually; three were specs that assert development-only behavior (two use
the `memora:test:hydrate-delay` seam, one asserts that a Metro preview removes a
service worker). Those are recorded in
[`regression-report.md`](regression-report.md), not treated as product passes or
product defects. No test was skipped, weakened or deleted in the gate.

## Release boundary

This pass does **not** authorize a production deployment. A local export plus
the deploy-preparation check is the maximum without explicit approval. The
decision is in [`release-readiness.md`](release-readiness.md): the branch is a
**go for merge review**, not a deploy authorization. A real iPhone/Safari/PWA
run and an explicit owner merge/deploy decision remain outside this branch.

## Current next task

None in the audit. The owner decides whether to merge `repair/v4-audit` into
`main` and, separately, whether to deploy. Do not tag or publish automatically.
