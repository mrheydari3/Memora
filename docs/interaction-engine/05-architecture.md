# Architecture

## Layers

```
interaction boundary        components/haptics/HapticPressable.tsx
        │                   one press → one intent
        ▼
canonical event             services/interaction/contract.ts
        │                   { id, intent, target, modality, phase, parent, at, outcome, permission }
        ▼
coordinator                 services/interaction/coordinator.ts
        │                   lifecycle · bounded dedupe · refusal · counters
        │
        ├── permission      services/interaction/policy.ts
        │                   one answer for all three channels
        ├── capability      services/interaction/capabilities.ts
        │                   ios-web-switch · android-web-vibration · native · unsupported
        └── dedupe          services/interaction/dedupe.ts
                            LRU 32 · TTL 5 s · closed keys
        ▼
channels                    services/interaction/channels/*
        │
        ├── haptic          switch (system-managed) │ engine (semantic presets) │ none
        ├── motion          per-target controllers · one-shot · cancel · settle
        └── colour          token names only
        ▼
platform                    services/haptics.ts (expo-haptics / Vibration API)
                            components/haptics/NativeSwitchOverlay.tsx (iOS web)
```

The composition root is `services/interaction-runtime.ts`. It is the only file that
knows both the engine and the app: it supplies the preference snapshot, the
capability, the module-level coordinator, the per-target motion channel and the
diagnostics singleton. The engine below it cannot import upward; a test enforces
that.

## The direction of dependency

```
app ──▶ runtime ──▶ engine ──▶ channels ──▶ platform drivers
```

Nothing flows back. This is not a convention: `contract.test.ts` scans every module
under `services/interaction/` for imports of the stores, the repository, the
learning engines, the router, React Native or `fs`, and fails on any of them. It
also pins the module list, so adding a file to the core is a deliberate act.

## What the engine must never own

| Concern | Owner | Why the engine cannot reach it |
| --- | --- | --- |
| Navigation | `expo-router`, screen `onPress` | no router import in the core |
| Storage writes | `services/storage/*` | no storage import; no repository import |
| Review scheduling | `services/engines/*`, `ts-fsrs` | no engine import |
| Learning data | `store/useLearningStore` | no store import |
| Vocabulary content | `data/*` | `target` is pattern-validated, not free text |
| Accounts / cloud | none exist | nothing to reach |

The consequence the brief asked for: *a feedback failure must never interrupt the
user's action*. It holds twice over — the channel cannot fail the command, and
`deliverInteraction` cannot throw.

## The haptic channel in detail

| Capability | Owner | What the channel does | Status it reports |
| --- | --- | --- | --- |
| `ios-web-switch` | `switch` | **nothing** — the person's press toggles a native switch under the control | `system-managed` |
| `android-web-vibration` | `engine` | `navigator.vibrate(preset.web)` | `dispatched` |
| `native-ios` | `engine` | `expo-haptics` selection/impact/notification | `dispatched` |
| `native-android` | `engine` | `performAndroidHapticsAsync` where available | `dispatched` |
| `unsupported` | `none` | nothing | `unsupported` |

`system-managed` is a deliberate word. On iOS web this code dispatched nothing; the
browser's own control produced whatever the OS chose to do. Calling that
`dispatched` would be the exact overclaim the brief forbids.

## The iOS web switch, unchanged and unweakened

`components/haptics/NativeSwitchOverlay.tsx` is untouched. It is still one
`<label>` bound to one `<input type="checkbox" switch>` at 1 % opacity,
`aria-hidden`, `role="none"`, `tabindex="-1"`. It never clicks anything, never
synthesises a touch, never stacks and never creates a document-level switch. The
only change is *who decides it may mount* (ADR-03).

## The motion channel

Controllers are registered per target and disposed on unmount:

```ts
motionChannel.register('tab:home', { play, settle, cancel });
```

Delivery looks up exactly one key. There is no global press subscription, no
document listener and no shared event bus, so pressing Home cannot re-render the
Review icon. `motionChannel.size()` is used by the tests to prove the registry
returns to zero after unmount.

## Bounds, and how each one is proved

| Bound | Value | Proof |
| --- | --- | --- |
| Dedupe entries | 32 (LRU) | 10,000 deliveries through an 8-entry cache stay ≤ 8 |
| Dedupe lifetime | 5 s TTL | stale entries are pruned and stop suppressing |
| Diagnostics ring | 50 records | 500 deliveries leave exactly 50, newest first |
| Motion controllers | one per mounted icon | registry returns to 0 after unmount |
| Overlays | one per press | the boundary renders at most one child overlay |
| Colour values | closed token set | the channel returns names; the design gate rejects literals |

## Compatibility adapters still in place

- `services/haptics-web.ts#decideSwitchLayer` — same signature, same five reasons,
  now delegating to the policy. Its 9 existing unit tests pass unchanged, which is
  the evidence that the migration preserved behaviour.
- `HapticsEngine` in `services/haptics.ts` — deprecated shim. Its direct callers are
  **zero**; the file remains so that a future un-migrated screen fails softly rather
  than not at all.
- `components/TabIcon.tsx` — no longer imported by either navigation surface. Kept
  in the tree, unused and unbundled, for the PR review to delete deliberately rather
  than have this branch delete a file someone else may be touching.
