# Memora 4.0 — Phase 11 defect register

**Baseline:** `e71ae3b` (current `main`, merged and deployed).
**Branch:** `repair/v4-production-hardening`, cut from `e71ae3b`.
**Status of this document:** step 1 and 2 only. No source file has been changed, no test has been
written, and nothing has been merged or deployed.

## How this register was produced

Every entry below comes from reading the shipping source at `e71ae3b`, not from an earlier audit
document. Where an earlier conclusion is contradicted by the code, the contradiction is recorded in
[Corrections to the earlier audit](#corrections-to-the-earlier-audit) with the code that proves it.

Files read in full or in the relevant part: `services/storage/persistence.ts`,
`services/storage/learning.ts`, `services/storage/serialQueue.ts`, `services/storage/backup.ts`,
`services/storage/migrate.ts` (`isStorageV4`, `inspectStoredV4Root`), `services/engines/session.ts`,
`services/engines/memory.ts`, `services/engines/stats.ts`, `services/import.ts`,
`store/useLearningStore.ts`, `store/useSettingsStore.ts`, `data/repository.ts`,
`services/offline.ts`, `services/offline-core.ts`, `public/sw.js`, `app/_layout.tsx`,
`app.json`, `package.json`, `services/nace.ts`, plus `npm audit --json` on the committed lockfile.

**"Confirmed by"** has exactly two allowed values in this register:

- **code** — the defect follows from the statements in the named files; no test has been run yet.
- **test** — a failing test exists that reproduces it. Nothing in this register is in that state yet;
  writing those tests is step 4, which has not started.

Nothing here is marked fixed, and no fix is described as implemented. The "planned fix" and
"proving test" columns are intentions, not results.

## Summary

| Area | Defects | Critical | High | Medium | Low |
| --- | --- | --- | --- | --- | --- |
| 1. Storage and concurrency | 11 | 2 | 2 | 5 | 2 |
| 2. Learning engine integrity | 7 | 0 | 2 | 3 | 2 |
| 3. PWA and offline engine | 6 | 1 | 2 | 2 | 1 |
| 4. Performance | 4 | 0 | 1 | 3 | 0 |
| 5. Security and dependencies | 5 | 0 | 2 | 2 | 1 |
| **Total** | **33** | **3** | **9** | **15** | **6** |

Severity meaning used here:

- **Critical** — silent loss of user progress, or the app is unusable offline, in a flow a real
  learner can reach without unusual hardware.
- **High** — corrupted scoring/ledger data, a broken promise the release documents make, or a
  tampered file that bricks the app.
- **Medium** — wrong behaviour or missing limit in a narrower case; no silent loss of history.
- **Low** — hygiene, cleanup or diagnostic quality.

### Severity order at a glance

1. `D-1.1` stale save overwrites a newer tab during quota recovery (Critical)
2. `D-1.2` generation trim deletes another tab's in-flight chunks (Critical)
3. `D-3.1` a cache-write failure turns a successful network response into an error page (Critical)
4. `D-1.3` restore races an active tab and loses the restore (High)
5. `D-1.4` backup export can capture a torn state (High)
6. `D-3.2` offline install succeeds without the assets needed to boot (High)
7. `D-3.3` "Cached" is an entry count, not cache integrity (High)
8. `D-2.1` matching rounds accept any word ids and inflate completion (High)
9. `D-2.2` answer correctness is supplied by the caller (High)
10. `D-4.1` every answer serialises the whole root twice on the main thread (High)
11. `D-5.1` imported backup schema is validated only two levels deep (High)
12. `D-5.3` 8 npm advisories, 1 critical, 3 only fixable by downgrading Expo (High)

---

## Area 1 — Storage and concurrency

| ID | Severity | Title | Confirmed by |
| --- | --- | --- | --- |
| D-1.1 | Critical | Quota-recovery retry ignores the expected revision | code |
| D-1.2 | Critical | Stale-generation trim deletes another tab's in-flight chunks | code |
| D-1.3 | High | Restore is not serialised against the write chain or other tabs | code |
| D-1.4 | High | Backup export can read a root and chunks from different generations | code |
| D-1.5 | Medium | The restore rollback copy is written and never read | code |
| D-1.6 | Medium | Restore leaves the previous chunked generation behind | code |
| D-1.7 | Medium | Simultaneous settings changes lose one edit | code |
| D-1.8 | Medium | Writes keep retrying the full root after persistence has failed | code |
| D-1.9 | Medium | A lower revision is treated as current | code |
| D-1.10 | Low | A failed root swap in the sync path leaves the temp key | code |
| D-1.11 | Low | Restore's compensating write can itself throw | code |

### D-1.1 — Quota-recovery retry ignores the expected revision

- **Severity:** Critical · **Confirmed by:** code
- **Affected:** `services/storage/persistence.ts` — `persist()` (recovery branch),
  `writeOnce()`, `conflictResult()`.
- **Reproduction:** two tabs on the same origin. Tab A is at revision 5 with storage nearly full.
  Tab A answers a question: the first `writeOnce` throws a quota error. While A is pruning, tab B
  saves and commits revision 6. A re-reads the root (now revision 6), calls `trimStaleProgress`, then
  `writeOnce(storage, root, state, mode, rootBytes, trimmed)` — with **no comparison against
  `expectedRevision`** — and writes revision 7 containing A's stale snapshot. B's answers are gone
  with no conflict notice.
- **Root cause:** the `expectedRevision` guard exists only in the first attempt block. The recovery
  branch re-reads a fresh root specifically so it can retry, and then never re-runs the check the
  fresh read made possible. Recovery is the one path where a concurrent write is most likely, since
  the prune-and-retry window is the longest in the save.
- **Why it matters:** this is the exact scenario BUG-29 was closed for, and it is reached by ordinary
  use — a learner with a large history in two tabs, one of them at the quota edge.
- **Planned fix:** run the same revision guard before every write attempt in the recovery branch,
  including after `trimStaleProgress` and after `pruneBackups`. A mismatch returns `conflictResult`
  carrying the newer revision so the store's existing adopt path runs.
- **Proving test:** `services/storage/concurrency.test.ts` — "a save that fails on quota and then
  recovers does not overwrite a root written meanwhile"; asserts the newer bookmarks survive and the
  stale save reports `conflict: true`.

### D-1.2 — Stale-generation trim deletes another tab's in-flight chunks

- **Severity:** Critical · **Confirmed by:** code
- **Affected:** `services/storage/persistence.ts` — `trimStaleProgress()`, `writeChunked()`,
  `removeGeneration()`.
- **Reproduction:** tab A (chunked install) begins a save: it writes generation `genA`'s memory and
  review chunks, then has not yet swapped the root. Tab B hits quota and recovers:
  `trimStaleProgress` deletes every key under `memory:v4:progress:` whose prefix is not the **current
  root's** prefix — which includes all of `genA`. Tab A now swaps its root in, pointing at chunks that
  no longer exist. The next load throws "Saved memory chunk … is missing" and the tab cannot hydrate;
  the previous generation is already gone.
- **Root cause:** the trim treats "not referenced by the root I just read" as "orphaned". A generation
  under construction is unreferenced by definition until its root swap, so the rule cannot distinguish
  garbage from work in progress.
- **Why it matters:** it destroys the recovery copy and the new data in one step, and it only happens
  on installs large enough to be chunked — the learners with the most history.
- **Planned fix:** give generations a claim record (key + timestamp + tab id) written before the first
  chunk, and let trim delete only generations whose claim is complete-and-superseded or older than a
  bounded age. Combined with a Web Locks (`navigator.locks`) write lease where available, with the
  timestamp rule as the fallback.
- **Proving test:** `services/storage/concurrency.test.ts` — deterministic interleaving double that
  pauses A after its chunk writes, runs B's quota recovery, then resumes A; asserts A either completes
  with readable chunks or aborts without a broken root.

### D-1.3 — Restore is not serialised against the write chain or other tabs

- **Severity:** High · **Confirmed by:** code
- **Affected:** `services/storage/backup.ts` — `restoreV4Backup()`, `writeRestoredRoot()`;
  `store/useLearningStore.ts` — `commit()`; `services/storage/learning.ts`.
- **Reproduction:** tab A restores a backup. Tab B is mid-session and has a save in flight computed as
  `storageRevision + pendingSaves` = R+1. The restore writes revision R+1. When B's queued task runs,
  it reads root revision R+1, tests `R+1 > R+1` (false), and writes R+2 with B's pre-restore snapshot.
  The restore is silently undone. Nothing flushes or drains the write chain before the restore, and no
  tab is told to reload.
- **Root cause:** restore is a second writer that bypasses `saveLearningStateToStorage`, so it is
  outside the only serialisation the app has. The revision it chooses (`previous + 1`) is exactly what
  a concurrent in-flight save already expects.
- **Why it matters:** restore is the recovery path for a corrupted library; if it can be overwritten
  by a background tab, the user's last resort is unreliable.
- **Planned fix:** `await flushLearningWrites()` in the calling tab, take the write lease, write through
  a single restore entry point that other tabs observe (a restore epoch in the root, bumping revision
  past any expected value), and have the store adopt the restored root on the resulting storage event.
- **Proving test:** `tests/e2e/two-tab-restore.spec.ts` (two browser contexts) plus a unit test with a
  storage double that runs a save between restore's read and write.

### D-1.4 — Backup export can read a root and chunks from different generations

- **Severity:** High · **Confirmed by:** code
- **Affected:** `services/storage/backup.ts` — `createV4Backup()`.
- **Reproduction:** export while a chunked save is between its chunk writes and its root swap. The
  export reads the root (generation G1), then hydrates, and either reads G2's chunks (if the swap lands
  first, the descriptor says G1 and the keys are still there, so it succeeds with mixed content) or
  throws because the save's cleanup removed G1. A thrown export is handled; a *mixed* export is written
  to disk as a valid file with no warning.
- **Root cause:** the root is read once, and its chunks are read afterwards with no revision re-check
  and no flush. There is no consistency token in the envelope.
- **Why it matters:** a backup that looks complete but holds a mixture of two moments is worse than no
  backup, because it is trusted.
- **Planned fix:** `flushLearningWrites()` first; capture `revision` before hydration and re-read it
  after; retry once on mismatch; write the revision and a chunk-count manifest into the envelope so a
  restore can verify it.
- **Proving test:** `services/storage/backup.test.ts` — storage double that mutates the root between
  the export's read and its chunk reads; asserts a retry and a consistent file, or a clear failure.

### D-1.5 — The restore rollback copy is written and never read

- **Severity:** Medium · **Confirmed by:** code
- **Affected:** `services/storage/backup.ts`, `services/storage/migrate.ts`
  (`V4_RESTORE_BACKUP_KEY`).
- **Reproduction:** grep the repository for the key: it appears only in `migrate.ts` (definition),
  `backup.ts` (one `setItem`) and the tests. No reader exists, so "the previous library is preserved"
  only helps inside the `catch` of the same call, which already holds `previousRoot` in memory.
- **Root cause:** the recovery copy was added for a rollback flow that was never built.
- **Why it matters:** the release documentation implies a rollback path after a bad restore. If the
  tab closes mid-restore, the copy cannot be reached by any user action.
- **Planned fix:** decide and implement one: either a visible "undo last restore" in Settings that
  reads the key, or remove the key and say plainly that restore is validated-then-written. The register
  will record which, with the code.
- **Proving test:** unit test for whichever behaviour is chosen; e2e assertion that the key is either
  offered or absent.
- **Outcome (Batch 4).** Implemented as the visible recovery path, not a silent key.
  `services/storage/recovery.ts` stores the pre-restore root plus a non-expiring snapshot lease on the
  generation it points at (`memory:v4:lease:snap:<generation>`, the Batch 1 lease family);
  `V4_RESTORE_BACKUP_KEY` is no longer written or read anywhere. Settings shows "Recover previous
  progress" only while a snapshot exists, with its timestamp and size, behind an inline confirmation.
  Recovery validates the snapshot by hydrating it, then replaces the root in one atomic swap under the
  writer token. A snapshot that cannot be written refuses the restore; a corrupt or incomplete
  snapshot, a quota failure and a lost race are each refused with a reason, and the snapshot is left in
  place. Proof: `services/storage/recovery.test.ts`, 11 cases.

### D-1.6 — Restore leaves the previous chunked generation behind

- **Severity:** Medium · **Confirmed by:** code
- **Affected:** `services/storage/backup.ts` — `restoreV4Backup()`; `persistence.ts` —
  `V4_PROGRESS_PREFIX` cleanup.
- **Reproduction:** restore over an install large enough to be chunked. The restored root has no
  `progress` descriptor and the old `memory:v4:progress:*` keys remain indefinitely; they are only
  collected if a later save hits quota.
- **Root cause:** restore writes a monolithic root and never performs the generation cleanup that
  `writeChunked` does after a swap.
- **Why it matters:** on iOS, the space those chunks occupy is what the next save needs.
- **Planned fix:** after a verified restore, delete every key under the progress prefix (and the temp
  key), then verify.
- **Proving test:** `backup.test.ts` — restore over a chunked root asserts no progress keys remain.
- **Outcome (Batch 5).** The restore now runs `trimStaleProgress` against the restored root before it
  returns, which collects every unreferenced generation and expired lease plus the temp key. One
  generation is deliberately kept: the one the recovery snapshot pins (D-1.5), because deleting it
  would make the way back worthless. When that snapshot is replaced by a newer restore, the older
  generation is released and the next trim collects it. Proof: `backup.test.ts` — restore over a
  chunked root with an extra orphan generation keeps the pinned one and removes the orphan.

### D-1.7 — Simultaneous settings changes lose one edit

- **Severity:** Medium · **Confirmed by:** code
- **Affected:** `store/useSettingsStore.ts` — `update()`; `data/repository.ts` — `saveSettings()`;
  `data/storageKeys.ts`.
- **Reproduction:** two tabs. Tab A switches sound off; tab B switches haptics off. Each writes the
  whole settings object from its own in-memory copy, so B's write reverts A's change (or the reverse,
  by ordering). There is no revision, no merge, and no storage-event subscription for settings.
- **Root cause:** a serial queue inside one tab cannot serialise two tabs writing one key.
- **Why it matters:** settings are small but user-visible; a toggle that silently reverts reads as a
  broken app.
- **Planned fix:** re-read and merge before write (only the keys this tab changed), under a settings
  revision; adopt external changes on the `storage` event.
- **Proving test:** `services/storage/settings-concurrency.test.ts` with two store instances and an
  interleaving storage double.
- **Outcome (Batch 5).** Field-level merge on write, in `services/storage/settingsMerge.ts`. The
  settings store keeps the object it last knew storage to hold as its baseline; a field is this tab's
  to write only when it differs from that baseline, so a stale tab cannot revert a switch it never
  touched. `writeSettingsMerged` re-reads and writes inside `withStorageLock('memora-v4-settings')`,
  the same `navigator.locks` discipline the root swap uses, and the store adopts the merged result.
  The same field resolves to the last writer. No settings revision was added: a revision would only
  tell the tab that it lost, which the merge already prevents, and it would change the stored shape
  every existing read depends on. Not adopted: live `storage`-event subscription, which would rewrite
  the page under the learner mid-toggle; the read-merge-write closes the data loss the defect names.
  Proof: `services/storage/settingsMerge.test.ts`, 7 cases.

### D-1.8 — Writes keep retrying the full root after persistence has failed

- **Severity:** Medium · **Confirmed by:** code
- **Affected:** `store/useLearningStore.ts` — `commit()`; `services/storage/persistence.ts` —
  `persist()`.
- **Reproduction:** fill the quota, then answer ten questions. Each commit enqueues a save that
  serialises the whole root, fails, prunes, retries, fails again, and logs. No backoff, no degraded
  mode, no coalescing to the newest snapshot.
- **Root cause:** failure is reported to the user but not to the queue.
- **Why it matters:** a learner can keep answering for minutes while the tab burns main-thread time on
  doomed serialisations — the worst possible behaviour on the low-memory phones in the brief.
- **Planned fix:** consecutive-failure counter with a degraded mode (stop attempting until the state
  grows smaller than the last successful payload or the user retries explicitly), and collapse queued
  saves to the latest state.
- **Proving test:** unit test counting `setItem` attempts after N failures; assert the attempt count
  stops growing.
- **Outcome (Batch 5).** After three consecutive non-conflict failures, `saveLearningStateToStorage`
  returns a `failed` result with `stage: 'backoff'` without touching storage. The pause lifts by itself
  when the incoming state holds fewer records than the state that failed (data removed, or a smaller
  backup restored), and immediately for a caller that passes `force` (explicit retry). Record count is
  the cheap proxy for payload size on purpose: serialising to measure bytes would repeat the cost the
  pause exists to avoid. A successful save resets the counter. A conflict is not a storage failure and
  does not count. Proof: `persistence.test.ts` — six saves over a failing double stop growing attempts
  after the third, the paused results name the backoff stage, and a smaller state resumes trying.

### D-1.9 — A lower revision is treated as current

- **Severity:** Medium · **Confirmed by:** code
- **Affected:** `services/storage/persistence.ts` — both guards use `rootRevision(root) > expectedRevision`.
- **Reproduction:** restore a backup taken at revision 3 over a live root at revision 12 (the restore
  writes `previous + 1` = 13 today, but any restore path that lowers the revision — including a v3
  import into a fresh install, revision 1 — exposes this). A tab holding `expectedRevision: 12` then
  saves: `1 > 12` is false, so it overwrites the restore with its stale snapshot.
- **Root cause:** the comparison encodes "never accept a newer root", not "accept exactly the root I
  based this write on".
- **Why it matters:** it is the mechanism behind D-1.3, and it silently defeats any revision reset.
- **Planned fix:** compare for equality once restore can move revisions, or make revisions monotonic
  across restores (timestamp-seeded counter) so the ordering assumption holds.
- **Proving test:** `concurrency.test.ts` — save at expected 12 against a root at revision 3; assert
  conflict rather than overwrite.

### D-1.10 — A failed root swap in the sync path leaves the temp key

- **Severity:** Low · **Confirmed by:** code
- **Affected:** `services/storage/persistence.ts` — `persistMonolithSynchronously()`.
- **Reproduction:** make `setItem(V4_ROOT_KEY, …)` throw while `setItem(V4_ROOT_TEMP_KEY, …)` succeeds.
  The `catch` returns `null` without removing the temp key.
- **Root cause:** the sync path's catch is a bare `return null`; only the async path cleans up.
- **Why it matters:** a stale multi-hundred-kilobyte temp value occupies quota exactly when quota is
  the problem.
- **Planned fix:** remove the temp key in the catch (best effort), then fall through to the async path.
- **Proving test:** `persistence.test.ts` — storage double that throws on the root key only; assert the
  temp key is gone.
- **Outcome (Batch 5).** The synchronous catch removes the temp key best-effort before returning null,
  so the async path takes over with no full-size orphan behind it. Proof: `persistence.test.ts` — a
  sync double that fails the root swap, with the async path also failing; the temp key is absent.

### D-1.11 — Restore's compensating write can itself throw

- **Severity:** Low · **Confirmed by:** code
- **Affected:** `services/storage/backup.ts` — `restoreV4Backup()` catch block.
- **Reproduction:** storage is full, so `writeRestoredRoot` fails; the catch calls
  `setItem(V4_ROOT_KEY, previousRoot)` un-guarded, which also fails. The function rejects instead of
  returning `{ status: 'failed' }`, so Settings shows no reason and the caller's `try` decides the UI.
- **Root cause:** the recovery step is assumed to succeed because it writes data that was just read.
- **Why it matters:** a failed restore should always produce a reason, never an unhandled rejection.
- **Planned fix:** wrap the compensating write, return `failed` with "the previous library could not be
  rewritten; reload before continuing" when it also fails.
- **Proving test:** `backup.test.ts` — storage double that throws after the first write; assert a
  `failed` result with that reason.
- **Outcome (Batch 5).** The compensating write is gone: Batch 4 replaced it with the single atomic
  swap, which leaves the previous root in place instead of rewriting it. What remained was a read that
  could still throw before the swap, in `restoreV4Backup` and in `replaceRootAtomically`; both now
  become a `failed` result with a reason. `recoverSnapshot` guards its snapshot and root reads the same
  way. Proof: `backup.test.ts` — a storage double that throws on every read makes the restore return
  `failed` rather than reject.

---

## Area 2 — Learning engine integrity

| ID | Severity | Title | Confirmed by | Batch 2 |
| --- | --- | --- | --- | --- |
| D-2.1 | High | Matching rounds accept arbitrary ids and inflate completion | code | Fixed |
| D-2.2 | High | Answer correctness is supplied by the caller | code | Fixed |
| D-2.3 | Medium | Undo after a finished session duplicates study time | code | Corrected: not reproducible |
| D-2.4 | Medium | The daily new-word goal gates nothing | code | Fixed: advisory, by decision |
| D-2.5 | Medium | One unknown word id discards a whole restored session | code | Fixed |
| D-2.6 | Low | The review allowance reopens at local midnight mid-session | code | Clarified: by design |
| D-2.7 | Low | A choice step can be answered by typing a shared gloss | code | Fixed |
| D-2.8 | Medium | Every scored answer double-counts its per-word counters | test | Fixed (found in Batch 2) |

### D-2.1 — Matching rounds accept arbitrary ids and inflate completion

- **Severity:** High · **Confirmed by:** code
- **Affected:** `services/engines/session.ts` — `submitMatchRound()`; `store/useLearningStore.ts` —
  `match()`.
- **Reproduction:** a round has four pairs. Call `match([{ wordId: <any known word>, correct: true }])`.
  The engine checks only `getWord(result.wordId)`; it never checks membership in `step.pairs`, never
  checks for duplicates, and never checks length. It then credits one review, one memory update, and
  `done: session.done + step.pairs.length` — a 4-point jump for one answer — and advances. Passing the
  same `wordId` twice in one array credits two reviews and two FSRS updates for one word in one step.
- **Root cause:** the step is the source of truth for what a round contains, but the submitted array is
  trusted wholesale; `done` is computed from the step while the ledger is computed from the array.
- **Why it matters:** this is both a scoring inflation path and a duplicate-ledger path, and it is the
  exact boundary the brief asks to harden ("validate data at the engine boundary instead of trusting
  UI-generated input").
- **Planned fix:** derive the results from `step.pairs`; require the submitted ids to be a permutation
  of the pairs, reject duplicates, and count `done` from the accepted pairs only.
- **Proving test:** `session.test.ts` — three cases: foreign id rejected, duplicate id rejected,
  short array cannot complete the round.

### D-2.2 — Answer correctness is supplied by the caller

- **Severity:** High · **Confirmed by:** code
- **Affected:** `services/engines/session.ts` — `submitAnswer(state, correct, chosen, expected)`;
  `store/useLearningStore.ts` — `choose(optionId, correct)`.
- **Reproduction:** `choose('not-an-option', true)` → the store finds no option, sets
  `chosen = 'not-an-option'`, and passes `correct = true` unchanged. The engine credits a correct
  answer, schedules the word upward, and records `chosen: 'not-an-option'`. Any caller — a stale
  component, a future refactor, a test — can mark any answer correct or wrong.
- **Root cause:** correctness is a parameter rather than a derivation. `evaluateText` exists and
  derives it for typed answers, but `submitAnswer` accepts the boolean instead of requiring it.
- **Why it matters:** FSRS scheduling and the review ledger both inherit whatever boolean arrives;
  there is no single place where "was this right" is decided from the step.
- **Planned fix:** `submitAnswer` takes the raw input (option id or text) and derives correctness
  itself; `choose` passes only the id. Keep a separate internal entry point for match results, which
  are genuinely caller-provided per pair and are validated as in D-2.1.
- **Proving test:** `session.test.ts` — "a forged correct flag cannot credit a wrong option"; "an
  option id not in the step leaves the state unchanged".

### D-2.3 — Undo after a finished session duplicates study time

- **Severity:** Medium · **Confirmed by:** code
- **Affected:** `services/engines/session.ts` — `undoLastReview()`, `finishSession()`,
  `sessionStudyEntries()`.
- **Reproduction:** finish a review session (the last rating advances into `finishSession`, which
  appends `studyLog` entries), then press undo. `undoLastReview` has no `finished` guard: it sets
  `finished: false`, steps the index back, and leaves the appended `studyLog` rows in place. Re-finish
  and the same minutes are logged twice; `overview.studyMs` and the activity strip both grow.
- **Root cause:** finishing has side effects on `studyLog`/`practice`; undo reverses only the session
  and the review row.
- **Why it matters:** statistics stop matching the review ledger, which is the number the brief asks to
  keep consistent.
- **Planned fix:** refuse undo on a finished session, or make the finishing effects reversible by
  tagging the appended entries with the session id and removing them on undo.
- **Proving test:** `session.test.ts` — finish, undo, finish; assert `studyLog` length and total ms are
  unchanged from the single finish.

### D-2.4 — The daily new-word goal gates nothing

- **Severity:** Medium · **Confirmed by:** code
- **Affected:** `services/engines/session.ts` — `buildLessonSession()`; `services/engines/stats.ts`
  (`goalRemaining`, display only).
- **Reproduction:** set the goal to 5, introduce 5 words, start another lesson: every word in the
  lesson is introduced and scheduled. `dailyNewGoal` appears only in `overview` (progress bar) and
  Settings. The review limit *is* enforced (`reviewPlan.sessionSize`), so the two limits behave
  differently with no explanation in the UI.
- **Root cause:** the learning limit was built as a display target; the review limit was built as a
  session cap.
- **Why it matters:** the Home screen shows "20 of 20 new words" while a lesson happily teaches 12
  more, which makes the goal meaningless and the forecast wrong.
- **Planned fix:** cap new-word introduction per lesson by the remaining goal (or state in the UI and
  docs that lessons are the unit and the goal is advisory — a product decision, recorded either way).
- **Proving test:** `session.test.ts` — goal exhausted, lesson session introduces no new word and the
  denominator reflects that.
- **Outcome (Batch 4, Hadi's decision): advisory.** No cap is added; the goal is a target, not a
  block. Four statements are now true and pinned:
  1. learning continues after the goal — `recommend()` keeps offering the next lesson as "Keep
     learning", and "Done for today" now requires that there is no next lesson;
  2. the display is accurate past the goal — Home reads "25 new words today · goal met" instead of
     "25 of 20", and adds "The goal is a target, not a limit";
  3. an active lesson is never interrupted — nothing in `buildLessonSession` or the answer path reads
     the goal, and `goal.test.ts` starts a lesson with the goal already exceeded;
  4. the review limit is independent — `reviewPlan` returns the same limit, session size and allowance
     at goal 1 and goal 200.
  Documented as intentional in `docs/learning-engine.md` §2 and `docs/phase4-screen-specs.md` §1.
  Proof: `services/engines/goal.test.ts`, 5 cases, red on the pre-fix recommendation (2 failures).
- **Remainder closed (Batch 5).** The goal is rendered in one place in the shipped app: Home. Profile
  and Statistics never read `dailyNewGoal`, `goalRemaining` or a "words left" string (verified by grep
  across `app/`, `components/`, `hooks/` and `services/engines/`; the only "left today" in the app is
  the review allowance in `app/(tabs)/review.tsx`, which is an enforced limit and correctly reads as
  one). The strings "New words left today" and `newToday / dailyNewGoal` exist only under
  `prototype/`, which is not built or shipped. The Home copy is now generated by `goalCopy()` in
  `services/engines/stats.ts`: below the target it reads "3 of 20 new words" with "17 words to the
  goal"; at or past it, "20 new words today" (or the real 25) with "Goal met" and "The goal is a
  target, not a limit — keep going if you have time." It never says left, remaining or quota.
  Proof: `services/engines/goalCopy.test.ts`, 4 cases, red before `goalCopy` existed.

### D-2.5 — One unknown word id discards a whole restored session

- **Severity:** Medium · **Confirmed by:** code
- **Affected:** `services/engines/session.ts` — `submitAnswer()`, `submitMatchRound()`, `rateReview()`
  (each returns `discardSession(state)` when `getWord(step.wordId)` fails).
- **Reproduction:** persist a session, then ship a curriculum change that renames a word id. On the
  next launch the restored session resumes; the first answer to the changed step nulls the session,
  losing the remaining steps and the result summary, while the answers already recorded stay in
  memory/reviews.
- **Root cause:** an unrenderable step is treated as a fatal session error rather than a skipped step.
- **Why it matters:** "interrupted session recovery" is in the brief; a deploy is the most likely
  interruption.
- **Planned fix:** drop unknown steps from the session when it is hydrated (recomputing `total` from
  the surviving steps) and keep the session; `discardSession` only when nothing usable remains.
- **Proving test:** `session.test.ts` — hydrate a session with one unknown id; assert the session
  survives with a reduced total and the known steps still score.

### D-2.6 — The review allowance reopens at local midnight mid-session

- **Severity:** Low · **Confirmed by:** code
- **Affected:** `services/engines/session.ts` — `reviewPlan()` (`used` counts by `localDateKey(review.at)`),
  `buildReviewSession()`.
- **Reproduction:** start a review at 23:55 with 20 steps left; the session is built once, so it is not
  truncated — but after midnight `reviewPlan.used` reads 0 for the new day and a second session can be
  started from the same backlog, exceeding the intended day cap in one continuous sitting.
- **Root cause:** the limit is enforced at build time against the local date, not against the session.
- **Why it matters:** minor, but it means "80 reviews a day" is not actually a daily cap.
- **Planned fix:** decide the semantics (session-level cap, or a rolling 24h window) and test it.
- **Proving test:** `session.test.ts` with a fixed clock around midnight.

### D-2.7 — A choice step can be answered by typing a shared gloss

- **Severity:** Low · **Confirmed by:** code
- **Affected:** `services/engines/session.ts` — `evaluateText()`, choice branch.
- **Reproduction:** two options share a Persian gloss (the code comments in `buildPracticeSession`
  acknowledge duplicate glosses exist, e.g. hi/hello). Typing that gloss resolves to the **first**
  matching option, so the answer can be credited to a different option than the learner meant.
- **Root cause:** the choice branch accepts either an id or option text, and `find` returns the first
  match.
- **Why it matters:** low frequency, but it silently attributes a correct answer to the wrong word's
  option text in the ledger.

## Batch 2 outcome

Fixed: `D-2.1`, `D-2.2`, `D-2.5`, `D-2.7`, and the newly found `D-2.8`. Two register claims did not
survive their own reproduction and are corrected here rather than "fixed" to look resolved.

### D-2.1, D-2.2, D-2.7 — one boundary

- `attemptMatch(state, results)` accepts a round only when the ids are a permutation of
  `step.pairs`: every id present, each once, nothing foreign, exactly `pairs.length` results. It
  credits `done` by the number of accepted pairs, not the size of the step.
- `attemptAnswer(state, submission)` resolves the answer inside the engine. A choice takes an option
  id and derives `correct` from that option; a typed answer goes through `evaluateText`. A
  submission that resolves to no option is rejected with `invalid-option`; the state object is
  returned untouched.
- `D-2.7` follows from the same boundary: the UI path submits ids only, so a shared gloss can no
  longer be typed into a choice and attributed to the first matching option. Text lookup survives
  only on the legacy shim, which no production caller uses.
- Rejection is typed, not thrown: `EngineResult` is `{ ok: true, state }` or
  `{ ok: false, reason, state }` with a closed reason union (`no-session`, `session-finished`,
  `wrong-step`, `unknown-word`, `invalid-option`, `invalid-answer`, `duplicate-answer`,
  `round-incomplete`, `round-invalid`, `not-revealed`, `nothing-to-undo`).

### D-2.5 — recovery, not the answering path

`prepareSession(state)` drops steps whose word id is no longer bundled, recomputes `total` from the
surviving steps, and discards the session only when nothing usable remains. It runs on load and on
adoption of a foreign root. The typed entry points reject an unanswerable card instead of discarding
the session. The legacy shims (`submitAnswer`, `submitMatchRound`, `rateReview`) keep their historical
discard so existing call sites and their tests are unchanged; no app code calls them.

### D-2.3 — corrected, not fixed

The register claimed that undoing after a finished session duplicates `studyLog`. It cannot:
`advance()` calls `finishSession()`, which sets `session: null`, so `undoLastReview` has no session to
reopen and returns the state unchanged. There is no duplication path, and the planned "finished
guard" would be dead code. What was worth hardening is done: the undo entry now records the exact
answer key and ledger row id, so undo removes the row this step wrote and restores that memory record
only, and a second undo targets the previous step rather than re-applying the same one. Tests:
three-step undo (red before the keying, green after) and a finish-then-undo control asserting one
`studyLog` row.

### D-2.6 — by design, documented

The allowance is a calendar-day cap, recomputed at build time from the ledger. A review built at 23:55
runs to completion; a new session started after midnight draws on the new day's allowance, which is
what "N reviews a day" means. The register's "same continuous sitting exceeds the cap" is a new day,
not a bypass. Changing it (rolling 24h, or a session-level cap) alters a product rule and needs Hadi,
so it is recorded as clarified rather than silently changed.

### D-2.8 — found while proving D-2.1

`recordAnswer` built the next memory with `exposures + 1`, `correct + 1`, `wrong + 1` and then passed
it to `rateMemory`, which applies the same three increments itself. Every scored answer counted twice:
a single correct choice left `exposures: 2, correct: 2`. Practice was unaffected (it returns early).
Fixed by passing the sanitized current record to `rateMemory` and deleting the duplicate increments.
Weakness scoring, the per-word counters and the "words seen" figures were all inflated by it.
- **Planned fix:** accept only option ids at the boundary (pairs with D-2.2), which removes the
  ambiguity entirely.
- **Proving test:** `session.test.ts` — duplicate gloss options; assert text input cannot resolve to
  an arbitrary first match.

---

## Area 3 — PWA and offline engine

| ID | Severity | Title | Confirmed by | Batch 3 |
| --- | --- | --- | --- | --- |
| D-3.1 | Critical | A cache-write failure replaces a successful response with the offline page | code | Fixed |
| D-3.2 | High | Install succeeds without the assets needed to boot | code | Fixed |
| D-3.3 | High | "Cached" is an entry count, not integrity | code | Fixed |
| D-3.4 | Medium | An interrupted precache leaves a half-filled build cache | code | Fixed |
| D-3.5 | Medium | Cache ownership silently degrades when IndexedDB is unavailable | code | Fixed |
| D-3.6 | Low | Runtime eviction is FIFO, not least-recently-used | code | Fixed |

### D-3.1 — A cache-write failure replaces a successful response with the offline page

- **Severity:** Critical · **Confirmed by:** code
- **Affected:** `public/sw.js` — `handleRequest()`, `cacheFor()`, `offlineResponse()`.
- **Reproduction:** fill the origin's storage quota (large learning history plus caches), then navigate
  online. `fetch(request)` succeeds; `await cacheFor(request, response)` throws inside
  `cache.put` or `trimRuntime`; the `catch` in `handleRequest` runs, finds no runtime entry, and
  returns `offlineResponse()` — a 503 "This page isn't available offline" — for a request that
  actually reached the network. The learner sees an offline error while online.
- **Root cause:** network success and cache-write success share one `try`. The brief names this
  directly: "Separate network success from cache-write success. Never return an offline error solely
  because caching failed."
- **Why it matters:** this is a hard failure on exactly the installs with the most history, and it
  looks like data loss to the user.
- **Planned fix:** return the network response regardless of caching; run `cacheFor` in a detached
  `event.waitUntil` or a guarded `catch` that only logs. The offline fallback applies solely to a
  failed fetch.
- **Proving test:** `tests/boot/phase7-cache.spec.ts`-style spec with a storage-pressure or
  monkey-patched `cache.put` that rejects; assert the network response is still delivered.

### D-3.2 — Install succeeds without the assets needed to boot

- **Severity:** High · **Confirmed by:** code
- **Affected:** `public/sw.js` — `precacheShell()`, `PRECACHE_URLS`.
- **Reproduction:** block the JS entry chunk (or return a 404 for it) and install the worker. The loop
  catches every non-critical failure, where "critical" means the URL string is `/` or `/index.html`.
  The document caches, install resolves, activation claims clients, and the app is now "offline ready"
  with a shell whose scripts are missing: opening it offline yields the document and a blank screen.
- **Root cause:** criticality is decided by URL, not by asset role. The entry bundle, the CSS and the
  fonts are all optional under this rule; only the HTML is not.
- **Why it matters:** the brief requires all critical assets before declaring readiness, and this path
  produces a confidently-broken PWA.
- **Planned fix:** derive the critical set from the stamped manifest (entry JS, its imported chunks,
  CSS, fonts required for first paint) and fail installation if any is missing; treat the rest as
  best-effort.
- **Proving test:** boot spec: fail one entry chunk, assert install rejects and status is not `ready`.

### D-3.3 — "Cached" is an entry count, not integrity

- **Severity:** High · **Confirmed by:** code
- **Affected:** `public/sw.js` — `MEMORA_STATUS` handler; `services/offline.ts` —
  `refreshObservedStatus()` (`phase: status.shellEntries > 0 ? 'ready' : 'failed'`).
- **Reproduction:** install with only `/` cached (D-3.2), or delete one entry from the shell cache by
  hand. The worker reports `shellEntries: 1`; the app shows phase `ready` and Settings prints "Cached".
  No code checks that the expected URLs are present, that their bodies are non-empty, or that the HTML
  references a script that is in the cache.
- **Root cause:** readiness is `keys().length`, so one surviving key is indistinguishable from a
  complete shell.
- **Why it matters:** the UI's promise ("Cached") is the user's only evidence that offline will work.
- **Planned fix:** ship the expected manifest with the build, compare cached keys against it, and verify
  the document's script references resolve inside the cache; report `ready` only on a full match, with
  the missing count in the detail.
- **Proving test:** boot spec that removes one cached asset and asserts the reported phase is not
  `ready`; unit test for the comparison function.

### D-3.4 — An interrupted precache leaves a half-filled build cache

- **Severity:** Medium · **Confirmed by:** code
- **Affected:** `public/sw.js` — `precacheShell()`, `deleteSupersededCaches()`.
- **Reproduction:** interrupt an install after the document but before the assets (tab closed, network
  drop). The build-named cache stays with no marker; `deleteSupersededCaches` only removes caches other
  than the current build's. A retry for the same build reuses the partial cache and can install on top
  of it.
- **Root cause:** no completion marker, and no partial-install cleanup.
- **Why it matters:** combined with D-3.2/D-3.3 it is how a damaged shell becomes permanent for that
  build.
- **Planned fix:** write a completion key only after the last critical asset; delete an incomplete
  cache at the start of install; treat a missing marker as "not ready".
- **Proving test:** boot spec that aborts mid-install, then reinstalls; assert the cache is rebuilt and
  the marker present.

### D-3.5 — Cache ownership silently degrades when IndexedDB is unavailable

- **Severity:** Medium · **Confirmed by:** code
- **Affected:** `public/sw.js` — `rememberOwnedCache()`, `ownedCacheNames()`;
  `services/offline.ts` — `readOwnedNames()`, `deleteOwnedCaches()`.
- **Reproduction:** block IndexedDB (private mode, Safari with site data restricted). `openOwnership()`
  resolves `null`; `rememberOwnedCache` returns silently, install proceeds, and the ownership index
  stays empty. `ownedCacheNames()` then returns `[]`, so activation deletes no old build's caches, and
  turning offline off cannot delete what it does not own.
- **Root cause:** a safety index that fails open.
- **Why it matters:** storage grows until the browser evicts data — and on iOS, eviction takes the
  learning root with it.
- **Planned fix:** record ownership in the cache itself (a marker entry) so it survives IDB loss, and
  treat "index unavailable" as a reason to sweep the app's own `memora-v4-*` names.
- **Proving test:** boot spec with IDB blocked; assert old build caches are removed on activate.

### D-3.6 — Runtime eviction is FIFO, not least-recently-used

- **Severity:** Low · **Confirmed by:** code
- **Affected:** `public/sw.js` — `trimRuntime()`.
- **Reproduction:** visit a route early, then 80 other assets; the first route is evicted even though it
  is the most used. `cache.keys()` returns insertion order and `keys[index]` removes the oldest
  inserted.
- **Root cause:** no access timestamps.
- **Why it matters:** the route the learner uses most can be the first to disappear offline.
- **Planned fix:** touch on hit (re-put with a timestamp header) and evict the oldest access.
- **Proving test:** unit-level test of the eviction ordering with synthetic entries.

## Batch 3 outcome

All six fixed, none withdrawn. Six reproductions ran red first in a `node:vm` harness
(`services/offline-sw.test.ts`) that runs `public/sw.js` against a fake CacheStorage, so quota
failures and interrupted installs are deterministic rather than simulated by hand.

### D-3.1 — network and cache are separate

`handleRequest` fetches, then stores inside a `try` that only logs. A throw from `cache.put` or the
trim can no longer reach the offline branch, so a delivered 200 is returned as 200 with its body.
The offline page is reachable only when `fetch` itself throws.

### D-3.2 + D-3.3 — a critical manifest, and readiness from it

Stamping now derives `critical` from the export: `/`, `/index.html`, `/manifest.json`, the icons the
manifest declares and the document links, and every script the document loads (a script the export
does not serve fails the build itself). The worker stores that list and reports `ready` only when

1. the completion marker exists, and
2. every critical URL is present, status 200, not opaque, with a non-empty body.

An empty response, a 304 and an opaque error are all "missing" by that test. The app reads
`status.ready`; the entry count is no longer allowed to mean anything.

### D-3.4 — interrupted installs repair

Install deletes a build cache that has no completion marker before it starts, writes the marker only
after the last critical asset verifies, and deletes the whole cache on any failure. A retry therefore
rebuilds instead of resuming a half cache.

### D-3.5 — ownership in the cache, not only in the index

Each shell cache carries an owner marker with its creation time; a runtime cache belongs to the
generation of its shell. Sweeping works from those markers when IndexedDB is blocked or cleared, and
`memora-v4-runtime--another-app` (a name that only looks like ours) has no marker and is never
touched. Turn-off uses the same proof.

### D-3.6 — least recently used

Every runtime write carries an access stamp, a cache hit re-stamps it, and eviction sorts by that
stamp. The entry used last survives even when it was inserted first.

### Caches across versions

A completed update keeps exactly two generations: the build that just activated and the one it
replaced. A tab still running the old build keeps its assets, activation does not claim it, and its
next navigation loads the new shell. The generation before that is deleted at activation, so storage
stays bounded at two builds; the build after this one removes the pair retained now. The pre-v4 names
`memory-v8` and `memory-runtime` are always deleted. Caches without a marker are only removable
through the ownership index, which is the pre-change set.

---

## Area 4 — Performance

These are code-confirmed costs. None has been measured on hardware yet; measuring is part of step 3 and
the register will carry the numbers once they exist. No speedup is claimed anywhere in this document.

| ID | Severity | Title | Confirmed by |
| --- | --- | --- | --- |
| D-4.1 | High | Every answer serialises the whole root twice on the main thread | code |
| D-4.2 | Medium | Every answer re-reads and re-parses the root first | code · **closed in 4.4.3** |
| D-4.3 | Medium | `weakWordIds` is quadratic in words × mistakes | code · closed in batch 7, re-measured in 4.4.3 |
| D-4.4 | Medium | A cross-tab storage event re-hydrates everything, undebounced | code · **closed in 4.4.4** |

### D-4.1 — Every answer serialises the whole root twice on the main thread

- **Severity:** High · **Confirmed by:** code
- **Affected:** `services/storage/persistence.ts` — `persistMonolithSynchronously()`.
- **Reproduction:** answer one question on a large history. The sync path runs
  `JSON.stringify(fullRoot)` to compute `rootBytes`, then `JSON.stringify(next)` for the payload (and
  the result object carries `rootBytes` again). All of it is synchronous, before the click handler
  returns. Cost scales with total memory + reviews, so the slowest moment is a long-standing learner's
  every answer.
- **Root cause:** `rootBytes` is measured by serialising a second time; the two calls differ only by
  `revision`/`updatedAt`/`progress`.
- **Why it matters:** it is the single hottest main-thread operation in the app and it is on the
  critical path of the core loop.
- **Planned fix:** serialise once, derive length from that string, and reuse it for the write. Measure
  before and after with the existing `scripts/phase9-perf.mjs` and record both numbers.
- **Proving test:** perf harness case asserting one `JSON.stringify` per save (instrumented), plus a
  recorded p95 answer-to-save cost on a 2k-word history.
- **Outcome (Batch 7).** `persistMonolithSynchronously()` now builds the next root once, serialises it
  once, and uses that string for both the size decision and the write; `writeMonolith` reports the
  byte count the atomic writer already returns instead of serialising again. Measured by
  `scripts/perf-batch7.mjs` on a 479,694-byte monolith root with five answers (each answer is a reveal
  plus a rate, so two saves): full-root serialisations per answer **4 -> 2**, bytes serialised
  **1,916,704 -> 958,352**, time inside `JSON.stringify` **2.7 ms -> 1.3 ms**, with the stored revision
  advancing 12, 14, 16, 18, 20 in both builds so both were committing. The interaction itself is noisy
  at this scale (72 ms before; 64 ms and 89 ms in two after runs); the deterministic halving is the
  evidence. Details in `docs/audit/phase11/performance-batch-7.md`.

### D-4.2 — Every answer re-reads and re-parses the root first

- **Severity:** Medium · **Confirmed by:** code
- **Affected:** `services/storage/persistence.ts` — `persistMonolithSynchronously()`, `parseRoot()`.
- **Reproduction:** with a chunked root, the sync path reads the root string and `JSON.parse`s it on
  every save, then immediately serialises the replacement.
- **Root cause:** the revision check is implemented by re-reading storage rather than by trusting the
  store's `storageRevision` for the common case.
- **Why it matters:** parsing a megabyte-scale root per answer is the same order as D-4.1.
- **Planned fix:** keep the last committed root (and its revision) in the module, validate with a cheap
  revision read, and only re-parse when the stored revision differs.
- **Proving test:** instrumented parse count per save in the perf case.
- **Outcome (4.4.3).** Still present on `3f91ea6`, and closed there. The sync answer path now keeps
  the root it committed together with the exact string it wrote, and reuses it only while
  `getItem(V4_ROOT_KEY)` still returns that same string. The key is the bytes, not the revision: a
  foreign commit, a restore, a migration or a cleared key changes the string and the next save parses
  it again, so `canCommit` still decides from the bytes the read returned. Guard:
  `persistence.test.ts` — the second answer parses the root **0** times; a foreign commit is parsed
  once and refused as a conflict. Measured with `scripts/phase9-perf.mjs` (3 runs, Chromium, export):
  answer 36.2 ms -> 35.0 ms on the 40-word fixture, 73.2 ms -> 74.7 ms on the 1,000-word fixture — the
  root is 18 KB monolith or a 12 KB descriptor since batch 9, so the saving is below this harness's
  noise. The deterministic number is the parse count.

### D-4.3 — `weakWordIds` is quadratic in words × mistakes

- **Severity:** Medium · **Confirmed by:** code
- **Affected:** `services/engines/session.ts` — `weakWordIds()`.
- **Reproduction:** with 2,000 memory entries and 5,000 recorded mistakes, `state.mistakes.filter` runs
  once per memory entry — 10 million comparisons per call, on Home/Practice paths that ask for weak
  words.
- **Root cause:** a per-word scan of the mistake list instead of one grouped count.
- **Why it matters:** it is the most likely source of jank on a long-running install, and it grows with
  the history the app is designed to keep.
- **Planned fix:** build a `Map<wordId, count>` in one pass, then score.
- **Proving test:** unit test asserting one pass (counted comparator calls) and identical output.
- **Outcome (Batch 7).** `weakWordIds` builds the mistake count once and scores from it, so the
  per-word filter is gone. The same pass is also used by the overview's weakness list, which had its
  own per-word filter over the same ledger. Scores, ordering and the returned ids are unchanged. The
  remaining cost of an overview on a 6,080-word / 18,250-review state is recorded in the Batch 7
  report: 203 ms before, 159 ms after, and 0 ms when the same state and instant are asked again.
- **Re-checked in 4.4.3.** The grouped pass is still the only path on this head (`session.ts`,
  `mistakesByWord`). Measured directly on 5,746 words and 18,250 recorded mistakes: five calls of
  `weakWordIds`, median **1.8 ms**. There is nothing left to fix.

### D-4.4 — A cross-tab storage event re-hydrates everything, undebounced

- **Severity:** Medium · **Confirmed by:** code
- **Affected:** `services/storage/learning.ts` — `subscribeToLearningRoot()`;
  `store/useLearningStore.ts` — `adopt()`.
- **Reproduction:** two tabs open; answer questions in one. Every committed root fires a `storage`
  event in the other, which calls `readLatestLearningState()` — a full read plus every chunk parse —
  and then adopts. A burst of saves produces a burst of full hydrations.
- **Root cause:** adoption is per event with no coalescing and no revision check before reading.
- **Why it matters:** the second tab becomes a CPU sink exactly while the learner is working in the
  first.
- **Planned fix:** debounce to the next frame, read the stored `revision` first, and hydrate only when
  it exceeds `storageRevision`.
- **Proving test:** unit test with a fake `window` dispatching 20 events; assert one hydration.
- **Outcome (4.4.4).** Closed in `services/storage/learning.ts`. A signal no longer reads anything: it
  opens a 50 ms quiet window, and the window's one timer runs the read. A read already in flight
  takes the arrivals that came meanwhile as exactly one more read, so no revision is missed and no
  burst piles up. `readLatestLearningState(storage, { skipToken })` also reads the root descriptor
  and compares `revision` + `writerId` before it hydrates a chunk, so a root this tab already holds
  is never adopted again and a duplicate announcement costs one small read. The 4.4.3 committed-root
  reuse is untouched; no stored format changed, so no migration and no local data was dropped.
  Measured on the 4.4.3 subscription: **20 events → 20 reads**; on this head, **20 events → 1 read**.
  `services/storage/learning-adoption.test.ts` drives the real subscription through a fake `window`:
  20 events → 1 read and 1 adoption; 30 events during a read → one more read; four tests, 4/4 pass.

---

## Area 5 — Security and dependencies

| ID | Severity | Title | Confirmed by |
| --- | --- | --- | --- |
| D-5.1 | High | Imported backup schema is validated only two levels deep | code |
| D-5.2 | Medium | No size or depth limit on an imported JSON file | code |
| D-5.3 | High | 8 npm advisories; 3 only "fixable" by downgrading Expo | code + `npm audit` |
| D-5.4 | Medium | `services/nace.ts` and `nace-sdk` are dead weight | code |
| D-5.5 | Low | `index.html` canonical/og:url name a different origin | code |

### D-5.1 — Imported backup schema is validated only two levels deep

- **Severity:** High · **Confirmed by:** code
- **Affected:** `services/storage/migrate.ts` — `isStorageV4()`; `services/storage/backup.ts` —
  `restoreV4Backup()`.
- **Reproduction:** hand-write a file:
  `{"format":"memora-backup","version":2,"exportedAt":"…","root":{"version":4,"migratedAt":"…","library":{"decks":[],"cards":{}},"learning":{"reviews":"x","memory":null,"prefs":null}}}`
  and import it. `isStorageV4` checks only `version`, `library`/`learning` being records, and
  `library.decks`/`library.cards`. `inspectStoredV4Root` returns `status: 'current'`, restore commits
  it as `revision + 1`, the app reloads into `Object.entries(null)` / `"x".filter` and throws. The good
  root has already been replaced; the rollback key (D-1.5) is unreachable.
- **Root cause:** the validator answers "is this a v4-shaped envelope", not "is this a valid
  AppState". Nothing validates `memory`, `reviews`, `prefs`, `lessons`, `session`, `bookmarks`,
  `newByDay`, `studyLog` or `practice`.
- **Why it matters:** a malformed file — from an old build, a text editor, or a malicious source — is
  the documented recovery path and it can brick the install.
- **Planned fix:** a real schema gate at the boundary: normalise every field (`asArray`, `asRecord`,
  numeric coercion, ISO dates, bounded string lengths), reject unknown `version`, cap collection
  sizes, and validate *before* touching the live root. Reuse `sanitizeMemory` for each record.
- **Proving test:** `services/storage/backup-schema.test.ts` — a table of malformed roots (nulls,
  strings where arrays belong, absurd numbers, prototype keys, 10^7-length arrays); every one returns
  `status: 'failed'` and leaves the live root byte-identical.
- **Outcome (Batch 6).** `services/storage/schema.ts` is the gate: hand-written guards, no dependency.
  It validates version, the library manifest (decks, folders, game records, cards descriptor), the
  full learning state (prefs, every memory record, every review, mistakes, bookmarks, lessons,
  practice, the active session and every step kind, study log, last result, `newByDay`, createdAt), the
  legacy rows, settings field by field, and the chunk descriptor with chunk ranges. It rejects null
  where an object is expected, wrong primitives, unknown versions, non-arrays, prototype keys and
  exotic prototypes at any depth, and caps every collection. Curriculum-shaped ids that do not exist
  are refused; custom v3 card ids are accepted where the data legitimately names one. Wired into boot
  (`inspectStoredV4Root` -> every hydrate/migrate path), import and restore (`parsePayload`,
  `resolveBackup`, including the assembled v3 branch), recovery (snapshot records) and settings
  (`parseSettingsValue`). A rejected root leaves the previous good root in place and the migration
  returns a reason instead of replacing it. Proof: `services/storage/schema.test.ts`, 32 cases,
  including the malformed table over `readStorageV4`, the restore table asserting the live root stays
  byte-identical, settings, session and collection caps.

### D-5.2 — No size or depth limit on an imported JSON file

- **Severity:** Medium · **Confirmed by:** code
- **Affected:** `services/import.ts` — `pickJsonFile()`; `services/storage/backup.ts` —
  `parsePayload()`.
- **Reproduction:** select a 300 MB `.json`. `file.text()` reads it all, `JSON.parse` blocks the main
  thread for seconds to minutes, and the tab can be killed by the OS mid-parse. Nothing checks
  `file.size`, and nothing limits depth after parsing.
- **Root cause:** the file input has no `size` guard and the parser trusts the document.
- **Why it matters:** on iOS this is an OOM risk in a flow the user reaches deliberately.
- **Planned fix:** reject files above a stated cap (the largest legitimate backup plus headroom) with
  a clear message, and bound total records after parse.
- **Proving test:** unit test with a synthetic oversized `File` that must be refused before `text()`.
- **Outcome (Batch 6).** `services/import.ts` checks `file.size` against `MAX_BACKUP_BYTES` (12 MiB)
  before reading and never calls `text()` on an oversized file; the Settings flow turns a refusal into
  a readable notice. `parsePayload` refuses a string above the same cap before `JSON.parse`, so the
  browser is never asked to parse a hostile document. Collections are bounded by the schema caps.
  Proof: `schema.test.ts` — a synthetic oversized file whose `text()` is never called, a real oversized
  file on disk, an oversized string refused before parsing, and the truncated/wrong-shape/array/
  prototype table with the live root unchanged.

### D-5.3 — 8 npm advisories; 3 only "fixable" by downgrading Expo

- **Severity:** High (1 critical, 1 high, 6 moderate) · **Confirmed by:** code + `npm audit --json`
  on the committed lockfile
- **Affected:** `package-lock.json` / transitive build and dev toolchain.
- **Actual output** (`npm audit --json`, exit 1): total 8 — critical 1, high 1, moderate 6.

  | Package | Severity | Advisory class | In-range fix |
  | --- | --- | --- | --- |
  | `cross-spawn` 7.0.0–7.1.0 | critical | Windows command/argument injection | yes |
  | `ws` 7.x / 8.0–8.22.2 | high | memory-exhaustion DoS via pong flood | yes |
  | `node-forge` ≤1.4.3 | moderate | Ed25519 small-order key, TLS client crashes | yes |
  | `terser` 5.0.0–5.51.2 | moderate | sourcemap `sourcesContent` leak | yes |
  | `glob` ≤14.0.5 | moderate | AbortSignal bypass, brace expansion | yes |
  | `minimatch` 7.0.0–11.0.7 | moderate | ReDoS via globparts | **only `expo@52`** |
  | `@expo/fingerprint` | moderate | via `minimatch` | **only `expo@52`** |
  | `expo` | moderate | via `@expo/fingerprint` | **only `expo@52`** |

- **Root cause:** the advisories are in the Metro/Expo/Playwright build and dev toolchain, not in the
  client runtime: none of these packages appears in the exported web bundle.
- **Why it matters:** the two that matter are Windows-only (`cross-spawn`) and server-shaped (`ws`);
  both are used by tooling on this machine, not by learners. The npm-suggested "fix" for three of them
  is `expo@52`, a three-major downgrade the brief forbids.
- **Planned fix:** bump the five in-range transitive packages within their majors, prove Expo builds and
  all gates still pass, and record the three Expo-tree advisories as accepted with the reason (build
  tooling only, fix requires a downgrade). Verify by dependency path, not by assertion: print
  `npm ls <pkg>` before and after and confirm no runtime path.
- **Proving test:** `npm audit` output captured before/after in `docs/audit/phase11/`, plus a lockfile
  diff limited to the five packages, plus the full gate suite.
- **Outcome (Batch 6).** Before: 8 advisories (1 critical, 1 high, 6 moderate). After `npm install`
  (which also dropped `nace-sdk`) and `npm audit fix`: **3 advisories, all moderate, all in the Expo
  tree** (`expo`, `@expo/fingerprint`, `minimatch`), whose only offered fix is `expo@52`. No override
  was needed: five advisories cleared inside their majors. Changed: `cross-spawn` 7.0.x -> 7.1.2,
  `ws` 7.5.x -> 7.5.14 and 8.22.x -> 8.23.1, `node-forge` <=1.4.3 -> 1.4.4, `terser` 5.51.2 -> 5.51.4,
  `glob` -> 10/13.0.7 line. Expo moved *within SDK 58* (`expo` 58.0.22 -> 58.0.26 and its matching
  sub-packages), which is not the downgrade the brief forbids. Raw output kept as
  `docs/audit/phase11/npm-audit-before.json` and `npm-audit-after.json`. Every one of the remaining
  three is build tooling (Metro/Expo CLI), absent from the exported bundle; `npm ls` paths confirm it.
  The full gate suite ran after the lockfile change, including a rebuilt export.

### D-5.4 — `services/nace.ts` and `nace-sdk` are dead weight

- **Severity:** Medium · **Confirmed by:** code
- **Affected:** `services/nace.ts`, `services/nace.test.ts`, `package.json` (`nace-sdk@0.11.1`).
- **Reproduction:** grep for importers: only `services/nace.test.ts` imports the module; no screen,
  store or service does. The module documents a server-only `NACE_API_KEY` contract and calls
  `https://console.nace.ai/v1/systemone` — in a client-only PWA that cannot be honoured, and
  `process.env.NACE_API_KEY` is not an Expo public variable, so it is undefined in any bundle that did
  include it.
- **Root cause:** an experiment left in place with its dependency and its test.
- **Why it matters:** it is the one dependency the release record explicitly says does not exist ("One JS
  entry, no server, no account, no secret, no new dependency"), and it is an outbound-request module in
  a no-network app.
- **Planned fix:** remove the module, its test and the dependency together (or move the decision to a
  documented script if it is wanted), and correct the release record. Confirm the bundle size and the
  lockfile diff.
- **Proving test:** build output shows no `nace` chunk; `npm ls nace-sdk` empty; gates pass.
- **Outcome (Batch 6).** `services/nace.ts`, `services/nace.test.ts` and `nace-sdk` are gone; no importer
  existed. The built export contains no `nace` string or `console.nace.ai` reference, and `npm ls
  nace-sdk` is empty. The app now has exactly one outbound-request module set (none).

### D-5.5 — `index.html` canonical/og:url name a different origin

- **Severity:** Low · **Confirmed by:** code
- **Affected:** `public/index.html`.
- **Reproduction:** `rel="canonical"` and `og:url` are `https://memora.freebuff.page`; the live app is
  `https://memora-hazel-nine.vercel.app`. The `og:image` is a `raw.githubusercontent.com` URL.
- **Root cause:** the template origin was never updated when hosting moved.
- **Why it matters:** shares and crawlers resolve to an origin that is not this deployment; the image
  depends on a third-party host.
- **Planned fix:** point both at the deployed origin (or drop them), and ship the preview image as an
  asset.
- **Proving test:** e2e/build assertion on the exported `index.html` head.
- **Outcome (Batch 6).** `rel="canonical"` and `og:url` name `https://memora-hazel-nine.vercel.app`;
  `og:image` and `twitter:image` are the local `/icon-512-v5.png`, so a share card has no third-party
  dependency. Proof: `services/pwaHead.test.ts`, 4 cases, asserting the origin, the local images, that
  the head loads no third-party script/style/font, and that the manifest declares no permissions or
  handlers (`permissions`, `host_permissions`, `protocol_handlers`, `share_target`, `shortcuts`,
  `related_applications` all absent).

---

## Gate gaps (brief §6 and §7)

| ID | Severity | Gap | Confirmed by |
| --- | --- | --- | --- |
| G-1 | High | There is no CI: `.github/` does not exist | code |
| G-2 | — | Real iPhone/Safari and standalone PWA remain unverified | environment |

### G-1 — No CI exists

- **Severity:** High (process) · **Confirmed by:** code — `ls -d .github` returns
  "No such file or directory"; every gate in `docs/release-gate.md` was run by hand.
- **Consequence:** nothing prevents a regression from reaching `main`; the 121 e2e, 377 unit and 18
  boot tests only run when someone remembers.
- **Planned fix:** a workflow per gate (typecheck, unit, engine integrity, storage concurrency, design,
  e2e, export + boot/offline, cross-browser), with the export cached between jobs. It is deliberately
  last-but-one so the new concurrency tests exist to run in it.
- **Proving test:** the workflow's first run on this branch, green, linked in the final report.

### G-2 — Real-device validation is out of reach on this machine

- No iPhone is attached to this computer, and desktop WebKit is not iOS: no install flow, no notch safe
  areas, no Safari storage eviction, no iOS speech voices, no background suspension. Hadi is running
  that pass himself and reports separately.
- **Consequence:** everything in the iOS column of the eventual report stays "unverified" regardless of
  what the desktop gates show. This register will not simulate it, and neither will the fix phases.

---

## Corrections to the earlier audit

These are earlier conclusions this audit found to be wrong or overstated, with the code that
contradicts them. The earlier documents are not rewritten here; the final report will say what changed.

1. **BUG-29 "Concurrent tabs overwrite progress — FIXED"** (`docs/audit/bug-register.md`), whose
   stated solution is "A save carries the revision it was based on; a newer root produces a conflict
   instead of a write."
   **Wrong for the recovery path.** The guard is applied once, in the first attempt. The quota-recovery
   branch re-reads the root and calls `writeOnce` again with no comparison, so a save that fails on
   quota will happily overwrite a newer tab — see `D-1.1`. The generating trim can also delete another
   tab's in-flight chunks — `D-1.2`. The status should be "partially fixed", not "fixed".
2. **The concurrent-tab regression test proves less than it appears.** `persistence.test.ts:341`
   ("a stale tab is rejected instead of overwriting a newer root") starts two saves from one revision.
   Because the synchronous monolith path completes during the first call, the two writes never
   interleave, no save is in quota recovery, and no chunk generation is in flight. It proves the happy
   path only — it cannot fail for `D-1.1` or `D-1.2`.
3. **"Storage, migration, backup/restore, quota, concurrent tabs … have named regression tests"**
   (`docs/audit/release-readiness.md:59`). Named, yes; covering the races, no. Backup restore has no
   test for a concurrent save, backup export has no test for a changing root, and nothing tests
   interrupted precache or cache-write failure.
4. **"One JS entry, no server, no account, no secret, no new dependency"** (same document).
   `nace-sdk@0.11.1` is a dependency and `services/nace.ts` documents a server-side API key for an
   endpoint a client-only PWA cannot call — `D-5.4`. It is dead code, which makes the claim true of the
   bundle but false of the repository.
5. **"The worker reports ready only when the shell is complete"** — implied by the offline documentation
   and by `cacheStatusLabel`. The implementation is `shellEntries > 0`
   (`services/offline.ts`, `MEMORA_STATUS` in `public/sw.js`), which one cached key satisfies —
   `D-3.3`. And `precacheShell` only treats the HTML as mandatory, so "complete" would not mean
   "bootable" even if the count were exact — `D-3.2`.
6. **BUG-18 ("Immediate reload interrupts persistence — FIXED")** is genuinely fixed, and the fix has a
   cost the record does not mention: the synchronous path serialises the whole root twice per answer on
   the main thread — `D-4.1`.

## What this register does not claim

- No fix has been implemented, so no defect is marked fixed, and nothing is described as verified.
- `D-1.1`, `D-1.9`, `D-1.2`, `D-1.3` and `D-1.4` are now reproduced by failing tests on this branch
  (`services/storage/concurrency.test.ts`, `services/storage/backup-consistency.test.ts`); see
  [`batch-0-evidence.md`](./batch-0-evidence.md). The remaining entries are still code-confirmed only.
- No performance number is claimed. The Area 4 entries are code-confirmed costs awaiting measurement.
- Real-device behaviour is unverified and will stay that way here (`G-2`).

## Batch 0 addendum — what the harness changed

Recorded after the first reproduction run; the defect entries above are unchanged.

1. **D-1.1's exposure is wider than its retry.** The recovery branch re-reads the root once, then awaits
   `trimStaleProgress`, then writes with the object read before that trim. A newer tab committing during
   the trim is also overwritten, so the window is the whole prune-and-retry.
2. **Revisions collide, so equality is not enough for D-1.9 or D-1.3.** The D-1.3 reproduction has the
   restore and the in-flight save both derive revision 8 from base 7. An equality guard would accept the
   stale write. The fix needs a writer-scoped token or a counter seeded beyond every observed revision.
3. **`trimStaleProgress` also removes `memory:v4:root:tmp`.** During a swap that temp is the only
   on-disk copy of the incoming root, so a foreign trim deletes the crash-recovery copy — part of
   D-1.2's blast radius.

## Batch 9 addendum — an answer could not be saved at full curriculum size

Found by the batch 7 measurement, fixed and verified in batch 9. Recorded here
because it was data loss, not a performance cost, and the register is where a
data-loss entry belongs.

**Symptom.** At 6,080 words and 18,250 reviews (4,033,739 bytes of records), an
answer never reached storage: the root's `revision` stayed where it was and
localStorage kept exactly the bytes it already held. The session stayed usable
in memory, so nothing on screen said the history had stopped growing.

**Cause.** A chunked save wrote a whole new generation — all 61 memory chunks,
all 61 review chunks, then the root — so one answer wrote 4,050,511 bytes and
peaked at two full generations (~8.1 MB) inside a 5 MiB area. The quota refused
the write, the save failed, and the answer lived only in the tab.

**Fix.** Chunks are content-addressed and immutable (`memory:v4:c:<digest>`), the
root names each chunk key and digest, and a save writes only the chunks its
change touched plus the root. One answer now writes 61,337 bytes and commits
inside the same 5 MiB area; batch 7 generation roots migrate once at boot by
adopting their existing chunk keys, so the migration writes no chunk data.

**Verified by.** `services/storage/incremental.test.ts` (9 tests), including a
save at full curriculum size inside a 5 MiB cap, an interrupted write, quota on
the last chunk, a pinned snapshot while chunks are rewritten, and both migration
paths. Numbers and failure paths: [`performance-batch-9.md`](./performance-batch-9.md).

## Batch 10 — three real-device defects

Found on Hadi's iPhone, comparing the home-screen install (standalone) with
Safari on the same phone.

**D-10.1 — the app bar drew an empty band in standalone.** The bar is not
conditionally rendered and nothing branches on `display-mode` to hide it; its
two material layers are absolutely positioned above the content row and only the
row's DOM order kept it visible. The row now carries `zIndex: 1`
(`components/v3/FloatingHeader.tsx`). Chromium in an `--app` window reports
standalone and renders the bar, so the band itself could not be reproduced off a
phone — the correction is the layer order, and it is unverified on iOS.

**D-10.2 — the dock covered the end of every scroll.** The body reserved a
constant 112px while the dock is 70px high and sits `max(insets.bottom, 12)`
off the bottom edge, so a home-indicator inset left roughly 10px of clearance.
`components/Screen.tsx` now reserves
`tabBar.height + max(insets.bottom, floatGap) + spacing.screen`, floored at the
old constant; all five tabs end 30px above the dock in the export at 390x844 and
18px with a 34px inset.

**D-10.3 — the greeting named the stored level, not the learner's position.**
`app/(tabs)/home.tsx` read `state.prefs.level`, so a stale C1 preference
described an unfinished A1 lesson. It now follows the session lesson, then the
most recently started lesson, then the preference.

**Verified by.** `tests/boot/phase11-standalone.spec.ts` (3 tests) in the export:
the standalone signal, the bar with its mark and both actions, every tab at the
end of its scroll, and a C1 preference over A1 lessons. Details and the limits of
off-phone emulation: [`batch-10-device-defects.md`](./batch-10-device-defects.md).
