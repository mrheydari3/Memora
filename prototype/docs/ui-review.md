# UI review — visual pass over every screen

A design review of the running prototype, done by looking at it rather than measuring it. Sixty
screenshots were captured with a seeded, content-heavy learner (C1, 36-day streak, 40 due, saved
words, weak words) at **390, 768 and 1440** into `/tmp/memora-visual` by `npm run verify:visual`.

Screens reviewed: Home, Learn, Level, Review, Practice, Profile, Statistics, Achievements, Streak,
Dictionary, Word details, Settings, Backup, Onboarding, Gallery, lesson session (hidden + revealed),
review session (hidden + revealed), results.

## 1. The finding that mattered most

**The palette was not resolving at all.** `vite.config.ts` emitted colour roles as `--m-primary` while
every rule and screen read `--m-color-primary`, and camelCase state keys produced `--m-state--review`
(a doubled hyphen). About 120 declarations — primary buttons, text roles, borders, chart fills, donut
segments, legend dots, state chips — were silently invalid and fell back to inherited or transparent
values.

The app still "worked", which is exactly why measuring alone missed it: no overflow, no axe violation,
no console error. It looked like a competent grey template instead of Nocturne Focus. Fixed in the
generator (one kebab-case rule and the documented `--m-color-*` name), so the identity is now the one
in `theme/palette.js` — no new colour was introduced.

## 2. Findings and fixes

| # | Screen / area | Finding | Fix |
| --- | --- | --- | --- |
| 1 | Global | Palette unresolved (see above): flat greys, invisible chart geometry | Generator emits `--m-color-*` and a hyphen-safe kebab; state colours resolve |
| 2 | Streak | Calendar collapsed into a single column (its `.heat` CSS had been removed with an unused component), no weekday header, "today" computed in UTC | Grid restored with `clamp()` cell height, Monday-first header added, local day key used |
| 3 | Statistics / Review / Home | Bars, forecast line and legend dots invisible (same token bug); activity bars had no values; SVG labels shrank to ~6px at 390 | Tokens fixed; counts added above bars; forecast labels moved into HTML so they stay legible |
| 4 | Dictionary | Three filter rows stacked at 390 ("Saved" orphaned on its own line); C1 chip off-screen | Level and status chips are one-line horizontal scrollers; all six level chips now fit at 390 |
| 5 | Dictionary | Browse rows were 112px tall with the level and name on separate lines — five levels filled two screens | One-line 54px rows: badge, name, progress, chevron |
| 6 | Word details | "More from this lesson" and the lesson CTA never rendered: the lesson id was built as `l-a1-1` (no zero padding) | The lesson is found by scanning the level for the word; CTA is state-aware (New → open lesson; introduced → practise) |
| 7 | Level | The coverage caption and "lessons left" collided at 390 in a `row between` | Stacked as two short lines |
| 8 | Dictionary lists | Persian gloss floated mid-row, detached from the status pill | Three-column row: English + badge, Persian right-aligned, status last |
| 9 | Session | The card sat pinned to the top of an otherwise empty screen | Session content is vertically centred; footer still owns the action |
| 10 | Results | Title repeated in the app bar and the card ("Practice complete" twice) | App bar reads "Results"; the card keeps the specific headline |
| 11 | Desktop shell | The wordmark appeared twice side by side (rail and app bar) | App-bar brand is hidden at ≥900px; the rail owns the identity |
| 12 | Profile / Learn | Zero-progress meters were invisible, so only C1 showed a bar | Track uses inset fill plus a hairline rim |
| 13 | Profile | "Longest 36 · 2h 50m recorded study time" — no unit; scenario id printed raw ("advanced") | "Longest 36 days · 2h 50m studied"; scenario title-cased |
| 14 | Home | "Lesson overview" was a full-width grey block that read as disabled | Quiet, accent-coloured action with a chevron |
| 15 | Home | The "not started" legend dot was invisible against the panel | 46% outline mix, still decorative-only |

## 3. What the design does well (kept)

- Home has one unmistakable focal point: words due, then a single primary action. Everything else is
  secondary and lower on the page.
- The type scale holds at three widths; headings, tabular numerals and captions keep their roles, and
  Persian glosses now have 1.85 line-height so ZWNJ joins and descenders never touch the line above.
- Density is right for the width: one column and larger tap targets at 390, two-column dashboards at
  1440 with the reading column capped, not stretched.
- Empty, offline and error states are designed rather than blank ("Nothing due", "Word not found",
  offline pill, no-match dictionary copy).
- Charts are labelled images with their numbers repeated in text; no value exists only in a graphic.

## 4. Still visually weak (stated, not hidden)

1. **Sparse forecast.** When one day holds 40 words and the rest hold 1–5, the line is flat by honest
   data. The labels now carry the numbers, but the plot area still looks empty. A stacked-by-level
   forecast is the right Stage Two answer; it needs data the prototype does not model.
2. **Settings at 390** is four dense sections in one scroll. It is readable and grouped, but the next
   design iteration should split Learning / Pronunciation / Data into their own screens (the routes
   already exist for preferences).
3. **Practice cards** are uniform in weight; there is no "recommended" marker and no chevron. They are
   large and obviously tappable, so this is polish rather than a defect.
4. **Motion** was not reviewed as motion: the code has entrance/reveal transitions and a reduced-motion
   path, but this pass looked at static frames. A recorded pass is still owed.
5. **Gallery** is deliberately loud and dense (it is a component contact sheet), not a learner screen.

## 5. Verification after the visual changes

| Check | Result |
| --- | --- |
| `npm run typecheck` | 0 errors |
| `npm run build` | pass |
| `npm run verify:flows` | 32 passed, 0 failed, 0 skipped |
| `npm run verify:a11y` | axe-core: 0 violations, 0 serious/critical |
| `npm run verify:zoom` | PASS, 0px overflow at four widths |
| `npm run verify:responsive` | 81 measurements, 0 failures |

The screenshots that produced this review were regenerated after every fix; the final set is the one
described above.
