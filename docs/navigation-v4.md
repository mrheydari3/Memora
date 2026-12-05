# Navigation v4: five destinations, Settings inside Profile

Stage Two, Phase 3. This is a **deliberate navigation spec change**, approved
with the Stage Two plan, not a compatibility regression. The old shell had four
tabs (Home, Review, Profile, Settings); that made configuration a peer of
learning.

## The approved shell

| Order | Destination | Route |
| --- | --- | --- |
| 1 | Home | `/home` |
| 2 | Learn | `/learn` |
| 3 | Review | `/review` |
| 4 | Practice | `/practice` |
| 5 | Profile | `/profile` |

Settings is a **Profile drill-down**: `/settings` still exists as its own
addressable route (deep links and bookmarks keep working) but has no tab. The
Profile hub carries an "Open Settings" row. Statistics, Saved words, Difficult
words and Achievements are Profile drill-downs.

At **900px and wider** the floating dock is replaced by a leading 248px rail
with the same five destinations in the same order; the wordmark lives in the
rail and is not repeated in the app bar. Below 900px the dock shows five cells
(64px each) and falls back to icon-only captions at 200% text.

## Reachability and deep links

- Dictionary: `/dictionary`, opened from Home's app bar and from Learn.
- Levels: `/level/A1` … `/level/C1`, opened from Learn.
- Lessons: `/lesson/l-a1-01`, opened from a level.
- Words: `/word/en-a1-0001`, opened from the dictionary, a lesson or a level.
- Session: `/session`, the one runner for review, lesson and practice. Home
  resumes an unfinished session after a reload; closing it pauses rather than
  discarding it.
- Results: `/results`, written when a session finishes and readable on a direct
  visit from `lastResult`.
- Statistics: `/statistics`; Saved: `/saved`; Difficult: `/difficult`;
  Achievements: `/achievements`.
- Settings: `/settings`, opened from Profile.
- `/library` remains a redirect to `/review` for pre-v4 links.

Back from a refreshed `/settings` falls back to `/profile`, not Home, because
Profile owns it.

## Test policy

The six affected specs are rewritten to the five-destination shell and address
tabs/links **by role and name, and pages by route** — no tab-index assertions.
A tab reorder must fail these tests rather than silently select a neighbour.

Verified on the Expo web build (`BASE_URL=http://127.0.0.1:8082`):

| Spec | Result |
| --- | --- |
| `tests/e2e/shell.spec.ts` (new) | 7/7 — five tabs, Settings drill-down, dictionary from Home/Learn, level/lesson/word deep links, refresh on every route, browser back, 1440 rail |
| `tests/e2e/flows.spec.ts -g navigation` | 10/10 — tabs, direct links, refresh, history, unknown route |
| `tests/e2e/a11y.spec.ts -g five-destination` | 1/1 — names, selected state, no Settings tab |
| `tests/e2e/tab-bar-gestures.spec.ts` | 5/5 — drag, cancel, release outside, RTL origin |
| `tests/e2e/keyboard.spec.ts` | 2/2 — Arrow/Home/End across five tabs |

`npx tsc --noEmit`: 0 errors. Unit suite: 317 passing.

## Phase 4 screens

All Phase 4 destinations now read the v4 root and write through
`store/useLearningStore.ts`:

- Home recommendation rules and every documented state, including resume,
  offline, due/overdue, goal complete and inactive.
- Learn → level → unit → lesson, with the progress rail and next-lesson CTA.
- The unified session runner: 12 lesson introductions and 12 recalls, corrective
  feedback, a denominator fixed when the session is created, and resume after a
  reload. Review rates FSRS and practice modes build their own sessions.
- Results, all nine Practice modes, Dictionary filters and word details, Saved,
  Difficult, Profile, Statistics and Achievements.

Verified on the Expo web build with `node scripts/phase4-flow.mjs`: a review
(reveal → rate → reload/resume → finish → Results), a lesson (intro → recall
feedback at 1 of 12), all nine Practice modes starting a session, dictionary
search/filter/bookmark persistence after reload, and Profile/Statistics/
Achievements/Saved/Difficult rendering. `npx tsc --noEmit` is clean. Screenshots
for 14 routes plus session states at 390/768/1440 are in
`screenshots/phase4/` (ignored by git).

## E2E coverage

The four legacy specs were rewritten against the shipping screens and pass on
the web build:

| Spec | Result |
| --- | --- |
| `tests/e2e/flows.spec.ts` | 5/5 — Home → review → Results, reload resume, lesson denominator, practice, dictionary |
| `tests/e2e/home-experience.spec.ts` | 10/10 — recommendation states and 320/1280 layout |
| `tests/e2e/quiz-result.spec.ts` | 3/3 — Results route, direct reload, empty state |
| `tests/e2e/statistics.spec.ts` | 4/4 — stored totals, post-session update, empty, responsive |

They share `tests/e2e/v4.ts`, which seeds only bundled curriculum ids.

## Still to do

Android device migration proof and gloss licensing remain release blockers —
see `docs/release-gate.md`. Rollback, axe/focus/200% and the asynchronous
session-write window still need a device pass.
