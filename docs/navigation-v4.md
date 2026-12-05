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
Profile hub carries an "Open Settings" row. Statistics and Streaks remain
Profile drill-downs.

At **900px and wider** the floating dock is replaced by a leading 248px rail
with the same five destinations in the same order; the wordmark lives in the
rail and is not repeated in the app bar. Below 900px the dock shows five cells
(64px each) and falls back to icon-only captions at 200% text.

## Reachability and deep links

- Dictionary: `/dictionary`, opened from Home's app bar and from Learn.
- Levels: `/level/A1` … `/level/C1`, opened from Learn.
- Lessons: `/lesson/l-a1-01`, opened from a level.
- Words: `/word/en-a1-0001`, opened from the dictionary, a lesson or a level.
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

## Not yet in this phase

Practice modes are listed in the Practice destination but their sessions land
with the Phase 4 session screen; Learn opens real level/lesson pages while the
lesson runner, results and dictionary saved/difficult filters follow in Phase 4.
