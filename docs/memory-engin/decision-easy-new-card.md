# Decision for Hadi: Easy on a brand-new card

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

## Recommendation

**Option 3, clamp at 21 days, for first-Easy only** (a card with `reps = 1`).
It keeps one model and one code path, bounds the worst surprise to something a
learner can still recognise after three weeks, and is a single, reversible
policy constant — not a second engine. It also leaves the door open to raising
the clamp once real retention data exists.

**Downside, stated plainly:** it is not FSRS-7 as published. The clamp has to be
documented in the model stamp's policy token, excluded from optimizer input, and
revisited after the first cohort's data. If Hadi prefers purity over the first
two weeks' feel, option 1 is the honest choice and the migration itself does not
change either way — this is a scheduling policy decision, taken after the
migration, never as its side effect.
