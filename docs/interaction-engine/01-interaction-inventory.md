# Interaction inventory

Every interaction entry point in the app, as found before this work, with what
owned it and what it became. Derived from `app/` and `components/` by reading each
surface: **112 `onPress` handlers**, 33 component files importing from
`react-native`, 11 files using `HapticPressable`, 7 calling `HapticsEngine`
directly.

Legend for **Duplicate risk**: `—` none, `D1` silent intent ticked anyway, `D3`
two dispatch owners for one gesture, `D6` no canonical event at all.

Legend for **Status**: `migrated` — states an intent and goes through the
boundary; `compat` — still on a legacy path, noted with why; `n/a` — not an
interaction.

## Global primitives

| Surface | Component | Action owner | Haptic owner (before) | Visual feedback | Trigger | Platforms | Dup risk | A11y need | Unified intent | Status |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Primary action | `Button` | screen `onPress` | `selection` via boundary | spring 0.975 + veil | release | all | — | role, name, disabled, 44px | `action.activate` | migrated |
| Secondary / text action | `Button` variants | screen `onPress` | `selection` | spring + veil | release | all | — | same | `action.activate` | migrated |
| `PrimaryButton` alias | `components/index` | as `Button` | as `Button` | as `Button` | release | all | — | same | `action.activate` | migrated |
| Icon control | `IconButton` | call site | `selection` | spring 0.92 + fill | release | all | — | 44px laid out, name required | `action.activate` | migrated |
| App-bar control | `v3/HeaderIcon` | call site | `selection` | none | release | all | — | name, 44px | `action.activate` | migrated |
| Dialog pill | `v3/ActionButton` | call site | `selection` or null | none | release | all | D1 | name, disabled | `action.activate` / `none` | migrated |
| Toggle | `ToggleSwitch` | `onToggle` | `toggleOn/Off` | knob spring | release | all | — | `role=switch`, `aria-checked` | `setting.toggle` / `preference.change` | migrated |
| Filter / chooser pill | `Chip` | call site | `toggleOn/Off` / `modalOpen` | fill spring 0.94 | release | all | D3 | `aria-pressed`, 44px | `filter.toggle` / `chooser.open` | migrated |
| Menu row | `menu/MenuItem` | call site | `selection` / `modalOpen` | none | release | all | D3 | role, name | `action.activate` / `chooser.open` | migrated |
| Submenu / select | `menu/Select`, `ActionMenu`, `ContextMenu` | call site | inherited from `MenuItem` | none | release | all | D3 | role, name, focus return | `chooser.open` | migrated |
| Sheet surface | `BottomSheetModal` | `onClose` | visibility effect `modalOpen/Close` | scrim + slide | effect | all | D3 | focus trap, scrim `accessible={false}` | `overlay.open/close` | reserved, no cue |
| Sheet scrim | `BottomSheetModal` | `onClose` | none (deliberate) | dim | release | all | — | hidden from AT | `overlay.close` reserved | compat (silent by design) |
| Menu surface | `menu/Menu` | parent state | visibility effect | presence timing | effect | all | D3 | focus return, Escape | `overlay.open/close` | reserved, no cue |
| Row | `v4/Row` | call site | none | opacity 0.7 | release | all | D6 | role=button, name from content | `row.open` | **compat** — see note |
| Search entry | `v4/SearchEntry` | call site | none | opacity 0.75 | release | all | D6 | name, 46px | `search.open` | **compat** — see note |
| Save word | `v4/SavedButton` | call site | `selection` via `IconButton` | IconButton | release | all | — | name states action | `word.save` / `word.remove` | migrated |
| Pronunciation | `v4/AudioButton` | call site | `selection` via `IconButton` | IconButton | release | all | — | name reflects TTS state | `action.activate` | migrated (TTS out of scope) |
| Banner action | `StorageNotice`, `SessionConflict` | `Button` | `selection` | Button | release | all | — | `role=alert` on the banner | `action.activate` | migrated |

Note on `v4/Row` / `v4/SearchEntry`: they live in `components/v4/index.tsx`, which
carries the uncommitted TTS work in the same file. Migrating them would have put
someone else's hunks into this branch's commit, so they are the one documented
compatibility gap (see `10-known-limitations.md`).

## Navigation

| Surface | Component | Action owner | Haptic owner (before) | Visual feedback | Trigger | Platforms | Dup risk | A11y need | Unified intent | Status |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Dock tab | `LiquidTabBar` `TabItem` | `navigateToTab` | `navigation`, null when focused | lens spring | release | all | D1 | `role=tab`, `aria-selected`, 44px | `nav.goto` / `none` | migrated |
| Dock, already-selected tab | `TabItem` | none | null → **ticked** | none | release | all | D1 | `aria-selected` | `none` | migrated (fixed) |
| Dock keyboard | `LiquidTabBar` keydown | `navigateRef` | direct engine call | lens spring + focus move | keydown | web | D3 | arrow keys, focus lands on destination | `nav.goto` (keyboard) | migrated |
| Dock swipe | `LiquidTabBar` PanResponder | `navigateRef` | `dragStart` / `dragEnd` | lens follows finger | move / release | all | — | not keyboard-reachable; tabs are | `nav.drag.start/commit/cancel` | migrated |
| Desktop rail | `NavRail` | `router.push` | `selection` | fill swap | release | ≥900px | — | `role=link`, `aria-current` | `nav.goto` | migrated |
| Back / close | `HeaderIcon` | `router.back` / `replace` | `selection` | none | release | all | — | name | `nav.back` | migrated (as `action.activate` where it is an action) |
| Redirects | `app/index`, `app/library` | route | none | none | mount | all | — | — | n/a | n/a |

## Learning surfaces

| Surface | Component | Action owner | Haptic owner (before) | Visual feedback | Trigger | Platforms | Dup risk | A11y need | Unified intent | Status |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Rating ×4 | `RatingButtons` | `onRate` → store | `reviewAgain/Hard/Good/Easy` | press wash | release | all | — | name includes interval; number keys | `review.rate` (target `rating:1..4`) | migrated |
| Rating by keyboard | `app/session.tsx` keydown | `rate()` | **none** | none | keydown | web | D6 | keys 1–4 documented on screen | `review.rate` (keyboard) | **compat** — the visual icon is event-driven; keyboard rating still calls the store directly |
| Undo | `app/session.tsx` | `undo()` | **none** | text only | release | all | D6 | 44px, name | `review.undo` | migrated |
| Answer option | `app/session.tsx` radiogroup | `choose()` | **none** | fill + correct/wrong wash | release | all | D6 | `role=radio`, `aria-checked`, keys 1–4 | `answer.select` | migrated |
| Answer result | `app/session.tsx` feedback | store | **none** | `successSoft` / `warningSoft` + label | after judging | all | D5 | `role=alert` | `outcome.correct` / `outcome.incorrect` | migrated |
| Match pairs | `app/session.tsx` pan | `onMatch` | **none** | tile states | drag / tap | all | D6 | tap path exists alongside drag | `answer.select` reserved | compat |
| Reveal / show answer | `Button` | store | `selection` | Button | release | all | — | name | `action.activate` | migrated |
| Practice scope | `ScopeChip` | state setter | none | opacity | release | all | D6 | `aria-pressed` | `filter.toggle` | migrated |
| Practice mode card | `app/(tabs)/practice.tsx` | `begin(mode)` | none | opacity | release | all | D6 | role=button, name | `session.start` | compat |
| Session complete | `app/results.tsx` | mount | **none** | none | mount | all | D5 | — | `outcome.success` | migrated |
| Achievement list | `app/achievements.tsx` | display | none | none | — | all | — | list semantics | `outcome.achievement` | compat — no "newly unlocked" signal exists without touching the ledger |

## Settings and chrome

| Surface | Component | Action owner | Haptic owner (before) | Visual feedback | Trigger | Platforms | Dup risk | A11y need | Unified intent | Status |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Haptics preference | `ToggleSwitch` in Settings | `update` | `toggleOn/Off` | knob | release | all | — | name, checked | `preference.change` | migrated |
| Animated icons preference | `ToggleSwitch` in Settings | `update` | `toggleOn/Off` | knob | release | all | — | name, checked | `preference.change` | **new** |
| Reduce motion preference | `ToggleSwitch` in Settings | `update` | `toggleOn/Off` | knob | release | all | — | name, checked, value names the OS fallback | `preference.change` | **new** |
| Settings row / link | `v3/SettingsPane` | `pushOnce` | via `IconButton`/`Row` | none | release | all | — | role=link, name | `nav.goto` | migrated |
| Sound effects | `ToggleSwitch` | `update` | `toggleOn/Off` | knob | release | all | — | name, checked | `setting.toggle` | migrated |
| Error retry | `app/_layout.tsx` | `retryLoad` | `selection` | Button | release | all | — | `role=main` present | `action.activate` | migrated |
| Launch / skeletons | `AppSplash`, `Skeleton*` | — | — | shimmer | — | all | — | `aria-busy`, hidden decor | n/a | n/a |

## Counts

| Measure | Before | After |
| --- | --- | --- |
| Files importing `HapticsEngine` directly | 3 (`Menu`, `BottomSheetModal`, `LiquidTabBar`) | **0** |
| Direct engine calls from UI code | 5 | **0** |
| Components that mount the iOS overlay | 11 unconditional | 11, each gated by intent and policy |
| Controls that could tick while declaring silence | 2 known call sites | **0** (unrepresentable) |
| Intents in the vocabulary | 24 haptic events, no lifecycle | 26 intents, 9 lifecycle phases |
| Interactions with no feedback at all | 6 (ratings by keyboard, undo, answers, outcomes, achievements, rows) | 3 compat gaps, listed above |
