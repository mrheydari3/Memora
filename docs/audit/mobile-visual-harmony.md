# Mobile Visual Harmony — the 4.4.2 audit

Release: **Memora 4.4.2 “Mobile Visual Harmony”**. Branch
`fix/4-4-2-mobile-visual-harmony`. Baseline: 4.4.1 (`main` `f6be218`), deployed
at <https://memora-hazel-nine.vercel.app>. Confirmed before the audit: the served
entry bundle still carries `Open any level`, the Learn section label that 4.4.2
removes, and it is absent from this branch's export. The served entry chunk is
2,005,520 B.

This was a refinement pass on the **mobile** experience only. No engine, storage
key, schema, curriculum id, session rule or desktop layout was changed, and no
colour, radius, type step or icon was invented: every fix moves a mobile surface
back onto a token the app already had.

## 1. Method

| Item | Value |
| --- | --- |
| Baseline source | the live 4.4.1 deployment, over HTTPS |
| After source | the local 4.4.2 production export (`npm run build:web`, served by `scripts/serve-dist.mjs`) |
| Tool | Playwright 1.64.1, Chromium and WebKit (this project has no Firefox target) |
| Viewports | 320×568, 375×667, 390×844, **393×852 (primary)**, 430×932 |
| Density | 2× device pixel ratio |
| Fixtures | `tests/e2e/v4.ts` `buildV4Root` and the seeded sessions in `tests/e2e/session-fixtures.ts`; every context is isolated and the real learning records are never read or written |
| Determinism | fixed seeds: 28 introduced words with 28 matching review rows, 4 due, 4 overdue, 7 days of activity; a fresh device for the empty states; a finished review for Results; seeded sessions for each exercise kind |
| Archive | `artifacts/mobile-visual-harmony/before/` and `after/`, one PNG per route × viewport × engine |
| Sheets and diffs | `artifacts/mobile-visual-harmony/sheets/`, `diff/`, `comparison.json` |

The capture is `scripts/capture-mobile-visual-harmony.mjs`; the comparison is
`scripts/compare-mobile-visual-harmony.mjs`. Neither script builds or writes
anything in the app, and both only use the browser’s own isolated storage.

Coverage: launch, Today (full and fresh), Learn, Practice, You, Review,
Dictionary, Library (the legacy redirect), Level, Unit, Lesson, Word, Results,
Statistics, Achievements, Saved words (full and empty), Difficult words,
Settings, Offline settings, Speech settings, the 404, and a seeded session in
the intro, choice, answered-choice, revealed-card, spelling, matching and cloze
states. 30 captures per viewport per engine = **300 shots per run**.

Not covered by the archive, and listed honestly in §6: the installed iOS PWA’s
own viewport, a physical iPhone, the on-screen keyboard, and transient states
that need a live network change.

## 2. What was fixed

Every row below was seen in the 4.4.1 archive at the named viewport before the
change and again in the 4.4.2 archive after it. The regression test is the test
that now fails if the defect returns.

| # | Route | Defect in 4.4.1 | Root cause | Correction | Viewport / engine | Test |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | `/settings` | The hero ledger printed “Words s…”, “Lessons…”, “Ready t…” | the three ledger labels were clamped to one line inside a third of the card | the label wraps; the cell keeps its column | 320×568, both | `mobile-visual-harmony.spec.ts` › a settings hero label is never clipped at 320 |
| 2 | `/settings` | The last visible v3 drift: 22px panes, 40px icon tiles, 64px rows, uppercase 12px chapter labels, a 24px hero title, a divider under every row | Settings was still drawing the v3 `Surface`/`SettingsLine` vocabulary | Settings now draws the v4 geometry: 24px pane, 34px tile at the 10px micro radius, 56px row, 20px `SectionTitle` chapter, no divider | all five, both | › a settings chapter title is the page headline, not a v3 uppercase label |
| 3 | `/profile` | “28 Words started · 0 Mastered” then “4 Ready to review” alone on a second line | a three-figure strip used an auto basis and wrapped the third figure | three figures share equal thirds (56px minimum); labels wrap | 320, both | › three statistics share one row at 320 instead of leaving an orphan |
| 4 | `/statistics` | The seven-day forecast read 3 + 3 + one stranded day | a fixed 72px basis gave three cells a row on a phone | four cells a row on a phone (4 + 3), same cells otherwise | all five, both | covered by the sheet `statistics` |
| 5 | `/session` (choice) | A dead band under the fourth answer, and on a tall phone the four tiles did not fill the column the dock reserved | the answer grid took `flex: 1` but each tile had only a minimum height | each tile takes an equal share of the spare height; growth is extra space only, and a short screen still scrolls | 390, 393, 430, both | › the four answer tiles fill the column under them |
| 6 | `/learn`, `/review`, `/results`, `/word`, `/unit`, `/lesson`, `/session` | Two `h1` per page: the app bar title and the hero heading | the hero was marked `headingLevel={1}` | the app bar owns the page’s `h1`; hero headings are level 2 | all five, both | › every mobile route carries one h1 |
| 7 | `/learn` | The level was named three times (badge, heading, level list); “Levels / Open any level”; a footer sentence about missing topic metadata | leftover copy from the v3 shelf | on a phone one badge is removed, the meta reads “5 levels”, the internal sentence is deleted; the wide layout keeps its badge and its line | 320, 390 | sheet `learn` |
| 8 | `/practice` | The footer repeated the hero’s sentence (“every exercise comes from the words already on this device”) | v3 copy left behind after the hero was shortened | the duplicate paragraph is gone | 320, 390 | sheet `practice` |
| 9 | `/lesson` | A footer sentence about the dataset’s topic metadata | the same internal note | replaced by the lesson’s own word count | 390 | sheet `lesson` |
| 10 | `/word` | The saved word was stated twice (filled bookmark in the bar and a “Saved” tag), and “Practise difficult words” was the page’s primary action | two owners for one state | on a phone the duplicate tag is gone and the action is secondary; the wide layout keeps both | 320, 390 | sheet `word` |
| 11 | `/results` | The score appeared as a corner chip and again as “Accuracy” in the strip | two voices for one number | on a phone the chip is gone; the wide layout keeps it | 390 | sheet `results` |
| 12 | `/unit` | Each lesson was its own card with a full-width button, so one unit read as four stacked pages | the unit page never got the 4.4 row treatment | on a phone, one pane of lesson rows, the same row as Learn and the level page; the wide layout keeps its cards | 375, 390 | sheet `unit` |
| 13 | `/home` | The offline notice carried an inert 44px button with nothing to do | a `HeaderIcon` used as an illustration | a decorative, hidden-from-AT glyph | 390 | sheet `today` |
| 14 | `/learn`, `/practice`, `/review` | Level rows, lesson rows, unit headers, mode cards and the Statistics link dropped straight to 80% opacity | hand-written `pressed` styles outside the shared press layer | all of them settle on the shared spring through `HapticPressable` (`intent="none"`, so no new haptic) | all five, both | sheet-level |
| 15 | stack pages | Results, Achievements, Statistics, Word, Unit and Lesson used an 18px section gap and the level page 20px, while the four destinations used the documented 28px | three different rhythms for one role | one 28px section gap on every mobile page; skeletons follow | all five, both | sheets |
| 16 | all | The last three raw `<Pressable>` rows in `app/` were the ones in §14 | — | converted; `check:design` stays clean | — | `npm run check:design` |

The long-Persian answer tile is the case the brief named. In 4.4.1 the tile
already wrapped and already reserved its verdict line; what was wrong at 320–390
was that the four tiles did not take the height the grid reserved, so the last
answer sat in a band of dead space and the second tile was cut by the scroll
edge. The fix is #5: the tiles share the column, a two- or three-line Persian
meaning still wraps at 15px, and nothing is hidden or shrunk. The answered state
was captured too (`session-choice-answered`), because that is where a naive fix
would have moved the tile.

## 3. Design-system consistency

- **One pane radius** on mobile: 24. Settings’ 22px card is gone.
- **One row height**: 56px, with a 34px icon tile at 10px radius (dictionary row,
  settings row, level row, unit row).
- **One section heading**: `SectionTitle`, 20/27 sentence case. The uppercase
  12px chapter label was the last v3 exception and is removed.
- **One section gap**: 28px on every mobile page, skeletons included.
- **One `h1` per page**, owned by the app bar.
- **One press language**: the shared spring and veil through `HapticPressable`;
  no screen-local `pressed` opacity remains in `app/`.
- **One statistics grid**: equal columns, three across on a phone; a label wraps
  rather than truncating.
- The palette, the fill ladder, the radii scale, the type scale, the icon sizes,
  the shadows, the glass tokens and the four rating colours are untouched.

## 4. Icon preservation

The Phosphor Duotone pack is unchanged. `components/icons/phosphor.ts`,
`components/icons/pack.tsx`, the registry, the two weights and the licence files
were not edited; no icon was added, replaced or re-sized outside `iconSize`.
`npm test` (which includes `icons.test.ts`, `icon-usage.test.ts` and
`icon-pack.test.ts`) passes.

## 5. Gates

| Gate | Result |
| --- | --- |
| `npx tsc --noEmit` | 0 errors |
| `npm test` | 828 + 5 passed, 0 failed |
| `npm run test:engine` | 169 passed, 0 failed |
| `npm run test:surfaces` | passed, 0 failed |
| `npm run test:fixtures` | passed, 0 failed |
| `npm run check:design` | clean, 80 files, 0 violations |
| `npm run build:web` | exported |
| `npm run test:boot` | 37 passed, 0 failed |
| `npm run test:e2e` | 262 passed; 1 documented red (`phase7.spec.ts:11`); 4 artefact-directory failures, green on rerun |
| Chromium + WebKit, whole suite | 532 passed, 20 skipped, 8 failed — all documented known reds |
| `tests/e2e/mobile-visual-harmony.spec.ts` | 5 passed |

### Timing, 4.4.1 against 4.4.2

Both builds were made on this machine from the same tree with `npm run build:web`
and measured by `scripts/phase9-perf.mjs --runs=5`, five cold contexts each, the
median reported. The harness was repaired first: it waited for a `Home` tab and a
`Review` tab, neither of which has existed since 4.4.0.

| Measure | 4.4.1 | 4.4.2 | Difference |
| --- | --- | --- | --- |
| App ready, small fixture | 1,773 ms | 1,775 ms | +2 ms |
| First paint, small fixture | 24 ms | 24 ms | 0 |
| Route change to the review queue | 62 ms | 55 ms | −7 ms |
| Session step (answer → next card) | 33 ms | 34 ms | +1 ms |
| App ready, 1,000 words / 2,000 reviews | 1,888 ms | 1,889 ms | +1 ms |
| First paint, large fixture | 24 ms | 24 ms | 0 |
| Route change to Statistics | 34 ms | 34 ms | 0 |
| Session step, large fixture | 73 ms | 73 ms | 0 |
| Entry chunk | 2,005,520 B | 2,008,675 B | +3,155 B |
| All JS | 3.51 MiB (4.4.1 release note) | 3,566,538 B (3.40 MiB) | see the report |

Every difference is inside the run-to-run spread of this machine; nothing is
worse for a reason, and nothing was tuned to look better. The one number that
moved in a good direction (the route change, −7 ms) is a click-timing difference,
not a change in the app's work.

## 7. Desktop preservation

The release promises the desktop look did not move. It was checked, not assumed:
the same capture script ran at 1280×900 in Chromium and WebKit against the live
4.4.1 deployment and against this branch's export, and the comparison script
counted changed pixels per route.

**Result: 48 of the 60 shots are pixel-identical, and the other 12 differ by
0.1–0.2% of their pixels (2,918–11,150 of 4,608,000).** Every changed pixel sits
inside a line of text that follows the clock, measured by the bounding box of
each diff: the greeting and the streak line (y 97–509 CSS at the top of Today,
Learn, Library and launch), the "Good evening" line on You (y 122–131), the
statistics range labels (y 479–634) and one footer line on Results (y 738–750).
No card, rail, row or column moved: a leak of even 1px in a 760px column would
change far more pixels than that. The routes are
`today`, `today-fresh`, `learn`, `practice`, `you`, `review`, `dictionary`,
`library`, `level`, `unit`, `lesson`, `word`, `saved`, `saved-empty`, `difficult`,
`achievements`, `statistics`, `settings`, `settings-offline`, `settings-tts`,
`session-choice`, `session-choice-answered`, `session-intro`, `session-reveal`,
`session-cloze`, `session-spell`, `session-match`, `results`, `launch`,
`not-found`.

Five leaks were found and closed on the way, each by restoring the 4.4.1
rendering above 768px: the Learn level-row height and its hero badge and meta
line, the You section gap and its meta line, the Unit lesson cards, the Results
corner chip, and the Word saved tag and action weight. The phone keeps the
trimmed version in every case.

## 6. What is verified, and what is not

**Verified in this run**

- All five viewports in Chromium and WebKit against the real production export,
  with the same fixtures as the baseline.
- The session geometry tests at 390×844 and 320×700, before and after answering,
  plus 200% text.
- The new guards in `tests/e2e/mobile-visual-harmony.spec.ts`.
- The type check, the unit suites, the engine, surfaces and fixtures suites, the
  design-token guard, the production export, the boot suite, the dev e2e suite
  and the cross-browser suite (numbers in the release report).

**Not verified**

- **A physical iPhone or Android phone.** No device was available to this run;
  the iOS PWA was checked only through WebKit and through the export’s boot
  suite, not in standalone display mode on hardware.
- **The on-screen keyboard.** Its height and the visual-viewport change are a
  device behaviour; the archive has no keyboard-open shot, so the claim there is
  only that the typing exercise keeps its layout at the viewports measured.
- **The installed PWA’s own viewport insets.** `display-mode: standalone` cannot
  be emulated faithfully in these engines, so safe-area handling was left exactly
  as 4.4.1 had it, on purpose: no speculative viewport change was made.
- **Landscape.** The app is portrait-locked in its manifest, so landscape was not
  audited beyond the existing responsive rules.
- **Transient states that need a live network** (offline transition, a failed
  chunk fetch). They are covered by the existing specs, not by this archive.

## 8. Second pass, after the owner read the build

The owner read 4.4.2 on a phone and named 360×640 as a width the brief covers.
This pass added it, added a typed-search state, and fixed what the wider set
showed.

**Coverage added.** A sixth viewport, 360×640, for every route; a
`dictionary-search` state (the query “hel” typed into the field) at 320, 360, 390
and 430. The archive now holds six phone widths per engine (31 states each) plus
the 30 desktop routes, 428 images from 4.4.1 and 430 from 4.4.2.

**Fixed.**

| # | Route | Defect at 320–390 | Correction |
| --- | --- | --- | --- |
| 17 | `/unit/[id]` | On a phone each lesson row put a wide labelled button beside the name. The button took two fifths of the width, so “Words 1–12 · 12/12 started” wrapped and four rows read as one block. | The row is the control: pill, name, one-line count, trailing chevron, 56px minimum. The press still starts the lesson directly, and the accessible name keeps the verb (“Practise Lesson 1, words 1–12, 12 of 12 started”). |
| 18 | `/unit/[id]` | The four phone rows had no vertical gap, so their edges touched. | 2px between rows inside the pane. |

**One regression, caught by the gate.** The first version of the row carried a
written label ("Practise Lesson 1, words 1–12, 12 of 12 started"). `a11y.spec.ts`
and `phase8` failed it under WCAG 2.5.3 (label in name), because the name no longer
contained the visible runs verbatim. The row now names itself from what it draws,
exactly as Learn's rows do, and both specs pass. The cost is that a screen reader
hears the row's own two runs ("Lesson 1, Words 1–12 · 12/12 started") without the
verb the desktop button carries; a hand-written name cannot include the hidden
status glyph, so axe files it under 2.5.3. The visible pill and the chevron still
say the row is pressable.

**Checked and left alone.**

- The 320 session. The four answer tiles do not all fit in 568px of height, but
  the answer column is a scroll container (`screen-scroll`, `overflow-y: auto`),
  and the fourth tile scrolls fully into view. Nothing is clipped or hidden. No
  change was needed.
- Settings at 360. The ledger labels wrap to two lines and the three figures keep
  one baseline, which is the fix from §2 working at a width it was not measured at
  in the first pass.

**Still open, recorded rather than fixed.**

- The storage notice (“N of M words cannot be rebuilt…”) is a floating row above
  the dock in the shell (`components/StorageNotice.tsx`). With a long message at
  320 it covers the Results hero and the bottom of the screen. It takes no
  pointer events, so the action behind it still works, and the same notice behaves
  the same way in 4.4.1. Moving it into the page flow is a shell change, not a
  phone-only fix, so it is left for the shell owner.
- The dictionary filter chips wrap to four rows at 320 (three domain chips, then
  “Saved (9)”, then five level chips). Usable, but not compact. A horizontal chip
  rail is a design decision for the owner, not a defect to fix silently.

## 9. Third pass: the three items §8 left open

**The storage notice now sits in the page on a phone.** It was an absolutely
positioned row above the dock; at 320 its seven lines covered the Results hero and
the actions under it. `StorageNotice` takes a `variant`: on a phone a scrolling page draws
it as the first row of its body, so it takes its own room, the body scrolls past
it, and it can never cover the page again. The page announces that it took the
rows and the shell stands its floating row down at the same moment, so exactly one
copy is on screen. A live session and the labs are the exception: their body is a
fixed stage over a dock with no room to give, so they keep the floating row. The
wide layout keeps it everywhere, where it never covered anything. A guard measures the row's parent
(the scroll body), its distance from the Settings hero, its 44px height and that
it is not clipped by the viewport (`a storage notice takes its own room in the
page at 320`).

**The dictionary filters are two rows on a phone.** The two groups wrapped to four
stacked rows at 320. A sideways rail was the first answer and the gate refused it:
`phase13` holds every control inside the viewport at 320 and at 200 % text, so a
chip that scrolls into reach still counts as outside. The phone therefore trims
the pill — 6px of side padding and a 44px floor for a labelled chip instead of the
72px readable pill, with a 2px gap — and each group holds one line: four state
chips, six level chips, all ten on screen, all 44px tall, all still 44px wide or
wider. The row still wraps, so 200 % text folds it. Above the phone width nothing
changes. Guard: `the dictionary keeps its filters to two rows at 320`.

**One row only where a page is on screen.** A stack keeps the page behind the
current one mounted, so both bodies drew the notice and `flows` saw two of them.
`Screen` now draws it only when the route is focused.

**The Unit row names its action.** The accessible name is now “Practise this
lesson · Lesson 1 Words 1–12 · 12/12 started” (Start/Resume where that is what the
press does). Two details make it hold with WCAG 2.5.3: the status pill sits
outside the pressable, so its glyph is not part of the control's text, and the
name line ends with a space, so the two visible runs join with a space that the
written name can repeat whole. `a11y.spec.ts` and the `phase8` 390 px sweep pass,
and a guard pins the pattern.

**Desktop did not move.** The wide layout takes none of these branches. To prove
it rather than assume it, the same 1280×900 capture ran twice on this machine
minutes apart — once from this head and once from `d4bba9d` — and the two sets
were compared to each other. Only three shots differ (`results` and
`session-reveal`, 710–1,040 px each), all inside the animated counters, exactly
the noise the archive already records. The 17 shots that differ against the frozen
4.4.1 set are text that follows the clock and the calendar: the greeting, the word
of the day and the weekday strip.
