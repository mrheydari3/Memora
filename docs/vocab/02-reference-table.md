# The reference table, and the id contract

Phase B, step R1. Companion to `00-research.md` and `01-plan.md`.

This document names two things the later steps depend on: the table that records
what each card is and what a source says about it, and the contract that keeps a
saved word pointing at the same card for ever.

---

## 1. The id contract

**An id is `en-<level label>-<4 digits>, and it stays with its word for ever.**

1. **Never renumbered.** A card that moves to another level keeps its id. The
   label records the level the card was minted at, not the level it has today.
2. **Never reused.** A number retired with a deleted card is not given to another
   card. A gap is allowed; a collision is not.
3. **Never moved.** "Moving a card" means changing its `level` field. The id does
   not change, so a saved card, its FSRS state, its review log and a bookmark all
   keep resolving to the same word.
4. **The `level` field is the truth.** The course is built from `entry.level`
   (`services/content/vocabulary.ts`), never from the id's prefix.
5. **New words are appended.** A new card continues the highest number of the
   level it is filed under. It is never inserted between two existing cards.

What enforces it, in `data/englishVocab/grammar.test.ts`:

- `the pack is still 6,080 cards under stable ids` — every id is unique, matches
  the pattern, and carries a valid `level`;
- `the frozen id space has no gaps and no duplicates` — for each label the digits
  run exactly `1..N`, with no repeat, no gap and the frozen per-label totals
  (586 / 884 / 1,452 / 1,903 / 1,255).

The same contract is restated in `docs/curriculum.md` under "Id scheme", because
that is the file a curriculum change reads first.

Why it matters: `services/storage/schema.ts` validates an id's *shape, never its
presence*, and `services/content/vocabulary.ts` returns `null` for content that is
absent instead of dropping the record. That is what makes an append safe and a
renumber fatal. A renumber does not corrupt one card; it silently re-points every
record that held that id at a different word.

---

## 2. Where the table lives, and why

`docs/vocab/reference/` — not a data layer under `data/`.

- **It is evidence, not content.** No screen, card, resource or store reads it.
  Nothing in `services/` imports it. Keeping it under `docs/` makes that
  impossible by construction, so it can never be bundled into the app or drift
  into the runtime.
- **The app's content stays in one place.** `data/englishVocab/` still holds the
  pack and nothing else.

| File | What it holds |
| --- | --- |
| `reference/vocabulary-reference.csv` | One row per card: 6,080 rows + header |
| `reference/vocabulary-reference.json` | The same rows, for a script that prefers JSON |
| `reference/sources.json` | One record per source: title, publisher, URL, level range, SHA-256 of the PDF that was read, and what it was used for |

### Columns

| Column | Meaning |
| --- | --- |
| `id` | The frozen card id |
| `level_today` | The level the app gives the card today (its `level` field, which is also the deck it sits in) |
| `label` | The level inside the id. Equal to `level_today` for every card in R1; they may differ after step 2 |
| `headword` | The front the card shows **now**, i.e. after the spelling pass (`colour`, not `color`) |
| `source_status` | `documented`, `documented-at-another-level`, or `unsupported` |
| `oxford_level` | The Oxford 3000/5000 level for that headword, or empty when the list does not have it |
| `phrase_gap` | `yes` for a multi-word card that has no Oxford level — the EVP gap, marked rather than guessed |
| `variants` | The American form the card used, `|`-separated when there is more than one |

### The three statuses

- **documented** — the headword is on the Oxford 3000/5000 list **at the same
  level** the app uses.
- **documented-at-another-level** — the headword is on the list at a different
  level. This is the set step 2 of the plan will move.
- **unsupported** — the headword is on neither Oxford list. It is not proof that
  no source supports it: the EVP covers many of these, especially phrases. It is
  proof that **the documented core list does not**, which is the honest claim.

---

## 3. What the table says today

Generated from the pack at `d66826c` plus R1, and the Oxford PDFs of 9 September
2026.

| Level | Cards | documented | documented at another level | unsupported | of which phrase gap |
| --- | ---: | ---: | ---: | ---: | ---: |
| A1 | 586 | 473 | 29 | 84 | 37 |
| A2 | 884 | 281 | 372 | 231 | 64 |
| B1 | 1,452 | 338 | 668 | 446 | 143 |
| B2 | 1,903 | 610 | 550 | 743 | 224 |
| C1 | 1,255 | 291 | 226 | 738 | 255 |
| **Total** | **6,080** | **1,993** | **1,845** | **2,242** | **723** |

Read the A1 row and the C1 row together: A1 is 81% on the list, C1 is 41%. The
course is strongest where a beginner needs it and weakest where an advanced
learner does.

The spelling pass moved **15 cards** into `documented`: a British headword is the
one the British Oxford list carries, so *colour*, *recognise*, *behaviour* and
twelve others now match where the American form did not. The research document
recorded 3,823 matches before the pass; the table records **3,838** after it. The
difference is the fix, not a change of method.

---

## 4. How to regenerate it

```bash
# The two PDFs are not in the repository (they are © Oxford University Press).
curl -O https://www.oxfordlearnersdictionaries.com/external/pdf/wordlists/oxford-3000-5000/The_Oxford_3000_by_CEFR_level.pdf
curl -O https://www.oxfordlearnersdictionaries.com/external/pdf/wordlists/oxford-3000-5000/The_Oxford_5000_by_CEFR_level.pdf

node --import ./scripts/ts-resolve.mjs scripts/vocab-reference.mjs \
  --oxford-3000=./The_Oxford_3000_by_CEFR_level.pdf \
  --oxford-5000=./The_Oxford_5000_by_CEFR_level.pdf
```

- The script reads the pack through `data/englishVocab/index.ts`, so it sees the
  same text a learner sees, including the spelling layer.
- It parses the PDFs itself (no dependency) and writes the CSV, the JSON and
  `sources.json`, then prints the per-level counts above.
- `sources.json` records the SHA-256 of each PDF, so a later run on a new edition
  shows up as a different input, not a silent change of answer.
- The PDFs stay out of git: what is committed is the level **of our own words**,
  with the source named — not a copy of OUP's list.

---

## 5. What the table does not say

- **No EVP level.** The English Vocabulary Profile is the source of record for
  phrases, but it has no export. `phrase_gap=yes` marks every phrase whose level
  is therefore unknown, rather than filling the column from Oxford's silence.
- **No frequency.** No BNC licence, and the SUBTLEX-UK download failed again on
  9 Dec 2026. `sources.json` records that, so no later step can mistake the
  Oxford level for a frequency measure.
- **One level per headword.** Oxford levels a word, not a sense. A card that
  teaches the wrong sense of a correctly levelled word looks `documented` here;
  the sense question is the Persian step's problem, not this one.
