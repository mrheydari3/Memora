# ADR 0007 — A first Easy answer keeps FSRS-7's interval, as published

- **Status:** Accepted
- **Date:** 2026-12-06
- **Phase:** 3 (decided after Phase 2, before Phase 5 activates scheduling)

## Context

FSRS-7 tracks two traces per word — `stability` and `stabilityFast` — and treats a
first Easy answer as strong evidence for the fast trace. The consequence on the
bundled policy is a **57-day** first interval where FSRS-6 produced **9 days**.

Phase 2 entered the engine migration — replaying each word's rated history
through the official scheduler, preserving every due date — and, separately,
opened this question as a scheduling-policy decision rather than a migration
side effect. The options put to the owner were:

1. accept FSRS-7 as published;
2. keep FSRS-6's 9-day initial stability for a card rated Easy on its first
   sighting, and use FSRS-7 for everything after;
3. keep FSRS-7 everywhere but clamp the interval a first Easy may produce
   (the proposal was 21 days).

The Phase 2 recommendation was option 3.

## Decision

**Accept FSRS-7 as published.** No clamp, no FSRS-6 branch for first-time cards,
no dual code path. Implemented as: nothing to implement — the pinned scheduler's
own output is the policy.

The owner's reason, recorded in his words: *"this is a new app we have no users."*
There is no existing learner behaviour to protect: the only stores in existence
are ours, and the migration preserves every due date, so the change can only
bite ratings given after the switch. Given that, the engine should be the model
as designed rather than a tuned variant of it.

Two facts of the alternatives, stated plainly because they were the reason they
were proposed and are now the reason they were rejected:

- **Option 2** puts a branch on the hottest path (every first answer) and gives
  `stabilityFast` a mixed origin — it would start from an FSRS-6 number for
  exactly the cards whose fast trace matters most.
- **Option 3** is a policy deviation that has to ride in the model stamp's policy
  token, stay out of the optimizer's input, and be revisited later. It also only
  softens the surprise (21 days, still more than double today) instead of
  removing it.

## Consequences

- A word rated Easy the first time it is seen comes back in about **8 weeks**.
  An optimistic Easy is expensive: the word is under-practised for that long.
  FSRS-7 recovers on the next Again; the gap itself is not shortened by this app.
- Everything rated Again/Hard/Good behaves close to today. The difference is
  concentrated in the first-Easy decision.
- There is no clamp constant anywhere in the codebase, no policy token for one,
  and Phase 5's golden numbers come from the pinned package unmodified.
- The 21-day recommendation in Phase 2's decision page is **withdrawn**, not
  deferred. It is not a switch waiting to be turned on.
- If retention data later shows the first-Easy interval is too long, that is a
  new ADR with measured evidence from this learner's own ledger, not a leftover
  toggle.

## Alternatives rejected

- **Clamp the first interval (option 3).** Rejected: it is not FSRS-7 as
  published, it needs a policy token and a permanent exclusion from optimizer
  input, and there is no learner whose experience it protects.
- **FSRS-6 initial stability for first cards (option 2).** Rejected: two models
  writing one ledger makes the evidence ambiguous, which ADR 0002 forbids, and
  it starts the fast trace from a mixed origin.
- **Decide later, after a cohort exists.** Rejected: there is no cohort and no
  data to wait for; leaving it open would block Phase 5 on a question already
  answered.
