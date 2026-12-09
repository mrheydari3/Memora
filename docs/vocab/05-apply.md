# 05 — The applied vocabulary

This is the final state of the vocabulary after R5. The id scheme, the freeze
and the evidence are in `07-final-record.md`; the R4 rewrite is in
`06-r4-glosses.md`.

## Final counts

| Level | Cards | Last id |
| --- | ---: | --- |
| A1 | 929 | `en-a1-0929` |
| A2 | 884 | `en-a2-0884` |
| B1 | 856 | `en-b1-0856` |
| B2 | 1,536 | `en-b2-1536` |
| C1 | 1,541 | `en-c1-1541` |
| **Total** | **5,746** | |

The course has 481 lessons and 122 units.

## Sources

- Oxford 3000: 2,966 rows.
- Oxford 5000: 1,993 rows, 4,937 unique with Oxford 3000.
- Theme checklist: 99 rows (`docs/vocab/target/checklist.json`), including the
  food and drink theme added in R3.
- Phrases: 722.
- The one-time R3 rebuild used `docs/vocab/target/target-list.csv` and
  `r3-new-content.json`; the resulting base is committed as
  `data/englishVocab/a1.ts` … `c1.ts`.

Every card has a front, a level, an id, a Persian gloss and two English
examples. British spelling is the front; an American form is a recorded
variant, never a second entry.

## Layers

The shipped card is composed at import by `data/englishVocab/examples/index.ts`:

```
generated base (a1.ts … c1.ts)
  → examples layer   examples/*.ts, keyed by id
  → spelling layer   spelling/patch.ts, keyed by id
  → gloss layer R4   glosses/*.ts, keyed by id
```

Each layer is keyed by the frozen id, is merged over the base, and is never a
second copy of the generated files. No hand edit lives in a generated file.
The composition reproduces the shipped pack hash, so no regeneration step is
needed.

## Pack

- Namespace `/content/v2`, schema 2, `ENGLISH_PACK_ID = english-cefr-v2`,
  `STARTER_PACK_VERSION = 2`.
- Pack hash:
  `c46a69e23924663df09edaa70b8ad9873d190b271c77996980003e3d97fa7203`.
- 247 content files, 3,073,905 B; service worker
  `memora-v4-shell-5674df366c3b`, 18 precached paths.
- A changed pack drops stale local data and starts fresh. There is no migration
  code for old local data, and none is needed.

## Id rule

An id is `en-<level>-<nnnn>`, dense per level from 1, never reused, never
renumbered, never moved to another level. `data/englishVocab/freeze.test.ts`
pins the id digest `7b64c35e…`, the counts, the first and last id, and every
card's level. After R5, ids never change again. Content corrections go into the
id-keyed layers only.

## Still open

Nothing in the vocabulary.

## Gates

| Gate | Result |
| --- | --- |
| `npx tsc --noEmit` | clean |
| `npm test` | 818 / 818 |
| service-worker tests | 5 / 5 |
| `npm run test:engine` | 169 / 169 |
| `npm run check:design` | clean (79 files) |
| `npm run test:surfaces` | 11 / 11 |
| `npm run test:fixtures` | 13 / 13 |
| production build | 247 content files, 3,073,905 B; pack unchanged |
| boot / offline (export) | 37 / 37 |
| export e2e (Chromium) | 256 passed, 10 skipped, 0 failed |
| dev-server e2e (CI) | green |
| cross-browser (Chromium + WebKit) | 48 routes per engine, 0 failures |
| CI on the branch head | run 48428498237, every job green |

The numbers are filled in before the R5 merge.
