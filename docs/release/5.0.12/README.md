# 5.0.12 — Practice rows of one height, icons on the row, last row clear of the bar

| | |
| --- | --- |
| Gates | tsc 0 · design 0 · unit **878** · surfaces 16 · fixtures 13 · engine 169 · build 0 · boot 37 · sweep **288 route runs, 0 findings** · e2e **393** (CI, both jobs) |
| Live | https://memora-hazel-nine.vercel.app |

Hadi wrote: *"استایل قسمت practice هم مشکل داره"* — the Practice screen's style
is wrong. Three defects, all of them visible only where an instruction runs to
two lines: Quick Recall, Reverse Recall, Listening and Speed Challenge.

Measured on 5.0.11 at 393 × 852 on WebKit, before this release:

| Row | Height | Icon centre − row centre |
| --- | --- | --- |
| Quick Recall (two lines) | 76 px | 0 |
| Reverse Recall (two lines) | 76 px | 0 |
| Spelling (one line) | 59 px | 0 |
| Listening (two lines) | 76 px | 0 |
| Word Matching (one line) | 59 px | 0 |
| Fill in the Blank (one line) | 59 px | 0 |
| Speed Challenge (two lines) | 76 px | 0 |
| Difficult Words (one line) | 59 px | 0 |
| Mixed Practice (one line) | 59 px | 0 |

So the height defect was real and reproduced: two heights, 76 and 59. The icon
defect did **not** reproduce in a browser — every leading icon was already
exactly on its row's centre — and no code change was needed to keep it there;
the new fixed icon box makes that arithmetic structural instead of incidental,
and the test now holds it. The bar defect reproduced only as a shortfall:
the shell reserved 112 px of tail from the dock's token (68 px), while the bar is
drawn 70 px tall and, on a phone, sits a home indicator above the screen's
bottom edge. With no safe area (a browser tab) nothing was hidden; with a 34 pt
indicator the reservation falls about 4 px short of the bar plus the indicator
(70 + 34 + 20 = 124 against 112), which is the row Hadi saw under the bar.

## What changed

- `app/(tabs)/practice.tsx` — `ModeRow` reserves two caption lines
  (`typography.caption.lineHeight × 2` = 34 px) on every row and clamps the
  instruction at two lines, so nine descriptions of different lengths make nine
  rows of one height. The leading icon sits in a fixed `iconSize.md` box centred
  on the row, and the text block is centred beside it.
- `app/(tabs)/practice.tsx` — the page measures the dock it actually gets
  (`hooks/useTabBarHeight`, web) and adds the safe area, then passes the total as
  `bottomClearance`. One gutter step follows the last row.
- `services/viewport.ts` — new `dockClearance(barHeight, safeArea, gap)`, the rule
  in one place and one line.
- `components/Screen.tsx`, `components/v4/index.tsx` — an optional
  `bottomClearance` prop: the shell's figure is a floor and a route can raise it.
  Its default is 0, so Today, Learn, You, Session and every other screen render
  byte-identically.
- `hooks/useTabBarHeight.ts` — new: the dock's drawn height, measured from
  `[role="tablist"]` on web, the token on native.

Nothing else: no engine, no scheduler, no stored record, no word id, no row
order, no wording, no logo, no other screen.

## Tests

Added:

- `tests/e2e/phase4-learn-find-save.spec.ts` — *Practice rows: one height,
  centred icons, and a last row that clears the dock*: at 393 × 852, nine rows,
  a height spread of at most 1 px across the two-line and one-line rows, every
  icon's centre within 1 px of its row's centre, and the last row's bottom at
  least 8 px above the dock's top once the page is scrolled to its end. **Fails
  on 5.0.11** on the first assertion (`Quick Recall 76 … Spelling 59 …`).
- `services/viewport.test.ts` — *the dock clearance is the drawn bar, the safe
  area and one gutter step*: a browser tab (70 + 0 + 20 = 90) against a phone
  (70 + 34 + 20 = 124), the two cases differing by exactly the inset, and a
  negative measurement never producing a negative box.

The existing row test (nine full-width rows, one column, title and instruction
per row) still passes unchanged.

## Screenshots

- `practice.png` — Practice at 393 × 852, WebKit, full page, four two-line
  instructions. All nine rows measure 76 px; every icon centre equals its row
  centre.
- `practice-end.png` — the same page scrolled to its end: the last row and the
  Recent sessions block finish above the dock.

The dock is `position: absolute`, so in the full-page capture it is drawn over
the middle of the page — an artefact of capturing more than one viewport, not a
layout fault. The viewport-sized `practice-end.png` is the honest view.

## Shipped

| | |
| --- | --- |
| Branch | `release/5.0.12` |
| PR | [#83](https://github.com/mrheydari3/Memora/pull/83) — 13 of 13 checks green on `1f6fa76` |
| Merge | `269348a` (merge commit, `main`) |
| Deployment | `dpl_EKJFsfPB2HxxAnCq4jv3NkD3Aqjy` — READY, PROMOTED to production |
| Routes | `/` `/practice` `/session` `/settings` — 200 |
| Live version | Settings, WebKit, 393 × 852: "5.0.12" |
| Live Practice | WebKit, 393 × 852: nine rows, all 76 px, every icon centre equal to its row centre |

## Gates after the fix

tsc 0 · design 0 (92 files) · unit **878** · surfaces 16 · fixtures 13 · engine 169
· build 0 · boot **37** · sweep **288 route runs, 0 findings** · cross-browser specs
**20 of 20 on Chromium and WebKit** · e2e **393 tests in 49 files** (run by CI: *e2e
(dev server)* and *e2e (production export)*, both green on `1f6fa76`; the same 393
tests are what CI counted locally — the local full suite takes about 27 minutes
and was not re-run here, so the number comes from CI).

The route audit (`scripts/cross-browser.mjs`) was started against the local
export and outran the call's time budget; the sweep's own WebKit pass covers the
same 24 routes at five widths, all 0 findings, and the CI *cross-browser
(chromium, webkit)* job passed on the same commit.
