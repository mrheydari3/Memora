# 03 — Defect registry

Every entry was reproduced before it was recorded. "Fixed" means a regression
test exists and passes on this branch; "open" means the defect is still present
and carries a proposed correction. Nothing here is claimed as verified on a
physical device.

Baseline: `3aa7e85` (main). Branch: `feat/stage-c-hardening` at `51bd31d`,
from `a82aa8f`. Stage C closed every remaining entry; the branch is the one this
table describes.

| Severity | Found | Fixed in stage A | Fixed in stage B | Fixed in stage C | Open | Withdrawn |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| P0 — data loss / unusable app | 0 | 0 | 0 | 0 | 0 | 0 |
| P1 — core loop or availability | 5 | 4 | 0 | 0 | 0 | 1 |
| P2 — wrong behaviour, contained | 15 | 0 | 4 | 11 | 0 | 0 |
| P3 — polish / documentation drift | 14 | 0 | 4 | 10 | 0 | 0 |

Priorities follow the brief: data integrity and availability first. A P2 that
touches the truthfulness of stored learning data is called out as such even where
it is not user-blocking.

## P1 defects

### STAB-001 — A press plays the destination animation twice — FIXED

- **Component:** `services/interaction/coordinator.ts`
- **Root cause:** a press emits `pressed` on press-in and `accepted` on release.
  The haptic channel was gated on acceptance, but motion and colour were
  dispatched for both phases. `DestinationIcon`'s `play` restarts the icon
  timeline, so the animation was stopped and restarted mid-flight on release.
- **Reproduction:** coordinator with a controller on `tab:home`; deliver
  `nav.goto/tab:home` as `pressed` then `accepted`. Before the fix: two motion
  calls and two `dispatched` statuses for one tap. The existing "no cue while
  the finger is down" test used a target with no controller, so it passed
  without exercising this path.
- **Fix:** all three channels now wait for acceptance; motion and colour report
  `press-incomplete` while the press is down.
- **Regression:** `services/interaction/coordinator.test.ts` — "a press that is
  still down starts no animation; acceptance plays it once".
- **Verification:** unit test passes; the pre-fix coordinator fails it. Not
  observed on a screen.

### STAB-002 — Learning steps consumed the daily review allowance — FIXED

- **Component:** `services/engines/session.ts` (`reviewPlan`)
- **Root cause:** `used` counted every `source: 'review'` row for today, with no
  distinction between a scheduled review and an FSRS 1m/10m learning step. When
  the allowance reached zero, a Learning card that fell due minutes later was
  unreachable until the next local day. `data/session.ts` documents the opposite
  rule for the deck queue ("learning/relearning steps are exempt").
- **Reproduction:** one Learning card due now, `dailyReviewLimit: 20`, 20 review
  rows today → `{ due: 1, used: 20, allowance: 0, sessionSize: 0 }` and
  `buildReviewSession` returns null.
- **Fix:** review rows now record `stateBefore`, and the plan exempts rows whose
  pre-review state was Learning or Relearning. Rows written before the field
  existed have no state and keep counting, so an existing library's allowance
  does not jump.
- **Regression:** `services/engines/session.test.ts` — "learning steps do not
  consume the daily review allowance" and "a rating records the state it
  replaced".
- **Verification:** both tests pass; the first fails on the pre-fix logic.

### STAB-003 — A moved library kept writing chunks into the local quota — FIXED

- **Component:** `services/storage/persistence.ts`, `services/storage/backend.ts`
- **Root cause:** the synchronous answer save (`persistMonolithSynchronously`,
  `persistChunkedSynchronously`) writes through `window.localStorage` and ignores
  the selected storage backend. After the library's chunks moved to IndexedDB,
  every answer still wrote its touched chunks locally. The boot move returned
  `already-moved` when the marker existed, so those local chunks were never
  drained. The 5 MiB origin quota the move exists to escape refilled over time.
- **Reproduction:** with a storage whose `bulk` is `indexeddb` and a localStorage
  shim, save a 2,500-word library: before the fix the chunk keys landed in the
  shim; after the fix none do and the split store receives them. Separately,
  `moveLibrary` with a marker present and a local key returned `skipped`, leaving
  the local copy behind.
- **Fix:** the synchronous shortcut is skipped for a bulk-backed store; a move
  with explicit local keys copies and verifies them even when the marker exists,
  and does not rewrite the marker. A failed verification removes nothing.
- **Regression:** `services/storage/persistence.test.ts` — "a library moved to
  IndexedDB never writes its chunks into the local quota";
  `services/storage/backend.test.ts` — drain, skip and failed-verification cases.
- **Verification:** all four tests pass. The real browser IndexedDB path was not
  exercised in this stage.

### STAB-004 — The save pause never lifted — FIXED

- **Component:** `services/storage/persistence.ts`
- **Root cause:** after three consecutive failures, every later save returned
  `SavePaused` for the life of the tab. Storage was never re-probed, and
  `force: true` is only used by migrations. The only recovery was a reload, which
  discards the unsaved answers the notice promises to keep.
- **Reproduction:** three failing saves, then a healthy save → `ok: false,
  stage: 'backoff'` indefinitely.
- **Fix:** a paused tab probes storage again after 30 seconds. A failed probe
  re-arms the pause; a success resumes normal saving.
- **Regression:** `services/storage/persistence.test.ts` — "D-1.8b the pause
  probes storage again after the recovery window", which advances the clock past
  `SAVE_PAUSE_RETRY_MS` and asserts a real attempt (not `backoff`).
- **Verification:** test passes; the existing "repeated failures stop attempting"
  test still passes, so the pause still prevents per-answer work.

### STAB-005 — Offline deep-route boot — WITHDRAWN, intentional behaviour

- **Component:** `public/sw.js`
- **Candidate:** navigation to `/home`, `/review` or `/session` with no network
  returned the 503 offline page even though the SPA shell was cached.
- **Why it was withdrawn:** the production boot suite asserts the opposite on
  purpose: "a route that was never visited must fail honestly, not render stale
  data or a blank screen behind a successful HTTP response"
  (`tests/boot/production-flow.spec.ts`). Routes that have been opened reopen
  from the runtime cache; a route never opened shows the offline page. A change
  serving the shell for every navigation failed two boot tests and was reverted.
- **Left as:** a product decision, not a defect. A deep-route cold start on iOS
  Safari (which may restore the last URL rather than the start URL) is a
  pending-device check for the owner.
- **Evidence:** `npm run test:boot` 33/33 with the change reverted.

## P2 defects fixed in stage B

### STAB-010 — Hard was stored as a failure — FIXED

- **Component:** `services/engines/session.ts` (`attemptRating`)
- **Root cause:** the row wrote `correct = rating >= 3`, while both schedulers
  increment `correct` for `rating === 1 ? 0 : 1`. A Hard answer therefore moved
  the word's counters as a success and wrote a review row as a failure, and
  accuracy read from the rows disagreed with the counters for the same event.
- **Decision (owner's model):** Hard is a successful recall. `correct` is true
  for ratings 2–4; the exact grade stays in `rating`; existing rows are not
  rewritten, so old Hard rows still say what they said and readers see `rating`
  as the authoritative grade.
- **Reproduction:** rate a due card Hard → row `{ rating: 2, correct: false }`,
  memory `correct + 1`. The existing ledger test asserted the false value, which
  is how the inconsistency survived.
- **Fix:** `correct = rating > 1`. The ledger test's assertion was corrected (its
  `rating: 2` assertion is unchanged), not deleted.
- **Regression:** `services/engines/session.test.ts` — "a Hard rating is recorded
  as a successful recall and keeps its grade" and "an Again rating is still a
  failed recall"; `tests/memory-engin/ledger.test.ts` — the corrected scheduled
  review row.
- **Verification:** all pass; the new session test fails on the pre-fix line.

### STAB-011 — An unreadable due date made a card unreachable — FIXED

- **Component:** `services/engines/memory.ts` (`isDue`), `services/engines/session.ts` (`reviewQueue`)
- **Root cause:** `isDue` required a finite parsed date; a non-New record with a
  corrupt `due` was therefore never due. `sanitizeMemory` would have repaired it
  on the next rating, but no rating could ever be reached.
- **Reproduction:** `{ state: 'Review', due: 'not-a-date' }` → `isDue false`,
  `reviewQueue []`.
- **Fix:** a non-finite `due` on a non-New (or introduced) record counts as due;
  the next answer repairs the date. The queue sorts unreadable dates first, so
  the repair is not deferred behind every real date.
- **Regression:** `services/engines/memory.test.ts` — "an unreadable due date
  stays reachable, and the next answer repairs it";
  `services/engines/session.test.ts` — "a card with an unreadable due date is
  still in the review queue".
- **Verification:** both pass; the queue test fails on the pre-fix `isDue`.

### STAB-012 — A backwards clock made a due card unratable — FIXED

- **Component:** `services/memory-engin/adapter.ts` (`rate`, `preview`),
  `services/engines/memory.ts` (`rateMemory`)
- **Root cause:** both schedulers reject a review earlier than the card's own
  last review. The adapter turned that into `scheduler-failed`; the legacy path
  fell through its catch and rescheduled the card as new. Either way a due card
  could not be answered until the clock passed the stored review time, and the
  legacy path silently rewrote the schedule.
- **Reproduction:** booted FSRS-7 engine, rate at `T`, then `preview`/`rate` at
  `T − 1 h` → `scheduler-failed`; legacy `rateMemory` → state reset.
- **Fix:** both run the scheduler at `max(now, lastReviewAt)`. The engine event
  records that instant so the record's own history stays monotonic; the session's
  review row keeps the device's true time, so the history shows what the clock
  said.
- **Regression:** `tests/memory-engin/clock-skew.test.ts` — "the FSRS-7 adapter
  previews and rates a card when the clock steps back" and "the legacy scheduler
  clamps instead of resetting the card".
- **Verification:** both pass on the fix and fail on the previous behaviour
  (typed failure / reset). Only a synthetic clock was tested, not a device.

### STAB-013 — A corrupt schedule was silently reset, erasing history — FIXED

- **Component:** `services/memory-engin/live.ts` (`scheduleAnswer`),
  `services/engines/memory.ts`, `services/engines/session.ts`, `store`,
  `components/StorageNotice.tsx`
- **Root cause:** `sanitizeMemory` repairs a non-New record with no usable
  stability/difficulty into a New one, which both paths then rate from scratch:
  the card's `reps`/`lapses` were replaced by the new card's 1/0. Nothing told
  the learner, and `record.ts` explicitly forbids quietly treating a real card as
  new.
- **Reproduction:** `{ state: 'Learning', stability: 0, difficulty: 0, reps: 12,
  lapses: 1 }` rated Good → `reps 1, lapses 0`, no signal anywhere.
- **Fix:** corruption is detected before sanitising (`isCorruptSchedule`); the
  schedule restarts, but `reps`, `lapses` and `introducedAt` survive. The answer
  result carries `repairedWordId`, and the store shows one quiet notice
  (`storage-repair-notice`) saying the history was kept and the word
  rescheduled; it clears when the next session starts.
- **Regression:** `services/engines/memory.test.ts` — "a corrupt schedule is
  repaired with its counters and history kept" and "a valid record is never
  reported as repaired"; `services/engines/session.test.ts` — "a corrupt schedule
  is repaired in the session, reported, and its history kept".
- **Verification:** all pass; the session test fails on the pre-fix counters.
  The notice was not observed on a screen in this stage.

## P2 defects — closed in stage C

| ID | Component | Defect | Evidence | Correction as shipped | Status |
| --- | --- | --- | --- | --- | --- |
| STAB-014 | `memory-engin/live.ts` | Every adapter failure becomes `engine-unavailable`, so a corrupt record or clock skew is reported as "reopen Memora", which never helps. | Code inspection of the two failure branches | Propagate the `EngineFailure` code and word the notice per cause  | FIXED — `stage-c.test.ts`: the adapter code survives to the notice |
| STAB-015 | `engines/session.ts` | On an activated store with no engine, a lesson answer writes a graded review row and increments `newByDay`/`newlyIntroduced`, but never sets `introducedAt` or a schedule. | Probe with `installSchedulingEngine(null)` | Return `firstIntroduction: false` on that branch; decide whether a graded row should be written  | FIXED — `stage-c.test.ts`: a refusal introduces nothing, writes no graded row |
| STAB-016 | `storage/engineDefault.ts` | A fresh install returns `nothing-stored`, writes no engine marker, and schedules its first day on FSRS-6; it moves to FSRS-7 at the next launch. No corruption (history replays), but the declared default is not what runs. | Probe on a real lesson; code confirmed | Write the engine marker when the first root is created  | VERIFIED, FIXED in #18 — `stage-c.test.ts`: a marker-less library is FSRS-7 |
| STAB-017 | `interaction/coordinator.ts` | Dedupe runs after policy: a delivery suppressed by preference still arms the cooldown, so the next real press is reported as `duplicate` with no cue. | Probe: haptics off, press twice → second reason `duplicate` | Record the dedupe key only when a channel actually dispatches  | FIXED — `stage-c.test.ts`: no dispatch, no cooldown |
| STAB-018 | `interaction/coordinator.ts` | `open` grows one entry per accepted press and is only cleared by `commit/cancel/fail/settle`, none of which production calls. | Code inspection; no production call site | Clear on settle from the press boundary, or bound the map  | FIXED — `stage-c.test.ts`: open events bounded at 64 |
| STAB-019 | `interaction/coordinator.ts` | Diagnostics count a press-in as an accepted interaction, so one tap reports `accepted: 2`. | Code inspection: `accepted: duplicate ? 0 : 1` regardless of phase | Count acceptance only when `phase !== 'pressed'`  | FIXED — `stage-c.test.ts`: the press-in is not an acceptance |
| STAB-020 | `engines/session.ts` | `attemptMatch` schedules from caller-supplied `correct` flags, unlike `attemptAnswer`, which resolves correctness itself. A fabricated round schedules every word as Good. | Probe: fabricated all-correct round → 4 reviews, rating 3 | Derive correctness inside the engine from the pairs/round result  | FIXED — `stage-c.test.ts` + `boundary.test.ts`: the round is replayed from the joins |
| STAB-021 | `public/sw.js` | A non-2xx network response wins over a cached copy, so a deployment that drops a hashed asset breaks an open tab that already holds the bytes. | worker harness: seeded asset + fetch 404 → 404 returned | On same-origin GET with `!response.ok` and a cache hit, return the cached response  | FIXED — boot `phase7-cache.spec.ts`; cache beats a non-2xx |
| STAB-022 | `app/(tabs)/practice.tsx` | Listening practice is offered with TTS off; the prompt is hidden and the speaker is disabled, so the exercise cannot be performed and no error is shown. | Code: tile listed unconditionally; `AudioButton` disabled when `!ttsEnabled` | Disable the tile with a "Needs Speech" subtitle, or reveal the word when TTS is off  | FIXED — `stage-c-sweep.spec.ts`: the tile is blocked with "Needs Speech" |
| STAB-023 | `engines/session.ts` | `prepareSession` weights an `intro` step as 1 while `stepWeight` weights it 0, so a repaired session can report a total the engine never credits. | Code inspection, two weight functions | Reuse `stepWeight`  | FIXED — `session.test.ts`: `prepareSession` uses `stepWeight` |
| STAB-024 | `playwright.config.ts` | `reuseExistingServer: true` on a fixed port (`localhost:8081`) cannot tell whose build is listening. On this machine a static server for another checkout's stale `dist/` held 8081, so the first full run tested that checkout: 125 passed / 19 failed, every failure in PR #20's own new specs. Pointed at this branch's own server, the same suite passed 154/154. | Observed directly: the listener was `serve-dist.mjs --root=/Users/mrh3ydari/Desktop/Memora/dist`; bundle inspection showed the branch's code only after moving to port 8093 | Serve a build stamp and assert it, or allocate the port per worktree  | FIXED — `scripts/dev-port.test.ts`; the port follows the worktree |

## P3 defects

| ID | Component | Defect | Correction as shipped | Status |
| --- | --- | --- | --- | --- |
| STAB-030 | `app/session.tsx` | The keyboard listener effect has no dependency array and rebinds on every render. Correct, but avoidable work on the answer path. | Depend on step/revealed/feedback; stabilise callbacks with refs  | FIXED — one listener bound through a ref |
| STAB-031 | `app/(tabs)/home.tsx` | The primary Review action is silent when `startReview()` returns false (queue emptied between render and press). | Navigate to `/review` or show the reason, as Practice does  | FIXED — the review press falls back to `/review` |
| STAB-032 | `app/session.tsx` | The session footer pays the bottom safe-area inset twice (`edges` includes `bottom`, `Screen` also pads the footer). | Drop `bottom` from `edges`; verify on device  | FIXED — `edges` drops `bottom`; boot standalone geometry |
| STAB-033 | README, `public/index.html`, `public/manifest.json` | Stage A corrected the README (numbers, scheduler, no Firefox) and removed Firefox from the cross-browser gate. The served copy still describes FSRS-6: `public/index.html` three times and `public/manifest.json` once. | Describe the shipped default in the served copy when the release report is written  | FIXED — `tests/ui/served-copy.test.ts`: the served copy says FSRS-7 |
| STAB-034 | `public/index.html` | `og:image` is a 512×512 icon but declares 1280×640. | Declare 512×512 or ship a real share card  | FIXED — `served-copy.test.ts`: 512×512 and `summary` |
| STAB-035 | `memory-engin/bootstrap.ts` | `reschedule({history: []})` throws; unreachable today because every caller pre-checks. | Return a typed empty result  | FIXED — `bootstrap.test.ts`: an empty replay returns a New card |
| STAB-036 | `engines/memory.ts` | `sanitizeMemory` keeps `stabilityFast`/`model` on a record it forces back to New, leaving a hybrid record for a later reader. (Unrelated to STAB-013: the repair now keeps counters, but the hybrid fields are still there until a real rating overwrites them.) | Clear model fields when the state is reset  | FIXED — `memory.test.ts`: model fields cleared with the state |
| STAB-025 | `tests/e2e/practice.spec.ts` | The reverse-feedback test asserted the footer does not contain the answer's letters; the static footer sentence ends in "your review schedule", and "your" is a curriculum word, so the test failed for that word alone depending on the shuffled step. Product was correct. | Compare the footer against the feedback phrase (`— Correct`, `answer:`), not the word's letters — corrected in stage B — FIXED | FIXED in stage B |
| STAB-026 | `tests/e2e/phase7.spec.ts` | The development-preview service-worker test polled for 10 s after reload; under four workers sharing one Metro server the app's asynchronous unregister had not finished, so the full suite failed 1 of 154 while the spec passed alone. Product was correct. | Poll for 30 s and say why — corrected in stage B — FIXED | FIXED in stage B |
| STAB-037 | `tests/e2e/phase13.spec.ts`, `tests/e2e/a11y.spec.ts` | Three sweeps did many dev-server page loads inside a single test, so their whole cost sat against the one 90 s per-test budget: the responsive sweep loaded five routes at five widths (25 navigations, 1.1m here) and the 44px and 320px-overflow sweeps loaded all 18 routes each (1.4m on CI, 84–89 s of a 90 s budget). CI failed `e2e (dev server)` on the responsive sweep with `page.goto … Test timeout of 90000ms exceeded` navigating to `/profile`; no assertion failed and no layout was ever reported wrong. | One test per width, and one per route, the shape the axe checks in the same file already use, with an explicit budget where a sweep keeps several loads — corrected in stage B — FIXED | FIXED in stage B |
| STAB-038 | `tests/e2e/phase7.spec.ts`, `services/offline.ts` | The dev-preview cleanup (`enforceOwnedCacheOnly`, fire-and-forget after `initOfflineLifecycle`) is polled for 30 s after a reload. It outlived that window once in a full four-worker suite run and twice in a doubled-load run, while passing 5/5 serially (3.2 s each), in the full runs before and after, and in CI (6.5 s). A probe of the same sequence saw the unregister 216 ms after document start idle and 1.7–2.8 s under four concurrent loads, so the count is right and the arrival is late under a saturated dev server; which side dominates was not isolated. | Wait on a readiness signal for the cleanup, or have the app await it, instead of a fixed window — not changed in stage B  | FIXED — `services/offline.ts` publishes a marker; `phase7.spec.ts` waits on it |
| STAB-039 | `tests/e2e/practice-feedback.spec.ts` | The practice-card overlap check measured the card at scroll 0 the moment it was visible, and three inputs that decide its height were unsettled: the safe-area insets arrive a frame or two after the document starts, the Inter faces swap in later and re-wrap a line, and the prompt is a word drawn at random, so a long one ("good morning") makes the card taller than the scrolling body and puts the grid below the fold. CI's `e2e (production export)` job failed with `option 4 ends (686) above the footer (661)`; reproduced at 1 in 6 and 4 in 16 export runs, and the same card scrolled into view sat nine pixels clear, so the product was correct. | Wait for the fonts, frame until the geometry stops moving, and measure the list scrolled into view, which is where a learner has it — corrected in stage B — FIXED | FIXED in stage B |
| STAB-040 | `tests/e2e/haptics-preference.spec.ts` | The "default-on preference turns off" case failed 2 of 8 runs against `main` (`a82aa8f`) built in its own worktree: a synthetic touch tap on the settings switch is occasionally dropped while the pane's entrance transform settles, so the press never reaches the control. | Press with `click` on these desktop-Chromium projects; 10 of 10 runs pass | FIXED — stage C (pre-existing, not caused by this stage) |
| STAB-041 | `tests/e2e/haptics-preference.spec.ts` | In the full export suite one run reloaded the page before the queued settings write landed: the switch reads its position from the optimistic store while the write waits behind the serial queue, so the reload read the stored document from before the tap. Never reproduced by running the file alone (6 of 6 pass). | Assert the stored document holds the new value before reloading; the reload assertions are unchanged, 6 of 6 repeat runs pass | FIXED — stage C gate |

## Not defects, recorded so they are not re-opened

- **Recovery replaces newer progress.** Settings' restore says so before it acts
  and takes a snapshot first; it is a warned one-way door, not silent loss.
- **Merged duplicate sequence numbers after cross-tab merge.** Reported by the
  ledger audit and documented in `ledger.ts`; it does not corrupt a schedule.
- **A never-visited route offline shows the offline page.** STAB-005.
- **The first full browser run's 19 failures.** They were caused by STAB-024, not
  by the branch: the suite ran against another checkout's stale export. Re-run
  against this branch, the same suite passed 154/154. The incident is kept in the
  record because a green suite that can test foreign code is not evidence.
