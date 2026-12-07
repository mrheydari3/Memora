# Decision — the optional local optimizer (plan §15): not built, and why

- **Status:** decided — **do not build**. Nothing shipped, nothing gated.
- **Date:** 2026-12-06
- **Plan:** §15 "Optional local optimizer" (the plan puts it at 15; §9 is the
  mastery model, which was done as Phase 9 — see [phase-9.md](phase-9.md))

The owner's five constraints were: the app complete without it; never in the
startup path and no material entry growth; no network; never silently changing
what a learner sees; no storage growth. This page answers them with numbers and
records the eligibility rules that were designed, so a future build does not
re-litigate them from memory.

## The finding: two of the constraints cannot both be met by the only credible implementation

Constraint 3 (no network, ever) means an optimizer must ship inside the bundle.
Constraint 2 (entry size must not grow materially) means it must not be paid by
learners at startup. Those are compatible for *execution* — a Web Worker moves the
work off the boot path — but not for *bytes*: an offline-first bundle is downloaded
in full by every learner, including the ones who never run an optimization, and a
worker chunk is still in that download.

The only credible implementation is the official one: FSRS optimisation is a
gradient fit over 21 weights (FSRS-7), implemented in Rust and compiled to
WebAssembly in the reference projects. Writing an independent JS fit would be a
research project, would not reproduce the reference's output, and would make any
fitted set unverifiable against the literature — the opposite of "an input with
provenance". The Rust/WASM build is hundreds of kilobytes to a few megabytes
depending on flags and target; it is not a few tens of kilobytes, and it must be
present for the optimizer to work at all with no network.

So: **the app would pay a material, permanent download cost for a feature most
learners would never use, to gain a parameter fit whose benefit on one person's
history is modest and can be negative.** That is the decision.

## The value, honestly

- The published FSRS-7 weights are already the validated default for this app, and
  every scheduling number the learner sees today comes from them. Personal weights
  help when a learner's forgetting differs from the population the defaults were
  fitted on; they do not help when the difference is noise.
- Evidence thresholds, from the FSRS project's own guidance: roughly **1,000
  reviews** is the recommended minimum for a personal fit; older Anki versions
  required 400, and current versions fit a subset of weights when history is thin
  but warn that defaults are better below those levels. FSRS counts **one review
  per card per day** toward fitting.
- A diligent learner here reaches 1,000 reviews in about two weeks at 80/day
  (29,000 a year); a casual one at 20/day takes about seven weeks for 1,000 and
  reaches ~7,000 in a year. So evidence is not the blocker for an active learner.
  The blocker is the bundle, and the second blocker is trust: a fitted set changes
  every future interval for that learner, and proving it is better than the
  default requires out-of-sample validation on that same small history.
- Phase 16's release gate is an integrity audit, not a personalisation
  benchmark. Nothing in phases 10–16 depends on the optimizer, and the plan calls
  it optional.

## The eligibility and evidence rules that were designed

Recorded so a future build starts from these, not from zero:

- **Eligibility:** at least 1,000 graded answer rows, at least 200 distinct words,
  at least 90 days between the first and last row, and at least 90% of rows
  carrying a real rating. Below any of these the optimizer is not offered at all —
  no button, no disabled state, no placeholder.
- **Evidence counting:** one graded row per word per local day (the FSRS rule);
  practice rows excluded (they never reschedule); undo rows void their target.
- **Output:** a parameter set with provenance — optimizer version, the evidence
  window (first and last row), the row and word counts, a checksum of the exact
  rows used, and the published set it is compared against. Reproducible from the
  same rows with the same seed.
- **Reversibility:** the fitted set is a separate, named input; "use published
  weights" is always one action away and is the default on any store that has never
  optimized. The learner is told which set is active, and the settings screen says
  so in words, not a toggle alone.
- **Storage:** the set is ~1 KB, written under its own key (not into the root, and
  not as a second copy of memory). The root keeps a stamp, so Phase 7's 15 KB root
  does not grow by the parameter bytes. A store without a set behaves exactly as it
  does today.
- **Failure:** absent, unavailable, crashed or rejected output changes nothing. No
  route reads the optimizer; no screen shows a placeholder for it.

Those rules are the part worth keeping. The fitting itself is the part that cannot
be shipped under constraints 2 and 3 together.

## What would change this decision

1. Real learners asking for it, with their own evidence that intervals feel wrong —
   not a hypothesis.
2. A pure-JS or small-WASM fit (tens of KB, not megabytes) that reproduces the
   reference optimiser's output on the public benchmark within a stated tolerance.
   Then the bundle cost is defensible and the worker keeps it off boot.
3. An explicit product decision to allow a one-time, user-initiated download of the
   optimiser. That breaks "no network, ever" on purpose, and would need its own
   threat model; it is not this phase's call.

Until one of those happens, the honest state is: **no optimizer in the app**, and
nothing that pretends there is one.
