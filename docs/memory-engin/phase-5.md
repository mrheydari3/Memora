# Phase 5 — Live scheduling on FSRS-7

Status: implemented and measured on `feat/memory-engin-7`. **No store has been
activated.** The real store still schedules on FSRS-6; activation is one call
away and proven on copies of every fixture, and nothing merged or deployed was
touched by this phase.

## What the plan asked for

From `plan-phases-1-16.md` §5:

> Switch live scheduling to FSRS-7 through the adapter. Store the full model
> state including `stabilityFast`. No conversion of FSRS-6 state (ADR 0002).
> Interval previews, retrievability and rollback are re-derived from the new
> model and their labels keep their current format. The policy is FSRS-7 as
> published, including a 57-day first Easy: no clamp and no FSRS-6 branch
> (ADR 0007).
>
> **Exit criteria:** golden-number tests for FSRS-7 replace the FSRS-6 goldens
> with values generated from the pinned package and reviewed; every surface that
> reads `stability`, `due`, `state` or retrievability is updated; no surface reads
> a field the new model does not produce.

Plus the four constraints attached when the phase was commissioned: switchable
and reversible through the policy object with a tested way back and a stated
cost; measured on the real store (F4) rather than fixtures alone; no invented
history, no lost progress, Easy as published; and stop with numbers rather than
half-activating a full web store.

## The activation mechanism, in plain words

There is exactly one switch: the `engine` field on the stored library. It is
written by the Phase 2 transactional replay — read, hydrate, replay every word's
history through FSRS-7, capacity-check, snapshot, one root swap, verify, roll
back byte-for-byte on failure. The same commit that completes the replay is the
commit that switches scheduling, so a store can never be "marked activated but
still scheduling on the old model".

`services/memory-engin/live.ts` is the only reader of that field. Every answer,
every interval preview and every retrievability number goes through it, and it
decides in one place:

| store | record | scheduler |
| --- | --- | --- |
| not activated | any | FSRS-6 (`rateMemory`), exactly as today |
| activated | no record, or `New` | FSRS-7 (a new word starts on the new model) |
| activated | carries `stabilityFast` + FSRS-7 stamp | FSRS-7 |
| activated | FSRS-6 state only (`legacy`: the replay could not rebuild it) | FSRS-6, and the audit keeps counting it unmigrated |
| activated | any FSRS-7 record, **engine not installed** | *nothing* — the answer path refuses (`engine-unavailable`) rather than advance FSRS-7 state with FSRS-6 math |

That last row is the honest failure mode. Activation is offline and needs no
network, so the installed engine is normally there; when it is not, the app says
so and stops moving dates instead of quietly using the wrong model.

Startup installs the engine (`services/memory-engin/install.ts`) only when the
store is activated, through a dynamic import — an unactivated store never pays
for it (`bootstrap` and `fsrs-7` chunks stayed lazy: 78,348 B and 7,983 B).

Surfaces updated: `services/engines/session.ts` (every graded answer and the
review rating path), `app/session.tsx` (the four interval buttons),
`app/word/[id].tsx` (retrievability), `components/StorageNotice.tsx` (the
engine-unavailable banner), `store/useLearningStore.ts` (install on hydration
and on adopting another tab's store). Labels keep their format: FSRS-7 previews
are formatted by the same `formatDueIn`.

## The way back, and what it costs

`services/storage/engineActivation.ts#deactivateStoredEngine` restores the
pre-activation library from the migration's own recovery snapshot (the existing
Settings → Restore recovery snapshot row; it never consumes a learner's own
snapshot). Measured on F1: the key set is identical before and after (no orphan
chunk, nothing extra), every memory record and every review row is back, the
`engine` marker is gone and scheduling is FSRS-6 again. The root's revision
advances because a restore is a new commit, so the store is state-exact, not
byte-exact, and the difference is that envelope only.

**The cost is stated before it is taken**: answers given after activation are not
in that snapshot, so deactivation reports `discardedAnswers` (measured: 1 after
one answer). When the snapshot is no longer on the device the call refuses with
`no-snapshot` and changes nothing — there is no half-way state where FSRS-7
records are handed to FSRS-6.

### What he would see if it went wrong

1. **Activation refused (full device).** Nothing changes; the caller gets
   `insufficient-capacity` with `requiredBytes`/`freeBytes`. On F4 that is
   3,364,595 B needed against 678,946 B free.
2. **Engine failed to load after activation.** A banner above the page: *"The
   memory engine could not load. Due dates are not moving until it does."* The
   four preview buttons read `—`, retrievability reads nothing, and rating a
   review card is refused with *"Scheduling is paused until the memory engine
   loads. Reopen Memora to retry."* No date moves under the wrong model.
3. **Anything else.** Settings → Restore recovery snapshot puts the exact
   pre-activation library back (reporting how many answers that discards).

## Numbers

### F4: activation

| measure | value |
| --- | --- |
| at the 5 MiB floor | **refused before writing**: needs 3,364,595 B, free 678,946 B |
| corrected in Phase 6 | that need is the chunk writes plus the new root; the **snapshot** is another 520,405 B, so the true peak is **3,884,999 B** and the refusal is wider than recorded here ([phase-6.md](phase-6.md)) |
| with room | activated |
| eligible / replayed / legacy / failed | 6,080 / 6,080 / 0 / 0 |
| **due dates moved by activation** | **0 of 6,080** |
| records carrying FSRS-7 state | 6,080 |
| store bytes before → after | 4,570,293 → 7,943,866 (**+981,390**) |
| stored root | 520,560 B (was 520,363 B) |
| time | 246 ms |
| review rows | byte-identical |
| replay digest before vs after activation | identical (asserted in `activation.test.ts`) |

Activation conserves the queue: every due date, rep and counter is where it was.
The change is visible on the *next* answer, not on the day of the switch.

### F4: what the next answer would schedule

Measured per word by comparing the four preview buttons before activation
(FSRS-6, stored state) with the same four after (FSRS-7, replayed state):

| rating | words moved ≥1 d | ≥7 d | ≥30 d | sooner | later | median | p90 | range |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Again | 0 | 0 | 0 | 0 | 3,040 | 0.00 d | 0.01 d | 0.00 – 0.01 d |
| Hard | 6,080 | 6,080 | 6,080 | 0 | 6,080 | +319.99 d | +339.00 d | +235 – +1,001 d |
| Good | 6,080 | 6,080 | 6,080 | 0 | 6,080 | +624.00 d | +664.99 d | +535 – +1,925 d |
| Easy | 6,080 | 6,080 | 6,080 | 0 | 6,080 | +1,112.00 d | +1,165.00 d | +1,018 – +3,379 d |

**Read that with its cause.** These are not policy differences; they are the
difference between a *seeded* state and a *replayed* one. F4's FSRS-6 records
were built by `seededMemory` (stability 2–4 days, 3,040 of them mid-learning),
while its 18,250 reviews are 3 Goods per word spread over 3.4 years — so FSRS-7
correctly concludes ~471-day stability and schedules a Good ~5 years out. The
fixture is also degenerate for this measurement: every review is rated 3, so all
6,080 words replay to one of **two** distinct states.

### F2: the same measurement where spacing is realistic

600 words, 4 reviews each, ratings cycling Again/Hard/Good/Easy over 120 days:

| rating | ≥1 d | ≥7 d | ≥30 d | sooner | later | median | p90 | range |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Again | 120 | 0 | 0 | 300 | 0 | 0.00 d | 0.00 d | −1.99 – 0.00 d |
| Hard | 293 | 236 | 68 | 409 | 184 | 0.00 d | +29.00 d | −33 – +49 d |
| Good | 449 | 349 | 184 | 312 | 287 | −0.01 d | +133.00 d | −11 – +166 d |
| Easy | 600 | 392 | 299 | 300 | 300 | −1.00 d | +124.00 d | −14 – +151 d |

This is the shape a real store should expect: **most words move by weeks, a third
move by more than a month, and the movement goes both ways** (some words come
back sooner because the replay rebuilt a smaller state than the seed claimed).
States before → after: `{New 150, Learning 150, Review 150, Relearning 150}` →
`{Learning 300, Review 300}` — replay resolves `New` and `Relearning` into the
model's own states, which is why some previews change category rather than just
length.

### First answers on the new model

- **First Easy on a new card**: 53.87 days unfuzzed; with fuzz on a measured
  draw was 55.00 days (±5% around it) — the published interval ADR 0007
  accepted, no clamp, no FSRS-6 branch. The test asserts 45 < d < 65 and that
  the Easy button agrees within fuzz.
- **First Good on a new card**: the 10-minute learning step (not 5 days) — the
  shipped policy's `allowModelOverride: false` still keeps the steps
  authoritative; measured under all four policy variants (below).
- **A real review answer on an activated store**: record stamped
  `model.model = FSRS-7`, `stabilityFast` written, due date inside 10% of the
  button promised (fuzz is on, so not equal), exposures/correct advanced by one,
  ledger +1 row and `auditEventLedger().aligned === true`; undo restores the
  exact previous due date and `stabilityFast` and keeps the audit aligned.

Policy variants measured on a new card (fuzz off, so the numbers are stable):

| policy | Again | Hard | Good | Easy |
| --- | --- | --- | --- | --- |
| shipped | 1 m step | 1 m step | 10 m step | **53.87 d** |
| `allowModelOverride: true` | 1 m step | 0.60 d | 4.78 d | 53.87 d |
| `enableShortTerm: false` | 1 m step | 0.60 d | 4.78 d | 53.87 d |

The shipped policy is the one that keeps learning steps: Easy takes the model's
interval, Good stays in the 10-minute step. Everything in this phase ran on it;
no clamp exists anywhere, including in activation defaults.

## Defects found and fixed while testing this phase

1. **New words were routed to FSRS-6 on an activated store.** `live.ts` first
   decided by "does this record carry FSRS-7 state?", which is false for a word
   with no record — so the first answer to a brand-new word ran on the old model
   and produced a 6-day first Easy instead of ~54. Found by the Easy test. Fixed
   by the rule "no record, or `New`, starts on FSRS-7 when the store is
   activated"; recorded as row 2 of the table above.
2. **`discardedAnswers` counted with `>`.** An answer recorded at the activation
   instant is not in the snapshot either; it reported 0 where it should report 1.
   Fixed to `>=` and covered by the deactivation test.
3. **Fuzz makes a button and its answer differ by up to 5%.** Pre-existing
   FSRS-6 behaviour, invisible because labels are rounded, but two test
   assertions initially demanded equality. Assertions now allow the fuzz band,
   and the phase doc records it so Phase 6's report does not present it as drift.

## What this changes for later phases

- **Activation on web is not possible for a full store, by measurement.** F4 at
  the 5 MiB floor needs 3,364,595 B with 678,946 B free. Phase 2 recorded a
  batch split by memory chunks (4 × ~1,520 words) as the only path that fits; it
  remains deliberately unimplemented. The honest options for Phase 6 are: batch
  it (and accept that undo returns to the start of the last batch), or wait for
  Phase 7's bounded root. This phase does neither.
- **F4 is the storage worst case, not a scheduling-accuracy store.** Its reviews
  are uniformly Good and its S6 state is seeded, so any due-date claim measured
  on F4 alone overstates the change. Phase 6's learner-visible report must use a
  realistic-spacing measurement (F2's shape) alongside F4's storage numbers.
- **ADR 0007's "57 days" is a fuzzed draw.** The deterministic value is 53.87
  days; with fuzz the first Easy lands in 51–57. Phase 6's goldens should pin the
  unfuzzed number and state the fuzz band, or they will be flaky.
- **`legacy` records stay on FSRS-6.** They carry no FSRS-7 state, so this is not
  the conversion ADR 0002 forbids; it is the record saying, truthfully, that it
  has not been migrated. Phase 6 must not schedule an unmigrated record on
  FSRS-7 to make a report look complete.
- One new refusal reached the engine boundary: `engine-unavailable`, with copy in
  the store's message map and a status banner.
