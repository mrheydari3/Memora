# Learning engines (Stage Two, Phase 1)

These modules are the approved prototype's engines ported into production, not a rewrite. They are
pure TypeScript with no React, no storage and no network, so the app and the tests exercise exactly
the same logic.

| File | Responsibility |
| --- | --- |
| `curriculum.ts` | Production adapter over the bundled b-amooz pack: Level → Unit → Lesson → Word. |
| `memory.ts` | FSRS-6 scheduling, mastery, due/overdue and retrieval estimates. |
| `session.ts` | One state machine for lessons, reviews and practice, plus undo and resume. |
| `ledger.ts` | The learning event ledger: one row per graded answer, idempotent by key, undo recorded, audited against the review rows (ADR 0005). |
| `exercises.ts` | Choice, reverse choice, spelling, cloze, matching and ordering steps. |
| `stats.ts` | Overview, streaks, forecast, activity, level coverage and weakness. |
| `recommendation.ts` | The Home recommendation and its stated reason. |
| `persian.ts` | Persian normalisation and English answer matching. |
| `format.ts` | Local dates and stable event ids. |
| `types.ts` | The shared state, memory and step types. |

Source of truth for behaviour: this directory. `prototype/memora-v4/` is a frozen Stage One
reference, excluded from the root TypeScript, test and build graph; changes are not mirrored back
into it. See `prototype/README.md`.

## Invariants the tests pin

- A lesson is 24 steps but a denominator of **12 scored answers**; introductions never move it.
- A step can be answered once; continued without an answer it stays put.
- A review must be revealed before it is rated, and undo restores the exact prior memory.
- Practice never writes an FSRS schedule, a review event or a lesson completion; it does write one ledger row per answer, because that is evidence even when nothing is rescheduled.
- A session survives serialisation at the same step.
- Diacritics, Arabic/Persian letter variants and ZWNJ do not change answer matching.

## Run

```bash
npm test          # includes services/**/*.test.ts
```

The 6,080-word pack is read directly from `data/englishVocab/a1.ts` … `c1.ts`; nothing is copied into
`services/`.
