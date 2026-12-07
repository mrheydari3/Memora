# Unified Interaction Engine 1.0.0 — the audit

> **Superseded in part by 1.1.0.** The vendored animated icon mode this audit argues
> for was removed on the owner's device feedback (heavy and laggy on an iPhone in
> Safari). The geometry and its MIT notice remain; the channel, the keyframes, the
> preference and the counters do not. See [Motion and colour policy](06-motion-and-colour.md).

Branch `feat/unified-interaction-engine`, off `main` `d8bdb91` (app `4.0.0`,
Memory Engin `7.0.0`). Unmerged, **undeployed**. Every claim below is from reading
this repository, and each one names the file and line it came from.

The brief was written before this audit. Two of its premises do not hold in this
tree, and they change the design, so they come first.

## 0. Corrections to the brief's premises

**Reanimated has zero call sites.** `package.json` lists `react-native-reanimated
4.7.1` and `react-native-worklets 0.13.0`, and `babel.config.js:8` registers the
plugin. No file under `app/`, `components/`, `motion/`, `hooks/`, `services/`,
`store/` or `theme/` imports it. The entire motion layer (`motion/index.ts`, 464
lines before this work) is React Native's `Animated`. So the choice between
"official Motion" and "vendored adaptation" is not a choice between two runtimes
the app already has — it is a choice between adding one and using the one already
here. ADR-06 and ADR-07 take that into account.

**`@animateicons/react` cannot run on native.** Version 0.13.0 (MIT) is built on
`motion/react`, declares `react` **and `react-dom`** as peers, and renders DOM
`<svg>`. It also reads `window` implicitly through `motion`. This app builds for
iOS and Android as well as web. ADR-07 records the measurement and the resulting
decision.

## 1. What the haptic layer actually was

Confirmed by reading, not by documentation:

| Fact | Evidence |
| --- | --- |
| One semantic vocabulary of 24 events, one preset table | `services/haptics-core.ts:19-41`, `:66-160` |
| Two gates: a module-level repair lock and a switch-layer decision | `services/haptics.ts:43`, `services/haptics-web.ts:82-104` |
| The repair lock is `false` in the shipped tree | `services/haptics.ts:43` |
| Per-key cooldowns 40–600 ms, plus a global 60 ms coalesce for `modalOpen`/`modalClose` | `haptics-core.ts:214-275` (now removed) |
| The iOS web path is a real `<input type="checkbox" switch>` under a `<label>` | `components/haptics/NativeSwitchOverlay.tsx:60-110` |
| The overlay was mounted from "layer available and not disabled", never from the intent | `HapticPressable.tsx:92` (before this work) |
| 9 components stated one intent; 2 components (Menu, BottomSheetModal) ticked from a visibility effect; 1 (dock) ticked from a keydown handler and a pan responder | `Menu.tsx:708`, `BottomSheetModal.tsx:253`, `LiquidTabBar.tsx:389,414,485` |
| 112 `onPress=` handlers exist across `app/` + the sheet/menu/v3 primitives | `grep -rn "onPress=" app components/menu components/v3 components/BottomSheetModal.tsx` |

## 2. Defects, in the order they mattered

### D1 — a silent intent still ticked on iOS web

`haptic={null}` is documented as "action without feedback" (`HapticPressable.tsx`,
before). The component then rendered the overlay when `layer.active && !disabled`,
which never looked at `haptic`. Two live call sites passed `null`:

- `LiquidTabBar.tsx:109` — `haptic={focused ? null : 'navigation'}`. Pressing the
  tab you are **already on** mounted a switch and the system ticked: a navigation
  cue for a navigation that did not happen.
- `v3/ActionButton.tsx:61` — `haptic={haptic ? 'selection' : null}`. A dialog pill
  that opted out of feedback still ticked.

Severity: user-facing, on the owner's own device, in both Safari and the installed
app. This is the single clearest reason the old layer could not be repaired by
adding a condition — the shape of the API made silence unrepresentable.

### D2 — two independent suppression paths

`HAPTICS_REPAIR_MODE` gated the engine for every platform at module scope.
`decideSwitchLayer()` gated the overlay from the stored preference plus a rollout
constant. They were not aware of each other:

- repair `true` + rollout `'all'` = dead engine, live overlay (the exact state the
  previous branch was in while validating);
- `hapticsAllowed()` returns **`true`** when the settings store is not mounted
  (`haptics.ts:44-52`), while the overlay path defaults from a React subscription;
  two different "not loaded yet" answers for one question;
- Settings had to render a lock state that only one of the two paths knew about
  (`app/settings/index.tsx:468`, before).

### D3 — duplicate dispatch ownership, hidden by cooldowns

Three gestures had two owners each:

| Gesture | Owner A | Owner B | Hidden by |
| --- | --- | --- | --- |
| Menu opens | `MenuItem` → `modalOpen` | `Menu` visibility effect → `modalOpen` | 60 ms coalesce + 180 ms cooldown |
| Sheet opens | `Chip` → `modalOpen` | `BottomSheetModal` visibility effect → `modalOpen` | same |
| Dock navigation | `TabItem` → `navigation` | dock `keydown` handler → `HapticsEngine.navigation()` | 80 ms cooldown |

The cooldowns made the symptoms invisible. They did not make the design sound: a
second owner can still dispatch from a path the user did not touch, and the
"which one won" answer depended on timing.

### D4 — an unbounded cache behind a public escape hatch

`lastDispatch: Map<string, number>` (`haptics-core.ts:217`) was keyed by
`options.key ?? event`, and `play(event, { key })` was documented as a "custom
dedupe key" for features and tests. Nothing evicted an entry; only `reset()`
emptied the map. No production caller passed a key, so nothing leaked **today** —
but "no caller does" is not a bound, and a release gate asks for one.

### D5 — outcome feedback had no caller at all

`success`, `error`, `warning`, `achievement` and `actionComplete` existed in
`HAPTIC_PRESETS` and no screen used them:

```
grep -rn "Haptic" app/session.tsx app/results.tsx "app/(tabs)/practice.tsx" app/achievements.tsx
  → no matches
```

A correct answer produced audio (`playAnswerSound`) and a colour wash, and no
tactile or icon-level outcome. That is the same class of gap the previous branch
found in the study ratings: a vocabulary with no user.

### D6 — no canonical event, so several paths had no feedback at all

The keyboard rating path called `rate()` straight from a `keydown` listener
(`app/session.tsx:204`), the dock drag called the service from a `PanResponder`,
and the session's `Undo` was a bare `Pressable`. None of these passed through a
boundary that knew the intent, the modality or the lifecycle, so none of them could
be reasoned about — and on iOS web none of them could tick.

## 3. What this work changed

Repaired at the source, with the classes removed rather than the instances hidden:

1. The overlay is now mounted from the **resolved haptic owner of the intent**
   (`shouldMountSwitch`). A silent intent resolves to owner `none`; there is no
   condition to forget. D1 cannot recur without changing the policy.
2. `HAPTICS_REPAIR_MODE` is deleted. One `resolveChannels()` answers for tactile,
   motion and colour, and it reports a *reason* per channel instead of a boolean.
3. Both visibility-effect owners and the dock's direct engine calls are removed;
   the press states the intent and the surface claims nothing. The 60 ms global
   coalesce is deleted because it was compensating for that duplication.
4. The cache is a bounded LRU with a TTL and a closed key namespace
   (`intent|target`), and a test drives 10,000 deliveries through an 8-entry cache.
5. Outcomes are wired to real results: `outcome.correct` / `outcome.incorrect`
   from the session's own feedback, `outcome.success` from a mounted result.
   `outcome.*` cannot be constructed by a press: the coordinator refuses an
   outcome intent without an outcome value, and a test asserts it.

## 4. What was deliberately not touched

- The Memory Engin, FSRS-7, the migration, the learning ledger and every scheduling
  calculation. The engine imports none of them and a structural test enforces it.
- `theme/` and the Nocturne Focus identity: no colour value was added. The colour
  channel resolves token **names** only.
- Layout: no spacing, size or structure changed on any screen. The dock's lens
  geometry, the rail's width and every page measure are untouched.
- The uncommitted TTS work in the working tree. Its files were hashed before this
  branch started and re-hashed at the end; see `09-verification.md`.
- Text-to-speech entirely, as instructed.
