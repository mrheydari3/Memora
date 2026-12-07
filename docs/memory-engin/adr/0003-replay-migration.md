# ADR 0003 — Migrate by replaying the ledger through the official scheduler

- **Status:** Accepted
- **Date:** 2026-12-06
- **Phase:** 0

## Context

The app has two stored sources about a word's memory:

1. **The memory record** (`Memory` in `services/engines/types.ts:24-45`);
   `due`, `stability`, `difficulty`, `elapsedDays`, `scheduledDays`, `reps`,
   `lapses`, `state`, `lastReview`, `learningSteps`, plus bookkeeping counters.
2. **The review ledger** (`ReviewEvent`, `services/engines/types.ts:47-55`):
   append-only rows of `{ id, wordId, at, rating, correct, source }` where
   `source` is `lesson` or `review`. Lesson answers write their own rows
   (`services/engines/session.ts:561-570`), matching rounds write rows per pair
   (`services/engines/session.ts:706-715`), and scheduled reviews write the
   learner's rating (`services/engines/session.ts:801-811`).

The memory record is a *projection*: it is what the scheduler produced after the
last answer. The ledger is what actually happened, and the app already says so —
`auditLedger` in `services/engines/stats.ts:52-84` reports words "scheduled
without a review in the ledger" and calls the ledger authoritative.

FSRS-7 needs a memory state FSRS-6 never stored (`stabilityFast`,
[ADR 0002](0002-fsrs-7-adoption.md)). There is therefore no arithmetic path from
one record to the other. But there *is* an evidence path: the ledger contains
every rating and its timestamp, which is exactly what the official scheduler
consumes.

A practical check on the worst case the owner named: 6,080 words with 18,250
reviews (five years at ten a day). Replaying every row once is a bounded,
in-memory loop, not a per-answer cost; it has to be measured in the phase that
implements it, but it is not an open-ended computation.

## Decision

1. **Replay, don't convert.** Migration builds FSRS-7 state by feeding the
   ledger, in order, through the official `ts-fsrs` 6.0.1 scheduler — the same
   code path a live answer takes. Nothing migrates by copying fields between
   model versions.
2. **Order is part of the evidence.** Rows are replayed by `at` ascending, with
   `id` as the tie-breaker, so two rows written in the same millisecond replay
   in the same order on every machine. A replay is deterministic or it is not
   performed.
3. **Due dates are preserved in the only sense that protects the learner:**
   nothing the learner owed before the migration is pushed into the future. For a
   replayed card the migrated due date is `min(replayed due, stored due)`. A card
   that was overdue stays overdue; a card due in three days may come due sooner
   if the new model says so.
4. **`stabilityFast` is never invented.** If a card has no replayable ledger
   history (a stored memory record with no rows — practice exposure, a seeded
   demo card, or a log that was trimmed), the card is migrated as
   **`unreplayed`**: it keeps its stored due date as a queue fact, carries no
   FSRS-7 model state, and is not counted as mastered. Its first live answer
   starts an honest FSRS-7 record.
5. **The old root survives until the new one verifies.** Migration reads and
   hydrates the old state, takes a recovery snapshot (the existing
   `takeRecoverySnapshot` path), writes the new root, and verifies by hydrating
   it and comparing per-word replay results with the rows that produced them.
   Any failure leaves the previous root live and reports why — the same contract
   the v3→v4 migration keeps (`services/storage/migrate.ts:477-540`).
6. **The migration is idempotent and marked.** A completed migration writes the
   engine version and model identity ([ADR 0001](0001-engine-versioning-independence.md));
   a second run sees that marker and does nothing.
7. **The v3→v4 path is untouched.** A v3 install still migrates to the current
   v4 shape first; the engine migration is a separate, later step on v4 data.
   Fixture `F6` pins that first step.

## Alternatives rejected

- **Field-by-field conversion of the FSRS-6 record.** Impossible without
  fabricating `stabilityFast`; rejected in ADR 0002 and again here because it is
  the tempting shortcut.
- **Reset every card to New and start over.** Rejected: it discards a
  years-long schedule, floods the queue, and destroys the owner's stated
  constraint that progress is not lost.
- **Keep FSRS-6 state as-is and use it inside FSRS-7.** Rejected: the model
  cannot read a state that lacks its fast trace. Any shim is fabrication with
  extra steps.
- **Replay only the last N reviews to save time.** Rejected: the model's state is
  path-dependent, so truncating the history changes the result. If replay cost is
  a real problem, that is a measured finding for the phase, not a silent
  shortcut here.
- **Migrate lazily, on each card's next answer.** Rejected as the primary
  strategy: it spreads an unrepeatable, hard-to-verify transformation across
  months of use and makes "is my library migrated?" unanswerable. (A lazy path
  may still exist for `unreplayed` cards, which have no history to replay.)
- **Let the migrated due dates equal the replayed ones unconditionally.**
  Rejected: it can push overdue work forward, which the learner experiences as
  lost work.

## Consequences

- Mastery and retention numbers will move after migration, because the rule and
  the model both changed. The move must be reported in the release notes and in
  the product's own honest empty/again state, not smoothed over.
- The migration needs a verification report: words replayed, words unreplayed and
  why, due dates moved earlier/later, replay failures. That report is a
  deliverable of the migration phase, not a debug log.
- Replay determinism becomes a test obligation: fixture `F4` (long history) must
  replay to the same digest twice, and the same result on two machines.
- The replay is the one place allowed to write model state without a fresh
  answer; it must therefore be covered by the storage-integrity tests, including
  a quota failure mid-migration (fixture `F8` models the failure shape).
- A card that was "mastered" under the old 21-day/3-rep rule may not be mastered
  under the new evidence-based rule. That is a correctness improvement and a
  visible change; it must be explained, not hidden by keeping the old rule for
  legacy cards.
