# The target list — R2, step 1

Companion to `00-research.md`, `01-plan.md`, `02-reference-table.md` and `03-spelling.md`.

This step **derives the set and measures its impact**. It changes no app content: the
pack, the levels, the Persian, the examples, the lessons and the ids in the app are
exactly as they were in `d1386d6`. Nothing in `services/` or `data/englishVocab/` reads
any of the files below, so this merge is safe by construction.

| File | What it holds |
| --- | --- |
| `target/target-list.csv` | One row per card in the target set: `id, word, level, source, source_note, theme, status, prev_id, prev_level` |
| `target/target-list.json` | The counts, the impact and the inputs (with SHA-256); the rows themselves are in the CSV |
| `target/target-drops.csv` | Every card that leaves: `prev_id, word, prev_level, kind, reason` |
| `target/checklist.json` | Our own 66-item European checklist, as data: word, level, theme |
| `target/pdf-artifacts.json` | Six lines the Oxford PDF's text layer splits; excluded by rule and asserted at run time |
| `scripts/vocab-target.mjs` | The generator. Re-runnable; it fails if its own invariants break |

---

## 1. Method

### 1.1 The order of authority

The set is built in four passes, and a later pass never overrides an earlier one:

1. **Oxford 3000 + Oxford 5000.** 4,939 headwords. The level is the source's, never
   ours. Order inside a level is the order printed in the PDF.
2. **Our 66-item checklist** (`target/checklist.json`). Each item is marked as ours and
   carries its theme. The level is ours; Oxford wins where the word is on the list, so
   10 of the 66 take Oxford's level and 54 are ours.
3. **Documented phrases.** The English Vocabulary Profile is the source of record for
   phrases, but it has no export. Every phrase therefore keeps the level the app gives
   it today and is marked `phrase` / "our phrase, level set by us". That is the phrase
   route you accepted, and it is the reason 722 rows say `ours`.
4. **The theme coverage we already have.** A card stays only if it is in one of the
   three groups above. A card with no source leaves the set: 1,486 cards.

### 1.2 How the Oxford list is read

The two PDFs are the published lists by CEFR level (© Oxford University Press; not
committed). The script reads their text streams with `node:zlib`, no dependency.

Each entry in the PDF is printed as **headword, an optional sense note, then its parts of
speech**, and a homograph repeats the headword: `light (from the sun) n., adj.` and
`light (not heavy) adj.`. The script parses that grammar, which is what tells a headword
apart from a part-of-speech label, a sense note and a page footer. Three consequences
are named here because they are choices, not accidents:

- **Labels are dropped.** `n.`, `v.`, `adj.`, `adv.`, `number` and the rest are not words.
  `number` needed a second rule: it is a label after a numeral (`eight number`) *and* a
  headword of its own (`number n.`), so it starts an entry whenever an entry follows it.
- **Six text-layer fragments are excluded** by name in `target/pdf-artifacts.json`:
  `pu`, `ston`, `useo`, `nexo`, `anore`, `typ`. Each is a split part of a neighbouring
  entry (`set up`, `rock (stone)`, `used to`, `next to`, `any more`, `kind (type)`). The
  script throws if one of them stops appearing, so the list cannot rot.
- **Printed American spellings are normalised.** The PDF prints `organize`, `realize`,
  `organized`; we teach `organise`, `realise`, `organised` per the R1 rule. 20 headwords
  are normalised with the same table R1 uses, and `program` and `disk` keep their
  documented European-Commission form.

**4,939 headwords, not 4,921.** The brief's figure came from the R1 parse, which used a
lower-case-only pattern: it skipped the 24 capitalised entries (`I`, the twelve months,
the seven days, `Internet`, `Miss`, `Net`, `T-shirt`) and counted a few labels as words.
The count here is the honest one. It is also why 13 A1 cards that R1 called unsupported
(`Monday`, `August`, `I` …) are now `kept` with a source.

### 1.3 Matching a card to a word

A card matches a headword when the two are equal, case-insensitively, after the R1
spelling pass. No fuzzy or stem match: `glasses` does not match `glass`, and `movies`
does not match `movie`. 29 dropped cards are a plural of a word the target keeps, and 75
are a derived form of one; the target teaches the base form and the drop is named in
§4 rather than hidden.

### 1.4 Order, and the ids

Inside a level the target list is ordered by source: the Oxford headwords in the order
they are printed in the PDF (alphabetical, as published), then our checklist items in
file order, then our phrases in curriculum order. Ids are `en-<level>-<nnnn>`, dense from
`0001` in each level, in exactly that order.

These are the **last** ids. After R3 the space freezes and stays dense. There is no
learner record anywhere that a renumber could break — see §3.

### 1.5 What the script checks before it writes

It throws unless: no word appears twice; every entry's word was marked as used; the pack
equals the carried cards plus the dropped cards; and the ids at every level run exactly
`0001…N` with no gap. The counts below therefore cannot drift from the files.

---

## 2. The numbers

### 2.1 Per level, before and after

| Level | Before | After | Δ | Kept | Moved | Added | Dropped | of which our phrases | of which our checklist |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| A1 | 586 | 929 | +343 | 531 | 360 | 38 | 28 | 37 | 0 |
| A2 | 884 | 858 | −26 | 345 | 452 | 61 | 167 | 63 | 6 |
| B1 | 1,452 | 850 | −602 | 483 | 307 | 60 | 299 | 143 | 19 |
| B2 | 1,903 | 1,536 | −367 | 838 | 472 | 226 | 514 | 224 | 16 |
| C1 | 1,255 | 1,542 | +287 | 549 | 257 | 736 | 478 | 255 | 13 |
| **Total** | **6,080** | **5,715** | **−365** | **2,746** | **1,848** | **1,121** | **1,486** | **722** | **54** |

Read the shape, not just the total: A1 grows by 343 because 360 cards move down into it,
B1 loses 602 because 307 of its cards are elsewhere and 299 have no source, and C1 grows
because the Oxford 5000 is a C1 list.

### 2.2 By source and by status

| Source | Rows |
| --- | ---: |
| Oxford 3000 | 2,967 |
| Oxford 5000 | 1,994 |
| Our checklist (not on Oxford) | 54 |
| Our phrase, level set by us | 722 |
| **Total** | **5,715** |

| Status | Rows | Meaning |
| --- | ---: | --- |
| `kept` | 2,746 | In the pack, already at the right level |
| `moved` | 1,848 | In the pack at another level: 1,233 down, 615 up, 245 of them two levels or more |
| `added` | 1,121 | Not in the pack: 1,067 Oxford headwords and 54 checklist items |
| `dropped` | 1,486 | In the pack, no source: 1,486 = 6,080 − 2,746 − 1,848 |

The checklist splits as: administration 13, transport 12, work 10, money 6, food 5,
daily life 4, health 3, weather 2, social 1 (66 rows, 54 distinct words outside Oxford;
the other 10 words are on the Oxford list and take its level, and two words carry two
themes each).

### 2.3 The 1,486 drops, by kind

The `kind` column in `target-drops.csv` records what the card looked like:

| Kind | Rows | Example |
| --- | ---: | --- |
| Single word | 1,477 | `waitress`, `curry`, `folder` |
| Capitalised (title, abbreviation or brand-like) | 9 | `Mr.`, `Mrs.`, `CD`, `DVD`, `OK`, `ID`, `Dr.`, `PC`, `CV` |

A second measurement says how many of those 1,486 are a *form* of a word the target
keeps, rather than a word the target does not teach at all:

| Measurement | Rows | Example |
| --- | ---: | --- |
| Plural of a target word | 29 | `stairs` → `stair` |
| Derived form of a target word | 75 | `cleaner` → `clean` |
| **No target word behind it** | **1,382** | `waitress`, `curry`, `mango` |

That last number is the real cut: 1,382 of the 6,080 cards teach a word that no source
in our set supports. The first two are a wording question for R3 — teach `stair` or
`stairs` — not a source question.

---

## 3. Two contracts, stated plainly

### 3.1 There is no user-data migration, and none will be built

The app is research-stage. It has **no learners**. There is no saved library to protect
and no migration path to build, now or later.

So: **a store-format change drops stale local data and starts fresh.** No converter, no
compatibility shim, no "keep the old record and re-point it". If the shape of the store
changes, the old local data is discarded on load and the app starts clean. This is a
product decision, not a limitation, and it is what makes §3.2 possible.

### 3.2 After R3 the id space is frozen and dense

R3 applies this list: the pack becomes the target set, and the ids become the ones in
`target/target-list.csv`. From that commit on the ids are frozen for good — never
renumbered, never reused, never moved — and the space is dense per level.

The frozen-total test becomes the target list's counts. **This is a contract update, not
a weakened test**, and the old and new totals are recorded side by side:

| | Old totals (R1, `d1386d6`) | New totals (R3) |
| --- | ---: | ---: |
| A1 | 586 | 929 |
| A2 | 884 | 858 |
| B1 | 1,452 | 850 |
| B2 | 1,903 | 1,536 |
| C1 | 1,255 | 1,542 |
| **Total** | **6,080** | **5,715** |

What the test asserts does not change in kind, and gains one clause:

- every id is unique and matches `en-<level>-<nnnn>`;
- at each level the digits run exactly `1…N` with no gap and no repeat (dense);
- the frozen per-level totals are the numbers above;
- **new:** the pack equals `target/target-list.csv` — same ids, same words, same levels,
  in the same order. A card added, removed or reordered after R3 fails the test.

A dense space is stronger than a gap-tolerant one: R1 allowed a gap for a retired card;
R3 does not, because nothing is retired any more — the set is the set.

---

## 4. The 40 drops to look at first

Chosen for consequence, not for volume. "Covered by" means the target teaches that word
instead, usually the British form (R2 keeps the Commission's rule).

| # | Word | Was | Why it leaves |
| --- | --- | --- | --- |
| 1 | these | A1 | The PDF lists `this` only; `these` is not a headword |
| 2 | those | A1 | Same: `that` only |
| 3 | cannot | A1 | The PDF has `can`; `cannot` is not a headword |
| 4 | o'clock | A1 | On neither list; time is taught by `time`, `clock`, `hour` |
| 5 | Mr. | A1 | Titles are not on the list (`Mr`, `Mrs`, `Ms` all absent) |
| 6 | Mrs. | A1 | Same |
| 7 | a.m. | A1 | Abbreviation; not on the list |
| 8 | p.m. | A1 | Abbreviation; not on the list |
| 9 | refrigerator | A1 | Covered by `fridge` (A2) — the source has the British word only |
| 10 | eraser | A1 | Covered by `rubber` (B2) — `eraser` is American lexis |
| 11 | subway | A1 | Covered by `underground` (A2, from our checklist) |
| 12 | movies | A1 | Covered by `film` (A1) |
| 13 | café | A1 | Not a loss: the target has `cafe` (A1) without the accent |
| 14 | zoo | A1 | On neither list |
| 15 | glasses | A1 | The list has `glass` (A1, kept); the plural is not a headword |
| 16 | rainy | A1 | `rain` is A1; `rainy` is not listed |
| 17 | cloudy | A1 | `cloud` is A2; `cloudy` is not listed |
| 18 | nationality | A1 | `national` is listed; `nationality` is not |
| 19 | waitress | A1 | `waiter` is A1; the gender-specific form is not listed |
| 20 | blouse | A1 | Not listed; `shirt` (A1) is |
| 21 | slim | A1 | Not listed; `thin` (A1) is |
| 22 | beard | A1 | Not listed; `hair` (A1) is |
| 23 | doll | A1 | Not listed; `toy` (A1) is |
| 24 | picnic | A1 | Not listed |
| 25 | cracker | A1 | Not listed; `biscuit` (A2) is |
| 26 | CD | A1 | Abbreviation; not listed |
| 27 | DVD | A1 | Abbreviation; not listed |
| 28 | OK | A1 | Not listed |
| 29 | let's | A2 | `let` is A1; the contraction is not a headword |
| 30 | kilo | A2 | `kilometre` is A1; `kilo` is not listed |
| 31 | gram | A2 | Not listed |
| 32 | sixth | A2 | `fourth` and `fifth` are listed; `sixth`, `eighth`, `ninth` are not |
| 33 | curry | A2 | Food nouns are the largest unsourced block: `honey`, `ham`, `pasta`, `steak`, `toast`, `yogurt`, `mango`, `melon`, `pear`, `garlic`, `burger`, `jelly`, `snack` go the same way |
| 34 | windy | A2 | `wind` is A2; `windy` is not listed (and `foggy`, `fog` go too) |
| 35 | woods | A2 | `wood` is A2 and stays; the plural does not |
| 36 | stairs | A2 | `stair` is added (A2); the plural does not |
| 37 | mug | A2 | Not listed; `cup` (A1) is |
| 38 | folder | A2 | Not listed; `file` (A2) is |
| 39 | clown | A2 | Not listed |
| 40 | disk | B1 | The one I would overrule: it is a normal British IT word and R1 kept it as a Commission exception, but Oxford does not list it |

Two more, outside the 40, that you may want back: `kangaroo` (B1) and `hip-hop` (A2) —
neither has a source, and both are exactly the kind of local oddity this step removes.

---

## 5. The 40 keeps to look at first

"Surprising" here means: it survives, and a reader might ask why.

| # | Word | Level | Why it stays |
| --- | --- | --- | --- |
| 1 | see you later | A1 | Our phrase; level is ours (no EVP export) |
| 2 | ID card | A2 | Our phrase |
| 3 | get back | A2 | Our phrase |
| 4 | on purpose | B1 | Our phrase |
| 5 | bring up | B1 | Our phrase |
| 6 | talk show | B1 | Our phrase — and `talk show` is American lexis, so the lexical step must look at it |
| 7 | log off | B2 | Our phrase |
| 8 | look through | B2 | Our phrase |
| 9 | middle class | C1 | Our phrase |
| 10 | look on the bright side | C1 | Our phrase, C1 is our judgement |
| 11 | know something inside out | C1 | Our phrase |
| 12 | step by step | C1 | Our phrase |
| 13 | out of season | C1 | Our phrase |
| 14 | in the event of | C1 | Our phrase, C1 |
| 15 | cheer up | B1 | Our phrase |
| 16 | identity card | B1 | Our checklist, administration |
| 17 | residence permit | B2 | Our checklist, administration |
| 18 | tenancy agreement | C1 | Our checklist, administration |
| 19 | zebra crossing | B1 | Our checklist, transport |
| 20 | motorway | B1 | Our checklist, transport |
| 21 | curriculum vitae | B1 | Our checklist, work |
| 22 | value added tax | C1 | Our checklist, money |
| 23 | general practitioner | C1 | Our checklist, health |
| 24 | heatwave | C1 | Our checklist, weather |
| 25 | small talk | C1 | Our checklist, social — and it was not in the pack before |
| 26 | action | A1 | Moves B2 → A1: Oxford levels the word, not our sense |
| 27 | false | A1 | Moves C1 → A1 |
| 28 | of | A1 | Moves C1 → A1: a function word the pack filed far too late |
| 29 | neighbour | A1 | Moves B2 → A1 |
| 30 | dialogue | A1 | Moves B2 → A1 (and stays British) |
| 31 | cabinet | C1 | Moves A2 → C1 |
| 32 | identification | C1 | Moves A2 → C1 |
| 33 | licence | B2 | Moves A2 → B2 |
| 34 | blanket | B2 | Moves A2 → B2 |
| 35 | examination | B2 | Moves A2 → B2 |
| 36 | soccer | A2 | Added: Oxford lists it. `football` is A1 and stays, so the app teaches both |
| 37 | program | A2 | Added: Oxford lists `program`, and R1 keeps it as the Commission's IT exception |
| 38 | programme | A1 | Moves A2 → A1: the British form is the one at A1 |
| 39 | Internet | A1 | A capitalised entry the R1 parse missed |
| 40 | T-shirt | A1 | Same |

---

## 6. The impact on the curriculum

Nothing here is applied yet. These are the numbers R3 would produce, computed with the
app's own rules (`12` words per lesson, `4` lessons per unit, `24` cards per resource).

### 6.1 Lessons and units

| | Before | After | Δ |
| --- | ---: | ---: | ---: |
| Words | 6,080 | 5,715 | −365 |
| Lessons | 508 | 478 | −30 |
| Units | 130 | 121 | −9 |

| Level | Lessons before → after | Units before → after |
| --- | --- | --- |
| A1 | 49 → 78 | 13 → 20 |
| A2 | 74 → 72 | 19 → 18 |
| B1 | 121 → 71 | 31 → 18 |
| B2 | 159 → 128 | 40 → 32 |
| C1 | 105 → 129 | 27 → 33 |

### 6.2 Routes and resources

| | Before | After |
| --- | ---: | ---: |
| Word pages (`/word/<id>`) | 6,080 | 5,715 |
| Lesson pages (`/lesson/<id>`) | 508 | 478 |
| Unit pages (`/unit/<id>`) | 130 | 121 |
| Level pages (`/level/<code>`) | 5 | 5, all changed |
| Content resources under `/content/v1` | 262 files | 246 files |
| Dictionary line | `Search 6,080 words` | `Search 5,715 words` |

Every word, lesson and unit URL changes: the id is new for almost every card, and a
lesson id is a position (`l-b1-07` is lesson 7 of B1). A resource file name carries its
own hash, so all 246 are new names. Four test files hard-code a count that moves:
`data/englishVocab/grammar.test.ts`, `services/engines/curriculum.test.ts`,
`tests/boot/mount.spec.ts` and the memory-engine fixtures.

### 6.3 What the content work costs

| Item | Count | What it needs |
| --- | ---: | --- |
| Cards carried with Persian and examples intact | 4,594 | A new id and, if moved, a new level — no rewrite |
| Cards that need a **new Persian gloss** | 1,121 | One card at a time: the front is English, the back is written |
| Cards that need **two new examples** | 1,121 | Two sentences each, so 2,242 sentences, plus their spans |
| Cards that leave | 1,486 | Nothing to write; their Persian is retired with them |

1,121 glosses is the number the Persian step must plan for, and it is *smaller* than the
1,100–1,800 the research estimated for a rewrite of the existing pack. The reason is
simple: the cards that leave take their doubtful Persian with them.

---

## 7. What I am least sure about

**The A2 food and weather nouns.** `curry`, `honey`, `ham`, `pasta`, `steak`, `toast`,
`yogurt`, `garlic`, `pear`, `melon`, `mango`, `burger` and their neighbours are real,
useful, everyday words that Oxford's core list does not carry, and this step drops all
of them (33 in the table above, more in the CSV). A learner in a European kitchen will
miss some of them more than they miss `alight` or `accordingly`, which Oxford does list.
The rule you set is clear — no source, no card — and I applied it without exception. If
you want a food set that survives, it has to come in as an explicit theme in
`target/checklist.json`, the same way the administration words do, and then these become
`ours` rather than drops. I did not do that on my own, because it would change the 66.

A second, smaller one: 722 phrase levels are our own judgement, and nothing in this step
checks them. `talk show` at B1 is the one I would look at first — it is American lexis
with a C1 feel.

---

## 8. How to regenerate

```bash
# The two PDFs are not in the repository (© Oxford University Press).
curl -O https://www.oxfordlearnersdictionaries.com/external/pdf/wordlists/oxford-3000-5000/The_Oxford_3000_by_CEFR_level.pdf
curl -O https://www.oxfordlearnersdictionaries.com/external/pdf/wordlists/oxford-3000-5000/The_Oxford_5000_by_CEFR_level.pdf

node --import ./scripts/ts-resolve.mjs scripts/vocab-target.mjs \
  --oxford-3000=./The_Oxford_3000_by_CEFR_level.pdf \
  --oxford-5000=./The_Oxford_5000_by_CEFR_level.pdf
```

It prints the per-level table, the source split and the impact, and writes the three
files in `docs/vocab/target/`. `target-list.json` records the SHA-256 of each PDF, of
`checklist.json` and of the pack, so a later run on a new edition shows up as a
different input, not a silent change of answer.
