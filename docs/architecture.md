# Architecture

Memora 4.0 is a single-page Expo web application. The browser owns the UI,
the learning state and the scheduling engine. There is no application server,
account service or cloud database.

## Runtime shape

```mermaid
flowchart TD
  URL["Expo Router URL"] --> ROUTES["app/ routes"]
  ROUTES --> SCREEN["V4Screen + v4 primitives"]
  SCREEN --> STORE["Zustand stores"]
  STORE --> ENGINE["Pure engines"]
  STORE --> STORAGE["AsyncStorage adapter"]
  STORAGE --> ROOT["memory:v4:root"]
  MIGRATE["v3 snapshot / backup / rollback"] --> STORAGE
  ENGINE --> SCREEN
  WORKER["worker.mjs"] --> ASSETS["dist/ static assets"]
  WORKER --> DOC["SPA document fallback"]
```

The production build is a static export in `dist/`. `worker.mjs` serves assets
and returns the SPA document for extensionless GET navigations. Expo Router then
resolves the route in the browser. The worker does not run application code.

## Route map

| Group | Routes |
| --- | --- |
| Entry | `/` → `/home`; `/library` → `/home` |
| Tabs | `/home`, `/learn`, `/review`, `/practice`, `/profile` |
| Course | `/level/[code]`, `/unit/[id]`, `/lesson/[id]`, `/word/[id]` |
| Learning | `/session`, `/results`, `/dictionary`, `/saved`, `/difficult` |
| Record | `/statistics`, `/achievements` |
| Settings | `/settings`, `/settings/tts`, `/settings/offline` |
| Fallback | branded not-found route |

`app/(tabs)/_layout.tsx` owns the five-destination shell. Below 900px it renders
`LiquidTabBar`; at 900px and above it renders `NavRail`. Settings deliberately
has no tab and is reached from Profile.

## Layers

### Routes (`app/`)

Routes read state from stores, call store actions and render shared primitives.
They do not compute FSRS intervals, mutate storage directly or build session
steps. The session route is the one place that translates UI events into the
session state machine.

### UI (`components/`)

- `components/v4/index.tsx` — the primary screen vocabulary: `V4Screen`,
  `Pane`, `AppText`, `Row`, `Button`, `Tag`, `Meter`, `ProgressRail`,
  `StatStrip`, `WordRow`, skeletons and empty/search states.
- `components/Chip.tsx` — filter/selection pill with a 44px target.
- `components/LiquidTabBar.tsx` and `components/NavRail.tsx` — the two shell
  navigations.
- `components/v3/` — only the Settings, page-header and surface components still
  rendered. It is not a second design system.
- `components/Skeleton.tsx` and `components/LaunchSkeleton.tsx` — first-paint
  loading grammar.

See [design-system.md](design-system.md).

### State (`store/`)

| Store | Responsibility |
| --- | --- |
| `useLearningStore` | Hydrates `AppState`; exposes start/resume/answer/reveal/rate/undo/next, bookmarks and preferences. Every transition writes the whole immutable state through a serialized write chain. |
| `useSettingsStore` | TTS, offline preference, sound, haptics and install flags. Settings currently persists through the legacy `memory:settings` repository key; the v4 root also carries a settings snapshot for migration/export. |
| `useInstallStore` | PWA install state and prompt availability. |

The learning store is the source of truth for lesson/review/practice progress.
Screens never duplicate its derivations.

### Engines (`services/engines/`)

The engines are pure and unit-tested:

| Module | Responsibility |
| --- | --- |
| `curriculum.ts` | Builds levels, units, lessons and indexes from `data/englishVocab/*`. |
| `session.ts` | One state machine for lesson, review and practice; fixed denominators, answers, undo, results. |
| `memory.ts` / `schedulers/fsrs.ts` | The FSRS-6 path. It now schedules only a word whose stored answers cannot be replayed, labelled `legacy`. |
| `exercises.ts` | Choice, spelling, cloze, listening and matching step builders. |
| `persian.ts` | Persian normalisation and dictionary search. |
| `stats.ts` | Overview, level progress, achievements and forecasts derived from the log. |
| `format.ts` | Dates, counts, percentages, durations and stable event ids. |

`services/memory-engin/` is the shipping scheduler: FSRS-7 through `ts-fsrs`
6.0.1, with one boot, one adapter and one policy. `memory-engin/live.ts` decides
per word which engine schedules it; `storage/engineDefault.ts` marks a new
library at launch and moves an existing one by replay, once, or leaves it
untouched and says why. Practice never reaches either engine.

The engine never imports React. Given the same state, time and input, it produces
the same next state.

### Storage (`services/storage/`)

- `migrate.ts` — versioned v4 root, v3 backup, verification and rollback.
- `appMigration.ts` — one migration attempt per process and the v3 snapshot read.
- `learning.ts` — load the v4 learning state and delegate durable writes.
- `persistence.ts` — atomic temp-root swap, 100-record progress chunks, quota
  prune-and-retry, and chunk hydration on load.
- `data/repository.ts` — the legacy collection repository still used by Settings
  and by migration/export.

The root is `memory:v4:root`. Card bodies remain at `memory:cards:all` and the
root holds a manifest (`key`, `count`, `deckIds`), so the 6,080-card payload does
not duplicate inside the root or get rewritten on every answer.

A full 6,080-word learning state is 2,577,547 bytes with review history. When a
root would exceed 512,000 bytes, or is already chunked, memory and review events
live in 100-record `memory:v4:progress:<generation>:m|r:<n>` keys and the root
holds a small `progress` descriptor. The swap is temp-root first; quota recovery
prunes the v3 backup and retries once. See
[storage-v4-migration.md](storage-v4-migration.md).

## Data flow

### Boot

1. The static document paints the launch shell.
2. The root layout hydrates `useSettingsStore`.
3. A screen that needs learning state calls `useLearningStore.load()`.
4. `loadLearningState()` calls `ensureV4Storage()` once.
5. A valid root is returned; a v3 install is backed up and migrated; no install
   is seeded by the app’s initial state path.
6. `ensureDefaultEngine()` moves a stored library by replaying its answers once;
   a brand-new or empty library writes nothing — it is FSRS-7 by default
   (`isNewLibrary`), the scheduler is installed when a session starts, and the
   marker is written with the library's first saved answer. The marker is a
   field on the root, and an explicit return to the previous scheduler is stored
   beside it.
7. The screen renders; loading placeholders occupy the final layout until the
   state arrives.

### Answering

1. A route calls a store action (`choose`, `answerText`, `match`, `rate`).
2. The store passes the current immutable state to `session.ts`.
3. The engine updates memory/reviews/session and returns a new state.
4. The store commits to memory first, then queues an atomic root or chunked save.
5. On reload, the persisted session resumes at the same index and denominator.
   If the save failed, the session still completes in memory and shows a quiet
   non-blocking notice instead of discarding the answer.

Double taps are rejected inside the engine by a per-step answer check. Practice
records exposure but never calls the scheduler.

### Results

Finishing a session clears `session`, writes `lastResult`, appends the lesson or
practice record and a study-log row. `/results` reads `lastResult`; a direct
visit shows the last result or an honest empty state.

## Local-first constraints

- No account or network API is required to learn.
- State survives refresh through browser storage.
- The optional service worker caches the app shell and runtime assets, and
  answers every in-app URL from that shell offline. Disabling it does not remove
  the local learning data.
- Export produces a JSON backup. Clearing site data removes the course progress.
- The 6,080-card payload is never copied into every root write.

## Failure behaviour

- A failed v3 read writes nothing.
- A failed backup/verification writes no v4 root.
- A failed root verification restores the prior root or removes the partial one.
- A failed learning load shows a retry state rather than silently resetting.
- A failed chunk write removes only its new generation; the old root stays live.
- A quota failure logs its real storage error and retries once after pruning the
  v3 backup. If it still cannot save, state stays in memory and the UI shows a
  quiet save notice.
- Storage writes are serialized; an error is surfaced without clearing state.

## Verification boundaries

Chromium is the verified browser. Firefox and WebKit pass the navigation and
statistics smoke against the export but are not fully verified. The owner runs
the live build on an iPhone 15 Pro (iOS 27.2.1) in Safari and as an installed
PWA; no automated run covers that device. Memora 4.0 ships as web/PWA; no native
build is required. See [testing.md](testing.md) and
[release-gate.md](release-gate.md).
