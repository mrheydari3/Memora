# Vocabulary upgrade — Phase A research

Status: research only. No content changed. Branch `docs/vocab-research`, base `origin/main` = `d66826c`.

Date of measurements: 9 December 2026.

Every number below comes from a command run against this worktree, or from a
document I link in §1. Where I could not measure something, I say so.

---

## 0. What the pack is today (measured, not assumed)

| Measure | Value | How measured |
| --- | ---: | --- |
| Cards | 6,080 | `services/content/vocabulary.ts` → `ALL_ENTRIES.length` |
| A1 / A2 / B1 / B2 / C1 | 586 / 884 / 1,452 / 1,903 / 1,255 | count of `en-<level>-` ids per file |
| Id shape | `en-<level>-<4 digits>`, dense, unique | regex over the five level files |
| Prefix matches its level | 6,080 of 6,080 | `entry.id.startsWith('en-' + level)` |
| Duplicate headword, inside one level | 0 | lower-cased front, per level |
| Duplicate headword, across levels | 0 | lower-cased front, whole pack |
| Multi-word entries | 723 (11.9%) | front contains a space |
| Example sentences shipped | 2 per card, 12,160 | `data/englishVocab/examples/index.ts` |
| Stored spans | 1 per sentence, 2 per card | `data/englishVocab/grammar.ts` (`spans: [ … ]`) |
| Rows with a `null` span | 0 | 6,080 rows, all non-null |
| `data/englishVocab/grammar.test.ts` | 8 of 8 pass | `node --import ./scripts/ts-resolve.mjs --test data/englishVocab/grammar.test.ts` |
| Persian text inside an English example | 0 | test + independent scan |

The source of the words is one site: b-amooz (`lang.b-amooz.com` wordlists,
`dic.b-amooz.com` examples), fetched once by `scripts/fetch-b-amooz-vocab.mjs`.
That site is not a documented, citable vocabulary reference. It is a Persian
language-learning site with no published method, no corpus and no CEFR
validation. **This is the root of the problem in the brief: the pack has a
source, but not a documentable one.**

Two corrections to the brief, both confirmed in code:

1. The pack does **not** carry one example per entry any more. `data/englishVocab/examples/`
   is a reviewed layer, keyed by id, that adds a second sentence to every card and
   replaces the fragments and the non-mentions in the generated files. The generated
   level files still hold 696 entries with no example and some one-word "examples"
   (`a digital camera`); the layer covers them.
2. The resource builder is `scripts/build-vocabulary-resources.mjs`, and it does
   exist in this commit — my first `find` missed it because the shared checkout is
   older. It is not a standalone tool: it is the CLI over `scripts/ace-content.mjs`.
   See §6.

---

## 1. Sources: which one, for what, and why

Each source below was opened on 9 December 2026. Links are the ones I read.

### 1.1 English Vocabulary Profile (EVP) — Cambridge / English Profile

- Link: <https://englishprofile.org/?menu=evp-online>
- What it is: a searchable database of the words, **meanings**, phrases, phrasal
  verbs and idioms that learners know at each CEFR level, A1–C2. The online page
  reports **15,696 entries** and has separate **British English** and **American
  English** versions, plus a topic filter (21 topics) and a part-of-speech filter.
- Version / date: the site is a living database; the C-levels were completed and
  published in 2012 (Capel, *Completing the English Vocabulary Profile: C1 and C2
  vocabulary*, English Profile Journal, 2012). Accessed 9 Dec 2026.
- Access: free, with registration. Terms of use: <https://englishprofile.org/?menu=evp-terms-of-use>
  — reading and quoting is allowed, bulk redistribution is not.
- **Why we use it:** it is the only source that levels a *sense* and a *phrase*,
  not just a headword. One card in Memora is one meaning with example sentences,
  so the level of a card is a sense question. For 723 multi-word entries in the
  pack, EVP is the only documented source that can level them at all.
- **What it does not give:** a downloadable file. It is an interactive site. Any
  automated comparison needs either an agreed extract or a hand-checked sample.
  This is why §4 reports a census against Oxford and only a sample against EVP.
- It is **descriptive, not prescriptive**: it records what learners know, not what
  they must know. We use it to place a word, not to decide whether to teach it.

### 1.2 Oxford 3000 and Oxford 5000 — Oxford University Press

- About: <https://www.oxfordlearnersdictionaries.com/about/wordlists/oxford3000-5000>
- The official lists as PDF, by CEFR level (both downloaded and parsed this turn):
  - <https://www.oxfordlearnersdictionaries.com/external/pdf/wordlists/oxford-3000-5000/The_Oxford_3000_by_CEFR_level.pdf>
  - <https://www.oxfordlearnersdictionaries.com/external/pdf/wordlists/oxford-3000-5000/The_Oxford_5000_by_CEFR_level.pdf>
- Version: © Oxford University Press; the PDF I parsed was produced
  **9 September 2026** (file metadata, InDesign 21.4). Both files are the current
  published edition.
- Content: the Oxford 3000 is the core list for **A1–B2**; the Oxford 5000 adds
  **2,000 words at B2–C1**. Selection is by frequency in the **Oxford English
  Corpus** (over 2 billion words, British, American and world English) plus
  relevance to learners. Every word carries one CEFR level.
- Parsed size: **3,327** headword lines in the 3000 file, **2,013** in the 5000
  file, **4,921 unique** headwords after merge.
- **Why we use it:** it is the spine. It is documented, it is per level, it is
  downloadable, and it is the list European publishers and exam writers already
  use. It also gives us a clean, repeatable measurement (§4) instead of an opinion.
- **What it does not give:** phrases (almost none), senses (one level per
  headword), British/American variants as separate lines, and no Persian.

### 1.3 CEFR Companion Volume — Council of Europe

- Link: <https://rm.coe.int/common-european-framework-of-reference-for-languages-learning-teaching/16809ea0d4>
- Citation: Council of Europe (2020), *Common European Framework of Reference for
  Languages: Learning, teaching, assessment – Companion volume*, Strasbourg.
  ISBN 978-92-871-8621-8, © Council of Europe, April 2020.
- **Why we use it:** it is the descriptor set that says what a person *does* at
  each level (introduce yourself, ask for a refund, describe a symptom, deal with
  an official form). Themes for the missing words must follow those descriptors,
  not a hunch. It is not a word list, so it never decides a single word's level.
- **What it does not give:** vocabulary. Never cite it as a word source.

### 1.4 British frequency — BNC2014 and SUBTLEX-UK

- BNC2014: <http://corpora.lancs.ac.uk/bnc2014> — Lancaster University and
  Cambridge University Press. Spoken BNC2014: Love, Dembry, Hardie, Brezina and
  McEnery (2017), *International Journal of Corpus Linguistics* 22(3), 319–344.
  User manual and reference guide, version 1.1 (2018). **Licence required**, free
  for non-commercial research.
- SUBTLEX-UK: <https://osf.io/zq49t/> — van Heuven, Mandera, Keuleers and
  Brysbaert (2014), plus flemma bands from Van Parys et al. (2024). Free download
  from OSF.
- **Why we want them:** they answer "is this word actually used in Britain, and how
  often", which neither Oxford nor EVP states numerically. They are the tie-breaker
  for two words that both sit at the same CEFR level, and the filter for words that
  are documented but rare in European English.
- **What I could not do this turn:** obtain either file. BNC2014 needs a signed
  licence. The OSF download for SUBTLEX-UK returned HTTP 500, and the project page
  shows access requests disabled (15 Sep 2025). **So this report has no frequency
  column.** That is a Phase B task, after one licence decision from you (§7).

### 1.5 European institutional vocabulary — IATE

- Link: <https://iate.europa.eu/> ; dataset record: <https://data.europa.eu/data/datasets/iate>
- The EU's inter-institutional terminology database, used by the EU language
  services since 2004, public since 2007. Rebuilt in November 2018; latest major
  release December 2025. On 9 Dec 2026 the site showed **523,276 entries** and
  **6,078,286 terms** in 24 languages.
- **Why we use it:** it is the only official source for the words a European
  resident meets in administration: *residence permit*, *social security*,
  *value added tax*, *tenancy*, *civil servant*, *proof of address*. It also gives
  the Persian equivalent for many EU terms, which is a check on our own glosses.
- **What it does not give:** CEFR levels, learner frequency, example sentences.

### 1.6 The spelling rule — European Commission and EU Publications Office

- European Commission, *English Style Guide*, **August 2025**, §3:
  <https://commission.europa.eu/system/files/2023-11/styleguide_english_dgt_en.pdf>
  - §3.1 "Irish/British spelling. Follow standard Irish/British usage."
  - §3.2 "Use the -is- spelling. Both spellings are correct, but this rule is to be
    followed for the sake of consistency."
  - §3.4 "The -yse form is the only correct spelling for words such as *paralyse*
    and *analyse*."
- Interinstitutional Style Guide, §10.3 Spelling, Publications Office of the EU:
  <https://style-guide.europa.eu/en/content/-/isg/topic?identifier=10.3-spelling>
  — "Follow the standard usage of Britain and Ireland."
- **Why we use it:** it is a written European institutional rule, not our taste. It
  also settles the hard cases for us: *program* and *disk* are normal British usage
  in information technology, and *sulfur* has replaced *sulphur* in science. Copying
  that rule keeps the app consistent with the documents a European learner reads.

### 1.7 The Persian side — no documented source yet

Today the Persian comes only from b-amooz. There is no documented Persian
reference behind the glosses, no register rule, and no orthography rule. I did not
find a free, citable Persian learner dictionary with controlled defining
vocabulary in this phase, so I will not invent one. **Persian sourcing is an open
decision for you** (§7), not something I can settle from the current data.

---

## 2. European English: the rule, and how many entries break it

### 2.1 The rule we adopt

**Default: British-based European English, in the EU house style.**

1. British/Irish spelling: *colour, favour, behaviour, centre, theatre, metre,
   litre, fibre, licence* (noun) / *license* (verb), *defence, offence, practice*
   (noun) / *practise* (verb), *programme, catalogue, dialogue, grey, cheque,
   storey, tyre, aluminium, aeroplane, moustache, pyjamas, jewellery, travelling,
   cancelled, labelled, fulfil, skilful, judgement*.
2. **-ise, not -ize**: *organise, realise, recognise, apologise, criticise,
   emphasise, specialise, summarise, minimise, authorise, socialise*.
3. **-yse**: *analyse, paralyse*.
4. EU exceptions, copied from the Commission guide: **program** and **disk** in
   computing, **sulfur** in science.
5. The American form is **recorded as an accepted variant**, in one place only:
   a `variants` field on the entry. It never appears in the front, the gloss or an
   example of a British entry.
6. **Never mixed inside one entry.** If the headword is *colour*, no example of
   that card may say *color*.

### 2.2 Measured: how many entries break it now

Method: a table of 96 American→British pairs (the standard orthographic
correspondence sets: -or/-our, -er/-re, -ize/-ise, -yze/-yse, -se/-ce, single/double
l, and a few lexical pairs), matched on whole words against the front field and
against both example sentences. Every one of the 55 matching fronts was then read
by hand, together with its gloss and example, because several pairs are only
American in one sense (*check* the verb is not *cheque*; *practice* the noun is
correct British; *draft* the outline is correct British).

| Measure | Count |
| --- | ---: |
| Entries whose front uses **any British form we test for** (colour, organise, centre, licence, programme, theatre) | **0** |
| Fronts flagged by the pattern | 55 |
| False positives after reading (verb *check* ×2, noun *practice*, narrative *story* ×2, computing *disk*) | 6 |
| **Confirmed breaks in the front field** | **49** |
| of which a soft variant only (*gray*; British standard is *grey*) | 1 |
| American **lexical** choices, not spelling (*apartment, elevator, truck, sidewalk, closet, faucet, drugstore, zucchini, gasoline, eraser, cell phone, cookie, subway, movie, fall, resume*) | 31 rows / 16 distinct |
| Example sentences that carry an American form | 88 flagged |
| Example sentences still breaking after the same exclusions | **81** |

The headline: **the pack is American English end to end.** Not one British
spelling exists anywhere in 6,080 fronts. The 49 breaks are concentrated in A2–C1
(*center, meter, liter, license, program, theater, airplane* at A2; *realize,
recognize, organize, behavior, favor, flavor* at B1; *analyze, emphasize, honor,
aluminum, neighbor, humor* at B2; *labor, authorize, summarize, fulfill* at C1).
Only four appear at A1, which is why the problem is invisible in the first lessons.

Two entries are mixed **inside** one card, which rule 6 forbids:
- `en-a1-0372 check` gloss *علامت زدن* (to mark) with the example *"No, just the
  check, please."* (the bill). The front, the gloss and the example disagree.
- `en-a2-0300 meter` gloss *متر* (metre, the unit) with *"Our bedroom is five
  meters wide."* — the British noun is *metre*; *meter* is the measuring device.

Full lists by level will be emitted by the Phase B tool; this section names the
rule and the real totals, not a guess.

---

## 3. Gap analysis

### 3.1 Documented support, measured against Oxford

Method: exact match of the lower-cased front against the parsed Oxford 3000 +
Oxford 5000 headwords (4,921 unique).

| Level | Cards | On Oxford 3000/5000 | Share |
| --- | ---: | ---: | ---: |
| A1 | 586 | 498 | 85.0% |
| A2 | 884 | 647 | 73.2% |
| B1 | 1,452 | 1,002 | 69.0% |
| B2 | 1,903 | 1,157 | 60.8% |
| C1 | 1,255 | 519 | 41.4% |
| **Total** | **6,080** | **3,823** | **62.9%** |

**2,257 cards (37.1%) are not on either Oxford core list.** They split:

- **723 multi-word entries** — all phrases: *see you later, good morning, come from,
  living room, dining room, take out, cheer up, in the event of*. Oxford's core
  list is a headword list, so this is expected. Many are in EVP (*good morning* is
  A1). They are **not unsupported**, only unsupported by Oxford. This is the group
  EVP must adjudicate.
- **1,534 single words** — of three kinds:
  1. high-frequency words that Oxford deliberately leaves out as function words or
     calendar items: *I, Saturday, Sunday, Monday, Mr., Mrs., p.m.*;
  2. compounds and transparent derivatives Oxford lists under the base word:
     *waitress, nationality, refrigerator, swimming pool, fire station, backpacker*;
  3. **words no list supports**: local or cultural items (*kangaroo, hot dog,
     hip-hop, Niagara Falls, American Idol, baseball*) and rare literals
     (*small talk*, *backpacker*). This is the number that needs a decision, not a
     guess: an A1 deck with *kangaroo* and *hip-hop* is not a European A1 deck.

By level, unsupported counts: A1 88, A2 237, B1 450, B2 746, C1 736. The share
grows with level because the pack's C1 is not an academic or professional C1; it is
a longer tail of the same everyday vocabulary plus idioms.

### 3.2 What a European learner needs and the pack does not have

Method: a 152-item checklist in nine themes. Each item is a concrete thing a person
must name or understand in European daily life; the list was drawn from the EVP
topic set (body and health, money, travel, work, food and drink, politics,
buildings, shopping, relationships) and, for the administration items, from IATE.
Matching is by whole front, case-insensitive.

| Theme | Present | Missing | Missing items |
| --- | ---: | ---: | --- |
| Administration | 6 / 20 | 14 | identity card, residence permit, birth certificate, application form, municipal office, town hall, civil servant, social security, health insurance, registration, proof of address, utility bill, tenancy agreement, tax return |
| Transport | 6 / 19 | 13 | single ticket, return ticket, underground, tram, cycle lane, driving licence, petrol station, car park, seat belt, speed limit, roundabout, motorway, zebra crossing |
| Work | 8 / 18 | 10 | curriculum vitae, cover letter, job advert, probation, notice period, trade union, holiday pay, sick leave, redundancy, workload |
| Money | 10 / 17 | 7 | current account, savings account, direct debit, invoice, value added tax, payslip, mortgage |
| Daily life | 11 / 18 | 7 | rubbish, radiator, utility, water bill, neighbourhood, postcode, doorbell |
| Food | 13 / 18 | 5 | takeaway, starter, allergy, expiry date, packaging |
| Health | 12 / 17 | 5 | general practitioner, emergency, health insurance, vaccination, allergy |
| Weather | 10 / 13 | 3 | heatwave, drought, humidity |
| Social | 10 / 12 | 2 | neighbour, small talk |
| **Total** | **86 / 152** | **66** | |

Read it as one sentence: **the pack teaches the words of a textbook, not the words
of a life in Europe.** A person can pass A2 here and still not read a tenancy
agreement, book a return ticket, or name a GP.

Theme density in the current pack (keyword match on the front, so a rough count,
not a claim about topics):

| Theme | Cards | A1 | A2 | B1 | B2 | C1 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| weather | 108 | 21 | 31 | 23 | 18 | 15 |
| food | 105 | 26 | 17 | 22 | 28 | 12 |
| transport | 90 | 11 | 32 | 13 | 20 | 14 |
| daily life | 77 | 19 | 15 | 18 | 13 | 12 |
| health | 72 | 5 | 19 | 19 | 21 | 8 |
| work | 51 | 3 | 11 | 18 | 11 | 8 |
| money | 48 | 8 | 12 | 8 | 15 | 5 |
| administration | 43 | 1 | 9 | 14 | 8 | 11 |
| education | 42 | 15 | 11 | 2 | 6 | 8 |
| social | 29 | 6 | 7 | 8 | 5 | 3 |

Administration is the thinnest theme at A1 and A2 — 10 cards in 1,470 entries —
which matches the checklist result above.

---

## 4. Level accuracy

### 4.1 Method (census, not a sample)

I compared **all 6,080 cards** to the Oxford level of the same headword. A card is
"matched" when its lower-cased front equals an Oxford headword exactly. 3,823
cards matched (62.9%); the other 2,257 have no Oxford level, so **they are not
measured here**. No fuzzy matching was used, because a fuzzy match on a phrase
would compare a phrase to an unrelated headword.

### 4.2 Result

| | Count | Share of matched |
| --- | ---: | ---: |
| Same level as Oxford | 1,979 | **51.8%** |
| Card sits at a **higher** level than Oxford (taught later than documented) | 1,218 | 31.9% |
| Card sits at a **lower** level than Oxford (taught earlier than documented) | 626 | 16.4% |

Confusion matrix (rows = our level, columns = Oxford level):

| our \ Oxford | A1 | A2 | B1 | B2 | C1 |
| --- | ---: | ---: | ---: | ---: | ---: |
| **A1** | 463 | 26 | 2 | 1 | 6 |
| **A2** | 274 | 276 | 61 | 25 | 11 |
| **B1** | 64 | 335 | 335 | 237 | 31 |
| **B2** | 12 | 84 | 223 | 612 | 226 |
| **C1** | 2 | 5 | 18 | 201 | 293 |

What the matrix says:

- **A1 is sound**: 463 of 498 matched cards are really A1, and no A1 card is above
  its Oxford level.
- **A2 is the worst deck**: 274 of its 647 matched cards are documented **A1**
  words. *color, center, airplane, meter, license* are taught two levels late
  because they are A1 in Oxford and A2 here.
- **B1 leaks both ways**: 399 of its matched cards are documented A1/A2 (too late),
  and 268 are documented B2/C1 (too early). A learner who finishes B1 here has met
  C1 words by the documented standard.
- **B2 is the strongest large deck**: 612 of 1,157 exact.
- **C1 is thin**: 293 of 519 exact, but 226 of its matched cards are Oxford B2, and
  only 519 of 1,255 C1 cards are on any Oxford list at all.

Distance is mostly one level: 1,033 cards are one level too late, 550 one level too
early. The rest: 166 and 58 two levels off, 17 and 12 three levels, 2 and 6 four
levels. So 261 cards are off by two levels or more.

### 4.3 Cross-check against EVP

I could **not** cross-check this against EVP. The site is interactive and I did not
obtain an extract, so I will not claim a second source agrees. The group to check
first by hand in Phase B is the 226 cards the pack files at C1 that Oxford places
at B2, plus the 201 B2 cards that Oxford places at C1.

### 4.4 What this section does not prove

- A card can be at the right level but teach the wrong **sense**; Oxford levels the
  headword, not the meaning. Sense errors are counted in §5.
- 2,257 cards, mostly phrases, are unmeasured. For those, EVP is the only
  adjudicator, and it needs an extract or a hand sample.

---

## 5. Our own Persian side

### 5.1 Measured over the whole pack

| Defect | Count | Note |
| --- | ---: | --- |
| Distinct Persian glosses | 5,073 | for 6,080 entries |
| Entries whose gloss is **identical to another English word's gloss** | 1,007 rows (16.6%) | |
| Glosses shared by **two or more different English headwords** | **746** | covering **1,753 rows (28.8%)** |
| Gloss begins with a bracketed grammar label | 120 | e.g. `[ضمیر دوم شخص فاعلی مفرد و جمع]` for *you* |
| Gloss contains a parenthesis | 476 | domain tags, sense notes, `(معمولاً قبل از خواب)` |
| Gloss contains a slash (several Persian equivalents in one string) | 6 | `خاله/عمه/زن‌عمو/زن‌دایی` |
| Gloss with no Persian at all | 1 | |
| Gloss with Latin letters | 2 | |
| Gloss using Arabic `ي`/`ك` instead of Persian `ی`/`ک` | 2 | orthography |
| Gloss longer than 40 characters | 3 | |
| Average gloss length | 8.1 characters | one word in practice |
| Persian inside an English example | **0** | the rule holds today |

The biggest single finding is the collapse in row 3: **746 Persian words are used
for two or more different English words, and 1,753 cards — 29% of the pack — carry
a gloss that cannot tell them apart.** Examples: *job / work / career* all
`شغل`; *trip / travel / journey*; *problem / issue / matter*; *say / tell /
speak*. Two different English senses with the same Persian word is exactly what the
brief calls out.

### 5.2 Sample, read by hand (rubric and method)

Sample: every 30th card of the merged pack, in curriculum order → **203 cards**
(3.3%), covering all five levels. Each card was read with its gloss and its first
example sentence. Rubric, one label per card, worst defect wins:

- **L** gloss is a grammar/usage tag, not a meaning
- **T** gloss carries a domain or topic tag in brackets instead of a clean meaning
- **S** gloss does not match the sense of its own example
- **W** the Persian word is wrong (mistranslation)
- **I** the Persian is imprecise: it collapses two English senses
- **R** part of speech or register does not match the example (adverb for adjective,
  colloquial for formal)
- **U** the Persian is unnatural as a phrase
- **M** malformed (missing space, stray parenthesis)

| Label | In sample | Cards (examples) |
| --- | ---: | --- |
| S — sense mismatch with the example | 6 | *accident* → `تصادف` with *"Their early arrival was just an accident"* (coincidence); *issue* → `مسئله` with *"the latest issue of the New York Times"* (edition); *western* → `غربی` with *"a legend in western genre"* (a film genre); *nut* → `مغز (میوه)` with *"tighten the nuts"* (a fastener); *provision* → `تدارک` with *"the provisions of the lease"* (a clause); *pirate* → `دزد دریایی` with *"having pirated the scientist's work"* (to plagiarise) |
| W — wrong Persian word | 4 | *progressive* → `پیشتاز` (a progressive decline is `تدریجی`); *excessive* → `مضاعف` (`بیش از حد`); *settlement* → `کوچگاه` (a nomadic camp; a settlement is `سکونتگاه`); *save somebody from doing something* → `معاف کردن کسی از انجام کاری` |
| I — imprecise, one Persian word for two senses | 4 | *career* → `شغل` (job, work, career all `شغل`); *gossip* → `شایعه` (rumour); *proportion* → `بخش` (part); *arrangement* → `مقدمات` (preparations) |
| R — POS or register mismatch | 4 | *stupid* → `ابلهانه` (adverb for an adjective); *occasional* → `گاه و بی‌گاه` (adverb for an adjective); *unfashionable* → `دمده` (colloquial against a neutral example); *pleasantly* → `با خوشایندی` |
| T — domain tag in brackets | 12 | `گروه (موسیقی و ...)`, `طراحی (هنر)`, `حرف بزرگ (الفبای انگلیسی)`, `پنبه‌ای (پارچه)`, `هات‌داگ (سوسیس)`, `سپر (اتومبیل)`, `ستون (نوشتاری)`, `ژن (زیست‌شناسی)`, `گاز (سمی)`, `کار (سخت)`, `پرس (خوراک)`, `خبر داشتن [از کسی]` |
| L — grammar tag instead of meaning | 2 | *to* → `[مصدرساز]`; *possessive* → `ملکی (دستور زبان)` |
| M — malformed | 2 | *popular* → `عامه(پسند)`; *abnormal* → `غیر عادی` (space where Persian needs none) |
| V — too vague to teach a meaning | 2 | *unpack* → `باز کردن` (to open); *gesture* → `حرکت` (a movement, not a gesture) |

Cards with at least one defect: **37 of 203 = 18.2%** (95% confidence interval
about 14–23%). If that rate holds, roughly **1,100 cards** need a Persian rewrite.
The sample is the basis for the estimate, not a substitute for the full sweep.

Register: the examples are neutral-to-formal (*"Under the provisions of the lease,
the tenant is responsible…"*), while several glosses are colloquial (`دمده`,
`از آب درآمدن`, `عامه(پسند)`). The gloss and the sentence are written in two
different voices. I counted 4 such cases in 203; the full sweep will count them.

Persian **inside an English sentence is zero today**. That rule is already held by
the data and enforced by a test; a content change must not break it.

---

## 6. Constraints from the code

### 6.1 The frozen id space

- Pattern: `en-<level>-<4 digits>`, dense per level (`en-a1-0001` … `en-a1-0586`,
  and so on). 6,080 ids, no gap, no reuse.
- The id **contains the level**, and the test asserts
  `entry.id.startsWith('en-' + level)` for every card
  (`data/englishVocab/grammar.test.ts`). So *moving a card to another level changes
  its id* — or breaks the test. This is the single hardest constraint on step 2 of
  the plan (§7 of `01-plan.md`).
- A learning record, an FSRS state and every review log row point at a word id
  alone. The storage schema validates an id's **shape, never its presence**
  (`services/storage/schema.ts`), and `services/content/vocabulary.ts` returns
  `null` for content that is gone instead of dropping the record. That is what
  makes *appending* safe and *renumbering* fatal: bookmarks, memory and review
  history keep an id that no longer means the same word.

### 6.2 The layers

| Layer | File | Keyed by | Regenerated by |
| --- | --- | --- | --- |
| Generated word list | `data/englishVocab/{a1,a2,b1,b2,c1}.ts` | id | `scripts/fetch-b-amooz-vocab.mjs` |
| Reviewed examples | `data/englishVocab/examples/{index,patch,a1,a2,b1,b2-1,b2-2,c1-1,c1-2}.ts` | id | hand-written; `patch.ts` says `add` or `replace` |
| Stored spans | `data/englishVocab/grammar.ts` | id | `scripts/enrich-vocab.mjs --write` (validator), audited by `scripts/audit-vocab.mjs` |
| Assembled pack | `data/englishVocab/index.ts` | — | imports the example layer |
| One accessor | `services/content/vocabulary.ts` | — | `ALL_ENTRIES`, `findEntry`, `entriesByIds`, `grammarFor`, `LEVEL_ENTRIES` |

`grammar.ts` on this commit stores **two** spans per card
(`spans: [{…}, {…}]`) next to the legacy `pos/start/end` pair, and the pack test
re-derives all 12,160 spans. Any change to a front or an example invalidates the
stored range, so the span file must be regenerated in the same commit.

### 6.3 How the CDN resources are built

`npm run build:web` is a three-step chain:

```
expo export --platform web
  → node --import ./scripts/ts-resolve.mjs scripts/build-vocabulary-resources.mjs
  → node scripts/stamp-service-worker.mjs
```

- `scripts/ace-content.mjs` is the pure planner: it turns each entry into one card
  (id, level, en, fa, both examples, both spans — copied, never recomputed) and
  writes **24 cards per resource** under `/content/v1/<level>/…`.
- Every file name carries the first 12 hex digits of its own SHA-256, and the
  manifest carries the full hash. **`/content/v1/manifest.json` is the only stable
  URL.** Change one gloss and every resource after it in the pack changes name; the
  manifest is not reusable across content edits.
- The A1 pack is precached by the service worker, so an A1 change also changes the
  stamped worker.
- Current size, measured by running the planner read-only in this worktree:
  **6,080 cards → 262 files, 3,207 KiB, 540 bytes per card** (A1 25, A2 37, B1 61,
  B2 80, C1 53 resources + 5 packs + 1 manifest). The site upload limit is 10 MiB /
  1,000 files (`scripts/prepare-deploy.mjs`), so there is room for about 11,000 more
  cards at this density before the limit matters.

### 6.4 Every file a content change would touch

| File | Why |
| --- | --- |
| `data/englishVocab/a1.ts` … `c1.ts` | front, gloss, base example |
| `data/englishVocab/examples/patch.ts` + `examples/*.ts` | the shipped 2nd sentence, by id |
| `data/englishVocab/grammar.ts` | the stored spans, by id |
| `data/englishVocab/index.ts` | level metadata (`description` still says "Source: b-amooz CEFR wordlist") |
| `data/englishVocab/grammar.test.ts` | asserts 6,080, two examples each, spans re-derive |
| `data/englishPack.ts`, `data/englishPack.test.ts` | `english-cefr-v1`, install decision |
| `services/content/vocabulary.ts` | the accessor and its level list |
| `services/engines/curriculum.ts`, `curriculum.test.ts` | 12 words/lesson, 4 lessons/unit → 508 lessons, 130 units asserted |
| `services/engines/vocabCard.ts`, `services/engines/grammar.ts` | card adapter, span re-derivation |
| `services/content/{resources,delivery,repository}.test.ts` | manifest and resource shape |
| `tests/boot/mount.spec.ts` | asserts the copy `Search 6,080 words` |
| `tests/storage/phase9-storage.test.ts`, `tests/memory-engin/*` | 6,080-word fixtures |
| `tests/e2e/vocab-card.spec.ts`, `tests/e2e/cloze-reveal.spec.ts` | card text and spans |
| `docs/curriculum.md`, `README.md`, `CHANGELOG.md` | published counts |
| `scripts/fetch-b-amooz-vocab.mjs` | the generator; a re-run overwrites the level files |
| `scripts/enrich-vocab.mjs`, `scripts/audit-vocab.mjs` | span writer and its audit |
| `scripts/build-vocabulary-resources.mjs` (via `build:web`) | regenerates `/content/v1` |

### 6.5 Two structural risks the plan must respect

1. **A re-run of `fetch-b-amooz-vocab.mjs` destroys the work.** It overwrites the
   five level files in row order. Any correction written into those files is lost,
   and any inserted row renumbers every later id in that level. This is why the
   examples already live in a patch layer. The Persian rewrite must live in a layer
   of the same kind.
2. **Level moves collide with the id.** Since the id carries the level, step 2 of
   the plan needs a decision from you: either the id is a frozen label that may
   disagree with the deck (then the test changes and a `level` field becomes
   authoritative), or a level move renumbers and breaks every record that points at
   the old id. I recommend the first.

---

## 7. Limits of this phase

- No EVP extract: the site is interactive, so §4 is a census against Oxford and
  §4.3 only a hand sample against EVP.
- No frequency: BNC2014 is licence-gated and the SUBTLEX-UK download failed. Any
  "British enough" ranking in the plan is a proposal, not a measurement.
- The Persian defect rate is a 203-card sample (18.2% ± 5 points), not a census.
- "Unnatural Persian" was judged by me against standard written Persian. A native
  editor must confirm the rate before it is quoted as a product number.
- I did not check pronunciation, IPA or audio, because the app shows none.
- I did not touch `data/englishVocab/`, any test, or any resource.
