# PWA and offline validation

Status: **validated in Chromium against the exported build**, including a real
browser network cut. Not validated on a physical iPhone/iPad or a standalone iOS
PWA.

## Contract

- `public/sw.js` is the only service-worker source. It is stamped at build time
  with a content-derived version and the exact precache list.
- Cache names are `memora-v4-shell-<build hash>` and
  `memora-v4-runtime-<build hash>`. Builds never share a shell.
- One lifecycle owner observes the saved Offline cache switch. The app does not
  register the worker twice, and a Metro development preview removes a stale
  worker rather than running the production worker over a dev bundle.
- Owned cache/registration names are recorded in the
  `memora-offline-v4` IndexedDB store. Cleanup removes only those names plus the
  two exact pre-v4 names (`memory-v8`, `memory-runtime`); unrelated origin
  caches are preserved.
- Runtime caching is capped at **80 entries**, oldest-first. This is an entry
  budget, not a byte budget.
- A new worker installs its complete shell but does not `skipWaiting`; the next
  launch activates it once and reloads onto the new shell.
- Offline navigation is by exact URL. A page that was opened can reopen from
  cache. A never-visited route returns a styled **503** with “This page isn’t
  available offline.” rather than an unrelated shell or stale data.
- Install state is current display mode plus a live `beforeinstallprompt`.
  Safari Share-sheet guidance appears only on iOS Safari and remembers dismissal.
  A stale installed flag is not shown as Installed in a browser tab.
- Turning the switch off unregisters `/sw.js` and deletes only owned caches.

## Register resolution

| Bug | Final status | Commit | Evidence |
| --- | --- | --- | --- |
| BUG-13 offline status ignores registration failures | FIXED | `7ec02b3` | boot refused-registration test shows the failure, not Cached |
| BUG-14 duplicate service-worker registration | FIXED | `7ec02b3` | boot counts one product-path registration; dev preview removes stale worker |
| BUG-15 unsafe cache/registration deletion | FIXED | `7ec02b3` | boot foreign-cache preservation; off switch removes only owned names |
| BUG-16 unlimited runtime cache growth | FIXED | `7ec02b3` | boot evicts to the fixed 80-entry budget |
| BUG-17 stale assets after shell upgrade | FIXED | `7ec02b3` | build-stamped cache; boot upgrade keeps only the new shell |
| BUG-26 incorrect install status | FIXED | `7ec02b3` | stale flag, desktop Chrome, standalone mode and iOS guidance tests |
| BUG-35 outdated offline test route | FIXED | `7ec02b3` | test uses `/settings/offline` and its real content |
| BUG-36 offline test bypasses settings | FIXED | `7ec02b3` | test presses the real switch, waits for Cached, cuts the network |

Supporting suites: `services/offline-core.test.ts`,
`scripts/service-worker-build.test.mjs` (3 cases), and boot specs
`offline.spec.ts`, `phase7-cache.spec.ts`, `phase7-install.spec.ts`,
`phase7-upgrade.spec.ts`.

## Phase Ten evidence

- `npm run test:boot`: **18/18**, including the three original offline tests and
  the production-flow offline test.
- Production flow `tests/boot/production-flow.spec.ts`: enable the real switch,
  reload online once to become controlled, cut the network, reload the settings
  shell (opens), then request a never-visited `/statistics` (**503** with the
  offline panel).
- The cached shell uses the stamped `memora-v4-shell-*` pair in
  `dist/sw-meta.json`; the runtime limit is 80.
- The service worker is not part of the JS bundle and adds no server or account.

## Limits

- Only Chromium was run for offline/service-worker behavior. WebKit's iOS
  service-worker implementation, Safari's storage eviction and standalone iOS
  installation were not exercised on a device.
- The network cut is Playwright's browser offline mode, not a throttled or
  flaky physical network.
- The runtime cache budget is an entry count. A few large audio files can use
  more bytes than many small pages; no byte cap is claimed.
- The browser may evict the whole origin under storage pressure. The JSON export
  is the recovery path; there is no cloud backup.
- No background sync, push notification or native wrapper is implemented.
