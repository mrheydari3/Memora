# 05 — Applying the R3 target list

The R3 target list (`docs/vocab/target/target-list.csv`, 5,746 rows) is now the
only list the app carries. There is one renumber, dense ids per level from 1,
the level comes from the source, and the content namespace moves to v2 so no
browser keeps the old pack.

## What changed

| Level | R2 | R3 | Change |
| --- | ---: | ---: | ---: |
| A1 | 929 | 929 | 0 |
| A2 | 858 | 884 | +26 |
| B1 | 850 | 856 | +6 |
| B2 | 1,536 | 1,536 | 0 |
| C1 | 1,542 | 1,541 | −1 |
| **Total** | **5,715** | **5,746** | **+31** |

Lessons: 481. Units: 122. Content resources: 247 files under `/content/v2`
(3,115,461 B). Pack hash:
`c3f70df869aa425aeab2186d439e6091f611826b9f79b160174f8ac355154217`.

The list is built from Oxford 3000 (2,966), Oxford 5000 (1,993, 4,937 unique),
the theme checklist (99 rows) and 722 phrases. Every row records its source and
level. British spelling is the front; the American form is a recorded variant
only (`spelling/rules.ts`, keyed by card id), never a second entry.

## Food and drink theme

`docs/vocab/target/checklist.json` now has a `food` theme in the same shape as
`administration`: 38 items (A2 27, B1 8, B2 3). Every item carries the same
documented theme record as a source line — EVP Food and Drink for the topic,
the CEFR Companion Volume for the level, IATE foodstuff for the institutional
check — and a `why` line. No item claims an EVP sense: the per-word EVP entries
could not be verified.

The theme adds 33 rows the R2 list did not carry (A2 27, B1 6); four more are
new headwords (`takeaway`, `starter`, `expiry date`, `packaging`), 14 words were
re-levelled into the theme's level (for example `pork`, `lamb`, `cherry` to A2,
`mustard` from C1 to B1), and 19 stayed where they were. This is where the A2
+26 and B1 +6 come from.

## Card completeness and provenance

Every card has a front, level, id, Persian gloss and two examples. No example
sentence contains Persian.

| Group | Cards | Gloss + examples |
| --- | ---: | --- |
| Carried unchanged | 4,627 | kept exactly |
| Carried, replaced | 1 (`wear`, `en-a1-0849`) | new gloss and examples |
| Added, hand-written pair | 774 | written in this step |
| Added, b-amooz pair | 344 | two source examples |
| **Total** | **5,746** | **complete** |

Provisional content is 1,119 cards: the 1,118 added cards plus `wear`. The
English examples for 775 of them (774 added + `wear`) were hand-written in
`docs/vocab/target/r3-manual/*.json`; the other 344 added cards use the two
b-amooz source examples. The examples slices say so in their header comment, and
the exact id/headword list is `docs/vocab/target/r3-provisional.csv`
(A1 37, A2 60, B1 60, B2 226, C1 735 added, plus `wear`). R4 rewrites the
Persian layer for these cards.

## Content version

- `CONTENT_SCHEMA = 2`, namespace `/content/v2`, `ENGLISH_PACK_ID =
  english-cefr-v2`, `STARTER_PACK_VERSION = 2`.
- A stored root from the v1 namespace is not migrated: the app discards stale
  local data and starts fresh on the new pack.
- Offline-first is unchanged: the same 18-path shell precache, the same
  chunked resources and the same runtime limits. Service worker:
  `memora-v4-shell-a6504060118f` at the final build.
- Memory Engine 7 state and Nocturne Focus tokens are untouched.

## Gates

| Gate | Result |
| --- | --- |
| `npx tsc --noEmit` | clean |
| `npm test` | 811 / 811 |
| service-worker tests | 5 / 5 |
| `npm run test:engine` | 169 / 169 |
| `npm run check:design` | clean (79 files) |
| `npm run test:surfaces` | 11 / 11 |
| `npm run test:fixtures` | 13 / 13 |
| `npm run build:web` | 247 content files, 3,115,461 B |
| export e2e (Chromium) | 241 passed, 10 skipped (iOS-only), 0 failed |
| boot e2e | 37 / 37 |
| cross-browser (Chromium + WebKit) | 0 failures, 48 route checks per engine |

## R4 — gloss layer applied

R4 rewrites the Persian gloss of the 1,119 provisional cards. The patch is in
`data/englishVocab/glosses/`, one id-keyed map per level slice, composed by
`glosses/index.ts` and applied by `applyGloss` after the example and spelling
layers. The generated files are not copied and their ids do not change. The
contract is in `data/englishVocab/glosses.test.ts`; the rewrite report is
`docs/vocab/06-r4-glosses.md`.

| Level | Rewritten |
| --- | --- |
| A1 | 38 |
| A2 | 60 |
| B1 | 60 |
| B2 | 226 |
| C1 | 735 |
| **Total** | **1,119** |

Within the rewritten set, 49 cards share 24 glosses (true synonyms or one
Persian word for two English words); the full list and the reasons are in
`06-r4-glosses.md`. The other 4,627 cards were not touched, and the test checks
their glosses against the generated back. No migration code was added; a pack
format change still drops stale local data and starts fresh.

### R4 gates

| Gate | Result |
| --- | --- |
| `npx tsc --noEmit` | clean |
| `npm test` | 816 / 816 |
| service-worker tests | 5 / 5 |
| `npm run test:engine` | 169 / 169 |
| `npm run check:design` | clean (79 files) |
| `npm run test:surfaces` | 11 / 11 |
| `npm run test:fixtures` | 13 / 13 |
| production build | 247 content files, 3,073,905 B |
| boot / offline (export) | 37 / 37 |
| export e2e (Chromium) | 256 passed, 10 skipped, 0 failed |
| dev-server e2e (CI) | green |
| cross-browser (Chromium + WebKit) | 48 routes per engine, 0 failures |

Pack `c46a69e23924663df09edaa70b8ad9873d190b271c77996980003e3d97fa7203`,
service worker `memora-v4-shell-5674df366c3b`, 18 precached paths. The CI run on
the merged head is recorded in the PR.
