# ADR 0005 — The ledger is canonical evidence; everything else is a projection

- **Status:** Accepted
- **Date:** 2026-12-06
- **Phase:** 0

## Context

Today a review leaves two traces:

- a **memory record** the scheduler advanced (`rateMemory`,
  `services/engines/memory.ts:176-206`), and
- a **ledger row** appended to `state.reviews`
  (`services/engines/session.ts:561-570`, `:706-715`, `:801-811`).

Both are stored. They can disagree, and the app already knows it: `auditLedger`
(`services/engines/stats.ts:52-84`) counts words the scheduler advanced with no
row, and rows with no word, and states that *the ledger is authoritative*.

Every number the programme adds — mastery, difficulty, mistake intelligence,
skill estimates, planner priority, retention curves — is a function of what the
learner actually did. If those numbers are stored as primary facts, then a change
in the rule can only be applied by rewriting history; if they are derived from
the ledger, a rule change is a rebuild.

## Decision

1. **The learning event ledger is the canonical record.** One row per graded
   interaction: word, timestamp, rating, correctness, source, and the idempotency
   key that makes a retry or a double tap the same event. This is the record the
   engine, the audit and the analytics answer to.
2. **Memory state, mastery, difficulty, mistakes, skills, forecasts and all
   statistics are projections** computed from the ledger (plus the model, for
   memory state). They are caches of a derivation, never independent truth.
3. **Where they disagree, the ledger wins**, as `auditLedger` already does. A
   projection that cannot be rebuilt from the ledger is reported as a defect,
   not repaired by trusting it.
4. **Projections carry their provenance.** Each stored projection names the
   ledger head it was computed from, the engine version, the model and the
   projection version    ([ADR 0001](0001-engine-versioning-independence.md)). A projection
   from other rules is stale, not valid.
5. **Undo is evidence too.** An undo must be represented so the ledger stays a
   faithful history: either the row is removed together with an explicit
   compensating record, or a compensating event is appended. The current code
   removes the row (`services/engines/session.ts:866-906`); Phase 3 must choose
   one of the two and document it. Silent disappearance is not acceptable.
6. **Nothing is invented to fill a gap.** If the ledger has no evidence for a
   metric, the product shows an empty state, as it does today
   (`docs/learning-engine.md` §4). It does not estimate from a proxy and present
   the estimate as measured.
7. **Every answer appends exactly one row, even when a session has several
   steps for one word.** Idempotency is by key, not by timestamp.

## Alternatives rejected

- **Memory state as the source of truth, ledger as telemetry.** Rejected: it
  cannot be audited (the two disagree and there is no rule to settle it), cannot
  be replayed (so no model migration without fabrication), and cannot answer
  "why is this word due?" beyond "the scheduler said so".
- **Dual-write with no derivation rule.** Rejected: that is today's state, and it
  is exactly what produces the unscheduled/orphaned counts `auditLedger` has to
  report.
- **Derive analytics from memory state** (e.g. mastery from `stability` and
  `reps` alone, as `isMastered` does at
  `services/engines/memory.ts:269-275`). Rejected as the basis for the new
  analytics: it measures the scheduler's opinion, not the learner's demonstrated
  recall, and it cannot distinguish a lucky streak from durable learning.
- **Store only aggregates and drop rows.** Rejected: aggregates cannot be
  re-derived, so every rule change becomes a permanent approximation.
- **Let each surface keep its own private derivation.** Rejected: the app
  already centralises derivations (`services/engines/stats.ts`) and that
  discipline is what makes honest numbers possible.

## Consequences

- The ledger needs a stable schema and a sequence: `(wordId, at, rating,
  source, key)` plus the sequence number the storage layer assigns. Rows are
  never edited.
- Loading a store must reconcile: rebuild projections when the head is stale,
  and report the audit rather than hide it.
- Analytics become checkable: every displayed number can name the rows behind
  it. That is a product promise and a test obligation.
- Performance work moves to projections: a per-render ledger scan is not
  acceptable, so projections are cached by head and rebuilt on demand.
- Export and backup must include the ledger, or a restore would lose the
  evidence the projections need.
- Undo, retries and cross-tab merges all become ledger operations with explicit
  semantics; they are the hard part of Phase 3, not an afterthought.
