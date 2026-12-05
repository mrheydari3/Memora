# Production architecture (Stage Two proposal)

This is a proposal for the production implementation, not a description of work done. Nothing in this
document was implemented in Stage One.

## 1. Shape

Stay on Expo SDK 58 (RN 0.88, React 19.3) with expo-router and the existing PWA output. Do **not**
add a second framework. The prototype's value is its decisions and its domain rules; the components
must be rebuilt with the existing `components/v3` vocabulary, not copied from the prototype's DOM.

## 2. Route mapping

| Prototype route | Production route | Notes |
| --- | --- | --- |
| `/home` | `app/(tabs)/index.tsx` | Replaces today's deck home |
| `/learn`, `/learn/:level`, `/:unit`, `/:lesson` | `app/(tabs)/learn.tsx` + nested stack | New tab |
| `/review` | `app/(tabs)/review.tsx` | Keep the tab, replace the queue source |
| `/practice` | `app/(tabs)/practice.tsx` | New tab; games move under it |
| `/profile` + secondary | `app/(tabs)/profile.tsx` + stack | Settings becomes a stack screen |
| `/dictionary` | `app/dictionary.tsx` | New |
| `/session/*` | `app/session/*` | Modal presentation, no tabs |
| `/onboarding` | `app/onboarding/*` | First-run gate in the root layout |
| `/gallery`, `/reset` | — | Prototype-only; do not ship |

Tab count goes from four to five; Settings moves out of the tab bar. That is a navigation change
users will notice, so it needs a one-time explanation, not a silent swap.

## 3. Engines

The six engines become six modules under `lib/engines/`, with no React inside:

```
lib/engines/
├── curriculum/    6,080 words, level → unit → lesson graph, lookups
├── memory/        ts-fsrs wrapper (already exists as lib/fsrs.ts, extended)
├── learning/      session builders, answer application, recommendation order
├── practice/      nine mode generators, weak-word ranking
├── dictionary/    normalisation, search index, filters
└── intelligence/  statistics, forecasts, achievements
```

Each engine exposes pure functions over plain data. The prototype's `lib/` is a working reference
implementation of all six; port it with tests rather than rewriting from the docs.

## 4. Storage and migration

Today: nine `memory:*` AsyncStorage keys plus the `memory-v7` service-worker cache.

Target: keep the existing keys (do not orphan user data), add one namespaced curriculum record:

```
memory:v4:curriculum     → intro/lesson state, per-word curriculum position
memory:v4:sessions       → active session + undo stack
memory:reviewLog         → unchanged, extended with a `source` field ("lesson" | "review")
memory:settings          → extended with goal, voice, reduced motion, onboarding flag
```

Migration rules:

1. Read v3 keys; never delete them on first run (a user may downgrade).
2. Map existing cards to curriculum words by normalized `front` text; unmatched cards stay in a
   "legacy" deck that the app can still review in Stage Two, hidden from the new path.
3. Keep the old review log; add `source: 'legacy'` for entries that predate v4.
4. One migration function, idempotent, guarded by a `memory:v4:migrated` flag.
5. Service worker: new cache name (`memory-v8`), `skipWaiting` only after the migration completes,
   and a documented rollback to `memory-v7`.

## 5. Scheduling

Reuse `lib/fsrs.ts` and `lib/fsrs-params.ts` unchanged. The prototype's preset (0.90 retention,
1m/10m steps) matches production, so interval previews will not jump between prototype and app.
Keep the practice firewall: `source: 'practice'` must never reach `rateMemory`.

## 6. UI construction

| Prototype primitive | Production equivalent |
| --- | --- |
| Pane / Scene / Inset | `components/v3/Surface.tsx` variants |
| Button, IconButton | existing v3 button |
| OptionButton, RatingKeys | new, built on `Pressable` with `accessibilityRole` |
| Dock / Rail | `expo-router` tabs; RN `useWindowDimensions` for the 900px breakpoint |
| Sheet | `@gorhom/bottom-sheet` if already a dependency, otherwise a modal route |
| Charts | SVG via `react-native-svg` (already used for the ring) |
| Toast | existing pattern in `components/v3` |

Sessions on native should use a modal route so the OS back gesture is handled, and should keep the
prototype's rule that leaving asks first.

## 7. Performance

- Curriculum is static data: import per level so A1 does not pull C1 into memory on a cold start.
- Dictionary search runs on a prebuilt index of normalized strings, built once per level, in a
  `useMemo` or a worker if it blocks.
- Keep the lesson denominator fixed so progress never needs recomputation on resume.
- Target: first lesson start under 1.5s on a mid-range Android device; measure, do not assume.

## 8. Testing plan

| Layer | Test |
| --- | --- |
| Engines | Unit tests for queue building, practice firewall, undo, migration |
| Storage | Migration from a v3 fixture, idempotency, corrupt record fallback |
| Screens | Playwright (existing) for web; RN testing library for native |
| Accessibility | axe on web, screen-reader checklist per destination |
| Offline | Airplane-mode run of lesson/review/practice; SW cache invalidation |

## 9. Risks

1. **Content licensing** blocks public distribution regardless of code quality.
2. **Navigation change** (five tabs, Settings moved) needs a migration note for existing users.
3. **Native re-verification**: the prototype proves behaviour, not RN layout.
4. **Service-worker rollback** must be tested on the real origin, not just locally.
5. **Persian search on native keyboards** may need extra normalization for Arabic layouts.
