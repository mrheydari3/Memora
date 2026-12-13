# 5.0.10 — Practice is nine rows again

| | |
| --- | --- |
| Gates | tsc 0 · design 0 · unit **877** · surfaces 16 · fixtures 13 · engine 169 · build 0 · boot 37 · sweep **288 route runs, 0 findings** · dev e2e **392** |
| Live | https://memora-hazel-nine.vercel.app |

Hadi sent a screenshot of the Practice screen and said the layout was better
before. He meant 4.4, before the 5.0 redesign put the modes in a tile grid under a
hero card. This release puts the rows back and keeps everything 5.0 added around
them.

## What went

- The "Choose an exercise" hero card: the title and the line "Words on this
  device. Practice never changes the schedule." The page title "Practice" and the
  "N to work on" counter stay as the header, where they were before.
- The one full-width "recommended mode" card.
- The 2 × 5 tile grid. Eight modes were half-width tiles with no instruction, and
  the ninth was a wide card.

## What came back

Nine full-width rows, one under the other, in the 4.4 order: Quick Recall,
Reverse Recall, Spelling, Listening, Word Matching, Fill in the Blank, Speed
Challenge, Difficult Words, Mixed Practice.

Each row is one button, at least 56 px tall and the full width of the content
column: the mode's icon on the left, its title, and its one-line instruction
under the title. A row that opens another place carries a chevron — Listening
without speech opens Speech settings. The other rows start the mode in place, so
they carry no chevron and no second control.

Words, icons, colours, type and radii are the 5.0 ones. The scope chips, the
conflict choice, every disabled state and Recent sessions are unchanged.

## What did not change

- The scope row (All · A1 · A2 · B1 · B2 · C1) sits directly under the title, the
  same control in the same place. It was not sticky in 5.0.9 and it is not sticky
  now; nothing was added.
- The open-session conflict choice, the notice for a mode that cannot build a
  run, and every route out of the page.
- `/session`, the engine, the word list, the design system and the logo.

## Tests

One layout test was replaced, because it described the deleted grid:

- `tests/e2e/phase4-learn-find-save.spec.ts` — *Practice: all nine modes are on
  screen without a scroll at 390 × 844* is now *Practice: nine modes are
  full-width rows in one column*. The old test required all nine tiles above the
  fold, which is a property of the grid and cannot hold for nine rows. The new
  test checks what the rows are: nine buttons, one per mode, each the width of the
  content column (not half of it), all in one column in order, each at least
  56 px tall, each showing its title and its instruction, and nothing above the
  first row carrying the old hero text. It fails on 5.0.9 (the hero text is still
  there and the tiles are half-width) and passes here.

Two lines that named the hero were updated, not removed:

- `tests/e2e/startup.spec.ts` waits for "Quick Recall" instead of "Choose an
  exercise" after hydration — the same assertion about a mounted page, on the
  text that page now shows.

The skeleton guard keeps its rule and changes only its subject:

- `tests/e2e/phase1b-skeletons.spec.ts` measures the Practice route's first box
  and requires the skeleton to match it within 4 px. The first box is now the
  scope chip row, so `HERO_BOX.practice` is 44 px at 390 and 94 px at 320 (the
  chips take two lines there), and the skeleton draws that row. Measured: 44 → 44
  at 390, 94 → 94 at 320.

Every behaviour test is untouched: one control per mode, its destination, the
Speech state, the conflict choice, the 44 px targets and the axe checks.

Screenshots (WebKit, whole page): `before.png` (5.0.9 in production, 393 × 852),
`after.png` (this build, 393 × 852), `after-320.png` (320 px). The tab bar is
fixed, so a whole-page capture shows it where it sits on the first screen; the
rows continue under it.

## Shipped

| | |
| --- | --- |
| Branch | `release/5.0.10` |
| PR | [#81](https://github.com/mrheydari3/Memora/pull/81) — 13 of 13 checks green (`b57b6ee`) |
| Merge | `7625910` (merge commit, `main`) |
| Deployment | `dpl_7w6BoGuLWtN2cUYVWkTzvxrF688V` — READY, PROMOTED to production |
| Routes | `/` `/practice` `/session` `/settings` — 200 |
| Live read | Settings, WebKit, 393 × 852: "5.0.10" |
| Live layout | `/practice`, WebKit: 9 mode buttons, one width (353 px of 353), no "Choose an exercise" text |

## Also here

The engine message at the top of the screenshots is the seeded test library's
own state ("12 of 40 words cannot be rebuilt"), not part of this change.
