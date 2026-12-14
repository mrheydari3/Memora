# 5.0.7 — one line in the header, no hole above the ratings

| | |
| --- | --- |
| Gates | tsc 0 · design 0 · unit **877** · surfaces 16 · fixtures 13 · engine 169 · build 0 · boot 37 · sweep **288 route runs, 0 findings** · dev e2e **388** |

Hadi sent a screenshot from his iPhone — 393 × 852, installed PWA — with two
places marked. Above the progress meter, the three items of the session header
did not line up. Under the card, a wide black band sat between the card and the
rating bar.

Measured on the built app in WebKit at 393 × 852, before this release:

| | Before | After |
| --- | --- | --- |
| Header: heights of the three items | 27 px, 17 px, 17 px | 17 px, 17 px, 17 px |
| Header: text tops | the marker's text sat 5 px lower | one line, ±0 px |
| Card bottom → rating bar | 66 px | 12 px |

## Fix A — why the header did not line up

The row was three boxes in a flex row with no vertical rule: a label group, a
`Tag` and a counter.

- `Tag` carried `paddingVertical: 5`, so the Resumed marker was a 27 px chip
  beside two 17 px caption lines. Its own text was centred inside that chip, so
  its baseline sat about 5 px below the other two.
- The row set `justifyContent: 'space-between'` and no `alignItems`, so the three
  boxes did not even share an alignment: the counter stretched, the chip kept its
  own height, and the label group was free to wrap at 200 % text, which put a
  second line on a row that should be one.

The row is now `alignItems: 'center'` with one 8 px gap, and all three items are
caption lines. The marker is a quiet wash behind its own text (`fills.tile`,
`radii.pill`, horizontal padding only), so its box is the caption's line box and
its text cannot sit high or low. No wrapping at normal text: the scope truncates
with an ellipsis, the kind keeps its words, and the counter keeps its width, so
"10 of 34" is always whole. All three words are unchanged, and all three items
stay.

At large text the row wraps instead of truncating. A 200 % reader has no single
line to keep, and cutting a word out of the scope would lose content (WCAG
1.4.4); `phase13.spec.ts` asserts exactly that, and it caught the first attempt
at this row, which ellipsised "All levels" at 200 % on a 390 px screen.

## Fix B — why there was a hole

The dock under a revealed rating card held an empty note slot. On a rating step
the note is the guidance before the reveal ("Say the meaning to yourself, then
reveal.") and nothing after it, so the slot reserved 40 px for a line that never
came — plus the dock's 8 px top padding and its 6 px row gap. With the stage's
12 px block gap that made 66 px of empty screen between the card's edge and the
rating bar.

`SessionDock` now takes `reserveNote`, and a revealed rating card passes false:
the empty slot takes no room and no gap, and the dock's own minimum drops by
exactly that. The dock is anchored at the bottom and its content is pushed to
the end, so the rating bar does not move: the card grows into the 54 px the slot
gave up, and the gap between the card's edge and the bar is the screen's normal
12 px block gap. Every other step keeps the reserved line, because that is where
its verdict or guidance lands — an answer still cannot move the action under it.

Nothing inside the card is stretched, centred or re-ordered: the card's content
starts where it started and the card simply ends where the page says it should.

## Evidence

Before — the header (the marker is a taller chip, its text 5 px low) and the
review card, with the empty band above the ratings:

![Header before 5.0.7](before-header.png)

![Review before 5.0.7](before-review.png)

After — one line in the header, and the card one block gap above the rating bar:

![Header after 5.0.7](after-header.png)

![Review after 5.0.7](after-review.png)

`tests/e2e/session-alignment.spec.ts` (Chromium and WebKit):

- the three header items share one baseline and one height within 1 px at 320 px
  and at 393 px, with the same font size and line height, the row never taller
  than one caption line, the counter whole, and the scope ellipsised only at
  320 px;
- on a revealed review card at 393 × 852 the gap between the card's bottom edge
  and the rating bar is 12 px ± 2, the empty note slot measures 0 px, and the bar
  keeps its place at the bottom, above the safe area;
- a long card on a 640 px screen keeps that gap and still scrolls inside itself;
  a level session keeps its card one block gap above its dock, before and after
  the reveal, with no sideways overflow.

With the two source files reverted to 5.0.6, the spec fails 4 of 5 — both header
widths and both gap checks — and passes the level-session case, which was already
correct. No existing test was removed, skipped or loosened.

## Shipped

| | |
| --- | --- |
| Branch | `release/5.0.7` |
| PR | [#78](https://github.com/mrheydari3/Memora/pull/78) — CI run 240, 12 of 12 jobs green |
| Merge | `dc541cd` on `main` |
| Deployment | `dpl_HWGyBJwHKMisdk18iJJjMaV444vx`, promoted to production, READY |
| Status | `/` 200, `/session` 200, `/settings` 200 |
| Live version | 5.0.7 |

Read on the live site in WebKit at 393 × 852: all three header items at top 72,
height 17, glyphs 73.2–87.8, 12 px font, 17 px line height; on a revealed review
card the card ends at 750 and the rating bar starts at 762 — 12 px, the block gap.
