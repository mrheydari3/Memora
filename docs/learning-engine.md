# Learning engine

The learning engine is the code that decides what is due, what a session
contains, how an answer changes memory and how Results and statistics are
derived. It lives in `services/engines/` and is pure: no React, no storage and no
network calls.

## 1. Memory model

Memora 4.0 uses **FSRS-6** through `ts-fsrs@5.4.1`. A reviewed word keeps:

```ts
{
  due, stability, difficulty, elapsedDays, scheduledDays,
  reps, lapses, state, lastReview, learningSteps,
  exposures, correct, wrong, introducedAt, lastRating
}
```

`state` is `New`, `Learning`, `Review` or `Relearning`. A word that has never
been answered is absent from the memory map, not stored as a `New` row; this is
why it does not appear in the review queue.

### Preset

The v4 course uses one fixed FSRS preset in `services/engines/memory.ts`:

| Parameter | Value |
| --- | ---: |
| Desired retention | 90% |
| Maximum interval | 36,500 days |
| Fuzz | on |
| Short-term scheduling | on |
| Learning steps | 1m, 10m |
| Relearning steps | 10m |

The older per-deck preset module remains for migrated v3 data and tests; the
shipping v4 session uses the fixed preset above.

### Ratings

| UI | Value | Effect |
| --- | ---: | --- |
| Again | 1 | Lapse/relearning; counted wrong for accuracy. |
| Hard | 2 | Successful recall, shorter interval. |
| Good | 3 | Successful recall. |
| Easy | 4 | Successful recall, longer interval. |

A lesson answer maps correct → `Good` and incorrect → `Again`. A scheduled
review maps the learner’s chosen rating directly. **A rating is only accepted
after the answer was revealed**; a hidden-answer rating is ignored by the
engine.

### Mastery

A word is shown as mastered only when all three hold:

- it is in the `Review` state;
- stability is at least **21 days**;
- it has at least **3** successful reviews.

This is a transparent vocabulary-recall signal, not a CEFR certificate.

## 2. Session engine

`services/engines/session.ts` is one state machine for three session kinds.

### Invariants

1. **The denominator is fixed at build time.** `total` comes from the steps, not
   from the current answers. A requeue, reload or undo cannot grow it.
2. **One answer per step.** The engine rejects a second answer for the same
   `stepIndex`; a double tap cannot credit or penalise twice.
3. **Reveal before rate.** A review cannot be rated until it is revealed.
4. **Practice does not schedule.** It records exposure, correctness and
   mistakes, but never calls FSRS and never changes a due date.
5. **Undo is exact.** A review’s `before` memory record is restored and the
   last review event/answer is removed.

### Lesson

- 12 words, one introduction per word followed by one scored recall.
- Introductions have weight **0**; only the 12 recalls count.
- The lesson is recorded as completed on Results, with every answered word in
  `lessons[lessonId].introduced`.
- A word’s first answer sets `introducedAt` and increments that day’s new-word
  count.

### Daily new-word goal (advisory, D-2.4)

The daily new-word goal is a target, not a gate. This is intentional product
behaviour, not an unfinished limit:

- a lesson always runs to its 12 words, whether or not today’s goal is met, and
  an active lesson is never interrupted because the goal is reached;
- reaching the goal does not remove the path forward: Home keeps recommending
  the next lesson, labelled “Keep learning”, and “Done for today” appears only
  when there is no next lesson;
- the display stays truthful past the goal — Home reads “25 new words today ·
goal met”, never “25 of 20”;
- the review limit is the only enforced daily cap (`prefs.dailyReviewLimit`,
  applied in `reviewPlan`), and it moves independently of the new-word goal.

A deliberate change to any of those four statements must start in
`services/engines/goal.test.ts`, which pins all of them.

### Review

- Queue = every introduced word whose `due` is at or before now, oldest due
  first, capped by `prefs.dailyReviewLimit` (default 80).
- Each step is `rate`: show the prompt, reveal, then Again/Hard/Good/Easy.
- The result records `total` rated, `correct` (rating ≥ 3), duration, word
  outcomes and new words.
- Undo is available for the most recent review step.

### Practice

Practice builds from introduced words in the selected scope; when fewer than
four introduced words exist, it falls back to that level’s bundled words.

| Mode | Shape |
| --- | --- |
| Quick Recall | 12 English → Persian choices |
| Reverse Recall | 12 Persian → English choices |
| Spelling | 12 typed English answers |
| Listening | 12 audio → Persian choices |
| Word Matching | 2 rounds × 4 pairs (weight 8) |
| Fill in the Blank | up to 12 real examples |
| Speed Challenge | 6 choices |
| Difficult Words | up to 12 from the weak-word queue (needs 4) |
| Mixed Practice | 12 steps cycling recognition, spelling, production and cloze |

Difficult words are scored by `lapses × 2 + wrong + recorded mistakes × 1.5`,
then capped at 8 for the Practice centre count. Practice answers may set a first
`introducedAt` and increment `newByDay`; they still do not change stability, due
date or state.

## 3. Results

`finishSession()` writes one `SessionResult`:

```ts
{
  kind: 'lesson' | 'review' | 'practice',
  label, total, correct, durationMs, newWords,
  words: [{ wordId, correct }],
  finishedAt
}
```

It also clears `session`, appends the lesson/practice record and adds a study-log
row. `/results` reads this stored result. It does not recompute a denominator or
invent a score.

## 4. Streaks and statistics

`services/engines/stats.ts` derives everything from stored history:

- total reviews, recall accuracy, active days, study time;
- current and longest streak from local date keys;
- level coverage from introduced/mastered counts;
- practice counts and accuracy;
- a seven-day forecast from due dates;
- achievements with an evidence line per achievement.

There is no XP or score that can rise without a stored answer. If a metric has
no source, the UI shows an empty state instead of a placeholder number.

## 5. Persistence boundary

The store calls the engine with the current immutable state, then commits the
new state once. Saves are serialised, so a fast answer sequence cannot land out
of order. `saveLearningState()` never rejects: it returns a detailed result and
the store keeps the in-memory session even if browser storage is full or
unavailable.

Small roots use one atomic temp-key swap. Large roots (over 512,000 bytes, or an
install already chunked) write memory and reviews in 100-record generations,
then swap the root. On a quota failure the save prunes the v3 backup and retries
once; a failed retry shows a quiet notice and leaves the old root untouched. On
reload, the saved `session` is resumed at its stored index; the persisted
`total` is preserved.

A restore never replaces progress without a way back. Before applying a backup,
`services/storage/recovery.ts` stores the current root as one recovery snapshot
and pins its chunk generation with a non-expiring snapshot lease in the save
lease family (`memory:v4:lease:snap:<generation>`). The trim treats that
generation as live and `removeGeneration` refuses to collect it. A newer
snapshot releases the older one’s lease, and a successful recovery consumes the
snapshot because the live root now points at those chunks. If the snapshot
cannot be written and hydrated, the restore is refused. Recovery validates by
hydrating, then replaces the root in a single atomic swap behind the writer
token: a concurrent save wins and reports a conflict, a storage failure leaves
the current root untouched, and a corrupt snapshot is refused with a reason and
left in place.

## 6. Tests

- `services/engines/session.test.ts` — fixed denominators, double-answer
  protection, practice non-scheduling, undo, resume, matching, Results.
- `services/engines/curriculum.test.ts` — 6,080 words / 508 lessons / 130 units,
  unique ids and lesson/unit wiring.
- `services/engines/insights.test.ts` — overview, forecast and derived metrics.
- `services/storage/migrate.test.ts` — FSRS fields, review rows, backup,
  rollback and the 6,080-card storage budget.
- `services/storage/recovery.test.ts` — restore/snapshot roundtrip, pinning
  through a save, a trim and a reload, corrupt and incomplete snapshots,
  snapshot-write and swap quota failures, a recovery racing a foreign save, a
  second restore replacing the snapshot, and no session resurrection.
- `services/engines/goal.test.ts` — the four advisory-goal statements above.
- Playwright (`tests/e2e/`) — review resume, lesson denominator, all nine
  Practice modes, Results, dictionary persistence, statistics and 200% text.

Run all domain tests with `npm test`.
