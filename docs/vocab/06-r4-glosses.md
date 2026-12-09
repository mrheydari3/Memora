# R4 — the Persian gloss rewrite

R4 rewrites the Persian gloss of the 1,119 provisional cards from R3 and nothing
else. The four examples below are the shape of the change:

| id | card | before | after |
| --- | --- | --- | --- |
| `en-c1-0408` | drone | پهپاد؛ زنبور نر | زنبور نر |
| `en-a1-0206` | boot | چکمه؛ صندوق عقب | صندوق عقب |
| `en-b2-0243` | frequency | بسامد؛ فراوانی | بسامد |
| `en-c1-0056` | allocation | تخصیص؛ اختصاص | تخصیص |

The rewrite takes the sense the card's own example teaches, not the first
dictionary sense. `boot` is the luggage space because the A1 example is about a
car; `mouse` is ماوس because the example is about the computer device; `post`
is تیر because the example is about a fence.

## Where the layer lives

`data/englishVocab/glosses/`, next to `data/englishVocab/spelling/`, in nine
slices plus `index.ts`:

- `a1.ts`, `a2.ts`, `b1.ts` (one map per level),
- `b2-1.ts`, `b2-2.ts`, `c1-1.ts` … `c1-4.ts` (the larger levels split only so
  the files stay readable),
- `index.ts`: `GLOSS_PATCHES` (all slices merged) and `applyGloss`.

`applyGloss` runs in `data/englishVocab/examples/index.ts` after
`mergeExamples` and `applySpelling`, once, for every consumer. Each entry is
keyed by the frozen id and holds only the gloss; no generated file is copied. A
regenerated base keeps the patch, an unknown id cannot be added, and an id the
layer does not name cannot change.

`glosses.test.ts` fails on any of these:

- a provisional id with no entry, or an entry that is not in the CSV list,
- an entry whose card does not show the rewritten gloss,
- a non-provisional card whose gloss moved,
- a gloss that is empty, padded, Latin, multi-sense (`؛` / `;`), bracketed,
  double-spaced, or starts with a grammar label,
- Persian inside an English example.

## Counts

| Level | Cards rewritten |
| --- | --- |
| A1 | 38 |
| A2 | 60 |
| B1 | 60 |
| B2 | 226 |
| C1 | 735 |
| **Total** | **1,119** |

The other 4,627 cards are untouched; the test checks every one of them against
the generated back.

## Duplicates that stay

Within the 1,119 rewritten cards, **49 cards share 24 glosses**. They stay
because the English pair really is one Persian word (or one word with two
senses that Persian names the same way). The previous R3 glosses made these
pairs look distinct by piling senses together with `؛`, which is the defect R4
removes.

| Persian | English cards |
| --- | --- |
| ویژگی | characteristic, trait, attribute |
| مرتبط | connected, associated |
| مدیر | manager, administrator |
| نامزد | engaged, nominee |
| گرمایش | heating, warming |
| شهرداری | town hall, municipal office |
| شرایط | circumstance, set-up |
| هسته | core, pit |
| کلاهبرداری | fraud, scam |
| بازی | gaming, fixture |
| رفیق | mate, buddy |
| تقویت کردن | strengthen, bolster |
| ادعا کردن | allege, contend |
| اصلاح کردن | amend, reform |
| جذاب | appealing, engaging |
| ادعا | assertion, contention |
| نقض | breach, violation |
| قطعه | chunk, segment |
| تکمیل کردن | complement, supplement |
| پیاپی | consecutive, successive |
| بازداشت | custody, detention |
| آغاز کردن | embark, initiate |
| در بر گرفتن | encompass, span |
| پرسیدن | enquire, query |

Across the whole 5,746-card pack, shared glosses now cover 1,752 cards in 742
groups (before R4: 1,564 cards in 667 groups). The rise is the point: the
rewritten cards now have one short gloss instead of a `؛` list, so a card that
means پزشک now says پزشک and can meet another پزشک. The two sides are not
similar in kind — before, most "duplicates" were different senses of the same
multi-sense string; now they are true synonyms. The remaining 4,627 cards keep
their old multi-sense glosses because R4 may not touch them.

## Entries I was not sure about

| id | card | gloss | why |
| --- | --- | --- | --- |
| `en-c1-0408` | drone | زنبور نر | the example is the male bee, not the aircraft |
| `en-c1-1010` | sake | ساکه | a loanword; the drink, not the Japanese rice wine in general |
| `en-c1-0556` | handling | مراقبت | the example is horse handling, not package handling |
| `en-c1-0864` | practitioner | طبیب | the example is a general practitioner, but `general practitioner` has its own card |
| `en-c1-1201` | trustee | امین | legal trustee; امین is the closest single word |
| `en-c1-1034` | set-up | شرایط | the example is a new working set-up, not a device set-up |
| `en-c1-1254` | weed | علف هرز | the example uses the slang for cannabis; the literal gloss was kept |
| `en-c1-0517` | franchise | حق امتیاز | a restaurant franchise, not the voting franchise |
| `en-c1-1055` | snap | تلق | the example is the sound of a bracelet breaking |
| `en-c1-1277` | notice period | مهلت اطلاع | a contract term; no shorter standard Persian noun |
| `en-c1-1153` | tenure | استخدام دائم | academic tenure; the property sense is not this card |
| `en-b2-0243` | frequency | بسامد | measured rate; فراوانی now belongs to `abundance` |
| `en-c1-0652` | invoke | فراخواندن | the example is invoking the gods, not invoking a function |
| `en-c1-0506` | flourish | حرکت نمایشی | the noun in "with a flourish", not the verb |

## English examples

The two examples of each card are the R3-reviewed layer and were not rewritten
in R4; the card's example still fixes the sense, which is why the gloss can be
one word. British English is still the default and American forms stay recorded
in `variants`, never mixed into the visible sentence.

## Verification

The gate record, pack hash and live checks are in `05-apply.md`.
