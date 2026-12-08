# 05 — PWA and offline hardening

## What already existed

The boot suite (`npm run test:boot`, `tests/boot/`) is a production-export suite
that starts its own static server and drives real browsers. Before Stage C it
covered, by name:

| Check | Spec |
| --- | --- |
| cold start of the built shell with the network cut | `offline.spec.ts` — "the built shell boots offline after a reload" |
| every in-app route reloads with no network | `offline.spec.ts` — "the cached shell reloads every in-app route with no network" |
| the real switch registers once and reopens offline | `offline.spec.ts` — "the real switch registers once, survives reload and reopens with no network" |
| turning offline off removes only Memora-owned caches | `offline.spec.ts` — "turning it off unregisters and removes only Memora-owned caches" |
| a waiting update activates on the next launch and replaces only its own cache | `phase7-upgrade.spec.ts` |
| a tab that stays open across an update reloads onto one coherent shell (two deploys, no stale-chunk crash) | `phase7-cache.spec.ts` |
| the runtime cache evicts to its fixed budget | `phase7-cache.spec.ts` |
| install and standalone geometry, status bar and dock insets | `phase11-standalone.spec.ts` (six cases), `phase7-install.spec.ts` |
| fresh install → Home → lesson → reload inside the export | `production-flow.spec.ts` |

Stage C did not weaken any of these. It changed two things in the code they
exercise.

## STAB-021 — a failed response no longer beats bytes the tab holds

`public/sw.js` returned the network's response whatever it was. A deployment
that dropped a hashed asset, or a transient 5xx, therefore replaced a working
document in an open tab with a 404 or an error page, even though the cache still
held the bytes that tab was built from.

The fetch handler now tries the cache when a same-origin GET comes back
non-2xx, and returns the held copy if there is one. A failed response is never
stored (`isStorable` already required status 200), so the cache cannot be
poisoned by the failure.

## STAB-038 — the preview cleanup publishes a readiness signal

The development preview must not inherit a worker or cache from an earlier
build. It unregisters owned workers and deletes owned caches after hydration,
asynchronously. The browser spec waited for the effect with a fixed 30 s poll,
and under four workers sharing one Metro server the work itself arrived late.

`services/offline.ts` now sets `document.documentElement.dataset.memoraOffline`
to `cleaned` (or `failed`) when the cleanup settles, and
`tests/e2e/phase7.spec.ts` waits for that marker. The wait is on the work
finishing, not on a duration.

## Install and standalone geometry

The install path and the installed window's geometry are owned by
`tests/boot/phase11-standalone.spec.ts`, which supplies the insets an installed
iOS window reports and asserts the app bar and the dock follow them without
paying a band twice. Stage C's only geometry change is STAB-032 on the session
footer (it stopped paying the bottom inset twice); the boot suite is the check
that the rest of the shell did not move.

## What only a real iPhone can confirm

Listed in full in `12-release-report.md`; the PWA items are:

- an installed Home Screen window launching from the icon with no network;
- iOS restoring the last in-app URL rather than `/` on a cold start (the
  withdrawn STAB-005 behaviour);
- a service-worker update across two real deployments in Safari, where the
  update prompt and the reload are the system's, not Chromium's;
- the status-bar band and home-indicator inset in an installed window
  (`black` status bar, `viewport-fit=cover`).
