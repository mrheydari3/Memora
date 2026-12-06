# Batch 2 — learning engine integrity

Branch `repair/v4-production-hardening`, from `b73392d`. Area 2 of the register, boundary validation
first (`D-2.1` + `D-2.2`), then the rest of the area. `D-2.4` untouched: it is a product decision
and Hadi has not answered.

The rule for this batch: the engine trusts nothing the UI hands it.

## What changed

| File | Change |
| --- | --- |
| `services/engines/session.ts` | `attemptAnswer`, `attemptMatch`, `attemptRating`, `attemptUndo`; typed `EngineResult`; `prepareSession`; legacy shims; `recordAnswer` counter fix |
| `services/engines/types.ts` | `Answer.key`; `undo` entries carry `key` and `reviewId` |
| `services/engines/stats.ts` | `auditLedger()` and `Overview.ledger` |
| `store/useLearningStore.ts` | engine results adopted once; `actionError`; `choose(optionId)`; `prepareSession` on load/adopt |
| `app/session.tsx` | submits the option id and nothing else |
| `services/engines/boundary.test.ts` | new: 11 tests |
| `services/engines/session.test.ts` | two call-site inputs migrated (see Deviations) |

## Boundary approach

Hand-written guards, no new dependency. `EngineResult` is a discriminated union with a closed reason
set; a rejection returns the **same state object** it was given, so "no partial mutation" is checked by
identity, not by deep equality. Every entry point validates in this order: session exists and is open →
there is a current step of the right kind → the word exists → the answer resolves against that step →
the attempt has not already been recorded. Only then does anything change.

Answer resolution:

- choice: the submission is an option id; `correct` and the displayed text come from the option the
  engine found. An id that is not in the step is `invalid-option`.
- spell / cloze: the text goes through `evaluateText`; empty is `invalid-answer`.
- match: the results must be a permutation of `step.pairs` — right length, no foreign id, no duplicate.
  `done` advances by the accepted pair count.

## Duplicate submission

Keyed by `sessionId:stepIndex:wordId`, stored on `Answer.key`; legacy answers without a key are keyed
from their step index and word id on read. The step index is "which appearance of this card", so the
same card twice in one session is two attempts while a retry of one attempt is one. Timestamps are not
part of the key. Matching pairs are keyed by pair id under the same scheme. A duplicate returns
`duplicate-answer` with the state untouched.

## FSRS, limits and the ledger

- One review writes exactly one ledger row and one scheduling update, in a single immutable state
  object: the answer, the row and the memory update are built first and committed together, so there is
  no window in which a card is scheduled for an answer the ledger lacks. A rejected or duplicate answer
  writes neither.
- The review allowance is already derived from the ledger (`reviewPlan` counts `state.reviews` for the
  local day) and is applied when the session is built; the session then cannot exceed the size it was
  given. `D-2.6`'s midnight reset is a new calendar day and is recorded as by design.
- Statistics reconcile: `auditLedger` compares the scheduler against the ledger in both directions
  (scheduled words with no row, rows with no memory) and `overview.ledger` reports the difference. The
  counts themselves stay ledger-derived (`totalReviews`, `reviewAccuracy`, activity), so the ledger
  wins; nothing is averaged.

## Red before, green after

First run of `boundary.test.ts` on `b73392d`: 9 tests, 0 pass, 9 fail — the eight defect
reproductions (`D-2.2` ×3, `D-2.1` ×4, `D-2.5` ×1) plus one `D-2.3` test whose own setup was wrong
(it rated a second card without revealing it; the engine correctly refused). After the fix, the same
file is 11/11 and `session.test.ts` 33/33.

`D-2.8` was found in the green phase: the new matching test asserted `correct: 1` and saw `2`, which
exposed the double count in `recordAnswer`.

## Corrections to the register

- `D-2.3` as written does not reproduce: `finishSession` nulls the session, so undo after finish is a
  no-op. The hardened keying was kept; the claimed duplication is withdrawn.
- `D-2.6` is a calendar-day cap, not a bug. Changing it needs a product decision.
- `D-2.8` added: scored answers double-counted `exposures`, `correct` and `wrong`. Fixed.

## Deviations, stated plainly

1. **Legacy shims.** `submitAnswer(state, correct, chosen, expected)`, `submitMatchRound` and
   `rateReview` still exist and still return `AppState`, because existing call sites use them. The
   boolean is ignored; the shims re-validate and delegate. They also keep the historical
   "unknown word discards the session" behaviour. No app code calls them — the store uses the typed
   entry points — so the defect paths the brief names are closed on the live path.
2. **Two inputs in `session.test.ts`.** The shared `answer()` helper passed the literal string
   `wrong` as a choice answer, and the double-answer test passed `x`; both are now rejected as
   `invalid-option`, which is the point of the batch. The helper now submits a real distractor id and
   the test submits the step's real answer. **No assertion was changed, weakened or removed.**
3. **`actionError` is not yet rendered.** The store exposes the reason and a user-facing message map
   (`engineMessage`), but no screen draws it. The session screen's duplicate taps are silently ignored
   by design, so this is a missing surface rather than a missing rejection.

## Gates

| Gate | Result |
| --- | --- |
| `npx tsc --noEmit` | exit 0, no output |
| `npm test` | 395 pass, 0 fail (+3 worker) |
| `npm run test:surfaces` | 11 pass, 0 fail |
| `npm run test:fixtures` | 13 pass, 0 fail |
| `npm run check:design` | clean, 62 files |
| `npm run test:e2e` | 121 passed (4.4 m) |
| `npm run test:boot` | 18 passed (45.9 s) |
| `npm run build:web` | exit 0, `Exported: dist`, SW `memora-v4-shell-13f43e7286df`, 15 precached paths |

## Open

- `D-2.4` — untouched, waiting on Hadi (does the daily new-word goal cap a lesson, or is it advisory?).
- `D-2.6` — by design; revisit only with a product decision.
- `actionError` has no UI surface yet.
- Real iPhone / Safari / PWA behaviour remains unverified on this machine (`G-2`).
