# Memory Engin 7.0 — Phase 2: FSRS-6 → FSRS-7 migration

Status: **complete and tested, not activated.** The migration can rebuild a
whole stored library — monolith or chunked — with replay, capacity check,
snapshot, atomic commit, post-commit verification and undo. Nothing calls it at
load and no engine routing is switched, so a learner's scheduling is unchanged
in this phase.

## What the migration does

1. Reads the live root and hydrates it. A chunked root carries counts, not
   records, so words come from their chunks before any decision is made.
2. Reports `already-migrated` when `learning.engine.id = 'FSRS-7'`; nothing is
   replayed and nothing is written.
3. Replays each word's rated history through 6.0.1's official `Reschedule`. The
   stored FSRS-6 `stability`/`difficulty` are not inputs, so no FSRS-6 state is
   copied and no `stabilityFast` is invented. Review rows are never rewritten.
4. Writes only the replayed fields — `stability`, `stabilityFast`, `difficulty`,
   `state`, `scheduledDays`, `learningSteps`, `model` — over the existing record.
5. Preserves `due`, `lastReview`, `reps`, `lapses`, exposures/correct/wrong,
   `introducedAt`, `lastRating`, plus every non-memory field (bookmarks, lessons,
   prefs, practice, counters, session id/index/answers, createdAt).
6. Takes the `engine-migration` recovery snapshot, commits through the library's
   own save path (`saveLearningStateToStorage`: chunk planning, unchanged-chunk
   reuse, one token-checked root swap), re-hydrates and compares every preserved
   field. A mismatch restores the snapshot root and reports `recovered`.

A chunked failure is rolled back to the exact key/value set captured before the
attempt, so a quota refusal mid-chunk leaves no orphan chunk and no half-written
store; the tests compare a full storage digest, not just the root.

## Legacy path

A word stays FSRS-6, labelled `legacy = { reason, at }`, when its rated history
is missing (`no-history`), has a rating outside 1–4, has an unreadable
timestamp, is rejected by the replay, or when its stored record is unreadable.
It stays readable and schedulable and is never counted as migrated. On the F9
600-word store (half the words never rated) that is **300 migrated / 300 legacy,
all `no-history`**.

## Undo

Undo is the recovery snapshot tagged `reason: 'engine-migration'`, surfaced by
the existing Settings → Restore recovery snapshot row; it never consumes a
learner's own snapshot. It restores the pre-migration root exactly, due dates
included, and it restores with no active session (the existing recovery
contract). It cannot replay answers given after the migration.

## Real-store result (F4: 6,080 words, 18,250 reviews)

| measure | value |
| --- | --- |
| eligible / migrated / legacy / invalid | 6,080 / 6,080 / 0 / 0 |
| total time | **309 ms** |
| per word | **0.051 ms** |
| store bytes before → after | **4,563,892 → 7,935,758** (+3,371,866) |
| memory records delta | +981,390 B |
| chunk bytes written | 2,844,016 B |
| stored root | 520,525 B (was 520,363 B) |
| snapshot | 520,523 B |
| chunks | 61 memory chunks written, 183 review chunks reused, 244 named |
| keys | 245 → 308 |

The review chunks are untouched and reused; only the 61 memory chunks are
rewritten, because every record gains its FSRS-7 fields. The after-size includes
the pre-migration chunks kept alive by the snapshot lease — that is the price of
undo, not of the new state.

### Capacity, and the split proposal

At the 5 MiB localStorage floor F4 is **refused before writing**: the save needs
**3,364,541 B** and only **678,988 B** are free. That floor is a web
(`localStorage`) constraint; on native AsyncStorage there is no 5 MiB cap and the
single pass above is the real behaviour.

If a full store must migrate on web, split by memory chunks rather than by
time: e.g. 4 batches of ~1,520 words (~15–16 memory chunks, ~710 KB of writes
each), each batch a complete plan → snapshot → swap → verify, with the previous
batch's superseded chunks removed after its verification. Undo then returns to
the start of the last batch, not to the pre-migration store — the honest cost of
not holding 3.4 MB transiently. No cap is applied silently: the refusal always
reports `requiredBytes` and `freeBytes`.

## Easy on a new card

See `decision-easy-new-card.md`: 9 days today versus 57 on FSRS-7, what the first
two weeks feel like, the three options and the recommendation (clamp the first
Easy to 21 days). Migration keeps due dates; the change bites only future
ratings.

## Checks for this head

| gate | Phase 0 | Phase 1 | Phase 2 |
| --- | --- | --- | --- |
| `tsc --noEmit` | 0 | 0 | 0 |
| unit (`npm test`) | 479 | 479 | 476 + 3 service-worker |
| `test:engine` | — | 65 | 79 |
| migration suite | — | — | **14** |
| `test:surfaces` | 11 | 11 | 11 |
| `test:fixtures` | 13 | 13 | 13 |
| `check:design` | 62 clean | 62 clean | 62 clean |
| boot | 26/26 | 26/26 | 26/26 |
| e2e | 121/121 | 121/121 | 116/121 under parallel load; the 5 failing patterns (worker preview, responsive, axe/44px at 390/1440) all passed on an isolated `--workers=1` rerun (6/6) |
| runtime probe | pass | pass | pass |
| entry JS | 2,977,810 B | 2,980,864 B | 2,981,389 B |
| lazy `bootstrap` / `fsrs-7` | — | 76,475 / 7,983 B | 78,349 / 7,983 B |
| worker | `c74479217f40` | `c74479217f40` | `9fc84b149d08` |

## Decisions taken

- Activation stays off; `migrateStoredEngine` is not called from load and no
  record is routed to the adapter yet.
- The commit reuses `saveLearningStateToStorage` rather than a second writer;
  the migration adds only planning, the snapshot and the verification.
- No outer storage lock: the save already takes the root lock; an outer lock on
  the same name deadlocks.
- Capacity is judged from the exact planned chunk writes + root, with a
  `budgetBytes` override for tests and for a device whose free space is known.
- FSRS-7 fields are additive in the schema, so un-migrated v4 stores still
  validate and the v3 → v4 path is untouched.

## Open work before Phase 3

- Wire `migrateStoredEngine` into `loadLearningSnapshot` behind the activation
  switch, and boot the FSRS-7 adapter when `learning.engine` is present.
- Per-record engine routing in `services/engines/memory.ts`, so migrated records
  rate on FSRS-7 and labelled legacy records stay on FSRS-6.
- Apply the Easy decision once Hadi chooses; it is a scheduling policy change,
  not part of the migration.
