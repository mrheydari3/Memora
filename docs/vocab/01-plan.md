# Vocabulary upgrade — Phase B plan

Companion to `00-research.md`. This document proposes the order of work, the size
of each step, the risk, and what can break the frozen id space.

Nothing here is started. Phase A changed no content.

---

## 0. The shape of the work

Five content steps, two gates, one regeneration:

```
[G1] reference table  ─┐
[G2] id contract      ─┴─► 1 deduplicate ─► 2 fix levels ─► 3 add words ─► 4 Persian ─► 5 regenerate
```

The order is the one you gave. I added two steps **before** it, because both are
cheaper to settle now than to repair later:

- **G1 — the reference table.** Without it, every later step is an opinion. It is
  one machine-readable file per source, plus a decision list for the gaps.
- **G2 — the id contract.** Step 2 cannot be done safely until you decide what an
  id means when a card changes level (§2.1).

Steps 1–4 can be reviewed separately. Step 5 must come last, because it rewrites
262 content-addressed files and the service-worker stamp every time it runs.

---

## G1. Build the reference table (prerequisite, no content change)

| Item | Detail |
| --- | --- |
| Output | `docs/vocab/reference/` — Oxford 3000/5000 levels (CSV), EVP extract or a hand-checked sample, IATE term list for the 66 checklist items, and a `variants.csv` of British/American pairs |
| Size | 4 small files; no app code |
| Risk | **Low.** No ids, no tests |
| Effort | 1 day, of which most is the EVP question |
| Blocker | EVP has no download. Either (a) we register and hand-select the levels we need for 2,257 phrases and the C1 sample, or (b) we accept Oxford + our checklist for phrases. BNC2014/SUBTLEX-UK need one licence decision. |

Why first: it turns "the words must come from a documented source" into a file the
build and the reviewer can both read.

---

## G2. Decide the id contract (prerequisite, code + test change)

### The problem, in one paragraph

An id is `en-<level>-<4 digits>`, and the pack test asserts the prefix matches the
card's current level. Every saved card, FSRS state and review-log row points at an
id alone. So a card that moves from A2 to A1 either keeps `en-a2-0331` (and breaks
the prefix test, and arguably lies about its level) or becomes `en-a1-0587` (and
every record that points at `en-a2-0331` now points at nothing, or worse, at a
different word). Today 3,823 cards are measurable and **1,844 of them are at a
level Oxford contradicts**. So this is not a corner case; it is half the matched
pack.

### Options

| Option | What changes | What breaks | Verdict |
| --- | --- | --- | --- |
| **A. Id is a frozen label** — keep `en-a2-0331`, add `level: 'a1'` as the authoritative field, relax the prefix test to "shape and uniqueness" | `grammar.test.ts` (one assertion), `services/content/vocabulary.ts` (build level from the field), `curriculum.ts` (group by field) | Nothing in storage. Old records keep working. Two cards can be in the same deck with ids that do not sorted-match, so curriculum order must come from array order, not id order | **Recommended** |
| B. Renumber on move | the five level files, `grammar.ts`, `examples/*`, every resource name | Every user's bookmarks, FSRS cards, review history and the app's own "already delivered" marker. Also the 6,080 fixture tests | Reject |
| C. Do not move cards; only add words at the right level | nothing structural | The pack stays wrong at A2/B1/C1; a learner still meets C1 words in B1 | Fallback if you want zero code risk |

Option A is one small code change and no storage migration. Its real cost is a
discipline rule: **new ids always continue the highest number of the level they are
filed under**, and no id is ever reused.

---

## 1. Deduplicate

| | |
| --- | --- |
| Size | 0 duplicate headwords (already unique). The real work is the **746 Persian glosses shared by two or more English words**, covering 1,753 cards, plus 1,007 cards whose gloss is identical to another card's |
| Work | one decision per collision: give each English word its own Persian sense, and add a short sense label where Persian has one word for two ideas (*job / work / career* → `شغل`, `کار`, `مسیر شغلی`) |
| Output | `docs/vocab/reference/gloss-collisions.csv`, then content in step 4 |
| Risk | **Low.** The gloss is a string on the back; no id, no span, no example |
| Effort | about 750 decisions; 2–3 days for one editor |
| Breaks ids? | **No** |
| What could break | two cards that share a gloss today would now differ, which changes the dictionary search result count — no test asserts it, but `tests/boot/mount.spec.ts` asserts the string `Search 6,080 words`, not the glosses |

Note: a duplicate Persian gloss is sometimes correct (*hi* and *hello* both `سلام`).
The step is "decide and record", not "make all glosses different". The output is a
decision table, so the next person does not re-argue it.

---

## 2. Fix levels

| | |
| --- | --- |
| Size | 1,844 of 3,823 measurable cards are off their documented level: 1,218 taught later, 626 taught earlier. If we adopt Oxford as truth, that is 1,844 moves. A softer target is "fix every card that is off by two levels or more" (261 cards) plus the A2 deck (274 A1 words) |
| Work | 1. for each card, set level = Oxford level when the card matches Oxford exactly;<br>2. for the 2,257 unmatched cards, set level from EVP or, for phrases, from the EVP sub-entry<br>3. record the source in the reference table, so the level is auditable |
| Risk | **High**, only because of the id question in G2. With option A the content risk is low and the review cost is high |
| Effort | 1,844 decisions, of which about 1,600 are mechanical; 4–6 days |
| Breaks ids? | **Only under option B.** Under option A, no id changes; the deck a card appears in changes |
| What could break | lesson and unit counts (508 lessons, 130 units are asserted in `curriculum.test.ts`); the A1 deck grows and the A1 precached pack changes; a moved card changes its resource path (`/content/v1/<level>/…`) |

Recommendation: split into 2a (the 261 cards off by two or more levels, plus the
A2 deck's 274 A1 words — 535 cards) and 2b (the rest), so the first release is
small and visible.

---

## 3. Add the missing words

| | |
| --- | --- |
| Size | two groups. **Group 1:** the 66 missing checklist items across nine themes (administration 14, transport 13, work 10, money 7, daily life 7, food 5, health 5, weather 3, social 2). **Group 2:** the phrases and everyday words EVP supports that the pack lacks — estimated 400–800, to be fixed by the G1 extract |
| Work | append only: `en-<level>-<next number>` at the end of the level's array. Every new card needs front, Persian gloss, two examples, two spans, and (for EU terms) an IATE reference |
| Risk | **Medium.** Appending is safe for ids, but every new card changes the pack counts, the lesson/unit shape, the resource files and the precached A1 pack |
| Effort | 1 day per 100 cards including examples; 5–9 days |
| Breaks ids? | **No**, if every id continues the highest number at its level. It breaks ids the moment a card is inserted in the middle to keep curriculum order — so it must not be |
| What could break | `data/englishVocab/grammar.test.ts` (6,080), `curriculum.test.ts` (508/130), `tests/boot/mount.spec.ts` (`Search 6,080 words`), `tests/storage/phase9-storage.test.ts`, `tests/memory-engin/fixtures.ts` (6,080-word fixtures), `docs/curriculum.md`, `README.md`, `CHANGELOG.md` |
| Cap | at 540 bytes per card the site limit of 10 MiB allows about 11,000 more cards; the limit is not the constraint, review time is |

Decision needed: **what is the target size?** The documented core is 4,921
headwords (Oxford 3000 + 5000). The pack has 6,080, of which 1,534 single words are
on no core list. A defensible European course is "every Oxford 3000 word, every
Oxford 5000 word that survives the British-frequency check, plus the phrases EVP
levels, plus the 66 administration/transport items" — that is a *smaller and
better* list than today, not a bigger one.

---

## 4. Rewrite the Persian side

| | |
| --- | --- |
| Size | the sample rate is 18.2% (37 of 203, ±5 points), so **about 1,100 cards** have a real defect; add the 746 collision decisions from step 1 and the target is **1,100–1,800 card glosses** |
| Work | one card at a time: clean meaning, no grammar label, no domain tag unless the domain is the meaning, one register that matches the example, Persian orthography (`ی`/`ک`, ZWNJ, no stray space) |
| Output | a **gloss patch layer**, `data/englishVocab/gloss/patch.ts`, keyed by id, exactly like `examples/patch.ts` |
| Risk | **Medium**, and the risk is procedural, not technical |
| Effort | 3–5 days for a native editor, plus a second-read pass |
| Breaks ids? | **No** |
| What could break | nothing structural, *if* the fix lives in a layer. If it is written into `a1.ts`…`c1.ts`, the next `fetch-b-amooz-vocab.mjs` run erases it and the next fetch may also renumber. The research doc records this trap (§6.5) |
| Also | the level deck `description` still reads "Source: b-amooz CEFR wordlist" in `index.ts`; that sentence becomes false and must change with the source |

Rule that must survive: **zero Persian inside an English example.** It is zero
today and a test enforces it; a rewrite must keep it zero.

---

## 5. European spelling pass

| | |
| --- | --- |
| Size | **49 fronts** break the rule (48 hard, 1 soft *gray*), and **81 examples** carry an American form. 31 cards use an American lexical choice rather than a spelling (*apartment, elevator, truck, sidewalk, closet, faucet, drugstore, gasoline, eraser, cell phone, cookie, subway, movie, fall, resume*) |
| Work | change the front to the British form, add the American form to a `variants` field, then check the examples still contain the headword and re-derive both spans |
| Risk | **Medium-high**, because changing a front changes the span, the highlight, the TTS input and the dictionary search |
| Effort | 2–3 days |
| Breaks ids? | **No** — the id does not contain the headword |
| What could break | `grammar.ts` (every changed front invalidates two stored spans → regenerate with `scripts/enrich-vocab.mjs --write`), `services/engines/vocabCard.ts` (it re-derives and hides a stale span rather than drawing it), dictionary search by the old spelling (needs `variants` in the search index), `tests/e2e/vocab-card.spec.ts` |
| Order note | do this **before** step 3's new cards are written, so new cards are born British |

Lexical choices (step 5b, optional): *apartment → flat*, *elevator → lift*,
*truck → lorry*, *subway → underground*. These are not spelling breaks. They are a
register decision: a European learner in London says *flat*. I would keep both
forms and teach the British one, with the American form as the recorded variant.

---

## 6. Regenerate and verify

| | |
| --- | --- |
| Size | one command, **262 files / 3,207 KiB** today; every changed byte renames files after it in the pack |
| Work | `npm run build:web` → then the pack tests, curriculum tests, content tests, boot test, e2e card tests |
| Risk | **Low** mechanically, **high** if run against a half-finished content step (a resource built from mixed content ships a mixed deck) |
| Breaks ids? | **No** — the build copies ids and spans, it never invents one |
| What could break | service-worker precache size (the A1 pack is precached); the 10 MiB / 1,000 file upload limit in `scripts/prepare-deploy.mjs`; any test that hard-codes 6,080 or a lesson count |

Gate before release: the eight pack tests pass, `curriculum.test.ts` passes on the
new counts, `npm run build:web` writes the manifest, and the resource total is
reported (files, KiB, bytes per card).

---

## 7. Size and risk, at a glance

| Step | Rows touched | Effort | Risk | Can break an id? |
| --- | ---: | --- | --- | --- |
| G1 reference table | 0 content | 1 day | Low | No |
| G2 id contract | 1 test + 1 accessor | 0.5 day | Medium (code) | **This is the decision that prevents it** |
| 1 deduplicate | 746 decisions / 1,753 cards | 2–3 days | Low | No |
| 2 fix levels | 1,844 cards (recommend 535 first) | 4–6 days | High | Only under option B |
| 3 add words | 66 checklisted + 400–800 phrases | 5–9 days | Medium | No, if append-only |
| 4 Persian | 1,100–1,800 cards | 3–5 days | Medium | No |
| 5 spelling | 49 fronts + 81 examples + 31 lexical | 2–3 days | Medium-high | No |
| 6 regenerate | 262 files | 0.5 day | Low | No |

Suggested release split:

- **R1** — G1, G2, step 1, step 5 spelling. Small, visible, no level moves. The app
  starts speaking European English and stops teaching two words as one.
- **R2** — step 2a (185 badly-placed cards + the A2 deck), step 3 group 1 (the 66
  checklist items), step 4 first half.
- **R3** — step 2b, step 3 group 2, step 4 second half.

---

## 8. What could break the frozen ids — one list

1. **A level move that renumbers** (step 2, option B). Fatal: saved cards, FSRS
   state, review log, bookmarks and the "already delivered" pack marker all point at
   ids.
2. **Inserting a word in the middle of a level** to keep a topic order (step 3). It
   shifts every later number. Append only.
3. **Re-running `scripts/fetch-b-amooz-vocab.mjs`** after a content fix. It rewrites
   the five level files in source order: it erases corrections and can renumber.
4. **Deleting an unsupported word** (step 1 or 3). Deleting leaves a gap, which is
   allowed — the schema checks shape, not presence — but the pack test asserts a
   dense id range and a total of 6,080, so it must be updated in the same commit and
   the gap must be recorded.
5. **A new level** (for example C2). Every id space is per level, so a new level is
   additive and safe; the lesson/unit counts and the level list in
   `services/content/vocabulary.ts` are not.

---

## 9. What I need from you before any content changes

1. **The id contract (G2).** Do we take option A — the id is a frozen label and a
   new `level` field is authoritative — or do we avoid level moves altogether?
   Nothing in step 2 is safe until this is answered.
2. **The target list.** Do we hold 6,080, or do we cut to a documented core
   (Oxford 3000 + Oxford 5000 that pass a British-frequency check + the phrases EVP
   levels + the 66 daily-life items)? My recommendation is to cut, not add: the pack
   is longer than a European A1–C1 course needs and thinner where it matters.
3. **The Persian reference.** Which dictionary and which register are ours? Formal
   written Persian (matching the examples) or the everyday Persian a learner hears?
   This decides about 1,800 glosses and cannot be reversed cheaply.
4. **Frequency access.** Do I request the BNC2014 licence and the SUBTLEX-UK file,
   or do we ship without a frequency column and use Oxford's level as the only
   frequency judgement?
5. **The EVP route.** Register on englishprofile.org and hand-extract the levels for
   the 2,257 phrases and the C1 sample, or accept Oxford plus our checklist for
   phrases and mark the gap in the docs?

Until 1–3 are answered, the correct next action is G1 plus the two lists
(`gloss-collisions.csv`, `level-mismatches.csv`) — both are read-only work that no
answer can invalidate.
