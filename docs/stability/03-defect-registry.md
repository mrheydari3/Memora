# 03 — Defect registry

Every entry was reproduced before it was recorded. "Fixed" means a regression
test exists and passes on this branch; "open" means the defect is still present
and carries a proposed correction. Nothing here is claimed as verified on a
physical device.

Baseline: `3aa7e85` (main). Branch: `fix/global-stability`.

| Severity | Found | Fixed in stage A | Open | Withdrawn |
| --- | ---: | ---: | ---: | ---: |
| P0 — data loss / unusable app | 0 | 0 | 0 | 0 |
| P1 — core loop or availability | 5 | 4 | 0 | 1 |
| P2 — wrong behaviour, contained | 15 | 0 | 15 | 0 |
| P3 — polish / documentation drift | 7 | 0 | 7 | 0 |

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

## P2 defects

| ID | Component | Defect | Evidence | Proposed correction |
| --- | --- | --- | --- | --- |
| STAB-010 | `session.ts` | A Hard rating (2) writes `reviews[].correct: false`, while both schedulers count it as a success. Statistics and per-word counters disagree about one event. | Code inspection of `correct = rating >= 3` vs `correct: rating === 1 ? 0 : 1` | One semantic: Hard is a successful recall (`rating > 1`), or document the split. Owner decision. |
| STAB-011 | `engines/memory.ts` | A non-New card with an unparseable `due` is never due: `isDue` returns false and the card is unreachable for review forever. | Probe: `due: 'not-a-date'` → `isDue false`, `reviewQueue []`, while `sanitizeMemory` would repair it | Treat a non-finite `due` on a non-New card as due so the next answer repairs it |
| STAB-012 | `memory-engin/adapter.ts` | Any backwards clock skew (`now < lastReviewAt`) makes `rate` and `preview` fail; all four previews show `—`, and a due card cannot be rated or skipped for the rest of the session. | Probe with the real booted scheduler: −1 ms and −1 s both `scheduler-failed` | Call the scheduler at `max(now, lastReviewAt)` while recording the true `now` |
| STAB-013 | `live.ts` / `memory.ts` | A corrupt non-New record (stability 0) is silently reset to New and re-introduced on the next rating, resetting `reps`/`lapses`. `record.ts` explicitly forbids quietly treating a real card as new. | Probe: `state Learning, reps 12 → 1, lapses 1 → 0` | Refuse with a typed reason, or label `legacy` while preserving counters |
| STAB-014 | `memory-engin/live.ts` | Every adapter failure becomes `engine-unavailable`, so a corrupt record or clock skew is reported as "reopen Memora", which never helps. | Code inspection of the two failure branches | Propagate the `EngineFailure` code and word the notice per cause |
| STAB-015 | `engines/session.ts` | On an activated store with no engine, a lesson answer writes a graded review row and increments `newByDay`/`newlyIntroduced`, but never sets `introducedAt` or a schedule. | Probe with `installSchedulingEngine(null)` | Return `firstIntroduction: false` on that branch; decide whether a graded row should be written |
| STAB-016 | `storage/engineDefault.ts` | A fresh install returns `nothing-stored`, writes no engine marker, and schedules its first day on FSRS-6; it moves to FSRS-7 at the next launch. No corruption (history replays), but the declared default is not what runs. | Probe on a real lesson; code confirmed | Write the engine marker when the first root is created |
| STAB-017 | `interaction/coordinator.ts` | Dedupe runs after policy: a delivery suppressed by preference still arms the cooldown, so the next real press is reported as `duplicate` with no cue. | Probe: haptics off, press twice → second reason `duplicate` | Record the dedupe key only when a channel actually dispatches |
| STAB-018 | `interaction/coordinator.ts` | `open` grows one entry per accepted press and is only cleared by `commit/cancel/fail/settle`, none of which production calls. | Code inspection; no production call site | Clear on settle from the press boundary, or bound the map |
| STAB-019 | `interaction/coordinator.ts` | Diagnostics count a press-in as an accepted interaction, so one tap reports `accepted: 2`. | Code inspection: `accepted: duplicate ? 0 : 1` regardless of phase | Count acceptance only when `phase !== 'pressed'` |
| STAB-020 | `engines/session.ts` | `attemptMatch` schedules from caller-supplied `correct` flags, unlike `attemptAnswer`, which resolves correctness itself. A fabricated round schedules every word as Good. | Probe: fabricated all-correct round → 4 reviews, rating 3 | Derive correctness inside the engine from the pairs/round result |
| STAB-021 | `public/sw.js` | A non-2xx network response wins over a cached copy, so a deployment that drops a hashed asset breaks an open tab that already holds the bytes. | worker harness: seeded asset + fetch 404 → 404 returned | On same-origin GET with `!response.ok` and a cache hit, return the cached response |
| STAB-022 | `app/(tabs)/practice.tsx` | Listening practice is offered with TTS off; the prompt is hidden and the speaker is disabled, so the exercise cannot be performed and no error is shown. | Code: tile listed unconditionally; `AudioButton` disabled when `!ttsEnabled` | Disable the tile with a "Needs Speech" subtitle, or reveal the word when TTS is off |
| STAB-023 | `engines/session.ts` | `prepareSession` weights an `intro` step as 1 while `stepWeight` weights it 0, so a repaired session can report a total the engine never credits. | Code inspection, two weight functions | Reuse `stepWeight` |
| STAB-024 | `playwright.config.ts` | `reuseExistingServer: true` on a fixed port (`localhost:8081`) cannot tell whose build is listening. On this machine a static server for another checkout's stale `dist/` held 8081, so the first full run tested that checkout: 125 passed / 19 failed, every failure in PR #20's own new specs. Pointed at this branch's own server, the same suite passed 154/154. | Observed directly: the listener was `serve-dist.mjs --root=/Users/mrh3ydari/Desktop/Memora/dist`; bundle inspection showed the branch's code only after moving to port 8093 | Serve a build stamp and assert it, or allocate the port per worktree |

## P3 defects

| ID | Component | Defect | Proposed correction |
| --- | --- | --- | --- |
| STAB-030 | `app/session.tsx` | The keyboard listener effect has no dependency array and rebinds on every render. Correct, but avoidable work on the answer path. | Depend on step/revealed/feedback; stabilise callbacks with refs |
| STAB-031 | `app/(tabs)/home.tsx` | The primary Review action is silent when `startReview()` returns false (queue emptied between render and press). | Navigate to `/review` or show the reason, as Practice does |
| STAB-032 | `app/session.tsx` | The session footer pays the bottom safe-area inset twice (`edges` includes `bottom`, `Screen` also pads the footer). | Drop `bottom` from `edges`; verify on device |
| STAB-033 | README, `public/index.html`, `public/manifest.json` | Served copy and the README still describe FSRS-6 as the scheduler, and the README's cross-browser row lists Firefox (out of scope). Verification counts are stale (54 surfaces/22 routes vs the measured 56/24; 119 browser tests vs the measured 154). Firefox has been removed from `playwright.cross-browser.config.ts`; the served copy and README numbers are still to correct. | Correct the claims when the release report is written |
| STAB-034 | `public/index.html` | `og:image` is a 512×512 icon but declares 1280×640. | Declare 512×512 or ship a real share card |
| STAB-035 | `memory-engin/bootstrap.ts` | `reschedule({history: []})` throws; unreachable today because every caller pre-checks. | Return a typed empty result |
| STAB-036 | `engines/memory.ts` | `sanitizeMemory` keeps `stabilityFast`/`model` on a record it forces back to New, leaving a hybrid record for a later reader. | Clear model fields when the state is reset |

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
