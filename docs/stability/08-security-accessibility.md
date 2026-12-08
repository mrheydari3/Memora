# 08 — Security and accessibility

## Storage surface

Every key the app writes is under one of two namespaces, and no key contains
learner content in its name:

| Namespace | Keys |
| --- | --- |
| learning state | `memory:v4:root` (monolith or a root plus `memory:v4:chunk:*`), `memory:v4:backup`, `memory:v4:snapshot` |
| v3 collections (migration only) | `memory:decks`, `memory:folders`, `memory:cards:all`, `memory:reviewLog`, `memory:streakSkips`, `memory:settings`, `memory:gameRecords`, `memory:initialized`, `memory:starterPacks` |
| service worker ownership | IndexedDB `memora-offline-v4`, store `owned-caches` |

The v4 root carries a revision and a writer id, which is what makes a
cross-tab merge deterministic instead of last-write-wins (ADR 0004). The
IndexedDB move keeps bulk chunks out of the 5 MiB origin quota (STAB-003).

There is **no account, no telemetry and no analytics**. Nothing is sent
anywhere: `grep -rn "fetch(\|XMLHttpRequest\|axios" app components services
store data hooks` returns **no application call site**. The only `fetch` in the
shipped code is the service worker's own `handleRequest`, which fetches the same
origin to cache it.

## Network surface

| Request | Who | Why |
| --- | --- | --- |
| same-origin GETs | `public/sw.js` | cache-first-with-revalidation for the app shell and assets |
| `/sw.js`, `/sw-meta.json` | never cached | control plane; serving either from cache would make updates impossible |

The app is a static export. There is no application server, no API key and no
third-party endpoint.

## Secrets in the bundle

`dist/` was scanned after `npm run build:web` with strict patterns
(`sk-…` of 20+ characters, `AKIA…`, `AIza…`, `ghp_…`, `-----BEGIN … PRIVATE
KEY-----`): **no matches**. A loose scan for the literal `sk-` matched only
`mask-type`, `flask-vial` and `mask-face` in the icon and CSS data.

The only `process.env` references in shipped code are build-time flags —
`NODE_ENV`, `EXPO_PUBLIC_MEMORA_HAPTIC_LAB`,
`EXPO_PUBLIC_MEMORA_INTERACTION_LAB` and `SCHEMA_DEBUG`. None is a credential.

## Caches and ownership

The worker only touches cache names under its own root, proven by an owner
marker it writes into each shell cache (`/__memora-cache-owner__`). Turning
offline off deletes the recorded names plus the two exact legacy names, and
never a cache that merely looks similar. `tests/boot/phase7-cache.spec.ts` and
`offline.spec.ts` assert that only owned caches disappear.

## Safe areas

`useSafeAreaInsets` / `SafeAreaView` / `edges` appear in 10 places across the
screens and the app chrome. Stage C removed one double payment: the session
screen's `Screen` no longer includes `bottom` in `edges` while its footer also
pads for the inset (STAB-032). The installed-window geometry is asserted by
`tests/boot/phase11-standalone.spec.ts`.

## Screen-reader labels

79 `accessibilityLabel` / `aria-label` attributes are declared across `app/` and
`components/`. The primary controls are covered by axe's name rules on all 24
routes: a button, tab, switch or link without an accessible name is a violation.

`aria-disabled` is now set on the Listening practice tile when TTS is off, so the
reason is announced and not only drawn (STAB-022).

## Reduced motion

11 references to `reducedMotion` / `useReducedMotion` in `app/`, `components/`
and `services/`, plus a `@media (prefers-reduced-motion: reduce)` block in
`global.css` that removes the decorative transitions. The interaction engine has
no motion channel since 1.1.0, so a suppressed motion cue cannot exist: haptics
and colour are the only channels.

## axe

`tests/e2e/a11y.spec.ts` runs `@axe-core/playwright` with tags `wcag2a`,
`wcag2aa`, `wcag21a`, `wcag21aa`, `wcag22aa` on the full 24-route census. The
spec lives in `tests/e2e`, so the cross-browser project runs it on Chromium and
on WebKit.

The result of that run is recorded in `10-release-readiness.md`; this document
does not claim it passed.

## What a real device adds

- VoiceOver reading order and rotor behaviour on iOS Safari — axe checks the
  DOM contract, not the spoken experience.
- Dynamic Type / text zoom in an installed window.
- Whether the haptic cue is actually felt (the engine reports `system-managed`
  on iOS-web and never claims a tick it did not feel).
