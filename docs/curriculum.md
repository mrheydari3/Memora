# Curriculum

Memora ships one course: **English → Persian**. The source is the bundled
b-amooz CEFR word pack in `data/englishVocab/`. The curriculum engine reads that
data directly; there is no second copy that can drift.

## Totals

| Measure | Value |
| --- | ---: |
| Words | **6,080** |
| CEFR levels | **5** |
| Units | **130** |
| Lessons | **508** |
| Words per lesson | 12 (final lesson may be shorter) |
| Lessons per unit | 4 (final unit may be shorter) |

These numbers are asserted in `services/engines/curriculum.test.ts` against the
data, not maintained as independent constants in the UI.

## Structure

```text
Level → Unit → Lesson → Word
```

Lessons are sequential because the bundled pack has no verified topic metadata.
The app does not invent a theme name or reorder words by a guessed topic. A
level’s final lesson and final unit may hold fewer than the standard 12 words or
four lessons.

| Level | Name | Words | Lessons | Units | Word ids |
| --- | --- | ---: | ---: | ---: | --- |
| A1 | Beginner | 586 | 49 | 13 | `en-a1-0001` … `en-a1-0586` |
| A2 | Elementary | 884 | 74 | 19 | `en-a2-0001` … `en-a2-0884` |
| B1 | Intermediate | 1,452 | 121 | 31 | `en-b1-0001` … `en-b1-1452` |
| B2 | Upper Intermediate | 1,903 | 159 | 40 | `en-b2-0001` … `en-b2-1903` |
| C1 | Advanced | 1,255 | 105 | 27 | `en-c1-0001` … `en-c1-1255` |
| **Total** |  | **6,080** | **508** | **130** |  |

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

Dictionary search runs over all 6,080 words locally. It never calls a service.

## Level progression

Each level is open. The current level is a preference, not a lock: changing it
changes Home’s recommendation and Practice’s default scope without moving
progress. `pickNextLesson()` chooses the first uncompleted lesson in the level;
a completed level offers a revisit.

## Validation

`services/engines/curriculum.test.ts` verifies:

- five levels and 6,080 unique words;
- 508 lessons and 130 units;
- no duplicate ids;
- every lesson references existing words and a valid unit;
- every level’s totals equal the sum of its lessons;
- the level word ranges match the declared counts.

Run it with:

```bash
node --import ./scripts/ts-resolve.mjs --test services/engines/curriculum.test.ts
```

## Source and licensing

The data is generated from the b-amooz pack by
`scripts/fetch-b-amooz-vocab.mjs` and committed under `data/englishVocab/`.
Redistribution permission for the Persian glosses and examples is **not
verified**. That is a public-release blocker, documented in
[release-gate.md](release-gate.md) and [final-report.md](final-report.md); it
does not block local development or the bundled build.
