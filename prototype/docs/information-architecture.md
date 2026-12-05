# Information architecture

## 1. Five primary destinations

| # | Destination | Question it answers | Route |
| --- | --- | --- | --- |
| 1 | **Home** | What should I do right now? | `/home` |
| 2 | **Learn** | What is next in the curriculum? | `/learn` |
| 3 | **Review** | What is due, and what is coming? | `/review` |
| 4 | **Practice** | I want to drill without consequence. | `/practice` |
| 5 | **Profile** | How am I doing, and how is the app configured? | `/profile` |

Five is a hard constraint from the specification, and it survives contact with the content: Settings
became a secondary page inside Profile rather than a sixth tab.

## 2. Secondary destinations

| Group | Screens | Reached from |
| --- | --- | --- |
| Curriculum | Level, Unit, Lesson overview | Learn |
| Dictionary | Dictionary, Word details | Home search, word chips, Profile |
| Progress detail | Statistics, Vocabulary progress, Achievements, Streak calendar | Profile |
| Vocabulary lists | Saved words, Difficult words, Mistake history | Profile, Home, Practice |
| Configuration | Settings, Learning preferences, Pronunciation, Offline, Backup, About | Profile, Settings |
| First run | Onboarding (5 steps) | Guard on first launch, replay from About |

## 3. Route table (implemented)

```
/                      → redirect to /home
/home
/learn
/learn/:level
/learn/:level/:unit
/learn/:level/:unit/:lesson
/review
/practice
/profile
/dictionary
/dictionary/:wordId
/saved
/difficult
/mistakes
/statistics
/progress
/achievements
/streak
/settings
/settings/learning
/settings/pronunciation
/settings/offline
/settings/backup
/about
/session/lesson/:lessonId
/session/review
/session/practice/:mode
/results/lesson | /results/review | /results/practice
/onboarding?step=1…5
/gallery            (prototype-only component gallery)
/reset              (prototype-only state reset)
*                   → not found
```

Hash routing is used so that a deep link, a refresh and the browser Back button all work without a
router dependency and without a server rewrite rule.

## 4. Navigation model

| Width | Primary navigation | Secondary navigation |
| --- | --- | --- |
| < 900px | Floating dock, 5 items, 360px max | App bar back button, list rows |
| ≥ 900px | Leading rail, 248px, same order, with due badge and new-words count | Same |

Breakpoints follow the Material 3 window classes as a reference point (compact < 600, medium
600–839, expanded ≥ 840): the rail appears at 900px because that is where a 760px reading column
plus a 248px rail still leaves usable gutters. Measured in `responsive-verification.md`.

Session screens (lesson, review, practice) render without either navigation: a session is a
focus mode with one exit, and the exit asks before discarding.

## 5. Where each engine is visible

| Engine | Surfaces |
| --- | --- |
| Curriculum | Learn path, level, unit, lesson overview, lesson word list |
| Memory | Session intervals, Review forecast, Profile memory split, word memory panel |
| Learning | Lesson builder, Home recommendation, session feedback |
| Practice | Practice center, nine modes, weak-word scope, mistake history |
| Dictionary | Dictionary search, word details, saved words |
| Intelligence | Home recommendation order, weak-word ranking, difficult-word rotation, statistics notes |

The spec's six engines are internal boundaries, not menu items. No screen is named after an engine.

## 6. Content hierarchy of a level

```
Level (A1…C1)
└── 3 units (sequential, 4 lessons each)
    └── 12 lessons (12 words each)
        └── 12 words: 12 introductions + 12 scored recalls (24 steps)
```

Every level holds 144 fixture words in 12 sequential lessons of 12 words, grouped four lessons to a
unit: 3 units per level, 60 lessons and 15 units across the five levels, which is exactly the
production shape at prototype scale. A lesson is 24 steps — 12 introductions and 12 scored recalls —
so results are measured over the 12 scored steps, never over all 24. The full 6,080-word set fills
the same structure in Stage Two; no content decision is deferred (`migration-plan.md`).

## 7. Empty, loading and error states

| Screen | Empty state | Notes |
| --- | --- | --- |
| Review | "Nothing due" with next due date | No fake queue |
| Practice | Modes always available | Scope falls back to the level |
| Saved / Difficult / Mistakes | Named empty state + one action | Never a blank page |
| Dictionary | Prompt + recent searches; no-match message | No invented suggestions |
| Statistics | "No activity yet" with the reason | No zero-filled chart pretending to be data |
| Home | Complete state when nothing is due and the goal is met | Next action still offered |

## 8. URL and state rules

- Route state is in the URL (hash); session state is in the store and persisted.
- A session is a route (`/session/...`), so refresh resumes rather than dropping the learner.
- Results are a route (`/results/:kind`), so the back button does not skip the summary.
- The reset route exists only for reviewers and is linked from the prototype tools sheet.
