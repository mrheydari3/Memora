# The European spelling pass

Phase B, step R1. Companion to `00-research.md`, `01-plan.md` and
`02-reference-table.md`.

---

## 1. The rule

**Default: British-based European English, in the European Commission's house
style.** Source: *English Style Guide*, European Commission, August 2025, §3 —
<https://commission.europa.eu/system/files/2023-11/styleguide_english_dgt_en.pdf>.

- **§3.1** "Follow standard Irish/British usage."
- **§3.2** "Use the -is- spelling. Both spellings are correct, but this rule is to
  be followed for the sake of consistency."
- **§3.4** "The -yse form is the only correct spelling for words such as *paralyse*
  and *analyse*."

In practice, on a card:

1. `-our` — *colour, favour, behaviour, honour, labour, neighbour*;
2. `-re` — *centre, theatre, metre, litre, fibre*;
3. `-ce` for the noun — *licence, defence, offence*; `-se` for the verb —
   *practise, license* (to grant a licence);
4. doubled `l` — *travelling, travelled, cancelled, labelled, modelling, fulfil*;
5. `-ise` and `-ise`-derived nouns — *organise, organisation, realise, realisation,
   criticise, summarise, specialise*;
6. `-yse` — *analyse*;
7. single words — *grey, jewellery, marvellous, skilful, moustache, pyjamas,
   aeroplane, aluminium, omelette, cosy, mum, maths, ageing, glamour, storey,
   tyre, kerb, plough, mould, sulphur, draught*;
8. **the American form is recorded as a variant and never shown** — `variants` on
   the entry, one entry in the reference table;
9. **never mixed inside one card** — if the headword is *colour*, no sentence on
   that card may say *color*.

---

## 2. What the pass changed

| Measure | Count |
| --- | ---: |
| Cards the layer touches | **159** |
| Headwords changed | **70** |
| Example sentences rewritten | **230** |
| Rules in the table (`spelling/rules.ts`) | 197 |
| Cards carrying a recorded American variant | 70 |
| Cards that needed only a sentence fix | 89 |
| Cards changed at A1 / A2 / B1 / B2 / C1 | 14 / 27 / 38 / 43 / 37 |

Against the research document: it found **49** fronts and **81** sentences with a
narrow matcher that tested base forms only. The pass used a wider matcher — every
inflection and derivation, whole-word — and found **70** headwords and **230**
sentences. The extra 21 headwords are derived forms the first matcher missed
(*favourite*, *colourful*, *organisation*, *neighbourhood*, *traveller*,
*realisation*, *civilisation*, *well-organised*, *self-centred*, *glamour*,
*greyish*, *privatise*, *reorganise*, *mesmerised*, *generalisation*,
*globalisation*, *industrialisation*), and the extra sentences are the cards whose
headword was never American but whose example used one (*city* → "in the centre",
*subject* → "my favourite subjects", *key* → "check your answers").

The ids did not change. The meanings did not change: a headword changed only to
its own British spelling, and a sentence changed only where the American form was
in it.

---

## 3. The decisions that a text rule cannot make

Eight cards needed a human decision, because the pair depends on the sense. In each
case the **Persian gloss decided the sense**, and both sentences were rewritten to
match it — the card teaches what its gloss says, not what a stray example showed.

| Id | Was | Now | Why |
| --- | --- | --- | --- |
| `en-a1-0372` | check | check (sentences only) | The gloss is *علامت زدن* (to examine/mark). "Just the check, please" was the restaurant bill, which is *cheque*. Both sentences now use the verb, so no British headword is American and no variant is needed. |
| `en-a1-0373` | practice | **practise** | The gloss is *تمرین کردن*, a verb. British: *practice* the noun, *practise* the verb. |
| `en-a2-0300` | meter | **metre** | The gloss is *متر*, the unit. British: *metre* the unit, *meter* the instrument. |
| `en-a2-0388` | driver's license | **driving licence** | The gloss is *گواهینامه رانندگی*. British English says *driving licence*, so this is a spelling **and** an idiom fix. |
| `en-a2-0426` | license | **licence** | The gloss is *گواهینامه*, a noun. British: *licence* the noun, *license* the verb. |
| `en-a2-0562` | program | **programme** | The gloss covers a TV or radio programme, and both examples were about one. *Program* stays a recorded variant for the computing sense, which the guide allows. |
| `en-a2-0705` | bicycle (sentences only) | bicycle | The headword was already British; the example said "a flat tire", which is *tyre*. |
| `en-b2-0791` | draft (sentences only) | draft | The headword is correct British for an outline (*پیش‌نویس*); the example was the current-of-air sense, which is *draught*. Both sentences now use the outline sense. |

---

## 4. What was deliberately left American

- **`program` and `disk` in computing.** The Commission's guide states these are
  normal British usage in information technology. Three cards keep them
  (*en-a2-0571*, *en-b2-1289* for software, *en-b1-0805* and *en-b1-1176* for
  disk space). `ALLOWED_AMERICAN` in `spelling/rules.ts` names them, and a test
  asserts the list is exactly those two.
- **`percent`.** A style preference, not a British/American spelling: Oxford
  accepts *percent* in British English, and the six cards that use it are not
  wrong. Changing it would also change a headword to a two-word form for a
  typographic reason. Recorded here rather than fixed.
- **`toward`, `jail`, `tire` (the verb), `whiskey`.** All valid British usage.
- **American words that are not spellings** — *apartment, elevator, truck,
  sidewalk, closet, faucet, drugstore, gasoline, eraser, cell phone, cookie,
  subway, movie, fall, resume*. These are a **lexical** choice, not an
  orthographic one, so they are outside this pass. They are listed in
  `01-plan.md` as step 5b.

---

## 5. How it is built

Three new files, one new layer:

| File | Role |
| --- | --- |
| `data/englishVocab/spelling/rules.ts` | The rule as data: 197 British→American pairs, the reverse map, the two allowed exceptions, and `findAmericanForms` |
| `data/englishVocab/spelling/patch.ts` | The 159 corrections, keyed by id: `headword`, `variants`, `examples` |
| `data/englishVocab/spelling/index.ts` | `applySpelling`, pure and id-keyed |
| `data/englishVocab/examples/index.ts` | Applies the examples layer, then the spelling layer, then stamps `level` |

**Why a layer and not an edit of the generated files.** `data/englishVocab/a1.ts`
… `c1.ts` are written by `scripts/fetch-b-amooz-vocab.mjs` and say "do not edit by
hand". A re-import overwrites them, so a correction written there is lost. The
examples layer already exists for the same reason. The spelling layer follows it:
one file to review, one file to audit, one file to revert, and a re-import cannot
undo it.

**Why the front changed in the layer, not in the source.** So the American form
stays visible as the recorded variant, and so the whole pass can be read as one
diff.

### Ripple

| File | Change |
| --- | --- |
| `data/englishVocab/index.ts` | `EnglishVocabEntry` gains `level` (required) and `variants`; the id contract is in the comment |
| `data/englishVocab/examples/index.ts` | Assembles examples → spelling → level |
| `data/englishVocab/grammar.ts` | 62 rows re-derived: every changed headword or sentence re-writes both stored spans |
| `data/englishVocab/grammar.test.ts` | Id test split into uniqueness + the frozen-space test; entries now carry `level` |
| `data/englishVocab/spelling.test.ts` | New: no American form on any card, the two exceptions, every patch applied |
| `services/content/vocabulary.ts` | Files a card by its `level` field, not by its id label; `LEVEL_CODES` exported |

Nothing in `components/`, `app/`, `theme/`, `motion/` or the stores changed. No
screen, logo, or Nocturne Focus token was touched.

---

## 6. The checks

| Check | Result |
| --- | --- |
| `npx tsc --noEmit` | clean |
| `data/englishVocab/spelling.test.ts` | 4 of 4 pass |
| `data/englishVocab/grammar.test.ts` | 9 of 9 pass, including both id tests |
| `scripts/enrich-vocab.mjs --write` | 0 rows need attention: every headword still appears in both sentences, no duplicate sentence, no Persian in an example |
| Spans | 6,080 rows, 12,160 spans, every one re-derived from its sentence |
| Resources | `npm run build:web` → **262 files**, unchanged in count |
| Full suite | see the pull request checks |

The sentence rule matters here: the spelling pass rewrote 230 sentences, and the
coverage test re-derives every stored span from the new text. A rewritten sentence
that no longer mentions its headword fails the build, which is how the bicycle
card's second sentence was caught and fixed (*"I had to change the bicycle tyre
before we left."*).
