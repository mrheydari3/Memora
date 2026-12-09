# Phase 4 — Predictive offline selection

Phase 3 gave the device a 100-card store. This phase decides **which** 100 it
holds, and gives the store its first real caller on the session path.

## The ranking rule

`rankOfflineCards({ state, now, target })` in
`services/content/offlineSelection.ts:102` returns
`{ ids, keep, rank, level, lessonId, unitId, counts }`, most needed first. The
order, first to last:

| Tier | Cards | Sub-order |
| --- | --- | --- |
| 0 | every introduced card (`memory.due` readable) | due date as a distance from `now`: overdue first, then due-soonest |
| 0′ | introduced card with an unreadable due date | before every real due date — it needs repair |
| 1 | the current lesson | lesson order, `WORDS_PER_LESSON` (12) of them |
| 1′ | the rest of that lesson's unit | unit order, offset past the lesson |
| 2 | the rest of the current level | curriculum order |

Everything else — another level, not introduced — has **no opinion** and is not
returned, so the store may hold it or drop it without an argument.

- **Context.** The current lesson is `state.session.lessonId` when a lesson
  session is live (`offlineSelection.ts:92`); otherwise the first lesson of
  `state.prefs.level` with no `completedAt`. Level is the lesson's level, or the
  preference when there is no lesson.
- **Ties** break by level (`levelIndex`), then by the id's number
  (`offlineSelection.ts:82`).
- **Determinism.** No randomness, no `Date.now()`, no `Math.random()`: `now` is a
  parameter, and it is used only to express a due date as a distance, which is a
  monotone shift. The same state gives the same list with any clock; the tests
  pin it with two clocks a quarter apart (`selection.test.ts:223`), and freeze
  `Date.now` to a throw inside the module (`selection.test.ts:305`).
- **Cost.** One pass over `ALL_WORDS` (6,080) into a bounded top-`target` list:
  binary insert, drop the tail, no second copy of the curriculum
  (`offlineSelection.ts:123`). Measured in `selection.test.ts:289` with all 6,080
  records introduced (the worst case, every candidate in tier 0):

  ```
  ranking 6,080 records: median 1.03 ms over 5 runs (1.4, 1.1, 1.0, 1.0, 1.0)
  ```

  The test fails if the median is not under 16 ms (one frame at 60 Hz). The
  session path never waits on it: the hook yields a turn of the event loop first.

## The read-only contract with Memory Engine 7

The ranking **reads** three fields of a record — `due`, `state`,
`introducedAt`, plus `prefs`/`lessons`/`session` for context — and writes
nothing. It imports the curriculum and the repository's policy types
(`offlineSelection.ts:28`), never `ts-fsrs`, never `services/engines/memory.ts`
or the adapter, so it cannot advance a card even by accident.

Proof: `selection.test.ts:249` builds a state with all 6,080 records introduced,
serialises it, ranks three times with three different clocks and runs a policy
over the same records, then asserts the serialised state is **byte-identical**
and that `due`, `state`, `stability`, `difficulty`, `elapsedDays`,
`scheduledDays`, `reps`, `lapses`, `lastReview`, `learningSteps`,
`introducedAt` and `lastRating` are unchanged on every one of the 6,080 records.

## The policy wiring

Phase 3's seam is `EvictionPolicy.select(entries, count)` → ids in the order they
should leave. The store still owns the cap: it computes the overflow, never
evicts a card that is part of the same write, and finishes the job
oldest-first if a policy returns too few ids.

- `createPredictivePolicy(read, fallback = leastRecentlyUsed)` in
  `offlineSelection.ts:190` takes a **snapshot** reader (`{ keep, rank }`), so a
  re-rank cannot change the order inside a write. A card the ranking does not
  keep leaves first; among the kept cards the last-ranked leaves first; a tie
  falls back to the LRU comparator.
- `setContentPolicy(policy | null)` / `contentPolicy()` in
  `services/content/repository.ts:97` hold the app-wide policy. A repository
  created with `options.policy` keeps that fixed (`repository.ts:191`); otherwise
  it reads the installed policy **at write time** inside the same transaction
  (`repository.ts:410`). `null` puts LRU back.
- **Fallbacks, all of them to LRU:** no snapshot yet, an empty `keep` set, or a
  reader that throws (`offlineSelection.ts:204`). A failed ranking never blocks a
  write — the store just evicts by age.

Tests: `selection.test.ts:334` (drop-not-kept-before-kept, rank order, empty
target), `selection.test.ts:348` (null / empty / throwing reader → exactly
`leastRecentlyUsed.select`), and `selection.test.ts:365`, which drives a real
Phase 3 write transaction on the IndexedDB double: 100 A1 cards in, ranking
keeps the 50 oldest, 20 foreign A2 cards written, and the 20 evicted are the 20
the ranking does **not** keep — the exact opposite of what LRU would have chosen.
The same test then installs `null` and shows oldest-first eviction again.

Admission is unchanged: the ranking only proposes victims, so the 100-card cap,
the single transaction and the clamp are exactly Phase 3's.

## The real caller

`useOfflineCards(options)` in `services/content/useOfflineCards.ts:53`, used by
the session screen at `app/session.tsx:73`.

On a session, once per session id and once per local day:

1. reads the state with `useLearningStore.getState()` at run time (so a due date
   written a minute ago is the one ranked, while the effect does not re-run on
   every answer);
2. **yields one turn of the event loop first** (`setTimeout(0)`), so the step the
   learner is reading is already painted when the rank and the write run — no
   frame waits for it; then ranks with `Date.now()` passed in. A throw is caught:
   the device keeps whatever it already had and the screen keeps the bundle;
3. builds the cards from the **bundle** with `cardFor`
   (`services/content/card.ts`), which mirrors the build's `deliveredCard`
   (`scripts/ace-content.mjs`) — `selection.test.ts:319` asserts they are deep
   equal for all 6,080 entries, so a seeded card is byte-for-byte the card the
   resource delivers. No network call; Phase 5 owns prefetching;
4. installs the predictive policy with the fresh snapshot and writes the ranked
   cards in one `put`;
5. reads this session's word ids back with `repository.getMany` and hands them
   to the screen.

The screen resolves `storedCard ? deliveredEntry(storedCard) : stepWord(step)`
(`app/session.tsx:74`). Both paths carry the same entry, so nothing visible
changes: no copy, no layout, no new surface. The store is a cache the screen may
have; the bundle is still the floor.

Ordering note: the policy names victims from the **existing** records, so on a
level change the 100 foreign cards leave as the 100 new ones arrive, in one
transaction.

## Empty, partial and failed

| Case | Behaviour |
| --- | --- |
| No learning state | tier 1 leads with the first lesson of the level, 100 cards (`selection.test.ts:173`) |
| Fewer candidates than the target | every candidate kept, `ids.length < target` (`selection.test.ts:237`) |
| A stored card the ranking no longer wants | named first as a victim, over LRU and over a kept card |
| Ranking throws | caught; LRU or the previous snapshot answers, the store keeps what it had, the app keeps working |
| Store unavailable, blocked or full | every repository method returns a failure value; the screen keeps the bundle |

## Proof in a browser

`tests/e2e/offline-cards.spec.ts` (Chromium in the default project, WebKit through
`playwright.cross-browser.config.ts` against `dist`) starts a real scheduled
review and reads `memora-content` through a plain IndexedDB open:

1. **empty** — the store fills to exactly 100 cards, all `a1`, the session's due
   words among them, and the stored card's `en`/`fa` equal the bundle's and are
   the heading on the screen;
2. **partial** — three old cards (the session's words) survive the reload and the
   store is back to 100;
3. **full, foreign** — 100 A2 cards stamped as the newest possible are all
   replaced by A1 cards, which LRU could never do.

## Not in this phase

No prefetch, no window, no "what is on the device" surface (Phase 9), no new copy
and no settings row. The logo, the Nocturne Focus palette and every screenshot
are untouched.
