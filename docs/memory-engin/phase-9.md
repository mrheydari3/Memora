# Phase 9 — One definition of "mastered", read from evidence

Status: implemented and measured on `feat/memory-engin-7`. No storage change, no
migration, no new dependency, no network. Nothing merged or deployed.

Note on numbering: this plan's §9 is the **mastery model**. The **optional local
optimizer** is §15; its answer is [decision-local-optimizer.md](decision-local-optimizer.md)
(not built, with reasons). Phase 9 here is the mastery work the plan actually
specifies.

## What the plan asked for

From `plan-phases-1-16.md` §9:

> Replace "Review state + 21 days stability + 3 reps" (`services/engines/memory.ts`)
> with an evidence-based definition: recalled at expanding intervals, with a stated
> uncertainty rule, derived from the ledger. `isMastered` keeps its name for
> call-site stability, but its meaning is defined in one place and every reader is
> listed in the phase report.
>
> **Exit criteria:** the four current readers resolve to the new definition; the
> fixture counts change only where the report says they should; no surface invents
> a percentage.

## The definition

> A word is mastered when its answers show it was recalled **at least three times**,
> the **most recent recall came after at least three weeks**, and there has been
> **no failure since**.

That is one sentence a learner could repeat, and it is checked against the ledger —
the canonical record of what was actually answered — not against the scheduler's
own numbers. Expanding intervals are implied rather than tested separately: a
21-day gap between the last two recalls is what expansion looks like when it is
observed.

**The uncertainty rule:** evidence decides when there is evidence. A word with **no
ledger rows at all** (a store from before the ledger, or one the backfill has not
reached) falls back to the old record rule and says so (`source: 'record'`). Thin
evidence is different from absent evidence: fewer than three successes, a short last
interval, or a lapse after the qualifying recall are each a reason **not** to claim
mastery, not a reason to fall back.

Undo rows void their target before any of this is counted, so an undone recall
cannot keep a word mastered.

## Where it lives, and who reads it

`services/memory-engin/projections.ts` (Phase 8's derivation layer):

- `masterySignals(state)` — one pass over the ledger for every word, cached per
  state. Building it per word would be O(words × rows) — 6,080 × 18,250 at the
  worst case — so the dictionary's filter over the whole curriculum costs the same
  one pass the level tallies already do.
- `masteryOf(state, wordId)` — the verdict, with `source` (`ledger` / `record` /
  `none`), a `reason`, and the signals it came from.
- `clearProjections()` clears the mastery index with the rest.

Readers, all resolved to this one definition:

| reader | what it shows |
| --- | --- |
| `services/engines/stats.ts` `levelTallies` | the per-level mastered counts and coverage |
| `services/engines/stats.ts` `levelProgress` → `overview.mastered` | the figures on Home, Review, Profile, Statistics, Achievements |
| `app/dictionary.tsx` | the **Mastered** and **Learning** filters |
| `app/word/[id].tsx` | the word's status label |
| `components/v4` `WordRow` | the row label, on Home, Review, Saved, Difficult and Dictionary |

`WordRow` takes the verdict as a prop instead of recomputing it, so a row cannot
disagree with the filter that produced it; when a caller has no state to consult,
the row falls back to the stored record rather than guessing. `isMastered(memory)`
keeps its name and meaning as that fallback, so every existing import still works.

No surface computes a percentage of its own: the coverage and level figures still
come from `stats.ts`, which now asks this layer.

## Fixture counts, and why they moved

| store | record rule | evidence rule | why |
| --- | --- | --- | --- |
| F4, **no ledger** (his phone's shape) | 909 | **909**, all `source: 'record'` | nothing to read, so nothing changes |
| F4, ledger backfilled (3 recalls per word, gaps ~608 days) | 909 | **6,080** | every word really was recalled three times over years; the stored records under-claimed |
| F3, ledger backfilled (**one** recall per word) | 909 | **0** | one answer cannot show durable recall; the 909 were seeded record numbers |

Those are the only count changes, and they are the point of the phase: the label
now means "the answers show it", in both directions. A learner whose library is
backfilled and who has genuinely reviewed words at expanding intervals will see
some words gain the label and words answered once lose it until they earn it.

## Cost

- **Entry size:** +2,230 B (3,000,985 → 3,003,215), measured by exporting `5da1d90`
  and the working tree separately. 0.074% of the entry, and no new dependency.
- **Runtime:** one extra pass over the ledger per state, shared by every screen
  that asks; the dictionary filter no longer reads `memory` per row but asks the
  cached index.
- **Storage:** unchanged — nothing is persisted, so Phase 7's 15 KB root is
  untouched.
- **Surfaces:** labels and filters only. No new screen, route or control.

## The optimizer (plan §15)

Not built. [decision-local-optimizer.md](decision-local-optimizer.md) records why:
the only credible implementation is the reference Rust/WASM optimizer, which must
ship in an offline bundle and therefore adds material bytes for every learner,
while "no network" forbids fetching it on demand. The page keeps the eligibility
and evidence rules (1,000 graded rows, 200 words, 90 days, one row per word per day)
and the conditions that would change the answer. Entry delta from the optimizer:
**0 B**, because there is nothing to add.

## Gates

`tsc` clean; unit 476 + 3; `test:engine` 158 (8 new in `mastery.test.ts`);
surfaces 11; fixtures 13; design clean (62 files); export + boot 26/26 against a
freshly built `dist`; e2e as recorded in the phase report.

One gate note worth keeping: `npm run test:boot` does **not** rebuild `dist` — it
serves whatever is there. A stale `dist` silently passes. The boot run here was
redone after an explicit `expo export`, which is what made the entry-size delta
measurable at all.
