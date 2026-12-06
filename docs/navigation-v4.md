# Navigation v4: five destinations, Settings inside Profile

Current navigation spec, approved in Stage Two Phase 3 and shipped in 4.0. This
is a **deliberate navigation change**, not a compatibility regression. The old
shell had four tabs (Home, Review, Profile, Settings); that made configuration a
peer of learning.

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
inside a 28px side inset, capped at 340px wide (334px at 390, 264px at 320), and
falls back to icon-only captions at 200% text. Both forms draw the same five
stroked SVG icons, not an icon font.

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
- `/library` remains a redirect to **`/home`** for one release, so pre-v4 deep
  links do not 404. It is not a destination and has no shelf content.

Back from a refreshed `/settings` falls back to `/profile`, not Home, because
Profile owns it. The root `/` redirects to `/home`.

## Test policy

The specs address tabs and links **by role and name, and pages by route** — no
tab-index assertions. A tab reorder must fail these tests rather than silently
select a neighbour.

Current navigation evidence on the Expo web build:

| Spec | Result |
| --- | --- |
| `tests/e2e/shell.spec.ts` | 9/9 — five tabs, Settings drill-down, dictionary from Home/Learn, level/lesson/word deep links, refresh, browser back, 1440 rail, drawn SVG tab icons, dock width and height contract |
| `tests/e2e/flows.spec.ts` | 6/6 — Home → review → Results, reload resume, lesson denominator, practice, dictionary, quota failure |
| `tests/e2e/tab-bar-gestures.spec.ts` | 5/5 — drag, cancel, release outside, RTL origin |
| `tests/e2e/a11y.spec.ts` | 24/24 — tab names/selected state, no Settings tab, axe on 18 routes, route keyboard pass, 44px targets, 200% text |

`npx tsc --noEmit`: 0 errors. Unit suite: **377/377**. Full Playwright suite:
**121/121**. The standalone keyboard spec was folded into `a11y.spec.ts`; its
keyboard assertion covers Home → review → Results → Home with a visible focus
stop at every action.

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
| `tests/e2e/flows.spec.ts` | 6/6 — Home → review → Results, reload resume, lesson denominator, practice, dictionary, quota failure |
| `tests/e2e/home-experience.spec.ts` | 10/10 — recommendation states and 320/1280 layout |
| `tests/e2e/quiz-result.spec.ts` | 3/3 — Results route, direct reload, empty state |
| `tests/e2e/statistics.spec.ts` | 4/4 — stored totals, post-session update, empty, responsive |

They share `tests/e2e/v4.ts`, which seeds only bundled curriculum ids.

## Release boundary

Chromium web is verified. There are no public-release blockers; see
[release-gate.md](release-gate.md). Firefox/WebKit passed a navigation smoke;
real iOS Safari remains unverified, not failed.
Memora 4.0 ships as web/PWA, so no native-device rendering is required.
