# iOS PWA button haptics — restoration report

Branch `feat/ios-pwa-button-haptics`, off `main` (`50d769c`). Unmerged, undeployed.
App-side UI work only: no FSRS, no Memory Engin 7, no storage, no curriculum, no
design changes.

---

## 1. What the audit found

Read: `services/haptics.ts`, `services/haptics-core.ts`, `components/Button.tsx`,
`components/IconButton.tsx`, `components/v3/ActionButton.tsx`,
`components/v3/HeaderIcon.tsx`, `components/Chip.tsx`,
`components/ToggleSwitch.tsx`, `components/menu/MenuItem.tsx`,
`components/NavRail.tsx`, `components/LiquidTabBar.tsx`,
`components/v4/index.tsx`, `components/BottomSheetModal.tsx`, `app/session.tsx`.

Four findings, in order of how much they mattered.

**1. On iOS web there was no hardware path at all.** `services/haptics.ts` picks
its driver by platform: `expo-haptics` on native, and on web a driver with one
method — `navigator.vibrate`. iOS Safari and an installed web app do not have
`navigator.vibrate`; the driver checks for it and returns. So every haptic call
made by the web build ended in a guarded no-op. The architecture was correct and
the phone was silent, exactly as reported.

**2. Even that path was closed.** `HAPTICS_REPAIR_MODE = true` makes
`hapticsAllowed()` return false, so `core.play()` returned before reaching a
driver, on every platform. Settings reflected this honestly (the row is locked
and reads "off"). Any measurement taken today would have been measuring the lock,
not the code.

**3. Feedback policy was scattered across the UI.** Nine components called
`HapticsEngine.*` from inside their own `onPress` — Button, IconButton,
ActionButton, HeaderIcon, Chip, ToggleSwitch, MenuItem, NavRail, and the dock's
tab items. Two more called it from effects (`Menu`, `BottomSheetModal` for the
overlay cue). The engine's *semantics* were centralised; the *decision that a
press deserves a tick* was not.

**Duplicate dispatch: no case could fire twice, but the risk was structural.**
The engine already de-duplicates per key (40–600 ms cooldowns) and coalesces
`modalOpen`/`modalClose` within 60 ms of another cue, precisely so a trigger's
tick and the sheet's arrival do not read as a double buzz. The real exposure was
two owners of one gesture — `MenuItem` calling `modalOpen` while `Menu`'s
visibility effect called it again. Cooldowns hid it. This change removes the
class of bug rather than the instance: after it, a press states its intent once
and one component resolves it.

**4. A genuine defect nobody had reported: the four review ratings had no
haptics on any platform.** `app/session.tsx` drew Again / Hard / Good / Easy as
four anonymous `Pressable`s. They played the answer sound and called `rate()` and
nothing else. `HapticsEngine` exposes `reviewAgain`, `reviewHard`, `reviewGood`
and `reviewEasy` with distinct calibrated weights — a vocabulary with no caller in
the entire app. Those four are now a shared primitive (`components/RatingButtons.tsx`)
and they are wired like everything else, so the weights finally reach Android's
semantic engine too.

What the engine exposes, unchanged: a closed `HapticEvent` vocabulary, a
`HAPTIC_PRESETS` table (web pattern, native preset, Android semantic effect,
cooldown), one `play()` with preference gating and de-duplication, and the
service lock. Nothing in `haptics-core.ts` changed; nothing in `haptics.ts`
changed either.

---

## 2. Which of the three confirmed methods was implemented

**All three, in one island — and the trusted label is the one doing the work.**

The device-confirmed results were (1) a bare `<input type="checkbox" switch>`,
(2) a switch under a direct-touch overlay, (3) a trusted label bound to a switch.
Inside a real button, methods 1 and 2 alone are unusable: the switch has to be
invisible, and if it only receives touches inside its own rendered box, most of a
button's area would have no feedback. Method 3 covers the box.

`components/haptics/NativeSwitchOverlay.tsx` builds one DOM island inside the
button:

- a `<label>` filling the button's box, `aria-hidden`, bound to the input;
- inside it the real `<input type="checkbox" switch>` at 1% opacity filling the
  same box, out of the tab order.

A finger anywhere on the button activates the native control: directly when it
lands on the switch (method 2), through the label when it does not (method 3),
with the same system switch as method 1 doing the toggling. WebKit animates that
control and plays its tick; the browser dispatches the click; the button's own
`onPress` runs and performs the action. **The action never comes from the switch,
and no code path clicks anything.**

**Why 1% opacity and not 0:** a control at 0 opacity is still hit-tested in
principle, but a fully transparent native control is the kind of node a rendering
path may skip. 1% is invisible on any background and keeps the control
composited.

**What held up, and what is still only hoped for.** In a real browser the island
does what the technique needs: the click on the label toggles the native checkbox
and produces **exactly one** action (asserted in `tests/e2e/haptics-lab.spec.ts`).
That is the part a laptop can prove. The tick itself is the OS's, and only the
phone can confirm it — see §6. This implementation is also the first place the
three methods are tested *inside a button with a role, a name, a press animation
and a disabled state*, which is the question the brief actually asked.

**No forbidden technique is used anywhere:** no programmatic `.click()`, no
synthetic touch or `dispatchEvent`, no document-level hidden switch, no vibration
loop, no external haptics library, no audio.

---

## 3. The component and the gate

### `components/haptics/HapticPressable.tsx`

A press states one intent (`haptic="reviewGood"`) and the component resolves it:

| environment | what happens |
| --- | --- |
| iOS web / installed PWA, layer mounted | the native switch ticks; the semantic engine stays out of it |
| any other web browser | `HapticsEngine.play(intent)` — today's path, unchanged |
| native iOS / Android | `HapticsEngine.play(intent)` — the Taptic Engine / semantic Android driver |
| haptics turned off | no island is mounted and `isHapticsAllowed` gates the engine |
| disabled | no island, no `onPress`, no tick |

It renders a normal `Pressable` and adds one child (the island) when — and only
when — the layer is mounted. Same role, same name, same focus, same disabled
state, same press handlers, same geometry: no wrapper element, no layout change,
no extra tab stop.

### `services/haptics-web.ts`

The decision, as pure functions so it can be unit-tested: `isIosWeb` (UA, plus
the iPadOS-as-Mac case), and `decideSwitchLayer({ platform, probe, hapticsEnabled,
inLab, rollout })` returning `active` or one of four reasons the lab prints
verbatim (`native-platform`, `not-ios-web`, `preference-off`,
`awaiting-validation`).

One knob: `HAPTIC_SWITCH_ROLLOUT`.

- `'lab'` — the island exists only inside the Haptic Lab, so the technique is
  proven inside the real primitives before any iPhone user meets it. This is how
  it shipped to the phone for validation.
- `'all'` — **what ships now.** Every iOS web press, after the device confirmed.

`HAPTICS_REPAIR_MODE` was **`true`** while the layer was being validated: the
switch layer is a separate path to hardware, not an unlock of the old engine. It
is **`false`** now that the hardware confirmed it, which restores the engine on
native and Android and lets Settings read the stored preference again.

The preference is read from the settings store on every render, so the lab's
toggle mounts and unmounts the layer immediately, and `off` means gone — not
merely quiet.

---

## 4. What now routes through it

| Component | Intent | Notes |
| --- | --- | --- |
| `Button` (and `PrimaryButton`, its alias) | `selection` | the app's primary and secondary actions |
| `IconButton` | `selection` | sheet close, deck controls, steppers |
| `v3/ActionButton` | `selection` (opt-out via `haptic={false}`) | dialog confirm/cancel pills |
| `v3/HeaderIcon` | `selection` | app-bar and page headers |
| `Chip` | `toggleOn` / `toggleOff` / `modalOpen` | filters and choosers |
| `ToggleSwitch` | `toggleOn` / `toggleOff` | settings rows, including the haptics preference itself |
| `menu/MenuItem` | `selection`, `modalOpen` for a submenu | menu action rows |
| `NavRail` | `selection` | wide-layout navigation |
| `LiquidTabBar` tab | `navigation` | dock tabs; keyboard tab changes keep their own call |
| `RatingButtons` (new) | `reviewAgain` / `reviewHard` / `reviewGood` / `reviewEasy` | the four study ratings, extracted from `app/session.tsx` |

Deliberately not wired, and why:

- **The sheet scrim** (`BottomSheetModal`'s dismiss `Pressable`) — dismissing by
  tapping outside is not an action a thumb expects feedback from, and a tick there
  would fire on every mis-tap.
- **List rows and the search entry** (`components/v4` `Row`, `SearchEntry`) — rows
  are content navigation, not the button set the brief names; wiring them would
  put a tick on every scroll-stop mis-tap in long dictionaries.
- **Swipe, scroll, drag, card transitions, automatic and background events** —
  out of scope by the brief. The dock's drag cues and the sheet's open/close cues
  still go through the engine exactly as before.

`app/session.tsx` changed in one way: the four rating buttons now come from
`RatingButtons`. Their appearance is copied verbatim (56px tile, same fill, same
two text steps, same accessible names including the interval preview).

---

## 5. Interaction safety

Each claim below is asserted in `tests/e2e/haptics-lab.spec.ts` (dev server) or
`tests/boot/phase13-haptics-lab.spec.ts` (production export).

- **One action per press.** A click on the island toggles the switch and
  produces exactly one call to the button's handler. The overlay is *not* given
  an action of its own, so there is nothing to de-duplicate at the app level.
- **One control per press.** The island adds no role, no name and no tab stop:
  asserted with axe and with a 12-step Tab walk that never lands on the island.
- **A cancelled press submits nothing.** The browser activates a label on a
  completed tap; a press released away from the control does nothing (asserted).
- **Scrolling and touch.** The island sets `touch-action: manipulation`, which
  keeps panning and only drops the double-tap zoom delay (asserted). The island
  has no scroll handler, no passive listener and no `preventDefault`.
- **No layout shift.** The island is absolutely positioned inside the button and
  the component adds no wrapper element: the DOM structure of every primitive is
  the one it had, plus one absolutely positioned child on iOS only. Desktop
  screenshots are unchanged.
- **Disabled.** No island is mounted and `Pressable` is `disabled`; asserted to
  produce no action and no island.
- **Keyboard.** Enter/Space still activate the button through `Pressable`; the
  island is `tabindex="-1"`, so nothing changes for a keyboard user (asserted).
- **Focus and names.** `HapticPressable` forwards `ref`, so the menu's
  focus-return and the dock's keyboard focus still work; every existing
  `accessibilityLabel`/`role`/`aria-*` passes through untouched.
- **Ghost clicks.** None: the action comes from the browser's own click on the
  button, the same event path a tap has always taken.

**Known finding, accepted with a reason.** axe reports `nested-interactive` on
the islands: a native control inside `role=button`. That containment is the
technique — the button must own a switch to toggle. Removing the finding would
need either a positioned wrapper around all nine primitives (a layout change this
task may not make) or a single document-level switch (a hidden global switch,
which the brief forbids). The island is made inert instead: `aria-hidden`,
`role="none"`, `tabindex="-1"`, so no screen reader announces it and no keyboard
reaches it. The test asserts every other axe rule is clean plus those three
attributes. If the owner wants the finding gone at any cost, the wrapper is the
only route, and it should be a separate visual-regression-checked change.

---

## 6. The Haptic Lab

`app/haptics-lab.tsx`. **Not reachable in a production build**: it renders a
redirect to `/home` unless the bundle is a development server or was exported
with `EXPO_PUBLIC_MEMORA_HAPTIC_LAB=1`. A production export has neither, and
`tests/boot/phase13-haptics-lab.spec.ts` proves it against `dist/`.

### URL for the phone

Dev server (fastest, no install):

```
http://172.20.10.2:8082/haptics-lab
```

Exported build (needed for the installed-PWA check):

```
http://172.20.10.2:8092/haptics-lab
```

built and served locally with no deploy:

```
npm run build:lab      # exports with the lab flag into dist-lab/ (--clear)
npm run serve:lab      # http://0.0.0.0:8092, LAN-reachable
```

The `--clear` is deliberate: this worktree shares `node_modules` with the main
checkout, so Metro's cache is shared too, and an export can otherwise reuse the
previous bundle and ignore the flag. Both URLs above were opened from
`dist-lab/` and `dist/` during the work and answer 200; the installed-PWA path
needs the 8092 one, because only an exported document carries the manifest, the
icon and `apple-mobile-web-app-capable`.

If the phone reports the network cannot be reached, the hotspot address has
changed — `ipconfig getifaddr en0` on the Mac gives the one to use, and both
servers already listen on every interface.

### What is on the bench

1. **Layer** — mounted or not, the exact reason, the stored haptics preference,
   the rollout value, repair mode, and a toggle that writes the real preference.
2. **Method 1** — a bare visible native switch. Flip it: that tick, if any, is
   the system's and has nothing to do with Memora.
3. **Method 3** — a visible switch activated only by a separate trusted label.
4. **Production buttons** — primary, secondary, icon, header control, action pill,
   each with its own counter.
5. **Review ratings** — Again / Hard / Good / Easy, the same component the study
   screen renders, with interval previews filled in.
6. **Disabled** — a disabled button, a disabled icon button and a disabled rating
   row, with a counter that must stay at zero.
7. **Diagnostics** — total presses, the last five, the live decision and the raw
   user agent.

A control that increments twice is the failure mode this bench exists to catch;
a control that increments once but does not tick is the platform telling us
something the browser cannot.

---

## 7. Tests

Before this branch: unit 482 pass, surfaces 11 pass (54 surfaces), design clean
(62 files), boot 31, e2e 121.

After: **unit 491 pass** (9 new in `services/haptics-web.test.ts`), **surfaces 11
pass** with 55 surfaces (the lab route is registered as `HB-01`), **design clean
(67 files)**, **boot 32 pass** (1 new production-export guard), **e2e 131 pass**
(10 new in `tests/e2e/haptics-lab.spec.ts`).

The lab only exists in a build made for it, so CI's second e2e pass (the audit
suite against the production export) reports **115 passed and the 10 lab specs
skipped** — each of them asks the build on the other end whether it serves the
lab and skips itself when it does not, instead of asserting a page the shipped
app must not have. The production side is asserted where it belongs, in
`tests/boot/phase13-haptics-lab.spec.ts`. That pass caught this branch's only
red job: the lab specs originally ran blindly against the export.

CI runs the whole set on the branch head: typecheck, unit, surfaces and
fixtures, design tokens, engine integrity, storage and concurrency, production
build, boot and offline (export), cross-browser (chromium, firefox, webkit),
e2e against the dev server, and e2e against the production export.

What they prove: the platform/preference/rollout decision, one action per press,
no island when disabled or when feedback is off, no island on a non-iOS browser,
the island inert to assistive tech and the keyboard, buttons still working with
the layer removed, the four ratings acting independently, and the lab absent from
a production export.

**What no automated test here proves: that a phone vibrates.** A browser on a
laptop has no Taptic Engine. Any green tick in this document is about wiring.

---

## 8. What the phone must confirm

Do these twice: once in **Safari**, once from the **installed icon**. Open the lab
URL in Safari → Share → Add to Home Screen → open it from the icon.

1. **Method 1** — flip the bare switch. Tick / no tick.
2. **Method 3** — press the label beside the switch. Tick / no tick.
3. **Production buttons** — one press each on primary, secondary, icon, header
   control, action pill. Each counter must go up by exactly one, and each should
   tick.
4. **Review ratings** — press Again, Hard, Good, Easy once each. Four ticks, four
   increments. Note whether they feel identical (expected on iOS: the system has
   one switch sensation) or different.
5. **Disabled** — press the disabled button, icon and rating row. **No tick, no
   increment.** This is the one that must be silent.
6. **Preference off** — turn Haptic feedback off in the lab. Every control must
   stop ticking, the layer line must read `preference-off`, and every button must
   still work.
7. **Preference on again** — ticks return without a reload.
8. **Scroll** — drag a finger from a button to scroll the page. The page scrolls
   and nothing increments.
9. **Real screens** — Home, a study session (the ratings), Settings (the switches),
   a sheet's confirm and cancel.

Report back: which of the two Safari/PWA contexts ticked, which controls ticked,
and anything that fired twice.

---

## 9. After validation — done

Two one-word edits, in this order, once the phone confirms:

1. `services/haptics-web.ts` → `HAPTIC_SWITCH_ROLLOUT = 'all'`.
2. `services/haptics.ts` → `HAPTICS_REPAIR_MODE = false` (restores the semantic
   engine for native and Android, and lets Settings read the stored preference
   again instead of the locked "off" row).

**Both are made**, in that order (`60b6526`), after the owner confirmed the ticks
on his iPhone — both methods, in Safari and from the installed icon. Reverting is
the same two words in the other direction: `'lab'` and `true`.

---

## 10. Limitations worth stating plainly

- **One sensation, not four.** iOS gives the switch tick a single intensity, so on
  iOS web Again and Good feel the same. The four distinct weights still reach
  Android and native iOS through the engine. Making them differ on iOS would need
  an API iOS does not expose.
- **Install-time and OS-dependent.** If iOS ignores the `switch` attribute (older
  iOS), the island degrades to an invisible checkbox: the action still fires, the
  tick does not. That is a silent, harmless fallback rather than a break.
- **The island is a decoy control.** It is inert to assistive tech (see §5), but
  it does exist in the DOM of an iOS web button. It is not rendered on native
  builds and not rendered on non-iOS browsers.
- **Settings reads the stored preference.** The repair lock is off, so the row is
  the live switch: on unless the learner turned it off, and turning it off
  unmounts the layer entirely rather than merely muting it.
- **The installed-PWA check needs an http LAN address.** If iOS declines to
  install from `http://172.20.10.2:8092`, the Safari half of the check still
  stands; say so and an HTTPS origin can be served from this Mac instead, with no
  deploy of the app.
