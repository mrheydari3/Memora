# The Unified Interaction Lab

`app/interaction-lab.tsx`. **Not reachable in a production build**: the route
redirects unless the bundle is a development server or was exported with
`EXPO_PUBLIC_MEMORA_INTERACTION_LAB=1`. `tests/boot/phase14-interaction-lab.spec.ts`
proves it against `dist/`.

The Haptic Lab (`/haptics-lab`) is kept and unchanged in purpose: it is the
*hardware* bench, where the three device-confirmed switch methods are each visible
and pressable. This lab is the *architecture* bench: it shows the canonical event,
the policy's answer per channel, and the counters that catch duplication. Two routes,
two questions, both dev-only.

## What is on the bench

1. **Capability** — the detected path (`ios-web-switch`, `android-web-vibration`,
   `native-ios`, `native-android`, `unsupported`) with the sentence that describes
   it, the haptic preference, and whether a device has been verified *this session*.
2. **Counters** — accepted interactions, duplicate deliveries, haptics dispatched,
   haptics system-managed, colour applied, failures.
3. **Live diagnostics** — the last ten records: id, intent, phase, modality, target,
   duration in ms, and each channel's status with its suppression reason.
4. **Nothing about icons** — the five destinations are static drawings since 1.1.0,
   so the bench no longer drives them. There is no channel, no registry and no
   counter to read; the removal is proved in `tests/ui/icons.test.ts` instead.
5. **Production controls** — `Button`, `IconButton`, `HeaderIcon`, `ActionButton`,
   `Chip`, `ToggleSwitch`. Not replicas.
6. **Silent control** — a `HapticPressable` with `intent="none"`. On iOS web it must
   mount no switch at all and its diagnostic row must read `intent-silent`. This is
   the D1 bench.
7. **Outcomes** — two action pills that deliver a *real* outcome, plus the four
   rating tiles. Pressing them shows the outcome channel firing; the engine refuses
   an outcome intent with no outcome, which the unit tests cover.
8. **Device verification** — a button a person presses after feeling a tick on a real
   phone, and a clear button. Nothing in the engine promotes a claim automatically.

## Reading it on a phone

```
npx expo start --web --port 8082          # then open http://<mac-lan-ip>:8082/interaction-lab
npm run build:lab                          # (existing script exports the *haptic* lab)
EXPO_PUBLIC_MEMORA_INTERACTION_LAB=1 npx expo export --platform web --output-dir dist-lab
npm run serve:lab                          # http://<mac-lan-ip>:8092/interaction-lab
```

The installed-PWA check needs the exported build: only an exported document carries
the manifest, the icon and `apple-mobile-web-app-capable`.

## What the bench can and cannot prove

| Claim | Proved by |
| --- | --- |
| One event per press | counters + the diagnostics list |
| No cue for a silent or disabled control | the silent section + `intent-silent` rows |
| No duplicate command | the duplicate counter and the e2e specs |
| The right capability for the right device | the capability row |
| Which channel was withheld, and why | the per-channel reason |
| **That a thumb felt a tick** | **nothing here.** A browser has no Taptic Engine. Only the last section, pressed by a person, may say so |

The device claim is therefore a *human* input, and the report mirrors it rather than
inferring it.
