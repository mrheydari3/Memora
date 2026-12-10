# Curriculum

Memora ships one course: **English → Persian**. The source is the bundled
b-amooz CEFR word pack in `data/englishVocab/`. The curriculum engine reads that
data directly; there is no second copy that can drift.

## Totals

| Measure | Value |
| --- | ---: |
| Cards | **5,746** |
| CEFR levels | **5** |
| Units | **122** |
| Lessons | **481** |
| Cards per lesson | 12 (final lesson may be shorter) |
| Lessons per unit | 4 (final unit may be shorter) |

These numbers are asserted in `data/englishVocab/freeze.test.ts` (the frozen
counts, 481 lessons and 122 units) and in
`services/engines/curriculum.test.ts` against the data, not maintained as
independent constants in the UI.

## Structure

```text
Level → Unit → Lesson → Word
```

Lessons are sequential because the bundled pack has no verified topic metadata.
The app does not invent a theme name or reorder words by a guessed topic. A
level’s final lesson and final unit may hold fewer than the standard 12 words or
four lessons.

| Level | Name | Cards | Lessons | Units | Word ids |
| --- | --- | ---: | ---: | ---: | --- |
| A1 | Beginner | 929 | 78 | 20 | `en-a1-0001` … `en-a1-0929` |
| A2 | Elementary | 884 | 74 | 19 | `en-a2-0001` … `en-a2-0884` |
| B1 | Intermediate | 856 | 72 | 18 | `en-b1-0001` … `en-b1-0856` |
| B2 | Upper Intermediate | 1,536 | 128 | 32 | `en-b2-0001` … `en-b2-1536` |
| C1 | Advanced | 1,541 | 129 | 33 | `en-c1-0001` … `en-c1-1541` |
| **Total** |  | **5,746** | **481** | **122** |  |

## Id scheme

Ids are stable, level-scoped and derived from the source row, not from display
labels:

| Entity | Pattern | Example |
| --- | --- | --- |
| Word | `en-{level}-{4-digit row}` | `en-a1-0001` |
| Lesson | `l-{level}-{2-digit lesson}` | `l-a1-01` |
| Unit | `u-{level}-{unit}` | `u-a1-1` |

Lesson and unit ids are used by the router (`/lesson/l-a1-01`,
`/unit/u-a1-1`) and by stored progress. Renaming a display label is safe;
changing an id invalidates bookmarks, memory and review history that reference
it. New rows must be appended with a new id, never renumbered in place.

### The word id is a frozen label

A word id stays with its word for ever: never renumbered, never reused, never
moved. The level inside the id records the level the card was **minted** at, not
the level it has today. When a card's level is corrected, the id does not change:
the entry's `level` field does, and `services/content/vocabulary.ts` files the
card by that field. This is what keeps a saved card, its FSRS state, its review
log and a bookmark pointing at the same word.

- New words continue the highest number of their level's range. Nothing is
  inserted between two existing ids.
- A retired number is never given to another card. A gap is allowed; a collision
  is not.
- `data/englishVocab/grammar.test.ts` asserts both: the ids are unique, and for
  each label the digits run exactly `1..N`.

The full contract and its reasoning are in `docs/vocab/02-reference-table.md`.

## Word shape

```ts
type VocabWord = {
  id: string;      // en-a1-0001
  level: 'A1' | 'A2' | 'B1' | 'B2' | 'C1';
  en: string;      // English headword
  fa: string;      // Persian meaning
  example?: string; // only when the source has a verified example
};
```

Examples are not generated. If the source row has no example, the word has no
`example` field and the UI does not show a fabricated sentence.

## Search

`services/engines/persian.ts` normalises Persian before matching:

- folds Arabic/Persian yeh and kaf variants;
- removes zero-width non-joiner and harakat for matching;
- matches English exact, prefix and contains;
- returns the display text untouched.

Dictionary search runs over all 5,746 cards locally. It never calls a service.

## Level progression

Each level is open. The current level is a preference, not a lock: changing it
changes Home’s recommendation and Practice’s default scope without moving
progress. `pickNextLesson()` chooses the first uncompleted lesson in the level;
a completed level offers a revisit.

## Validation

`services/engines/curriculum.test.ts` verifies:

- five levels and 5,746 unique cards;
- 481 lessons and 122 units;
- no duplicate ids;
- every lesson references existing words and a valid unit;
- every level’s totals equal the sum of its lessons;
- the level word ranges match the declared counts.

Run it with:

```bash
node --import ./scripts/ts-resolve.mjs --test services/engines/curriculum.test.ts
```

## Source and content status

The data is generated from the b-amooz pack by
`scripts/enrich-vocab.mjs` and committed under `data/englishVocab/`.
Those current Persian glosses and examples are provisional: the curriculum
content will be rewritten and edited. This is a provenance note about the
present data, not a release condition.
