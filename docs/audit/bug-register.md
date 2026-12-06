# Memora v4 bug register

Baseline: `2cca58c2d555d1f900392522d3a01cb380f9a2b6`
Final tree: `27c0dec93328ac810d5201a6ba3f8d5ff840ff48` plus the Phase Ten
regression commits. Status in this document is the **final Phase Ten
classification**, not the Phase Zero baseline.

Status vocabulary:

- **FIXED** — implementation and regression evidence exist on this branch.
- **INTENTIONAL** — deliberate product/engineering behavior, disclosed in the UI.
- **NOT REPRODUCIBLE** — inspection or an attempted reproduction did not find the
  claimed behavior.
- **CONDITIONAL-OPEN** — reproducible only under a stated condition, with the
  condition still open. There are none at Phase Ten.

## Final classification summary

| Status | Count | Bug IDs |
| --- | ---: | --- |
| FIXED | 34 | 01–10, 12–19, 21–36 |
| INTENTIONAL | 1 | 20 |
| NOT REPRODUCIBLE | 1 | 11 |
| CONDITIONAL-OPEN | 0 | — |
| **Total** | **36** | |

Severity is a delivery priority, not a claim about exploitability: **Critical**
means data loss or an unusable production path; **High** means a stated learning,
recovery, or safety behavior is wrong; **Medium** means a functional or trust
defect with a workaround; **Low** means documented cleanup or a deliberate
limitation.

## Phase Ten result

All 36 entries were reconciled against the current code and the final gates on
2026-12-06. There are **34 fixed, one intentional, one not reproducible, zero
conditional-open**. Phase Ten re-ran the implementation and regression evidence
for BUG-01, BUG-02 and BUG-34, which the baseline had left `CONFIRMED` even
though Phase One had implemented them; that stale classification is corrected
here. Every fixed entry names the commit that closed it. BUG-11 was not
reproduced by inspecting every `void load()` call site, and BUG-20 remains a
disclosed product choice, not a defect.

Verification counts quoted inside an entry are the counts at that entry's
commit, not the Phase Ten totals. The current totals on `main` are unit 377,
surfaces 11, fixtures 13, design 62 files, e2e 121, boot/production flow 18, and
Firefox/WebKit smoke 22; the e2e total rose from 119 with the Phase Ten icon and
dock contracts. The Phase Ten measurements are in
[regression-report.md](regression-report.md).

## Register

### BUG-01 — Incomplete Vercel build configuration

- **Severity:** High
- **Status:** FIXED
- **Affected:** `vercel.json:1-9`, `package.json`, `docs/deployment.md`
- **Reproduction:** Inspect `vercel.json`; it contains only a rewrite. Run a
  Vercel build with no project-level build command and observe that the
  repository does not declare install command, build command, output directory,
  or a Node constraint.
- **Expected:** a reproducible Vercel build contract: deterministic install,
  explicit Expo web export, `dist` output, SPA rewrites, and a supported Node
  line.
- **Actual:** Vercel must infer the framework and output; `package.json` has no
  `engines` field. The rewrite does route deep links, but the build contract is
  not pinned.
- **Root cause:** deployment configuration was treated as a hosting detail
  rather than a checked source file.
- **Implemented solution:** `f9c844e` adds an explicit Vercel contract and a
  Node engine constraint.
- **Regression test:** `tests/boot/deployment.spec.ts` plus the production export
  and deep-link checks.
- **Verification:** Phase Ten clean install and boot **18/18** pass, including the
  deployment assertions; `npm run build:web` and `npm run deploy:prepare` pass
  on the final tree. No production Vercel deployment is authorized.
- **Remaining limitation:** Vercel's hosted build was not run without project
  credentials.

### BUG-02 — Fragmented application initialization

- **Severity:** High
- **Status:** FIXED
- **Affected:** `app/_layout.tsx:55-84`, `app/(tabs)/home.tsx:62-72`,
  `app/(tabs)/review.tsx:32-39`, `app/(tabs)/practice.tsx:73-81`,
  `app/session.tsx:43-69`, `app/level/[code].tsx:31-35`,
  `app/unit/[id].tsx:28-33`, `app/lesson/[id].tsx:25-33`
- **Reproduction:** Cold-load `/practice` or `/review`; the root waits only for
  Settings, then each route calls `load()` independently. Some routes render
  default state before learning hydration; level/unit/lesson call `load()` in
  the render body.
- **Expected:** one startup controller coordinates Settings and Learning,
  exposes Loading/Ready/Error/Recovery, and never mounts a writable route against
  the empty default store.
- **Actual:** hydration is scattered across at least sixteen routes. There is no
  coordinated error or recovery state and no startup timeout.
- **Root cause:** incremental route migration left each screen responsible for
  its own store lifecycle.
- **Implemented solution:** `9600f18` moves both store loads into the root
  startup gate, prevents route mounting until both succeed, and adds a timed
  error/retry state.
- **Regression test:** `tests/e2e/startup.spec.ts` holds hydration open in the dev
  harness and checks that no route body exists before the gate opens; the boot
  suite exercises real cold tabs and deep links under 4× CPU.
- **Verification:** Phase Ten clean install: `tests/e2e/startup.spec.ts` passes;
  full e2e **119/119**; production boot **18/18**; `npx tsc --noEmit` and
  `npm test` pass.
- **Remaining limitation:** the dev-only hydration seam is what makes the
  mid-hydration paint observable; production is verified by the boot deep-link
  tests and the production-flow spec.

### BUG-03 — Active sessions can be overwritten

- **Severity:** High
- **Status:** FIXED
- **Affected:** `store/useLearningStore.ts:118-136`,
  `app/(tabs)/practice.tsx:93-97`, `app/(tabs)/review.tsx:50-52`,
  `app/lesson/[id].tsx:58-65`
- **Reproduction:** Start a review, leave the session, open Practice, and start
  Quick Recall. The persisted review session is replaced without a Resume/New
  choice.
- **Expected:** an active session is protected; starting another mode offers
  Resume, Start New, Discard, or Cancel.
- **Actual:** `startLesson`, `startReview`, and `startPractice` all commit a new
  session without checking `state.session`; only the same lesson is protected.
- **Root cause:** session replacement is a UI policy gap in the store actions.
- **Implemented solution:** `ac297f0` makes `startLesson`, `startReview` and
  `startPractice` refuse an active session, and every affected entry point
  (Review, Practice, Lesson, Difficult Words) renders Resume session, Start
  new, Discard session and Cancel before replacing it. Discard retires only the
  stored session; it never records a completion or review.
- **Regression test:** `tests/e2e/lifecycle.spec.ts` starts a review, opens
  Practice, checks all four choices, resumes the review, then starts Quick
  Recall and verifies the practice session replaced it without adding reviews.
- **Verification:** `tsc` exit 0; unit 336/336; e2e 91/91; boot 6/6.
- **Remaining limitation:** a new session can still be started from Results if
  no session is active; that is the intended path. The current build has level
  scopes, Difficult Words, lessons and reviews, not deck practice.

### BUG-04 — Failed migration promise prevents retry

- **Severity:** High
- **Status:** FIXED
- **Affected:** `services/storage/appMigration.ts:44-54`,
  `store/useLearningStore.ts:93-115`
- **Reproduction:** Make `ensureV4Root` fail, then retry loading in the same page.
  `inFlight` returns the same resolved `failed` result forever.
- **Expected:** a failed migration can be retried after the cause is corrected.
- **Actual:** the failure is cached for the process; only the test reset hook
  clears it.
- **Root cause:** the “one attempt per process” guard also caches failures.
- **Implemented solution:** `ae39452` clears the cached attempt when a migration
  result fails, without clearing a successful attempt.
- **Regression test:** `services/storage/appMigration.test.ts` fails once, retries
  through the injectable migration, and reaches a usable v4 root.
- **Verification:** unit suite passes; retry path exercised twice in one process.
- **Remaining limitation:** retry/backoff policy is still not defined.

### BUG-05 — Concurrent settings updates overwrite each other

- **Severity:** Medium
- **Status:** FIXED
- **Affected:** `store/useSettingsStore.ts:51-55`
- **Reproduction:** Dispatch two partial updates from the same rendered settings
  snapshot in quick succession. Both write a full settings object; the later
  write wins.
- **Expected:** serialized or merged updates.
- **Actual:** last writer wins and can silently lose the other change.
- **Root cause:** no settings write queue or revision check.
- **Implemented solution:** `8c614c0` merges each partial update against the
  current in-memory settings and serializes the writes.
- **Regression test:** `services/storage/serialQueue.test.ts` proves a later
  write starts after the previous one and still runs after a failure.
- **Verification:** unit suite passes.
- **Remaining limitation:** a failed write is visible as a Settings warning but
  is not retried automatically.

### BUG-06 — Backup export excludes v4 learning progress

- **Severity:** Critical
- **Status:** FIXED
- **Affected:** `app/settings/index.tsx:45-97`,
  `services/storage/appMigration.ts:17-42`
- **Reproduction:** Export a backup from Settings after completing v4 lessons or
  reviews. Inspect the JSON; it contains v3 decks/cards/log fields but no
  `learning.memory`, `learning.reviews`, bookmarks, lessons, practice, mistakes,
  active session, study log, `lastResult`, or `newByDay`.
- **Expected:** a versioned backup contains v4 progress, settings, migration
  metadata, and legacy data needed for restore.
- **Actual:** the primary v4 progression is omitted; the snapshot is loaded once
  at mount and can also be stale.
- **Root cause:** the export path was retained from the v3 backup UI.
- **Implemented solution:** `a729b4f` exports a versioned v2 v4 root with every
  learning field (hydrating chunks first) and restores it after preserving the
  old root under a recovery key. Version-1 v3 exports remain readable.
- **Regression test:** `services/storage/backup.test.ts` round-trips memory,
  reviews, bookmarks, lessons, practice, mistakes, an active session, study log,
  lastResult, newByDay and legacy data, and covers a chunked root.
- **Verification:** unit suite and `tsc` pass; restore path exercised in tests.
- **Remaining limitation:** fields beyond the current `StorageV4` schema are not
  validated independently during import.

### BUG-07 — TTS ignores global preferences

- **Severity:** High
- **Status:** FIXED
- **Affected:** `components/v4/index.tsx:542-566`, `services/tts.ts:42-69`,
  `services/tts-core.ts`, `app/session.tsx:373,432`,
  `app/settings/tts.tsx:86-162`
- **Reproduction:** Turn Text-to-Speech off, then press a speaker button on Home
  or a word page. Change the front/back voice languages; the button still speaks
  `en-US`. Turn automatic playback off and open Listening; it still auto-plays.
- **Expected:** every audio control honors enabled/mute, language, rate,
  auto-play, and whole-card preferences.
- **Actual:** `AudioButton` calls `speak({ language: 'en-US' })` directly;
  `speakCard()` has no production call sites; Listening bypasses auto-play.
- **Root cause:** the settings-aware TTS controller was never wired to the v4
  audio control.
- **Implemented solution:** `1303321` routes every production speaker through
  one settings-aware controller in `services/tts.ts`/`tts-core.ts`.
  `AudioButton` reads `ttsEnabled`, the front/back language, whole-card and
  automatic playback from the store. Session cards auto-play only when the
  setting is on, whole-card reads front then back, and a new card, mute change
  or unmount stops the old utterance. The voice is resolved from
  `getAvailableVoicesAsync()`; a missing Persian voice returns a visible result
  instead of speaking Persian with an English voice.
- **Regression test:** `tts-core.test.ts` covers mute, per-language voice
  matching, missing Persian, async/sync failure, whole-card order and one stop
  per sequence. `phase6.spec.ts` covers persisted switches, mute, autoplay off,
  Persian fallback, and visible async failure on a card.
- **Verification:** `1303321` passes the full Phase Six gate set; the production
  card capture records `goodbye`, `en-US`, voice `capture-en-us`.
- **Remaining limitation:** headless browser output is not acoustically audible;
  the requested utterance, language and selected voice are verified, not sound
  pressure. A Persian voice still has to be installed by the device owner.

### BUG-08 — Daily review limit enforced per session

- **Severity:** High
- **Status:** FIXED
- **Affected:** `services/engines/session.ts:162-166`,
  `app/(tabs)/review.tsx:89`
- **Reproduction:** Set `dailyReviewLimit = 2` with three due words; build a
  review, complete it, and build again. The second session offers two more
  reviews even though the daily allowance was already consumed.
- **Expected:** the daily limit is a day-level allowance, not a per-session cap.
- **Actual:** the builder only slices the queue by `dailyReviewLimit`; it never
  subtracts today's scheduled reviews.
- **Root cause:** the limit is read as a session-size setting.
- **Implemented solution:** `9306e8a`; `reviewPlan()` in
  `services/engines/session.ts` now
  derives one plan from the due queue and the scheduled `review` events whose
  local day is today. It exposes `due`, `used`, `allowance`, `sessionSize` and
  the exact ids. `buildReviewSession()`, the Review screen and `overview()` all
  consume that plan; the screen shows "words ready" rather than the uncapped
  queue, and a used-up allowance gets a dedicated limit-reached panel instead
  of an empty session.
- **Regression test:** `session.test.ts` exercises 24 due, 12 done, limit 20
  (8 offered; 0 and no session after 20), and ignores same-day lesson events.
  `phase4.spec.ts` drives the same case through the real UI, serves exactly 8
  steps, completes them, and checks the 20/20 message with 16 still due.
- **Verification:** `tsc` exit 0; focused unit and browser checks pass; full
  Phase Four gates recorded in `docs/audit/repair-plan.md`.
- **Remaining limitation:** the allowance intentionally applies only to
  scheduled `review` events; lessons and practice do not spend it.

### BUG-09 — Inactive time counted in study duration

- **Severity:** Medium
- **Status:** FIXED
- **Affected:** `services/engines/session.ts:643-646,652-653,709-712`
- **Reproduction:** Start a review and finish it much later without interacting.
  The engine records `durationMs = now - startedAt`; a 29,940,104 ms gap was
  produced in the engine run. `pauseSession()` is a no-op.
- **Expected:** only active study time is recorded; background/paused time is
  excluded.
- **Actual:** wall-clock time since session start is recorded as study time.
- **Root cause:** no active-clock or paused-duration state exists.
- **Implemented solution:** `ac297f0` adds active intervals to the persisted
  session. Every session commit closes the current interval, pause/resume
  closes and reopens it, the runner pauses on `visibilitychange`/`pagehide`,
  and a restored session starts paused. Completed sessions use the sum of
  active intervals; `studyLog` splits intervals at local midnight so each day
  gets the time actually studied. FSRS scheduling is unchanged.
- **Regression test:** `session.test.ts` proves an hour-long pause contributes
  only the two active intervals, and that active time is split across two local
  days. `lifecycle.spec.ts` reloads the runner and checks the resumed card and
  score. The existing review and practice completion tests still pass.
- **Verification:** `tsc` exit 0; unit 336/336; e2e 91/91; boot 6/6.
- **Remaining limitation:** if the OS kills the page before `pagehide` can
  write, the unsaved tail after the last commit is dropped rather than counted;
  it cannot overstate study time.

### BUG-10 — Practice introduces unseen words into introduction metrics

- **Severity:** Medium
- **Status:** FIXED
- **Affected:** `services/engines/session.ts:182-186,315-323,428`
- **Condition:** practice uses unseen words, which happens when the pool has
  fewer than four introduced words and falls back to the level.
- **Reproduction:** Seed an empty learning state and answer a Quick Recall item.
  The new memory has `state: "New"` and `introducedAt`, and `newByDay` increments.
  It is not in `reviewQueue` because `isDue` rejects `New`.
- **Expected:** practice records exposure/mistakes but does not assign
  introduction or consume the daily new-word count.
- **Actual:** the scheduled queue is not changed, but introduction progress and
  new-word metrics are changed.
- **Root cause:** practice and lesson paths share the introduction update.
- **Implemented solution:** `9306e8a`; `recordAnswer()` now splits scored and unscored
  paths. Practice increments only `exposures`, `correct` and `wrong`; it never
  assigns `introducedAt`, never reports a first introduction, and never calls
  the scheduler. A practice-only record therefore stays `New` with zero reps,
  stability and difficulty, and `newByDay` is unchanged. Corrupt records are
  sanitised before counters are incremented.
- **Regression test:** `session.test.ts` answers Quick Recall with an empty
  state and proves `newByDay`, review events, `introducedAt`, state, reps,
  stability, difficulty and due are unchanged while exposure increments; a
  second test proves an introduced card keeps its full schedule.
  `practice.spec.ts` repeats the unseen-word case through the runner and the
  persisted v4 root.
- **Verification:** `tsc` exit 0; focused unit and browser checks pass; full
  Phase Four gates recorded in `docs/audit/repair-plan.md`.
- **Remaining limitation:** the brief’s “scheduled queue” wording overstates the
  observed mutation; the register records the narrower real defect. A practice
  exposure for a never-seen word creates a `New` record with `introducedAt:
  null`; it is not due, not introduced and does not enter the review queue.

### BUG-11 — Hydration triggered during render

- **Severity:** Low
- **Status:** NOT REPRODUCIBLE
- **Affected:** `app/level/[code].tsx:31-35`, `app/unit/[id].tsx:28-33`,
  `app/lesson/[id].tsx:25-33`
- **Reproduction:** Inspect every route’s hydration call. The common routes use
  `useEffect`; the three course-detail routes call `void load()` in the guard
  branch of the render body.
- **Expected:** no storage read is initiated as a render side effect.
- **Actual:** the three course-detail calls are render-body calls, but the root
  does not mount them before Settings hydration and a storage read is not
  invoked synchronously inside `load()`; the stated “during render” failure was
  not reproduced as a state/loop defect.
- **Root cause:** guard-style hydration in three older routes.
- **Implemented solution:** no new fix. Phase One had already moved all three
  calls into `useEffect`: `app/level/[code].tsx:35-37`,
  `app/unit/[id].tsx:32-34` and `app/lesson/[id].tsx:33-35`. Phase Three
  rechecked every `void load()` call site; all 16 are inside effects, none in a
  render body.
- **Regression test:** `startup.spec.ts` covers the gate and five cold-load
  routes; no render loop or duplicate read is observed.
- **Verification:** `tsc` exit 0; e2e 91/91. No data-loss defect is claimed.
- **Remaining limitation:** the original “during render” failure remains
  unreproduced; it is classified narrowly as a historical guard-style call.

### BUG-12 — Practice scope initializes before hydration

- **Severity:** High
- **Status:** FIXED
- **Affected:** `app/(tabs)/practice.tsx:76,87-97`
- **Reproduction:** Store `prefs.level = B2`, cold-load `/practice`; the scope
  initializes to `A1` and the one-shot effect reads the default state. Quick
  Recall then builds A1 words.
- **Expected:** scope initializes from hydrated `prefs.level`.
- **Actual:** the effect runs once with `[]` dependencies against the default
  store.
- **Root cause:** a one-shot effect used before learning hydration.
- **Implemented solution:** `ac297f0` removes the one-shot `A1` default. The
  selected scope is `null` until the learner chooses one, and the effective
  scope reads hydrated `state.prefs.level` directly. The stored practice
  session carries that scope for resume.
- **Regression test:** `lifecycle.spec.ts` seeds `prefs.level = B2`, cold-loads
  `/practice`, asserts B2 is selected, starts Quick Recall and checks the
  session reports scope B2 before and after reload.
- **Verification:** `tsc` exit 0; unit 336/336; e2e 91/91; boot 6/6.
- **Remaining limitation:** the startup gate remains the first line of defence;
  the route still hydrates through `load()` if mounted directly.

### BUG-13 — Offline status ignores registration failures

- **Severity:** High
- **Status:** FIXED
- **Affected:** `services/offline.ts`, `store/useOfflineStore.ts`,
  `app/settings/offline.tsx`
- **Reproduction:** Abort `/sw.js`, enable Offline cache, and open Settings →
  Offline. The screen reports Cached/On while registration failed.
- **Expected:** UI distinguishes registered, cached, unsupported, and failed.
- **Actual:** status is derived from the preference boolean; the failure is only
  logged.
- **Root cause:** no registration result/state model.
- **Implemented solution:** `7ec02b3` adds one lifecycle owner. It reports
  `checking`, `ready`, `failed`, `preview` or `unsupported` only after inspecting
  the registration and asking the active worker for its shell/runtime entry
  counts. The Settings switch stores the preference; it never draws "Cached"
  from that boolean. A failed registration keeps the preference for a retry but
  shows `Failed`, the reason, and no cached claim.
- **Regression test:** `tests/boot/offline.spec.ts` rejects `register()` through
  the product screen and requires "Offline cache unavailable", zero
  registrations and no "Cached on this device".
- **Verification:** `7ec02b3`; boot **15/15**; full gates listed in the plan.
- **Remaining limitation:** a failed preference remains on and retries when the
  browser comes online; until it succeeds the screen continues to say Failed.

### BUG-14 — Duplicate service-worker registration

- **Severity:** Medium
- **Status:** FIXED
- **Affected:** `app/settings/offline.tsx:46-56`, `services/install.ts:46-56`
- **Reproduction:** Instrument `navigator.serviceWorker.register`; toggle Offline
  cache from off to on. The toggle handler and the setting effect both call
  registration.
- **Expected:** one lifecycle owner and idempotent transitions.
- **Actual:** duplicate app-level registration work; the browser may deduplicate
  the underlying registration for the same scope.
- **Root cause:** two effects own the same side effect.
- **Implemented solution:** `7ec02b3` moves registration, unregistration,
  update checks and cleanup into `initOfflineLifecycle()`. The Settings screen
  only calls `update({ offlineCacheEnabled })`; its old effect and toggle
  handler calls are gone. Transitions are serialized and idempotent.
- **Regression test:** `tests/boot/offline.spec.ts` instruments
  `ServiceWorkerContainer.prototype.register`; the off→on transition makes one
  product call, and one reload makes exactly one more.
- **Verification:** `7ec02b3`; boot **15/15**.
- **Remaining limitation:** the browser still deduplicates identical
  registrations across tabs, so this test counts product-path calls rather than
  claiming to observe an internal browser registration table.

### BUG-15 — Unsafe cache and registration deletion

- **Severity:** High
- **Status:** FIXED
- **Affected:** `services/install.ts:66-75`, `public/sw.js:36-49`
- **Reproduction:** Register another worker/cache under the same origin; disable
  Memora offline cache. `unregisterServiceWorker()` unregisters every
  registration; cache cleanup removes every `memory-` cache. The service worker
  activation removes every cache except two exact names.
- **Expected:** only Memora-owned registrations and caches are removed.
- **Actual:** cleanup is origin-wide and name-prefix based.
- **Root cause:** no ownership manifest or scoped registration.
- **Implemented solution:** `7ec02b3` scopes unregistration to the `/sw.js`
  registration at this app's root scope. A new `memora-offline-v4` IndexedDB
  ownership record lists every cache the worker creates. Activation and
  disabling delete only those recorded names, plus the two exact pre-v4 names
  (`memory-v8`, `memory-runtime`). No prefix sweep remains.
- **Regression test:** `tests/boot/offline.spec.ts` creates `foreign-app`,
  `memora-v4-runtime--another-app`, exact legacy caches and a similar
  `memory-runtime-foreign` cache. Activation removes only the exact legacy pair;
  disabling removes only the owned current pair. All foreign names survive.
- **Verification:** `7ec02b3`; boot **15/15**.
- **Remaining limitation:** exact legacy names are treated as Memora's own
  history. A different app that deliberately reused those exact pre-v4 names on
  the same root would collide, but no prefix or unrelated cache is touched.

### BUG-16 — Unlimited runtime cache growth

- **Severity:** Medium
- **Status:** FIXED
- **Affected:** `public/sw.js:53-70`
- **Reproduction:** Browse many routes/assets with the worker active; inspect
  `caches.open('memory-runtime').keys()`. Entry count grows with no cap/expiry.
- **Expected:** bounded cache with eviction.
- **Actual:** every successful same-origin GET is cached indefinitely.
- **Root cause:** runtime caching has no budget.
- **Implemented solution:** `7ec02b3` caps the versioned runtime cache at 80
  entries and deletes oldest keys after each successful put. The worker reports
  its actual entry count and the limit to the UI/test channel.
- **Regression test:** `tests/boot/phase7-cache.spec.ts` fetches 120 unique
  same-origin resources through the controlled page and requires exactly the
  reported 80-entry budget.
- **Verification:** `7ec02b3`; boot **15/15**.
- **Remaining limitation:** the budget is an entry count, not a byte quota; one
  large asset still occupies one slot.

### BUG-17 — Stale assets after a shell upgrade

- **Severity:** Medium
- **Status:** FIXED
- **Affected:** `public/sw.js:10-25,53-56`, `docs/deployment.md`
- **Condition:** a new shell is deployed without changing `memory-v8`, or an old
  runtime asset remains alongside a new HTML bundle.
- **Reproduction:** Load version A, deploy version B with the same cache name,
  reload, then go offline. The old shell/assets can be served.
- **Expected:** a new build invalidates or replaces the old shell cache.
- **Actual:** cache identity is a manually maintained constant.
- **Root cause:** no build-derived cache version.
- **Implemented solution:** `7ec02b3` fingerprints every served build file and
  stamps a build-specific shell/runtime pair into `dist/sw.js` and
  `dist/sw-meta.json`. Install fills the complete new shell but never calls
  `skipWaiting`; the next launch activates a waiting worker once and reloads
  onto the new shell. Activation deletes the previous owned pair.
- **Regression test:** `scripts/service-worker-build.test.mjs` proves the
  version changes with any file and stamping is repeatable;
  `tests/boot/phase7-upgrade.spec.ts` runs two real builds through the browser,
  leaves B waiting while A is active, reloads once, and requires B's cache set
  and A's removal plus an offline reopen.
- **Verification:** `7ec02b3`; boot **15/15**; build 0.
- **Remaining limitation:** a host must serve the stamped `dist/`;
  `prepare-deploy` now rejects an unstamped export.

### BUG-18 — Immediate reload interrupts persistence

- **Severity:** High
- **Status:** FIXED
- **Affected:** `store/useLearningStore.ts:60-80`,
  `services/storage/persistence.ts:550-562`
- **Reproduction:** Answer and reload in the same turn. The store commits to
  memory then defers the save behind `writeChain`; the browser can reload before
  `storage.setItem` is reached. Existing tests wait 500–800 ms.
- **Expected:** an answer is durable before navigation/reload, or the UI warns
  that a save is pending.
- **Actual:** a same-turn reload can resume from the previous step. Not yet
  reproduced as a browser data-loss event; the race is code-level.
- **Root cause:** fire-and-forget writes with a deferred chain.
- **Implemented solution:** `89c7ff5` writes the current monolith or chunked
  generation synchronously through web localStorage before the write chain
  yields, and flushes the chain on pagehide/visibilitychange.
- **Regression test:** `services/storage/persistence.test.ts` reads both root
  forms before the save promise settles; the chunked e2e test now reloads with
  no settle delay.
- **Verification:** unit suite and full e2e pass.
- **Remaining limitation:** the synchronous path is web-only; native keeps the
  asynchronous path and lifecycle flush.

### BUG-19 — Quota recovery removes migration backups

- **Severity:** High
- **Status:** FIXED
- **Affected:** `services/storage/persistence.ts:202-238,512-531`
- **Condition:** a learning save hits quota exhaustion.
- **Reproduction:** Fill storage, answer a question, and force a quota failure.
  The retry path prunes `memory:v4:backup:v3` and its card chunks, then saves.
- **Expected:** valuable backup data is preserved or the user explicitly
  approves pruning.
- **Actual:** rollback is destroyed to make the current save fit; the root gets
  `backupPrunedAt` but the UI does not warn.
- **Root cause:** quota recovery chooses progress over rollback without consent.
- **Implemented solution:** `89c7ff5` first removes only orphaned progress
  generations and a stale temp root; only if the retry still fails does it prune
  the v3 backup, and the success result reports both trims to the UI notice.
- **Regression test:** the existing prune test now also asserts the reported
  trim; a new test proves current chunks and the backup survive the first pass.
- **Verification:** unit suite passes; no browser quota run.
- **Remaining limitation:** quota exhaustion can still remove the rollback
  backup, but only after the safer trim and with a visible notice.

### BUG-20 — Haptics intentionally disabled

- **Severity:** Low
- **Status:** INTENTIONAL
- **Affected:** `services/haptics.ts:33-43`, `app/settings/index.tsx:153-163`
- **Reproduction:** Enable haptics and trigger a semantic event. No haptic fires
  because `HAPTICS_REPAIR_MODE = true`.
- **Expected:** the temporary repair mode is disclosed and the preference is
  preserved.
- **Actual:** disabled consistently; Settings says “In repair.”
- **Root cause:** deliberate repair-mode switch.
- **Implemented solution:** none; do not re-enable without device verification.
  Phase Six rechecked the decision: `HAPTICS_REPAIR_MODE` remains true, the
  Settings switch stays disabled and says “In repair”, and the saved preference
  is preserved for later. No Settings copy claims tactile output is active.
- **Regression test:** `haptics-core.test.ts` covers the preference gate and
  unsupported drivers; `phase6.spec.ts` asserts the row is visibly in repair and
  the switch is disabled.
- **Verification:** `1303321` full gate set; production Settings capture shows
  the locked row beside the working sound switch.
- **Remaining limitation:** platform behavior is still unverified. Enabling the
  switch would promise feedback the repair lock deliberately withholds.

### BUG-21 — Settings shows obsolete v3 statistics

- **Severity:** Medium
- **Status:** FIXED
- **Affected:** `app/settings/index.tsx:45-78,109-113`
- **Reproduction:** Fresh v4 root; open Settings. The hero ledger shows 0 Cards,
  0 Decks, and no scheduler even though the A1–C1 course is loaded.
- **Expected:** current v4 course/progress facts.
- **Actual:** the ledger is derived from the legacy deck snapshot.
- **Root cause:** Settings retained its v3 data model.
- **Implemented solution:** `1303321` removes the v3 snapshot read from
  Settings. The hero ledger now derives from `overview()`: **Words**
  (`introduced`), **Lessons** (completed course lessons) and **Due**
  (`reviewPlan.due`, overdue-inclusive). The Nocturne Focus hero, panes, rows
  and tokens are unchanged. Offline copy now says “course” rather than “decks”.
- **Regression test:** `phase6.spec.ts` seeds 40 words and 8 lessons, asserts
  `40 / 8 / 4` and proves Cards, Decks and Scheduler are absent.
- **Verification:** `1303321` full gate set; production Settings captures show
  the three v4 facts.
- **Remaining limitation:** the ledger is a snapshot of current state, not a
  historical audit trail; Profile and Statistics own deeper totals.

### BUG-22 — Displayed review count differs from session size

- **Severity:** Medium
- **Status:** FIXED
- **Affected:** `app/(tabs)/review.tsx:42,72-93`,
  `services/engines/session.ts:162-166,718-722`
- **Reproduction:** Three due words, daily limit 2. The button says “Review 3
  words”; the session has two steps.
- **Expected:** display and button use the actual session size.
- **Actual:** `dueCount` is uncapped; `buildReviewSession` caps.
- **Root cause:** two different count derivations.
- **Implemented solution:** `9306e8a`; the Review screen, primary button,
  due-queue meta and `buildReviewSession()` now all read
  `reviewPlan().sessionSize` and the
  same `ids`; `overview()` exposes the same allowance for Home. The FSRS
  scheduling path was separately hardened: previews and actual grades are
  tested at one instant, overdue cards retain history, New cards get the
  `1m/6m/10m/7d` first intervals, unknown ids are excluded, empty pools return
  no session, and corrupt state/date/stability/difficulty values are sanitised
  before scheduling instead of throwing.
- **Regression test:** the BUG-08 unit and browser tests assert the displayed
  8, built 8 and served 8; `memory.test.ts` covers preset 0.90 + `1m/10m`,
  preview/actual equality for New and overdue Review cards, New first
  intervals, corrupt records and valid historical pass-through;
  `session.test.ts` covers unknown ids, empty pools and a corrupt session id.
- **Verification:** `tsc` exit 0; focused unit and browser checks pass; full
  Phase Four gates recorded in `docs/audit/repair-plan.md`.
- **Remaining limitation:** preview labels are rendered when the step appears
  and the grade uses the click instant, so a delay of seconds can move the
  displayed minute label. At one instant, preview due dates and actual grades
  are exact; sub-day preview labels remain intentionally coarse.

### BUG-23 — Async audio failures are not shown

- **Severity:** Medium
- **Status:** FIXED
- **Affected:** `services/tts.ts:20-30`, `components/v4/index.tsx:553-560`,
  `app/settings/tts.tsx:86-94`
- **Reproduction:** Make `Speech.speak` reject. `AudioButton` wraps the call in a
  synchronous try/catch and discards the returned promise; no visible failure
  state appears.
- **Expected:** unsupported speech/playback failure is visible and non-blocking.
- **Actual:** console warning or unhandled rejection; only synchronous throws set
  the failed flag.
- **Root cause:** async result ignored at every call site.
- **Implemented solution:** `1303321` makes the TTS controller resolve every
  utterance to a result and catches synchronous throws, adapter rejections and
  `onError`. `AudioButton` and the voice preview render the message; blocked
  answer cues go through `services/sfx.ts`, which consumes rejected play/seek
  promises. No audio path leaves an unhandled rejection.
- **Regression test:** `tts-core.test.ts` covers rejected/error/throw paths;
  `sfx.test.ts` covers refused play and seek; `phase6.spec.ts` forces
  `Speech.speak` to fail asynchronously and asserts the visible card message.
- **Verification:** `1303321` full gate set; the failure test shows the message
  on the card control.
- **Remaining limitation:** a failed cue is silent by design; the learner sees
  the error only for speech, because a sound cue has no separate status row.

### BUG-24 — Matching timer conflict

- **Severity:** Medium
- **Status:** FIXED
- **Affected:** `app/session.tsx:660-667`
- **Condition:** a wrong pair is followed by a new round/selection within 520 ms.
- **Reproduction:** Trigger a wrong match, then begin the next round and select a
  cell before the 520 ms timeout. The old timer clears the new selection/wrong
  state.
- **Expected:** stale timers are cancelled on step change.
- **Actual:** no timer id or cleanup; only state is reset on `wordId`.
- **Root cause:** screen-local timeout without lifecycle ownership.
- **Implemented solution:** `ac297f0` gives the 520 ms error reset an owned
  timer ref. It is cancelled before a new wrong pair, before submitting a
  completed round, and by the step-change/unmount cleanup.
- **Regression test:** `practice.spec.ts` starts a wrong pair, completes the
  round without the old 650 ms wait, selects a cell in the next round, waits
  past 520 ms and proves the selection is still active.
- **Verification:** focused matching test passes; full e2e 91/91.
- **Remaining limitation:** this was conditional exactly because it needed a
  wrong pair followed by a new round within 520 ms. Mid-round selections still
  reset on reload; no answer exists until the round submits.

### BUG-25 — Screens render unhydrated default state

- **Severity:** High
- **Status:** FIXED
- **Affected:** `app/(tabs)/review.tsx:32-54`,
  `app/(tabs)/practice.tsx:72-106`, `app/(tabs)/profile.tsx:51-70`,
  `app/saved.tsx:12-24`, `app/achievements.tsx:39-51`
- **Reproduction:** Cold-load those routes with stored progress. Before
  hydration they show zero/none/default values; Review and Practice controls are
  active. `practice` can start from the empty state.
- **Expected:** render a loading state until learning hydration succeeds.
- **Actual:** no `!loaded` guard in these routes; they compute from defaults.
- **Root cause:** inconsistent route hydration guards.
- **Implemented solution:** `ac297f0` adds explicit `!loaded` guards to Review,
  Practice, Profile, Saved and Achievements. The startup gate still prevents
  those routes from mounting before both stores are ready; the guards are a
  second line of defence.
- **Regression test:** `startup.spec.ts` now cold-loads Practice, Review,
  Profile, Saved and Achievements with stored B2 progress and a hydration delay,
  asserting no route body before the stores finish and real content after.
- **Verification:** startup suite 2/2; full e2e 91/91; boot 6/6.
- **Remaining limitation:** native route mounting is not part of this web
  release; the guard is verified in the web build.

### BUG-26 — Incorrect install status

- **Severity:** Medium
- **Status:** FIXED
- **Affected:** `services/install.ts:17-39`, `app/settings/offline.tsx:41-60`
- **Condition:** a stale `pwaInstalled` flag exists while the app is opened in a
  normal tab, or the installed app was removed.
- **Reproduction:** Set `memory:settings.pwaInstalled = true` in a browser tab;
  Settings reports Installed although `display-mode` is browser.
- **Expected:** current install state, with truthful iOS/Safari guidance.
- **Actual:** persisted past-install flag is treated as proof.
- **Root cause:** install detection is initialized only at boot and never
  cleared.
- **Implemented solution:** `7ec02b3` treats current display-mode, iOS
  `navigator.standalone`, and `android-app://` as the only installed signals.
  `pwaInstalled` remains for backup compatibility but is not proof. An in-page
  install action appears only for a live `beforeinstallprompt`. Safari's
  Share-sheet hint appears only on iOS Safari, is dismissible, and the dismissal
  is remembered; Chrome/Firefox/Edge on iOS and desktop Chrome get no Safari
  instructions.
- **Regression test:** `tests/boot/phase7-install.spec.ts` covers a stale
  `pwaInstalled:true` flag in a browser tab, a simulated standalone display, the
  absence of Safari guidance on desktop, and dismiss-plus-reload on an iPhone
  Safari user agent.
- **Verification:** `7ec02b3`; boot **15/15**.
- **Remaining limitation:** real iOS Safari installation was not performed;
  the guidance path is exercised with an iPhone Safari UA and the standalone
  display path with a matched media query.

### BUG-27 — Invalid settings JSON silently falls back to defaults

- **Severity:** Medium
- **Status:** FIXED
- **Affected:** `data/repository.ts:27-35`, `store/useSettingsStore.ts:36-45`
- **Reproduction:** Write malformed JSON to `memory:settings`, reload, change a
  setting. The app uses defaults and overwrites the malformed value with no
  error.
- **Expected:** corrupt settings are distinguished from missing settings and can
  be recovered.
- **Actual:** parse failure becomes `null`; defaults are installed and later
  written.
- **Root cause:** repository conflates absent and invalid data.
- **Implemented solution:** `8c614c0` distinguishes missing from corrupt JSON;
  `a729b4f` preserves the raw corrupt value in the migration backup. Settings
  now warns and does not overwrite the file until the learner edits something.
- **Regression test:** `data/settingsValue.test.ts` covers missing, malformed and
  valid payloads; the Settings UI renders the warning path.
- **Verification:** unit suite and `tsc` pass; corrupt settings are not silently
  replaced on load.
- **Remaining limitation:** valid JSON with wrong fields also lacks schema
  validation.

### BUG-28 — Corrupt or unsupported v4 root can trigger unsafe legacy migration

- **Severity:** Critical
- **Status:** FIXED
- **Affected:** `services/storage/migrate.ts:412-451`,
  `services/storage/persistence.ts:475-482`
- **Reproduction:** Put a version-5 or malformed `memory:v4:root` alongside a v3
  install; boot. The invalid root falls through, v3 is read, a backup is made,
  and a new v4 root replaces the invalid root.
- **Expected:** newer/unsupported roots enter recovery and are never overwritten
  by legacy migration.
- **Actual:** the invalid/newer root is only preserved inside the v3 backup,
  which is not the active source of truth.
- **Root cause:** version recognition treats everything not exactly v4 as “no
  usable root.”
- **Implemented solution:** `1f47562` inspects the stored root before reading v3
  or writing a backup, and returns a failed/recoverable result for corrupt or
  unsupported versions without replacing them.
- **Regression test:** `migrate.test.ts` now asserts the corrupt root is
  preserved and adds a version-5 root case.
- **Verification:** 14/14 migration tests and `tsc` pass.
- **Remaining limitation:** the UI presents the existing startup recovery rather
  than a version-specific explanation.

### BUG-29 — Concurrent tabs overwrite progress

- **Severity:** Critical
- **Status:** FIXED
- **Affected:** `services/storage/persistence.ts:554-562`,
  `store/useLearningStore.ts:60-80`
- **Reproduction:** Open two tabs, answer in each, let both save. Each tab holds a
  full state and writes the full root; the last writer wins.
- **Expected:** tabs detect external writes or serialize/merge safely.
- **Actual:** no `storage` event, BroadcastChannel, lock, or revision check.
- **Root cause:** write serialization is per JS context only.
- **Implemented solution:** `89c7ff5` adds a monotonic root revision. A save
  carries the revision it was based on; a newer root produces a conflict instead
  of a write. The store subscribes to the `storage` event and adopts a newer
  root after hydrating its chunks.
- **Regression test:** `persistence.test.ts` starts two writers from one revision
  and shows the stale writer is rejected with the first result intact.
- **Verification:** unit suite passes; e2e remains 86/86.
- **Remaining limitation:** the conflict path adopts the newer complete state
  rather than merging two simultaneous edits field by field.

### BUG-30 — Fixed 24-hour streaks fail across DST

- **Severity:** Medium
- **Status:** FIXED
- **Affected:** `services/engines/stats.ts:121-134`,
  `services/engines/format.ts:42-46`, `data/streak.ts`
- **Reproduction:** In `TZ=Europe/Berlin`, reviews on 2026-03-28, 2026-03-29 and
  2026-03-30 produce streak 2, not 3, because midnights differ by 23 hours.
- **Expected:** local calendar-day streak arithmetic.
- **Actual:** subtracts fixed `86_400_000` milliseconds.
- **Root cause:** streak code uses durations instead of date keys.
- **Implemented solution:** `5719dbd` makes `data/streak.ts` the only streak
  arithmetic. `computeStreakStatsForDays()` builds a set of explicit local date
  keys, steps with `addLocalDays`, and accepts normalized protected days. v4
  `stats.streaks()` feeds it every study day (scheduled reviews, lesson answers,
  practice and study log), plus legacy `streakSkips` hydrated from the root.
- **Regression test:** `stats.test.ts` covers 23:50 then 00:10 as two days, a
  no-work gap, a protected day that bridges without incrementing, Berlin spring
  and autumn DST, and identical local dates in Berlin, New York, Tehran and
  Auckland. `persistence.test.ts` covers legacy skip hydration.
- **Verification:** `5719dbd` passes `tsc`, 358/358 unit tests, 11/11 surfaces,
  13/13 fixtures, 62 design files, 95/95 e2e and 6/6 boot.
- **Remaining limitation:** the day boundary is the device local zone. Travel
  between zones can therefore change which local day a timestamp belongs to,
  by design; no stored event is rewritten.

### BUG-31 — Scheduled-review achievements include lesson answers

- **Severity:** Medium
- **Status:** FIXED
- **Affected:** `services/engines/session.ts:405-417`,
  `services/engines/stats.ts:244,298-331`
- **Reproduction:** Seed one review event with `source: 'lesson'`; the
  `first-review` achievement is earned even though no scheduled review occurred.
- **Expected:** scheduled-review milestones count only `source === 'review'` or
  are renamed.
- **Actual:** `totalReviews` is the length of all review events.
- **Root cause:** source is not separated in the achievement inputs.
- **Implemented solution:** `5719dbd` filters `overview.totalReviews`,
  `reviewsToday`, `reviewAccuracy`, the seven-day activity series and the
  review achievements to `source === 'review'`. Lesson events remain in the
  review log for study days, lesson progress and Results; practice never writes
  a review event. Home, Profile, Review, Statistics and Achievements now say
  "scheduled reviews" and "review recall".
- **Regression test:** `stats.test.ts` seeds a lesson-only event and proves it
  earns no scheduled total, accuracy, activity or first-review achievement
  while still keeping the streak alive. `phase5.spec.ts` checks the rendered
  Statistics and Achievements figures.
- **Verification:** `5719dbd` passes the full gate set; the lesson-only browser
  case renders 0 scheduled reviews and no recall percentage.
- **Remaining limitation:** Settings has no review or accuracy figure to
  rename; its obsolete v3 ledger is Phase Six. Lesson answers still count as
  study days by design, not as scheduled reviews.

### BUG-32 — Review forecasts omit overdue workload

- **Severity:** High
- **Status:** FIXED
- **Affected:** `services/engines/stats.ts:139-172,181`,
  `app/statistics.tsx:147`
- **Reproduction:** One introduced Review memory due yesterday. `overdue = 1`
  but the seven-day forecast is `[0,0,0,0,0,0,0]` because the key is before
  today.
- **Expected:** forecast includes overdue work in the actionable first bucket or
  exposes an overdue bucket.
- **Actual:** only keys starting today are read.
- **Root cause:** forecast buckets omit past-due memory.
- **Implemented solution:** `5719dbd` keeps future forecast buckets as
  scheduled due-date counts but makes the Today bucket exactly
  `reviewPlan.due`, the same day-level figure Home and Review use. Overdue words
  are therefore included in the actionable number, and a zero Today bucket is
  impossible while the review plan has due work.
- **Regression test:** `stats.test.ts` seeds 16 words overdue from yesterday and
  8 due today; `reviewPlan.due`, `overview.due` and `forecast[0]` are all 24,
  and the recommendation is not complete. `phase5.spec.ts` checks Home,
  Review and the Statistics Today bucket all show 24.
- **Verification:** `5719dbd` passes the full gate set; no historical review
  or memory record is rewritten.
- **Remaining limitation:** later buckets show scheduled due dates rather than
  a simulated post-review load; only the Today bucket is actionable.

### BUG-33 — Startup screen shows diagnostic success via predetermined timers

- **Severity:** Medium
- **Status:** FIXED
- **Affected:** `public/index.html` (former boot CSS, markup and inline timers)
- **Reproduction:** Load `/` and watch. At fixed 280/720/1120/1580/2600 ms the
  screen changed to “Neural baseline locked,” “PASSED,” “Zero Telemetry,”
  “21-Param Matrix,” and “On-device · 0ms”; none was measured.
- **Expected:** neutral loading copy or real measured startup states.
- **Actual:** predetermined diagnostic success claims and stale `SYSTEM v3.2.0`.
- **Root cause:** the marketing-style boot animation was left in the document.
- **Implemented solution:** `2dfdde5`; neutral copy, no percentage or success
  claim, and a readiness hand-off. `RootLayout` writes
  `documentElement.dataset.memoraReady="true"` after `AppSplash` hands over (or
  an error is shown); the document polls that attribute and leaves. The fixed
  2.6 s timer, Fast Boot and Re-run Pre-flight controls are gone. There is no
  `navigator.webdriver` branch.
- **Regression test:** `tests/boot/mount.spec.ts` rejects the old diagnostics and
  timer attributes and proves the layer leaves after the readiness attribute;
  `tests/e2e/phase9.spec.ts` keeps the large-history fixture.
- **Verification:** Phase Ten boot suite **18/18**; e2e 119/119; measured startup
  3,476 → 1,656.5 ms on the exported build. See
  `docs/audit/performance-report.md`.
- **Remaining limitation:** no phone or throttled-network startup measurement.

### BUG-34 — Automated browser startup bypass

- **Severity:** High
- **Status:** FIXED
- **Affected:** `public/index.html:831-839`, `tests/boot/mount.spec.ts:52-80`
- **Reproduction:** Open the production document in Playwright without
  `?boot=1`. `navigator.webdriver` is true, so the launch layer is removed
  immediately; only the one boot test with `?boot=1` sees the real hold. The
  test assertion also expects removed v3 copy.
- **Expected:** automation exercises the same startup sequence as a user, with
  no bypass.
- **Actual:** the document has a deliberate `navigator.webdriver` bypass.
- **Root cause:** test-speed escape hatch placed in production HTML.
- **Implemented solution:** `dbef49f` removes the bypass and the query escape;
  browser helpers wait for the real launch layer before interacting.
- **Regression test:** boot suite runs the normal URL and asserts the real hold
  and removal; the e2e helper waits for real startup.
- **Verification:** Phase Ten boot **18/18** and full browser suite **119/119**;
  the production document contains neither `navigator.webdriver` nor
  `?boot=1`.
- **Remaining limitation:** real iOS/PWA startup remains unverified.

### BUG-35 — Outdated offline test route

- **Severity:** Low
- **Status:** FIXED
- **Affected:** `tests/boot/offline.spec.ts:31`
- **Reproduction:** Navigate to `/offline`; the app has no such route, so the SPA
  fallback/not-found is loaded. The test only checks generic body text.
- **Expected:** `/settings/offline` and its real content.
- **Actual:** the test passes against a route that does not exist.
- **Root cause:** test was not updated when Settings moved under `/settings`.
- **Implemented solution:** `7ec02b3` updates the offending test. The baseline
  entry claimed Phase One had already changed this route; the file still loaded
  `/offline`, so that claim was wrong. The suite now opens
  `/settings/offline` and asserts its real heading and content.
- **Regression test:** `tests/boot/offline.spec.ts` reaches the screen through
  Settings and requires the `/settings/offline` URL.
- **Verification:** `7ec02b3`; boot **15/15**.
- **Remaining limitation:** the offline fallback is a web build concern; no
  native offline route exists.

### BUG-36 — Offline test bypasses real settings interaction

- **Severity:** Medium
- **Status:** FIXED
- **Affected:** `tests/boot/offline.spec.ts:36-53`,
  `app/settings/offline.tsx`
- **Reproduction:** Break `registerServiceWorker`; the boot test still registers
  `/sw.js` itself and passes. It never toggles the setting or checks persisted
  state.
- **Expected:** drive the real Settings → Offline control, then assert worker,
  cache, and preference.
- **Actual:** direct `navigator.serviceWorker.register` bypasses the product
  path.
- **Root cause:** test predates the Settings interaction.
- **Implemented solution:** `7ec02b3` removes the test's direct
  `navigator.serviceWorker.register('/sw.js')`. The test presses the real switch,
  waits for the observed Cached state, reloads, cuts the browser context's
  network, cold-reloads the shell, opens a never-visited route and finally turns
  the switch off to assert unregister plus scoped cache deletion.
- **Regression test:** `tests/boot/offline.spec.ts` (three UI-driven tests) and
  `tests/e2e/phase7.spec.ts` for stale development-worker cleanup.
- **Verification:** `7ec02b3`; boot **15/15**; e2e **103/103**.
- **Remaining limitation:** Playwright's `setOffline` is a real browser network
  cut, but genuine iOS Safari offline installation remains unavailable here.

## Cross-cutting evidence notes

- The engine was exercised with Node's TypeScript resolver for BUG-09/10 and
  the statistics functions; no production browser was modified for these
  investigations.
- No bug is marked ALREADY FIXED at baseline.
- The five baseline conditional items (10, 17, 19, 24, 26) were each made
  unconditional and repaired; their entries record the condition and the
  regression that now runs without it.
- A green existing suite at baseline was not evidence that these entries were
  absent. The final tally is backed by the Phase Ten gates and the per-entry
  regressions, not by the original green suite.
