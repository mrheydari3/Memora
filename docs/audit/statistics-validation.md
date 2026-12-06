# Statistics validation

Status: **validated against stored review history in Node and Chromium**. Every
figure is derived from the local v4 root; there is no telemetry or server
analytics.

## Sources

| Figure | Source |
| --- | --- |
| scheduled reviews, accuracy, active days, study time | `services/engines/stats.ts` |
| seven-day activity and forecast | `services/engines/stats.ts` |
| level coverage and mastery | `services/engines/stats.ts`, `services/engines/curriculum.ts` |
| weakness | `services/engines/stats.ts`, `weakWordIds` in `session.ts` |
| achievements | `services/engines/stats.ts`, `app/achievements.tsx` |
| streak calendar | `data/streak.ts`, `stats.ts` |

## Definitions that matter

- A **scheduled review** is a review event whose source is `review`. Lesson
  answers and practice exposures do not enter review totals, review accuracy,
  review activity or review achievements.
- A **study day** can be created by a lesson, review or practice; a review-only
  metric cannot.
- Streaks use local calendar-day keys, not fixed 24-hour millisecond buckets.
  A protected/skipped day bridges a gap without incrementing the run.
- The **Today** forecast bucket is the same `reviewPlan.due` used by Home and
  Review, so overdue work is included exactly once.
- Statistics are a snapshot of current stored history. They do not invent
  retention, XP or a score.

## Register resolution

| Bug | Final status | Commit | Evidence |
| --- | --- | --- | --- |
| BUG-30 fixed 24-hour streaks fail across DST | FIXED | `5719dbd` | `stats.test.ts`: Berlin spring/autumn, two local days, time-zone invariance |
| BUG-31 achievements include lesson answers | FIXED | `5719dbd` | `stats.test.ts`: lesson-only history leaves review figures and achievements empty; browser lesson-only check |
| BUG-32 forecast omits overdue workload | FIXED | `5719dbd` | 16 overdue + 8 due = 24 in Home, Review and Today; no history rewritten |

Supporting suites and browser specs:

- `services/engines/stats.test.ts` (6 cases).
- `data/streak.test.ts` and `data/progression.test.ts`.
- `tests/e2e/phase5.spec.ts` (overdue forecast; lesson answers not scheduled).
- `tests/e2e/statistics.spec.ts` (totals, chart, empty state, viewport).
- `tests/e2e/phase9.spec.ts`: 1,000 introduced words and 2,000 review events;
  the screen renders without rewriting the stored history.
- Production flow: after four rated review cards, Statistics reads 32 scheduled
  reviews with an 88% review recall and a 2 s study time.

## Phase Ten gate

`npm test` on the clean install: **374 core + 3 service-worker = 377 pass, 0
fail**; `npm run test:e2e`: **119/119**; boot/production flow: **18/18**. The
large-history fixture remains an e2e regression, not a benchmark claim.

## Limits

- Time-zone/DST coverage is table-driven for selected zones, not every IANA zone.
- The forecast's later buckets show scheduled due dates; only Today is
  actionable and includes overdue work.
- Study time is active-interval time from this browser. A killed page can lose
  the unsaved tail after the last commit, so time can understate, never
  overstate.
- No real user cohort, longitudinal retention study or server aggregation exists.
  All numbers are one device's local history.
- A screen reader and a physical phone were not run. Axe/keyboard checks are the
  automated accessibility evidence.
