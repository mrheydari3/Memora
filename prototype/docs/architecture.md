# Prototype architecture

## 1. Why a separate Vite app

The production app is an Expo SDK 58 application. A second Expo app nested inside it would share
Metro's module graph, native config resolution and dependency versions, which is exactly the
coupling the brief forbids. The prototype is therefore:

```
prototype/memora-v4/          isolated Vite 8 + React 19.3 + TypeScript 7 app
├── index.html                own entry document
├── vite.config.ts            own config, own port (5184), palette generated here
├── src/                      application source
├── public/                   fonts and brand assets copied from the repository
├── scripts/                  fixture extraction, wireframes, verification, reset guard
├── wireframes/               generated SVGs + index.html
└── docs/                     this package
```

Dependencies are installed locally in `prototype/memora-v4/node_modules`. The production
`package.json` is untouched; the prototype's only shared dependency with production is `ts-fsrs`,
pinned to the same version so scheduling behaviour matches.

Trade-off, stated plainly: the prototype does not exercise React Native primitives. Layout and
component structure map to RN equivalents, but nothing here proves the native build. Stage Two must
re-verify on device.

## 2. Layer map

```
src/
├── lib/                 domain — no React, no DOM
│   ├── types.ts         domain types (Word, Memory, Step, ActiveSession, AppState, Prefs)
│   ├── curriculum.ts    720-word fixture, levels, units, lessons, lookups
│   ├── memory.ts        ts-fsrs wrapper, ratings, previews, retrievability, mastery
│   ├── exercises.ts     deterministic step builders (choice, spell, cloze, match, speed)
│   ├── session.ts       queue building and answer application (lesson/review/practice)
│   ├── recommendation.ts documented Home rule order
│   ├── stats.ts         overview, forecasts, weekly activity, achievements, weak words
│   ├── scenarios.ts     eleven deterministic demo states
│   ├── persian.ts       Persian normalisation and English answer matching
│   ├── format.ts        dates, counts, durations, ids
│   ├── platform.ts      speech synthesis adapter with honest unavailability
│   ├── router.tsx       hash router, Link, useRoute, focus announcement
│   └── store.tsx        reducer-style actions + persistence + validation
├── ui/                  primitives
│   ├── core.tsx         Button, Pane, Pill, Chip, Toggle, Segmented, Sheet, Toast, …
│   ├── word.tsx         WordHead, AudioButton, BookmarkButton, OptionButton, RatingKeys, feedback
│   ├── charts.tsx       bars, forecast, donut, progress rail, data notes
│   ├── shell.tsx        AppBar, Dock, Rail, PrototypeSheet, PageFooter
│   └── Icon.tsx         inline SVG icon set
├── screens/             one file per destination group
└── styles/              app.css + palette.generated.css
```

Rules enforced by review:

- `lib/` never imports React or DOM APIs (except `platform.ts`, which wraps browser speech).
- Screens never compute scheduling; they call session/store actions.
- No component declares a colour literal; every value comes from a generated custom property.

## 3. State

`AppState` is one plain object, persisted whole:

| Field | Purpose |
| --- | --- |
| `prefs` | level, goals, voice, rate, sound, haptics, reduced motion, offline cache, onboarding flag |
| `memory` | `Record<wordId, Memory>` — FSRS card mirror + exposure counters |
| `reviews` | append-only review log (rating, timestamps, interval) |
| `mistakes` | practice/lesson mistake events |
| `lessons` | per-lesson results and completion |
| `practice` | practice session summaries |
| `session` | the active session, including steps, index, revealed, undo stack |
| `newByDay` | introduced-words counter per local date |
| `studyLog` | daily activity (reviewed, introduced, minutes) |
| `lastResult` | what the results screen renders |
| `scenario`, `simulatedOffline` | prototype controls |
| `bookmarks` | saved word ids |

Persistence: `localStorage['memora.v4.proto.state.v1']`, loaded with a schema check and a version
field; a malformed record falls back to a fresh state instead of crashing. Writes are debounced by a
single effect.

## 4. Session engine

`buildLessonSession` / `buildReviewSession` / `buildPracticeSession` return an `ActiveSession` with a
fixed step array. `submitAnswer` sets feedback; `continueSession` advances; `rateReview` applies
FSRS once and pushes an undo snapshot; `undoLastReview` restores it.

Two invariants are load-bearing:

1. **Practice cannot write memory.** `buildPracticeSession` marks the session `kind: 'practice'`, and
   the answer path branches before any `rateMemory` call.
2. **Session starts answer synchronously.** The store builds a session from committed state before
   committing, so `startLesson()` can return a real boolean. (An earlier version set a flag inside a
   state updater; React may run or discard that updater, so "Start learning" occasionally fell
   through to Home. Fixed and covered by the walkthrough.)

## 5. Design tokens

`vite.config.ts` reads `theme/palette.js` and `theme/v3.ts`, then writes:

- `src/styles/palette.generated.css` — `--m-color-*`, fills, rims, radii, heights, space, icon sizes,
  type steps, shadows.
- `src/theme/palette.generated.ts` — typed mirror for the few places TS needs a value.

Translucency uses `color-mix()` over those variables, so no alpha hex is hand-written either.

## 6. Routing

A 40-line hash router: `useRoute()` parses `#/path?query` into segments and a query map; `navigate()`
writes history; `Link` renders a real anchor so middle-click and "open in new tab" work. On route
change the app focuses `#main` and announces the destination in a polite live region.

## 7. Failure handling

| Failure | Behaviour |
| --- | --- |
| Corrupt storage | Fresh state, no crash, no silent partial load |
| Invalid backup | Validation message; existing state untouched |
| No speech voice | Buttons stay visible and explain; auto-speak does nothing |
| Practice pool too small | Widens to level, then to all words |
| Empty queue | Named empty state with the next due date |
| Unknown route | Not-found screen with a route back |
| Session with no steps | Start actions return false; the caller navigates to Home |

## 8. What is deliberately minimal

No state library, no CSS framework, no router package, no icon package, no test framework. The
prototype has three runtime dependencies (`react`, `react-dom`, `ts-fsrs`) and five dev dependencies.
Every abstraction it adds would be one Stage Two has to undo.
