# Phase 10b — the trim, step by step

**Status:** in progress. Steps (c) and (b) are done and measured. The hard gate
is **not met yet** and will not be until (a) lands: the entry chunk still
carries all 5,746 cards, and a warm start is still about 1.1 s.

The gate, unchanged: **0 cards in the JS bundle, warm start under 1 s, learning
state byte-identical, 0 lost learning records, every spec green, `tsc` clean,
design check clean.** The entry chunk must end in the **540–570 KB gzip** band.

The order is (c) → (b) → (a) → (d), for the reasons in `10-perf.md` §3: (c) is
the smallest change, it needs no boot change, and it proves the encode/decode
round trip while the span check still guards it.

---

## Step (c) — the spans are packed

**What changed.**

- `data/englishVocab/grammar.ts` used to store one object literal per card:
  `{ pos, start, end, spans: [{ pos, start, end }, …] }`. It now stores one
  string per CEFR level, cards in curriculum order: `en-a1-0001` … `en-a1-0929`
  are the `|`-separated cards of the A1 string, and each card is
  `<role letter><start>,<end>` once per example (`n46,49 v0,3`).
- `data/englishVocab/grammarPack.ts` (new, hand-written) owns the format: the
  role-letter table, `decodeGrammar`, `encodeGrammar`, `encodeLevel`. It is the
  only place that knows the letters, and it throws on a letter or a range it does
  not accept instead of defaulting a colour.
- `data/englishVocab/grammar.ts` still exports `ENGLISH_GRAMMAR` and the
  `StoredGrammar`/`StoredSpan` types, so **no consumer changed**: `grammarFor`,
  `cardFor`, `deliveredCard`, the badge and the renderer read the same object.
  The ids are rebuilt from the level label and the card's position, which is
  exactly what the freeze test pins.
- `scripts/enrich-vocab.mjs` (the generator) now writes the packed form. It
  refuses to write when a card's id is not `en-<level>-<position>`, because the
  packed level is read back by position.
- `data/englishVocab/grammarPack.test.ts` (new) guards the codec: every role the
  grammar engine can return has exactly one letter, a packed string unpacks to
  the spans it names, a corrupt token throws, and **all 5,746 shipped entries**
  survive pack → unpack → pack again.
- `data/englishVocab/grammar.test.ts` is untouched. It still re-derives every
  span from its own sentence with `analyzeExample` and fails on drift, so the
  round trip is checked against the content, not only against itself.
- The build-time span check still runs: `grammar.test.ts` (in `npm test`) and the
  generator's own audit, which reports 0 rows needing attention.

**What did not change.** Every card, id, level, gloss and example is the same
byte: the resource build still writes pack
`c46a69e23924663df09edaa70b8ad9873d190b271c77996980003e3d97fa7203`, which is the
hash `freeze.test.ts` pins. The freeze test passed without a change. The learning
state after the seed is **1,785,113 B**, exactly the Phase 10a figure, so it is
byte-identical.

**The measurement** (same tool, same protocol, `465c8c3` content, 5,746 cards):

| Metric | Phase 10a (`fa53ab9`) | After (c) | Delta |
|---|---:|---:|---:|
| Entry chunk, gzip | 940,190 B | **916,890 B** | −23,300 B |
| All JS, gzip | 985,100 B | **961,805 B** | −23,295 B |
| Entry chunk, raw | 3,892,062 B | 3,412,619 B | −479,443 B |
| Cards in the JS bundle | 5,746 | **5,746** | 0 |
| Id literals in the JS bundle | 17,363 | 12,736 | −4,627 |
| Cold requests, local | 20 / 19 | 20 / 19 | 0 |
| Cold bytes, local | 5,629,136 / 5,628,267 B | 5,149,510 / 5,148,641 B | −0.48 MB |
| Warm requests (network) | 13 / 12 (0) | 13 / 12 (**0**) | 0 |
| Warm app ready | 1,080 / 1,115 ms | **1,092 / 1,102 ms** | ±0 |
| `localStorage` after the seed | 1,785,113 B | **1,785,113 B** | 0 |
| Shell cache | 20 / 5,514,645 B | 20 / 5,035,202 B | −0.48 MB |
| Runtime cache | 2 / 86,630 B | 2 / 86,630 B | 0 |
| Content cache | 2 / 226,198 B | 2 / 225,043 B | −1,155 B |
| IndexedDB card store | 100 / 253,952 B | 100 cards | 0 |

The source file itself went from 783,189 B to 77,269 B raw and from **65,846 B
to 26,239 B gzip** (−39,607 B). The bundle keeps about 23 KB of that: the
minifier already shortened the object syntax, so the packed strings gain less
than the source does. That is the honest number, not the source one.

**Why the id count fell.** The grammar table used to repeat all 5,746 ids as
object keys; the packed table carries no ids at all. The vocabulary ids in the
card data are still all there, which is why the card count is unchanged.

**Gates run for this step.**

| Gate | Result |
|---|---|
| `npm test` | **811 + 5 pass, 0 fail** |
| `tsc --noEmit` | clean |
| `check:design` | clean (79 files) |
| `test:boot` (export) | **37 pass** |
| export suite, 266 tests, one Chromium run on a fresh `dist` | **256 pass / 0 fail / 10 skipped** |
| `practice.spec.ts:446` alone, 5 runs on the R5 content | **5 pass / 0 fail** |
| resource build | pack hash **c46a69e2…**, identical to the freeze |
| generator audit | 0 rows need attention |

**A trap worth recording.** The first run of the export suite failed
`offline-cards.spec.ts:126` and `practice.spec.ts:446`, and the cause was not the
code: port **3107** was already held by an old server from an earlier session,
so my server never bound and every request went to a **stale `dist`** (content
pack `c3f70df8…`, the long R3 glosses). Both failures reproduce on that stale
build and vanish on the real one. Always check the pack hash the server answers
with before reading a red run as a defect.

---

## Step (b) — the mirror is gone

**What changed.** A stored row no longer carries `pos`/`start`/`end`. It is
`{ spans }` and nothing else: the badge reads `spans[0]` (`vocabCard.ts`), and
`grammarPack.ts` decodes only the list. The old mirror was a second copy of
`spans[0]` that a reader could disagree with; there is no second copy now.
`grammar.test.ts` keeps every span check it had and adds one that a row is only
its spans, so a field cannot come back unnoticed.

**The bytes.** This step is worth **23 B** of entry gzip: 916,890 → 916,867 B.
The ~20 KB the plan expected was already banked by (c), because the packed form
never repeated the mirror — it was rebuilt at decode time instead. Step (b) is a
correctness and memory change, not a size change, and this record says so rather
than claiming the old estimate.

| Metric | After (c) | After (b) |
|---|---:|---:|
| Entry chunk, gzip | 916,890 B | **916,867 B** |
| All JS, gzip | 961,805 B | **961,782 B** |
| Cards in the bundle | 5,746 | **5,746** |
| Warm app ready | 1,092 / 1,102 ms | **1,097 / 1,089 ms** |
| Warm requests (network) | 13 / 12 (0) | 13 / 12 (**0**) |
| `localStorage` after the seed | 1,785,113 B | **1,785,113 B** |

The content pack hash after this step is still `c46a69e2…`: 5,746 rows lose three
fields each — 17,238 properties that are never allocated — and the delivered
cards do not change by a byte.

**Gates run for this step.** `npm test` 811 + 5 pass · `tsc` clean · design clean
(79 files) · `test:boot` **37 pass** · export suite **256 pass / 0 fail / 10
skipped** · generator audit 0 rows.

---

## Next steps

- (a) the lazy chunk per level, the only step that moves the warm start.
- (d) compute the spans at load, only if the build-time span check keeps running.
