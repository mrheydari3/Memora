# Learning science and the decisions it produced

This document separates three things: findings that are well established, how the prototype encodes
them, and what the prototype deliberately does **not** claim.

## 1. Findings used

### Retrieval beats re-reading

Recalling an item strengthens later recall more than restudying it (the testing effect). Roediger &
Karpicke (2006) showed a clear advantage for repeated retrieval over repeated study after a delay,
even though restudy felt easier. — *Psychological Science* 17(3), doi:10.1111/j.1467-9280.2006.01693.x

**Encoded as:** every lesson word is introduced once and then *recalled* at least once (12 + 12
steps). A lesson cannot be completed by reading. Merely revealing a meaning writes no memory record.

### Spacing beats massing

Distributed practice produces better long-term retention than the same time in one block; the optimal
gap grows with the retention interval. Cepeda et al. (2006) meta-analysed 254 studies. —
*Psychological Bulletin* 132(3), doi:10.1037/0033-2909.132.3.354

**Encoded as:** all scheduling is done by FSRS-6 (`ts-fsrs@5.4.1`), the same library and preset the
production app already uses. Review steps show the four real intervals before the learner rates.

### Feedback must be corrective and immediate, not punitive

**Encoded as:** a wrong answer shows the correct meaning plus the Persian gloss *before* advancing,
and the session does not advance on its own. There is no timer in lessons, reviews or most practice.

### Difficulty is desirable, but only when success is possible

**Encoded as:** recall prompts are recognition (four options) for new words and production
(spelling, reverse translation) in practice and difficult-word rotation. The prototype never presents
a word the learner has never seen as a production task.

## 2. Scheduler configuration (facts, not opinions)

| Parameter | Value | Why |
| --- | --- | --- |
| Algorithm | FSRS-6 via `ts-fsrs@5.4.1` | Same family as production; real intervals, not mocks |
| Desired retention | 0.90 | Anki's documented default; above ~0.97 the workload rises sharply (Anki manual) |
| Learning steps | 1m, 10m | Short-term steps for a first exposure |
| Relearning steps | 10m | A lapse returns to a short step |
| Maximum interval | 36,500 days | Deferred to the library default ceiling |
| Ratings | Again / Hard / Good / Easy | Four self-reports, each with its interval preview |
| Undo | One step, restores the exact prior record | Rating is irreversible otherwise; undo is the honest fix |

These values are shown in Settings as statements, not as controls. A vocabulary learner has no
reason to tune FSRS, and a tunable retention slider is how people accidentally create a 400-review
day.

## 3. What "mastered" means here

```
state === 'Review'  AND  stability >= 21 days  AND  reps >= 3
```

This is deliberately conservative and deliberately narrow: it measures recall of **one word pair**.
It is not proficiency, not a CEFR level and not a certificate. The UI says so on Profile, Progress
and About, and the words "mastered", "learning" and "new" are used as scheduling states only.

## 4. Lesson design

| Decision | Value | Reason |
| --- | --- | --- |
| Words per lesson | 12 | Fits 4 minutes, keeps one session inside a single sitting |
| Steps per lesson | 24 (12 intro + 12 recall) | Denominator fixed at creation so progress cannot jump |
| Progress credit | On **Continue**, not on submit | The step is complete when it has been read, including its feedback |
| Retry | No immediate re-ask of the same word | Re-asking right after feedback measures short-term memory, not learning |
| Exit | Explicit "Leave this session?" with resume | A silent loss of progress is worse than an extra sheet |
| Resume | Session is persisted; reopening restores the step | Local-first means the tab can close |

## 5. Review design

- The queue is ordered by due time; overdue first.
- The answer stays hidden until the learner reveals it, because rating an unrevealed answer is a
  guess, and FSRS would record it as knowledge.
- A rating applies exactly once; a second tap during the commit is ignored.
- Undo restores the memory record and removes the review log entry, so the history stays truthful.

## 6. Practice design

Practice exists to build fluency and to surface weak words. It **never** writes FSRS state:
the only record it produces is a mistake event and a practice summary. This is the single most
important rule in the engine, because it is what stops "guessing through a quiz" from looking like
retention. The walkthrough check `practice leaves every schedule untouched` compares every memory
record's due date before and after a practice session.

## 7. Deliberate non-claims

- **No efficacy claim.** No study was run. Nothing here demonstrates that Memora improves
  proficiency, exam scores or CEFR level.
- **No four-skills claim.** Memora teaches recognition and production of individual words. Listening
  and speaking are not assessed; pronunciation audio is device speech, not feedback.
- **No placement claim.** Onboarding asks for a starting level and says it is a preference.
- **No Persian-example claim.** The dataset has no Persian example translations, so none are shown.
- **No IPA claim.** The dataset has no transcriptions; the UI labels this instead of inventing them.
- **No SRS-optimality claim.** FSRS-6 is used as published; the preset is a documented default, not a
  tuned result for this population.

## 8. Open questions for Stage Two

1. Whether 12 words per lesson is right for A1 versus C1 (the prototype uses one size).
2. Whether production should expose a retention choice between 0.85 and 0.95 for power users.
3. Whether a short placement check can be built from the existing 6,080 words without new content.
4. Whether Persian example translations can be licensed, which would improve the recall prompts.
