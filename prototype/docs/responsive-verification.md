# Verification — responsive measurements and interaction walkthrough

All numbers below were produced by scripts in this repository against the running dev server
(`http://127.0.0.1:5184`). Nothing is estimated.

## 1. Responsive harness

`npm run verify:responsive` → `scripts/responsive.mjs`

It seeds a completed onboarding record, then loads nine routes at nine widths (81 measurements) and
records: horizontal overflow, visible primary navigations, reading-column width, count of controls
below 24×24 CSS px, and whether a sticky app bar obscures a focused element.

### Measured result

| Width | Primary navigation | Home column | Reading column | Max overflow | Controls < 24px |
| --- | --- | --- | --- | --- | --- |
| 320 | dock | 320 | 320 | 0px | 0 |
| 360 | dock | 360 | 360 | 0px | 0 |
| 375 | dock | 375 | 375 | 0px | 0 |
| 390 | dock | 390 | 390 | 0px | 0 |
| 430 | dock | 430 | 430 | 0px | 0 |
| 600 | dock | 600 | 600 | 0px | 0 |
| 768 | dock | 768 | 760 | 0px | 0 |
| 1024 | rail | 776 | 760 | 0px | 0 |
| 1440 | rail | 1080 | 760 | 0px | 0 |

(The onboarding column is capped at 560px at every width by design; Home and Level use the wide
column — 1080px at 1440 — because they are two-column dashboards.)

### Checks

| Check | Result |
| --- | --- |
| No horizontal overflow, 320–1440px, nine routes | PASS |
| Exactly one primary navigation visible per viewport | PASS |
| Reading column ≤ 760px (wide dashboards ≤ 1100px) | PASS |
| Sticky app bar does not obscure a focused element | PASS |
| Controls below 24×24 CSS px | 0 occurrences |

Two bugs in the harness itself were found and corrected before trusting it: `offsetParent` is null
for `position: fixed` (the dock was wrongly reported missing below 900px), and `main` was being
measured instead of its `.page` child (every column looked too wide).

## 2. Interaction walkthrough

`npm run verify:flows` → `scripts/walkthrough.mjs`, headless Chromium at 390×844.

Latest run: **32 passed, 0 failed, 0 skipped.**

| # | Check | Observed |
| --- | --- | --- |
| 1 | Onboarding guard redirects a new visitor | `/` → `/onboarding` |
| 2 | Five onboarding steps reach the summary | step 5 text present |
| 3 | Start learning opens a lesson session | `/session/lesson/l-b1-01` |
| 4 | Lesson session reaches results | `/results/lesson` |
| 5 | Results report measured counts | correct count + accuracy rendered |
| 6 | Lesson accuracy is measured over the 12 scored steps | "6 of 12 answers", not 24 |
| 7 | Lesson progress persisted | record written to the prototype key |
| 8 | Home shows a next action after learning | recommendation card present |
| 9 | Memory records exist after the lesson | 12 words |
| 10 | Four rating keys appear after reveal | 4 of 4 |
| 11 | A rating writes one review record | 426 → 427 |
| 12 | Undo restores the previous record | count back to 426 |
| 13 | A double tap records exactly one review | 1 review written |
| 14 | Practice session reaches results | `/results/practice` |
| 15 | Practice leaves every schedule untouched | no memory `due` changed |
| 16 | Practice records mistake events | new events recorded |
| 17 | English search returns results | "house" |
| 18 | Persian search returns results | "خانه" |
| 19 | A no-match query keeps the screen usable | no crash, message shown |
| 20 | App shell renders with the network disabled | offline load OK |
| 21 | Local progress readable offline | record present |
| 22 | Reload keeps the route | `/home` after reload |
| 23 | Reload renders a populated home | non-trivial content |
| 24 | Completed onboarding is remembered | no redirect |
| 25 | Reload keeps the learner inside the session | session URL after reload |
| 26 | The session resumes at the same step | step 4 after reload |
| 27 | All nine practice modes open a session with a step | nine titles, none empty |
| 28 | An invalid backup is rejected with a reason | "not a Memora" message |
| 29 | A rejected backup leaves progress untouched | state identical |
| 30 | No console errors | 0 |
| 31 | No uncaught exceptions | 0 |
| 32 | No failed local requests | 0 |

### What the walkthrough cannot prove

- It drives one path per flow. It reaches every practice mode (check 27) and every session lifecycle
  transition it asserts, but it does not exhaust every exercise-type × step-kind combination or every
  error branch.
- It runs in Chromium only. Safari, Firefox, iOS and Android were not exercised.
- It does not measure perceived performance.
- It has no assertions about visual design; layout quality was verified by measurement and by the
  automated axe and zoom passes, not by a person looking at every screen.

## 3. Build and type checks

| Command | Result |
| --- | --- |
| `npm run typecheck` (`tsc --noEmit`, TypeScript 7) | pass, 0 errors |
| `npm run build` (Vite 8, production) | pass — 47 modules, 503 kB JS / 146 kB gzip, 35 kB CSS / 7.4 kB gzip |
| `node scripts/wireframes.mjs` | 54 SVGs + index for 18 screens × 3 widths |
| `node scripts/reset.mjs` | isolation scan: 0 production keys, no service worker |

The bundle-size warning from Vite (one chunk > 500 kB) is expected for a prototype with no code
splitting; it is not treated as a defect and is listed in `known-limitations.md`.
