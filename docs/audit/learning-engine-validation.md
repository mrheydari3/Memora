# Learning engine validation

Status: **validated at the engine and Chromium-browser boundaries**. The
scheduler is a local FSRS-6 implementation; this is not an external
scientific validation or a real-device study.

## Sources

| Concern | Module |
| --- | --- |
| FSRS scheduling and state | `services/engines/memory.ts` |
| session construction, answers, matching, clocks, completion | `services/engines/session.ts` |
| curriculum ids, levels, lessons, units | `services/engines/curriculum.ts` |
| Persian normalization | `services/engines/persian.ts` |
| Home recommendation | `services/engines/recommendation.ts` |
| derived statistics | `services/engines/stats.ts` |

The production engines are `services/engines/`. The parallel tree under
`prototype/memora-v4/` is quarantined reference and is excluded from the root
TypeScript/test/build graph.

## Scheduling contract

- Retention preset is **0.90**; learning steps are **`1m` / `10m`**. No
  parameter was retuned during the audit.
- States are `New`, `Learning`, `Review`, `Relearning`.
- A New card previews exactly the first interval each grade produces.
- An overdue Review card keeps its introduced date and history.
- At one instant, the interval shown for a grade equals the due date that grade
  actually writes; sub-day labels can move if the user waits seconds.
- Unknown ids are excluded; an empty pool builds no session.
- Corrupt state, dates, stability and difficulty are sanitised, not thrown.

These are covered by `services/engines/memory.test.ts` (7 cases) and the
empty/corrupt session cases in `session.test.ts`.

## Session contract

- A lesson has 24 steps but a fixed denominator of **12 scored** answers; every
  step is answered once, and the scored counter cannot exceed 12.
- A review step must be revealed before it can be rated; undo restores the
  previous card and exact schedule.
- A practice answer never writes a schedule, a review event or lesson
  completion. It updates exposure/mistakes only.
- Matching counts once per pair and keeps every missed pair as a mistake.
- Active study time uses closed intervals; paused/background time is excluded,
  and intervals are split at local midnight.
- A session restores its step, mode, scope, mistakes and score after reload.
  Replacement is refused while an active session exists; Resume, Start new,
  Discard and Cancel are the explicit choices.
- Duplicate answers, rapid taps and a stale matching timer cannot advance the
  session twice.

Covered by `services/engines/session.test.ts` (more than 20 cases), the
lifecycle/practice browser specs, and the production-flow lesson/review/reload
pass.

## Persian answers

`answerMatches()` is the single comparison boundary. Persian-script answers use
`normalizeFa()`, and choice matching uses the same comparison. The table covers
`ي/ی`, `ى/ی`, `ك/ک`, `أ/ا`, `إ/ا`, `آ/ا`, `ة/ه`, `ۀ/ه`, ZWNJ insertion/removal,
tatweel, Arabic-Indic/Persian digits and harakat/superscript alef. It keeps
`ک/گ`, `ب/پ`, `ز/ژ`, `ع/غ`, `ه/ح`, different vowels, different digits, singular
and plural, and English words distinct. Word ids and stored text are unchanged.
See `services/engines/persian.test.ts`.

## Register resolution

| Bug | Final status | Commit | Evidence |
| --- | --- | --- | --- |
| BUG-03 active session overwritten | FIXED | `ac297f0` | `lifecycle.spec.ts` replacement matrix; all four choices |
| BUG-08 daily limit per session | FIXED | `9306e8a` | `session.test.ts` 24 due/12 done/limit 20 = 8; `phase4.spec.ts` |
| BUG-09 inactive time counted | FIXED | `ac297f0` | active-interval and local-day split tests; reload resume |
| BUG-10 practice introduces unseen words | FIXED | `9306e8a` | practice on empty root leaves introduction/newByDay/FSRS untouched |
| BUG-11 hydration during render | NOT REPRODUCIBLE | — | every `void load()` call site is inside an effect; no fix invented |
| BUG-12 practice scope before hydration | FIXED | `ac297f0` | route-level hydration guard; cold-load startup test |
| BUG-22 displayed count differs from session | FIXED | `9306e8a` | display, button, built and served session all read `reviewPlan().sessionSize` |
| BUG-24 matching timer conflict | FIXED | `ac297f0` | stale-timer browser regression |
| BUG-25 screens render unhydrated defaults | FIXED | `ac297f0` | route guards; `startup.spec.ts`; boot deep links |

## Limits

- The scheduler is tested against its own implementation and recorded history;
  no external FSRS conformance suite or longitudinal retention study was run.
- No physical phone, iOS Safari or Android run. Audio output is not acoustically
  verified; only the requested utterance, language, voice and failure state are.
- Persian free-text is table-tested at the engine boundary. No browser IME or
  native keyboard run is claimed.
- Mid-round matching selections are local to the screen; a reload restores the
  persisted session but resets unmatched selections. No answer is recorded until
  the round submits.
- Speed Challenge is a six-question fluency drill. Time pressure is not
  implemented and is not claimed.
