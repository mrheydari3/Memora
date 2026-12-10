# Phase 10b — the trim, step by step

**Status:** (c), (b) and (a) are merged — (a) as PR #47, squash-merged to `main`
at `410146b` with 14/14 checks green. The size band (543,671 B gzip), the empty
entry chunk, the byte-identical learning state and the whole spec suite are met.
The warm-start number is **309 ms of work plus 865 ms of launch design**, and on
2026-12-10 the owner read the gate as "the app is usable": the launch screen
stays exactly as it is, and both numbers are recorded instead of one. §The
decision has that reading. (d) is not done and stays undone: §Step (d) explains
why it would break the band.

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

## Step (a) — one chunk per level

**What changed.** The entry chunk carries no card text at all. Each CEFR level
is its own chunk, fetched by one async boot step.

- `data/englishVocab/levels/{a1,a2,b1,b2,c1}.ts` (new): one module per level,
  assembling that level from its own base, its own example slices and its own
  gloss slices. A chunk that imported the aggregates would carry the whole pack,
  which is why they exist.
- `data/englishVocab/glosses/apply.ts`, `spelling/apply.ts` (new): the pure
  appliers, so a level module can apply its slice without importing a file that
  holds every slice. `glosses/index.ts` and `spelling/index.ts` keep their
  signatures and re-export them.
- `data/englishVocab/examples/index.ts`: the whole pack now comes from the five
  level modules, so Node, the tests, the scripts and the resource build see one
  assembly and not two. Nothing on the web boot path imports it.
- `data/englishVocab/levelData.ts` / `levelData.web.ts` (new): the platform
  split. Node and native get the pack synchronously, exactly as before; web gets
  `import()` per level, started when the entry evaluates so the requests overlap
  its parse.
- `services/content/vocabulary.ts`: `LEVEL_ENTRIES` and `ALL_ENTRIES` are filled
  by `buildVocabulary()` and never replaced, so an importer keeps the same array;
  `initVocabulary()` is the one await.
- `services/engines/curriculum.ts`: `LEVELS`, `ALL_WORDS`, `ALL_LESSONS` and the
  totals are built by `buildCurriculum()`, idempotent and a no-op until the pack
  is in memory.
- `services/content/initContent.ts` (new): the single `initContent()` — vocabulary,
  then curriculum, with a loud error if the second does not happen.
- `app/_layout.tsx`: settings load alongside the content, **the learning store
  loads after it**. That order is the point: a resumed session names word ids,
  and hydrating it first read every step as a missing card and dropped the
  session (11 export specs failed until the order was fixed).
- `scripts/service-worker-build.mjs`: the five level chunks join the shell
  precache. They are boot scripts, not route decoration: a warm start must read
  them from the worker, and a cold offline start needs them before a card can
  show. The critical set is unchanged.

**The numbers** (same tool, same protocol, `465c8c3` content):

| Metric | After (b) | After (a) |
|---|---:|---:|
| Entry chunk, gzip | 916,867 B | **543,671 B** |
| Entry chunk, raw | 3,412,545 B | 2,014,822 B |
| **Cards in the entry chunk** | 5,746 | **0** |
| Level chunks, gzip | — | a1 48,733 · a2 52,433 · b1 53,255 · b2 104,163 · c1 115,083 |
| All JS, gzip | 961,782 B | 969,312 B |
| Cold requests, local | 19 / 20 | 24 / 25 |
| Cold bytes, local | ~5,149,000 B | 5,151,345 / 5,152,214 B |
| Cold app ready | 1,144 / 1,218 ms | 1,228 / 1,223 ms |
| Warm requests (network) | 13 / 12 (0) | 17 / 18 (**0**) |
| **Warm app ready** | 1,089 / 1,097 ms | **1,192 / 1,109 ms** |
| `localStorage` after the seed | 1,785,113 B | **1,785,113 B** |
| Shell cache | 20 / 5,035,128 B | 25 / 5,037,906 B |
| Content pack hash | c46a69e2… | **c46a69e2…** |

All 5,746 cards still ship — in five chunks instead of the entry. The id count
over the whole build is 12,736 literals, because a level's base, example and
gloss files each name their own ids; `ALL_WORDS` is still 5,746 and the resource
pack hash is unchanged, so every delivered card is byte-identical.

**Gates for this step.**

| Gate | Result |
|---|---|
| `npm test` | **824 + 5 pass, 0 fail** (freeze test unchanged) |
| `tsc --noEmit` | clean |
| `check:design` | clean (79 files) |
| `test:boot` (export) | **37 pass** |
| export suite, 266 tests | **256 pass / 0 fail / 10 skipped** |
| entry chunk in the 540–570 KB gzip band | **yes: 543,671 B** |
| 0 cards in the entry chunk | **yes** |
| learning state byte-identical, 0 records lost | **yes: 1,785,113 B, 100 cards in the store** |
| warm start under 1 s | **no by the splash, yes by the app:** 309 ms of work, 1,168–1,192 ms to the splash leaving — see §The decision |

**Why the gate needed a reading, and where the 1.1 s actually goes.** Warm start
does
not follow bundle size. Three measurements of the same protocol:

| Build | Entry gzip | Warm app ready |
|---|---:|---:|
| P0 (`998b615`) | 743,282 B | 1,082 / 1,136 ms |
| 10a (`fa53ab9`) | 940,190 B | 1,080 / 1,115 ms |
| after (a) | **543,671 B** | 1,192 / 1,109 ms |

A CPU profile of the warm load says why: **70 % of it is the main thread idle**
(834 ms of 1,196 ms sampled). The work is not the cost. Temporary
`performance.mark` calls in `_layout.tsx`, `AppSplash.tsx` and
`levelData.web.ts` on the same build, warm, `/review`, two runs, give the
breakdown to the millisecond:

| Phase | t (run 2 / run 3) | Cost |
|---|---:|---:|
| navigation → boot effect | 68 / 67 ms | 68 ms |
| boot effect → five chunks fetched **and evaluated**, pack built | 174 / 173 ms | **107 ms** |
| pack built → `shellReady` (settings + learning store) | 209 / 209 ms | 35 ms |
| `shellReady` → learning store hydrated | 259 / 259 ms | 50 ms |
| learning store → route body has real text | 309 / 311 ms | 50 ms |
| body has text → **paint grace ends** | 725 / 722 ms | **416 ms** |
| paint grace → **splash is gone (`memoraReady`)** | 1,174 / 1,168 ms | **449 ms** |

The whole content path — five cache reads, five chunk evaluations, the
vocabulary, the curriculum, both stores, the route's first text — is **309 ms**.
The other **865 ms is the launch layer's own choreography**: `PAINT_GRACE_MS`
(400, held after the body text has settled so a late reflow cannot be exposed)
and the `motion.slow` dissolve that follows it. That is the blocker. It is a
deliberate design law from 10a, and no amount of trimming moves it.

**What (a) added, and what could still be recovered.** Against (b) the same
protocol reads +30 to +70 ms, and the table localises it: the five chunk
requests plus their evaluation are the 107 ms between the boot effect and a
built pack (each chunk is 3–5 ms in the worker, so the rest is script compile).
That cost is intrinsic to shipping the cards as files. It cannot be removed by
reordering: the learning store needs the pack (that is why it loads second, and
why parallelising it dropped resumed sessions), the route needs the store, and
the splash needs the route's text.

**The 865 ms is the launch layer, and it stays.** A 250 ms paint grace and a
220 ms dissolve would put the same marks at about 900 ms, but that is a UX
decision, not a trim. On 2026-12-10 the owner decided to keep the launch screen
exactly as it is. Nothing in this phase retunes it.

**Two false alarms to remember.** `offline-cards.spec.ts:126` and
`practice.spec.ts:446` failed on a build that was not mine: the export server sat
on port 3107, which an old session still owned, so every request went to a stale
`dist` (pack `c3f70df8…`). Later, my export server sat on 3113, which is the port
`phase11-offline.spec.ts` starts its own server on, so that spec could never see
its rewritten worker. A red result is only a result when the port is free and the
server answers with the pack hash you built.

---

## Step (d) — not done: it would break the band

(d) is "compute the spans at load". Measured on this build, it has two
properties that make it the wrong step here.

1. **Its saving is the thing the band requires.** `data/englishVocab/grammar.ts`
is 77,331 B raw / **26,203 B gzip**, and it sits **in the entry chunk** (the
`n46,49` marker appears once, in `entry`). Drop the stored spans and the entry
goes from 543,671 to about **517,000 B gzip — under the 540 KB floor** the audit
set. The band and (d) cannot both hold.
2. **The spans are already shipped twice.** The delivered card JSON carries
`spans` (`/content/v2/a1/0001-0024-….json`), and the pack hash the freeze test
pins is computed over exactly those cards. Computing them at load removes only
the JS copy, not the one on the wire, so the content hash would have to stay
identical and `deliveredCard` would still need the analyser at build time. The
win is 26 KB of bundle, in exchange for per-card analysis at runtime and a
second, computed source for a value the device already holds.

So (d) stays undone. The build-time span check does still run every build
(`scripts/enrich-vocab.mjs` refuses a bad span, the freeze test recomputes the
whole pack), which was (d)'s stated precondition; the band is what rules it out.

---

## The decision

**Made 2026-12-10 by the owner (Hadi):** the gate is read as *the app is
usable*, and the launch screen stays exactly as it is. Both numbers are recorded
here and in the README, and nothing in the launch layer is retuned to move the
second one.

The hard gate splits on this build, and the split is what was decided:

| Reading of "warm start under 1 s" | Number | Verdict |
|---|---:|---|
| the app is usable — pack, curriculum, both stores, route's first text | **309 ms** | passes |
| what the learner sees — `memoraReady`, i.e. the splash has left | **1,168–1,192 ms** | not met; kept by design |

What this changes, and what it does not:

- **Changed:** none of the numbers. The gate text, the tests, `AppSplash.tsx`,
  `PAINT_GRACE_MS` and the dissolve are untouched.
- **Changed:** the reading. A 1.2 s launch on this design is the launch the
  owner wants, so the release states **309 ms of work** and names the **416 ms**
  paint grace and **449 ms** dissolve as design beside it. It is not reported as
  a 1.2 s boot and it is not reported as a pass on the splash clock either.
- **Unchanged:** (d) stays undone, for the band reason in §Step (d). Its saving
  lives in the entry chunk, and removing it lands the entry below the 540 KB
  floor.

Everything the trim can touch is inside the 309 ms, and 107 ms of that is the
five chunk fetches and their compile. The other 865 ms is the launch layer's own
choreography, held so a late reflow cannot be exposed.
