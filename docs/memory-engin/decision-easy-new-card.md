# Easy on a brand-new card: 9 days → 57 days

> **Decided 2026-12-06: accept FSRS-7 as published.** No clamp, no FSRS-6 branch.
> The recommendation that this page originally carried (a 21-day clamp) was
> withdrawn. See the decision section at the end and
> [ADR 0007](adr/0007-easy-interval-policy.md).

## Today (FSRS-6)

A word seen for the first time, rated **Easy**, is scheduled **9 days** out.

## On FSRS-7

The same answer schedules **57 days**. FSRS-7 tracks two traces per word —
`stability` and `stabilityFast` — and a first Easy answer is treated as strong
evidence for the fast trace, so the first interval is much longer.

### What the first two weeks actually feel like

- **Days 1–9:** identical to today. Migration keeps every due date, and only the
  words the learner rates *after* the switch can move further out.
- **Days 9–14:** words that were rated Easy on their first sighting do not come
  back at day 9. They come back around day 57. A learner who pressed Easy on a
  batch of new words will see that batch disappear from the queue for ~8 weeks.
- Everything rated Again/Hard/Good behaves close to today; the difference is
  concentrated in the first-Easy decision.
- Risk: if the learner pressed Easy optimistically, the word is under-practised
  for two months. FSRS-7 recovers on the next Again, but the gap is long.

## The three options

1. **Accept it.** Pure FSRS-7, no special case. Best measured retention per
   review in the long run. Cost: the first two weeks feel like words vanish, and
   an optimistic Easy is expensive.
2. **Keep FSRS-6's Easy for brand-new cards only.** A first rating of Easy uses
   the FSRS-6 initial stability (9 days); every later rating is FSRS-7. Cost: a
   model branch on the hot path, two behaviours to explain and to test, and the
   `stabilityFast` trace starts from a mixed origin.
3. **Clamp the first interval.** Keep FSRS-7 everywhere but cap the interval a
   first Easy may produce (e.g. 21 days). Cost: a policy deviation that the
   optimizer and the analytics must carry; 21 days is still more than double
   today, so it softens rather than removes the change.

## Decision — 2026-12-06

**Option 1: accept it.** FSRS-7 as published, with no clamp and no FSRS-6 branch
for first-time cards. This page previously recommended option 3 (clamp the first
Easy at 21 days); that recommendation was **withdrawn** when this decision was
taken, and is not a switch waiting to be turned on.

The reason, in Hadi's words: *"this is a new app we have no users."* There is no
existing learner behaviour to protect — the only stores are ours, and the
migration keeps every due date — so the engine should be the model as designed
rather than a tuned variant of it.

What follows from it:

- No clamp constant exists anywhere, and none may be added in Phase 5. The
  golden numbers for that phase come from the pinned package unmodified.
- Nothing has to ride in the model stamp's policy token to describe a deviation,
  because there is no deviation.
- The cost is the one described above: a first Easy buys ~8 weeks, and an
  optimistic Easy is expensive. If the learner's own ledger later shows that
  interval is too long for him, that is a new decision with measured evidence,
  not a revival of this one.

The alternative that was considered and rejected, with its reason: a clamp is
not FSRS-7 as published, it has to be excluded from optimizer input forever, and
with no users to protect it buys nothing. Its downside was never the reason to
prefer option 3; the reason was caution about a number that felt large, and a
new app can afford to be measured about it later.

Recorded in [ADR 0007](adr/0007-easy-interval-policy.md).
