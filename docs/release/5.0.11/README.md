# 5.0.11 — The course stops following the alphabet

| | |
| --- | --- |
| Gates | tsc 0 · design 0 · unit **877** · surfaces 16 · fixtures 13 · engine 169 · build 0 · boot 37 · sweep **288 route runs, 0 findings** · e2e **392** |
| Live | https://memora-hazel-nine.vercel.app |

Hadi wrote: *"I do not know, but I think everywhere it only comes by the
alphabet. For example, for some days my review cards only start with a."* He was
right, and he was right about why.

## 1. How a new word was chosen — confirmed, and the cause was one step deeper

The picker was not the fault. `pickNextLesson` takes the first lesson of the
stored level that has no `completedAt`, and `buildLessonSteps` walks that
lesson's
`wordIds` in order. Both already read the course.

The course was alphabetical. `data/englishVocab/a1.ts` … `c1.ts` are filed A–Z
(the ids were minted from the word text in R3), `buildVocabulary` keeps that
order, and `buildLevel` cut lessons as consecutive slices of it. Measured on the
pack as 5.0.10 shipped it:

- A1 has 929 words; **51 of them begin with "a"** — four whole lessons.
- Lesson 1 was `a, about, above, across, action, activity, actor, actress, add,
  address, adult, advice`.
- So a fresh device met nothing but "a" for four lessons, and its review cards
  for those days were "a" cards, because they were the only words it had.

## 2. The review queue — a real ordering fault in the ties

`reviewQueue` sorted by due date only. Two words can share a due second: a
lesson introduces twelve of them back to back. When the dates were equal, the
order came from `Object.entries(state.memory)`, which is the order the stored
object was built in — the word id, which is the word text. So even a queue with
mixed words came back in alphabet order for the ties.

The queue now sorts by due date, earliest first, and breaks a tie with the
course's position (level, lesson, place inside the lesson), then with the id only
for a word the pack no longer holds. Nothing reads a clock, a random source or
the key order.

## 3. Lists on screen, one by one

| List | Order today | On purpose? | Seen by Hadi? |
| --- | --- | --- | --- |
| Dictionary (`/dictionary`) | Alphabetical: `ALL_ENTRIES`, level by level | Yes. It is a dictionary and the box is a search box; A–Z is what that screen promises | Yes, 50 rows a page |
| Saved words (`/saved`) | The order he saved them | Yes | Yes |
| Deck and folder shelf | `librarySort`, default Manual; "Name" is an optional sort he picks, labelled "Alphabetical, A to Z" | Yes, and it says so | Yes |
| Lessons in a level / unit | Lesson 1, 2, 3… — course order | Yes | Yes |
| Words inside a lesson | The lesson's own order | Yes; this is the order the session introduces them in | Yes, as "Words 1–12" |

So only one list was wrong: the lesson order, which was alphabetical by
accident. The dictionary stays alphabetical because that is what a dictionary
is, and the label on the deck sort already says so.

## What changed

- `services/engines/curriculum.ts` — new `learningOrder(words)`: one word per
  starting letter per turn, letters A–Z, deterministic and pure. `buildLevel`
  cuts lessons from that order. `level.words` is untouched, so `ALL_WORDS`, the
  dictionary and every id-indexed lookup read exactly what they read before.
  New `curriculumRank(id)` answers "where is this word in the course".
- `services/engines/session.ts` — `reviewQueue` breaks a due tie with
  `curriculumRank`, never with the text or the key order.
- `services/content/useContentPrefetch.ts` — the offline cache asked for one run
  of at most five 24-card resources per page, which covered the 100-card target
  because the target used to be one block of a level. A lesson now mixes
  starting letters, so its words sit in several ranges: the 100 ranked cards
  span 22 resources (129 KB, measured). The page asks for at most six runs in a
  row instead, idly, and stops when nothing is wanted. The run's own budget (five
  resources, 64 KB) is unchanged.
- Nothing else. No word is renumbered, no record is rewritten, no due date, no
  count and no scheduler changes.

A1 Lesson 1 is now `a, baby, cafe, dad, each, face, game, hair, I, jacket, keep,
land`; Lesson 2 is `machine, number, object, page, quarter, radio, sad, table,
umbrella, vacation, wait, yeah`; Lesson 3 returns to `about, back, cake…`. The
first four lessons hold 24 different starting letters between them.

## Tests

Added, all in the two engine suites:

- `curriculum.test.ts` — *a level opens with a spread of starting letters, not one
  letter twelve times*: every level's first lesson holds at least six starting
  letters, and A1's holds more than one. **Fails on 5.0.10** (one letter).
- `curriculum.test.ts` — *the teaching order changes the lessons only*: the same
  words in the same lessons, the pack order unchanged, and A1's first lesson is
  no longer the pack's first twelve words. **Fails on 5.0.10.**
- `session.test.ts` — *a due-date tie falls to curriculum order, not to the id or
  the store order*: "land" (lesson 1, `en-a1-0417`) against "about" (lesson 3,
  `en-a1-0002`), same due second, both insertion orders. **Fails on 5.0.10.**
- `session.test.ts` — *the due queue returns the earliest-due word first, whatever
  its text*: the word that waited longest sorts last by its text. Passes on
  5.0.10 too; the rule was already right and this pins it.
- `session.test.ts` — *a lesson introduces its words in lesson order even when
  their ids read alphabetically*: a three-word fixture whose ids ascend with the
  text and whose lesson order is reversed. Passes on 5.0.10 too — the step
  builder was never the fault; it now protects the order the new lesson cut
  depends on.

No test asserted the alphabetical lesson order, so none was deleted. Two tests in
`services/content/prefetch.test.ts` were rewritten, because they encoded a
property of the old cut and not the rule they were written to protect:

- *a store that already holds the ranked cards costs one read and no request*
  assumed one prefetch run fetches every ranked card. It fetched the resources
  under the next lesson's words, which used to be one contiguous block; a lesson
  now mixes letters, so its words span several resource ranges and one run (five
  resources) cannot hold them all. The test now fills the device in bounded runs
  and still proves the next run reads nothing: the rule it protects is
  unchanged.
- *a resource that fails stops the run before the write* named
  `MANIFEST.levels[0].resources[1]`, a resource the run no longer requests first.
  It now names the second resource the ranking will actually plan, so it fails
  the run where the run really goes.

Two e2e tests named a word from the old cut, and were updated for the same
reason — they protected the flow, not the words in it:

- `tests/e2e/flows.spec.ts` — *lesson: introduction advances, recall keeps the
  fixed 12-recall denominator* expected the gloss «هر دو», which was lesson 9's
  first word. It now reads the opener's gloss from the course itself, so the
  test still proves the meaning is revealed, whatever the lesson holds.
- `tests/e2e/baseline.spec.ts` — *one lesson stores the lesson record…* is a
  snapshot, and the snapshot moves because the lesson's words move. It now
  records lesson 10, chosen because none of the seeded 40 words is in it: a
  pre-seeded word carries a 20-day stability, FSRS fuzzes an interval above 2.5
  days, and the same flow then stored a different day count on every run.
  `tests/e2e/baseline/lesson.json` is regenerated from that run.

The three new tests that fail on 5.0.10 were run against the old behaviour by
putting `const taught = words` and the due-only sort back for one run: 3 failed.
All pass here.

Two cross-browser e2e tests failed on the first CI run of this branch, and they
were right: *a pressed-down quota sweeps in order* and *the count follows the
store* both wait for the store to hold 100 cards after one idle run, and it held
60. That is the prefetch fill above — the tests were correct and the product
changed, not the tests. With the fill in place both pass on Chromium and WebKit,
and so does the cross-browser audit (48 routes, 0 findings in both engines).

## Screenshots

`before.png` (live 5.0.10) and `after.png` (this build), WebKit, 393 × 852,
whole page, same device state: 24 introduced words, **all due in the same
second**, `/review`.

- Before: `a, about, above, across, action` — the id order, one letter.
- After: `a, baby, cafe, land, machine` — the course order.

The notice at the top ("24 of 24 words cannot be rebuilt from their answers") is
the seed's own state, not this change.

## Shipped

| | |
| --- | --- |
| Branch | `release/5.0.11` |
| PR | [#82](https://github.com/mrheydari3/Memora/pull/82) — 13 of 13 checks green on `76e1fab` |
| Merge | `ab7d261` (merge commit, `main`) |
| Deployment | `dpl_J7BzFxED9ajuSedJ1e1mHTWpwN25` — READY, PROMOTED to production |
| Routes | `/` `/practice` `/session` `/settings` — 200 |
| Live version | Settings, WebKit, 393 × 852: "5.0.11" |

### Gates after the prefetch fix

tsc 0 · design 0 · unit **877** · surfaces 16 · fixtures 13 · engine 169 · build
0 · boot 37 · sweep **288 route runs, 0 findings** · cross-browser specs **20 of
20 on Chromium and WebKit**, audit **48 routes, 0 findings in both engines**.

One number is not local: the full Chromium suite runs about 27 minutes here and
the run was cut twice by the session's time budget, at 263 of 392 with no
failure. Both CI e2e jobs — *e2e (dev server)* and *e2e (production export)* —
ran the same 392 tests green on `76e1fab`, which is the commit that merged. The
local suite also passed 392 of 392 on `c284530`, the commit before the prefetch
fix.
