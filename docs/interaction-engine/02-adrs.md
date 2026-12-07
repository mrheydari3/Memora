# Architecture decisions

Twelve decisions, in the order they constrain each other. Each states what was
decided, why, and what it costs.

---

## ADR-01 — A canonical, closed interaction event

**Decision.** One accepted interaction produces exactly one `InteractionEvent`:

```ts
{ id, intent, target, modality, phase, parentId, at, outcome, permission }
```

`intent` is a closed union of 26 values. `target` is a local identifier from a
closed namespace (`tab:home`, `rating:3`) validated by a pattern. There is no
field for a word, a card, a deck, a rating value or a timestamp of learning.

**Why.** The previous layer had a semantic vocabulary but no event: the same
gesture could be described by a component, a visibility effect and a key handler,
each with its own idea of whether a cue was owed. An event makes "one interaction"
a countable thing, which is what the counters, the lab and the lifecycle all need.

**Cost.** A control now has to name its intent. That is the point: naming it is how
silence becomes expressible.

**Enforced by.** `services/interaction/contract.test.ts` — the union size, the
absence of content fields, the target pattern, and the exact event key set.

---

## ADR-02 — One authoritative permission policy

**Decision.** `resolveChannels()` in `services/interaction/policy.ts` answers for
tactile, motion and colour at once, returning `{status, reason, owner}` per
channel. `HAPTICS_REPAIR_MODE` is deleted. `decideSwitchLayer()` remains as an
adapter that asks this policy.

**Why.** Two independent gates could disagree, and one of them defaulted "on" while
the other defaulted from a React subscription. Neither could describe *why*
feedback was withheld, so Settings had to explain a lock it could not verify.

**Cost.** The switch layer's public function now has a dependency on the policy
module. That is the direction the dependency should point.

**Enforced by.** `policy.test.ts` — the full matrix, including that a disabled
control wins over every preference, and that the OS reduced-motion setting wins
over the stored one.

---

## ADR-03 — The overlay is an output, not a child

**Decision.** `HapticPressable` mounts `NativeSwitchOverlay` only when the resolved
haptic owner for **that intent** is `switch`. A silent intent resolves to owner
`none`, so there is nothing to mount.

**Why.** D1 was the worst defect in the layer: two live call sites declared silence
and ticked anyway, on the owner's own phone. Preventing it with another condition
would have left the same shape in place.

**Cost.** The overlay's existence now depends on a policy call during render. It is
a pure function of (intent, disabled, capability, preference), so it is cheap, and
the component already re-renders when the preference changes.

**Enforced by.** `coordinator.test.ts` ("a silent intent produces no cue of any
kind", asserting owner `none`) and the lab's silent-control section.

---

## ADR-04 — Bounded dedupe with closed keys

**Decision.** `createDedupe` is an LRU with `max = 32` and `ttl = 5000 ms`, keyed by
`intent|target`, and it refuses a key that does not match the contract's target
pattern. A still-down press is exempt from dedupe, because it emits no cue and
recording it would silence the acceptance that follows.

**Why.** The old map grew forever behind a public "custom key" escape hatch, and the
only thing keeping it small was that no caller used the hatch. The exemption for
`pressed` was not in the first draft: the coordinator test caught that a
press-in/release inside 40 ms would have produced **no cue at all**.

**Cost.** Two different controls can no longer be globally rate-limited by one key.
That was never a feature; the global 60 ms coalesce is gone with it.

**Enforced by.** `dedupe.test.ts` — 10,000 deliveries through an 8-entry cache, TTL
expiry, and rejection of content-shaped keys.

---

## ADR-05 — Channels are sinks

**Decision.** A channel receives a resolved decision and an event and returns a
status. It cannot navigate, write storage, rate a card or read learning data.
`services/interaction/**` imports neither the stores, the repository, the engines,
the router nor React Native.

**Why.** "A feedback failure must never interrupt the user's action" is only true if
feedback has no power over the action. Making the dependency unrepresentable is
stronger than promising it in review.

**Cost.** The composition root (`services/interaction-runtime.ts`) must exist, and it
is the only place allowed to know both sides.

**Enforced by.** `contract.test.ts` — a source scan for forbidden import specifiers
and for module-level collections, plus a pinned module list so a new file in the core
is a deliberate change.

---

## ADR-06 — Motion stays on `Animated`

**Decision.** No Reanimated migration. The one-shot icon playback is added to
`motion/index.ts` as `playOneShot` and used by the icons.

**Why.** Reanimated is installed but has zero call sites. Adopting it for five icons
would add a runtime that has to initialise at cold start, on the gate that measures
cold start. The design gate also requires `Animated.timing` to live in `motion/`,
which pushed the primitive to the right place rather than around the rule.

**Cost.** The icon keyframes are interpolations over one monotonic progress value,
not Motion's declarative variants. The values, times and durations are upstream's;
the easing is a single `easeInOut` across the track.

**Enforced by.** `tests/ui/icons.test.ts` (no `Animated.loop`, playback via
`playOneShot`) and `npm run check:design` (no raw animation outside `motion/`).

---

## ADR-07 — AnimateIcons: vendored, measured, attributed

**Decision.** The five destination icons are vendored from
`@animateicons/react@0.13.0` (MIT): authentic SVG geometry, authentic keyframe
values and times, driven by the app's own motion layer.

**Why, with the measurement.** Upstream's React entry point bundles `motion/react`
and declares `react-dom`; upstream's own size-limit measures **5 tree-shaken icons
at ~29 kB gzip**, against this project's whole 5 % entry allowance of **41 kB**. It
also cannot render on native. A vendored adaptation is ~5 kB, works on both
renderers, and adds no runtime.

**Cost, stated plainly.** The house door fades and rises instead of drawing itself
with a stroke-dashoffset, because a JS-driven SVG attribute update is the one thing
that behaves differently between react-native-svg and react-native-web. Geometry is
unchanged. This is the single visual deviation and it is recorded in the icon file's
header as well.

**Enforced by.** `tests/ui/icons.test.ts` — the mapping, the five-icon closure, no
package import, no CDN, the licence and the author, and four distinctive upstream
path strings.

---

## ADR-08 — One icon registry for both navigation surfaces

**Decision.** `components/icons/registry.ts` maps the five destinations once; the
dock and the desktop rail both read it.

**Why.** The dock and rail already shared `TabIcon`; keeping one table means the two
surfaces cannot drift when a destination changes.

**Cost.** One `<svg>` per destination with a transform on the whole glyph, because
the shell's own e2e contract counts SVGs inside a tab and failed when each animated
part was its own. The house door, the target's ring stagger and the profile's
separate head movement are the three things that measured; geometry and per-
destination motion are not. This is recorded rather than smoothed over.

---

## ADR-09 — Colour is information, and never a value

**Decision.** The colour channel returns a token **name** from a closed union
(`accentActive`, `selectionSurface`, `successSoft`, `warningSoft`, `errorSoft`,
`surfaceInset`). It is not gated by a preference — only by a disabled control or a
silent intent.

**Why.** Colour is not decoration here; withholding it because someone turned icons
off would remove information. And returning a name rather than a value makes a hex
literal unrepresentable at the call site.

**Cost.** A screen that wants a derived shade must still go through `theme/tokens`
helpers. That was already the rule.

---

## ADR-10 — One motion preference, additive migration (amended in 1.1.0)

**Decision.** `Settings` gains the optional `motionPreference?: 'system' | 'reduced'`.
Absent means follow-system. The OS setting always wins. Effective motion is
`preference !== 'reduced' && !osReducedMotion`.

ADR-10 originally added a second optional field, `animatedIconsEnabled`, for the
animated icon mode. 1.1.0 deleted that mode, so the field is no longer read; a profile
that still stores it resolves normally, because the merge is field-level.

**Why.** The existing profile merge (`services/storage/settingsMerge.ts`) is
field-level, and `defaultSettings` spread-merges over a stored object, so an install
that predates these fields resolves to the new defaults without a migration step and
without writing anything. Nothing resets a stored preference.

**Cost.** None that I can see; the risk is that a future field forgets to be
optional, which `Settings`' own comment pattern already guards.

**Enforced by.** `policy.test.ts` ("legacy stored settings resolve to enabled /
follow-system", "the two preferences never disable each other") and the existing
`haptics-preference.spec.ts` e2e, which still passes unchanged.

---

## ADR-11 — Diagnostics are bounded, and device claims are human

**Decision.** A 50-record ring plus counters. Status vocabulary: `requested`,
`dispatched`, `system-managed`, `suppressed`, `unsupported`, `failed`,
`device-verified`. Only a person, in the lab, may set `device-verified`.

**Why.** The old layer had no way to distinguish "we asked" from "the system did it"
from "policy said no". Merely having the vocabulary is what stops the report from
overclaiming, and keeping the promotion manual is what stops a laptop from claiming
a vibration.

**Cost.** 50 records is small. It is meant to be: a lab bench, not telemetry.

---

## ADR-12 — The lab is a route, gated like the one before it

**Decision.** `/interaction-lab`, reachable only from a dev server or an export built
with `EXPO_PUBLIC_MEMORA_INTERACTION_LAB=1`, registered as surface `IU-01`, with a
boot spec proving the export redirects it.

**Why.** The same mechanism the haptic lab already proved in CI. The haptic lab is
kept: it is the hardware bench the owner validates on, and it tests the switch
technique rather than the engine.

**Cost.** Two dev-only routes. Both are proven absent from the export.
