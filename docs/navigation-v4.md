# Navigation: four destinations (4.4), Settings inside You

Current navigation spec. 4.0 shipped a five-destination shell (Home, Learn,
Review, Practice, Profile); 4.4 cut it to four, because Review was never a place
of its own: Today's hero already printed the review count and started the same
review with the same button, so the Review tab showed one number twice.

## The approved shell

| Order | Destination | Route | What a learner gets there |
| --- | --- | --- | --- |
| 1 | Today | `/home` | the one thing to do now |
| 2 | Learn | `/learn` | new lessons, level by level |
| 3 | Practice | `/practice` | nine exercises |
| 4 | You | `/profile` | the record and the settings |

- **Review is a page, not a destination.** `/review` is titled "Words to review"
  and holds the ready count, one action, the queue and one record line. It is
  reached from Today's quiet row (test id `today-review-link`) and by deep link.
- **Settings** is a You drill-down: `/settings` stays addressable, with no tab.
- Statistics, Saved words, Difficult words and Achievements are You drill-downs.
- Dictionary and Statistics also sit in Today's app bar as quiet icon actions.
- `/library` stays a redirect to `/home`.

At **900px and wider** the dock is replaced by a leading 248px rail with the same
four destinations in the same order; the wordmark lives in the rail and is not
repeated in the app bar. Below 900px the dock shows four cells inside a 28px side
inset, capped at 340px, and falls back to icon-only captions at 200% text. Four
cells are wider than five were, so the 44px target and its caption are no longer
at the edge of their budget at 320px.

## Reachability and deep links

Every route the five-destination shell had still exists:

- Today: `/home` (and `/` redirects to it).
- Words to review: `/review`.
- Levels: `/level/A1` … `/level/C1`, opened from Learn.
- Lessons: `/lesson/l-a1-01`, opened from Learn, a level or a unit.
- Words: `/word/en-a1-0001`.
- Session: `/session`, the one runner for review, lesson and practice.
- Results: `/results`.
- Statistics: `/statistics`; Saved: `/saved`; Difficult: `/difficult`;
  Achievements: `/achievements`.
- Dictionary: `/dictionary`; Settings: `/settings`, `/settings/tts`,
  `/settings/offline`.
- `/library` redirects to `/home`.

Back from a refreshed `/settings` falls back to `/profile`, not `/home`, because
You owns it. Back from `/review` returns to Today.

## Test policy

The specs address tabs and links **by role and name, and pages by route** — no
tab-index assertions. A tab reorder must fail these tests rather than silently
select a neighbour. The 4.4 spec change is the count (5 → 4) and the names
(Today, Learn, Practice, You); the assertions themselves did not get weaker:
every destination is still checked for its role, exact name, URL and
`aria-selected`, and the dock still holds four targets of at least 44×44.

Evidence for the shell lives in `tests/e2e/shell.spec.ts` (four destinations,
drawn icons, dock geometry at 390/430/320, the review link from Today, Settings
from You, dictionary from Today and Learn, deep links, refresh, 1440 rail),
`tests/e2e/a11y.spec.ts` (tab names and selected state, axe, 44px targets,
200% text), `tests/e2e/tab-bar-gestures.spec.ts` (drag, cancel, release outside,
RTL origin) and `tests/boot/*` for the exported build.
