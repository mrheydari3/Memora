# 12 — Stage C release report

Branch `feat/stage-c-hardening`, from `a82aa8f` (main). App 4.0.0, Memory
Engine 7.0.0, Unified Interaction Engine 1.1.0. No logo, palette, type scale or
layout was redesigned; no stored schedule, review row or schema field changed.

## What changed

### Defects closed (19 from the registry, plus two found by the gates)

| ID | Severity | What changed |
| --- | --- | --- |
| STAB-014 | P2 | The scheduler's refusal code reaches the notice; per-cause wording replaces "reopen Memora" |
| STAB-015 | P2 | A refused schedule writes no introduction and no graded row; the ledger keeps an unrated entry |
| STAB-016 | P2 | **Already fixed in #18.** Verified: a marker-less, empty library schedules on FSRS-7 and writes its marker on first save |
| STAB-017 | P2 | The dedupe key is recorded only when a channel actually dispatched |
| STAB-018 | P2 | Open interaction events are bounded at 64 |
| STAB-019 | P2 | A press that is still down is not an accepted interaction |
| STAB-020 | P2 | The match round is replayed from the learner's taps; the engine derives correctness |
| STAB-021 | P2 | A non-2xx same-origin GET yields to bytes the tab already holds |
| STAB-022 | P2 | Listening practice is blocked with "Needs Speech" when speech is off, instead of opening an unusable screen |
| STAB-023 | P2 | `prepareSession` counts an introduction step with `stepWeight` |
| STAB-024 | P2 | The dev port is derived from the worktree and never reused |
| STAB-030 | P3 | The keydown listener is bound once, through a ref |
| STAB-031 | P3 | A refused Review press opens `/review`, which explains itself |
| STAB-032 | P3 | The session footer stops paying the bottom inset twice |
| STAB-033 | P3 | The served copy says FSRS-7, matching the shipped scheduler |
| STAB-034 | P3 | The share card declares 512×512 and a `summary` card |
| STAB-035 | P3 | An empty replay returns a New card instead of throwing |
| STAB-036 | P3 | A record forced back to New drops its FSRS-7 fields |
| STAB-038 | P3 | The preview cleanup publishes a readiness marker; the spec waits on it |
| STAB-040 | P3 | **Pre-existing, found by the gates:** a synthetic touch tap on a settings switch is occasionally dropped (2/8 on `a82aa8f`); the spec presses with `click` (10/10) |
| STAB-041 | P3 | **Found by the export gate:** one run reloaded the settings page before the queued write landed and read the pre-tap document (never alone: 6/6); the spec now waits for the stored value before reloading |

### Defects found while running the gates

- **A match round could never finish after a wrong join.** The tap rewrite left
  both sides selected during the 520 ms error flash, so the next tap joined the
  new word to the previous wrong meaning. Fixed in `app/session.tsx`; the spec
  that covers it now passes 2/2 where it failed 3/3.
- **Rating chips clipped at 320 px.** The four review chips (Again / Hard /
  Good / Easy) let their icon and label run past the chip; the label shrinks and
  the row wraps.
- **Listening practice was unreachable on defaults.** STAB-022's block is
  correct; the session-integrity spec now turns speech on, as Settings does.

### New coverage

`tests/e2e/stage-c-sweep.spec.ts` (24 routes × 320/390/1440, plus a focus-ring
walk), axe widened from 18 to 24 routes, four utterance-queue tests, nine engine
regressions, four coordinator regressions, two served-copy tests, two dev-port
tests, and `scripts/stage-c-perf.mjs`.

## Gate results

| Gate | Result |
| --- | --- |
| `tsc --noEmit` | pass, no output |
| unit (`npm test`) | 651 pass, 0 fail (+3 worker-build) |
| engine integrity | 169 pass, 0 fail |
| storage and concurrency | 130 pass, 0 fail |
| surfaces | 11 pass (24 routes) |
| fixtures | 13 pass |
| design tokens | clean, 73 files |
| production build | pass |
| boot / offline | 37 pass, 0 fail |
| e2e — dev server | 237 pass, 0 fail |
| e2e — production export (CI selection) | 221 pass, 0 fail, 10 skipped |
| cross-browser audit (Chromium + WebKit, 24 routes at 320 and 1440) | **pass, both engines**: 48 route-widths each, 0 axe nodes, 0 targets under 44 px, no horizontal overflow, 0 focus misses, 0 console errors, text zoom grows |
| CI on PR #24 | recorded on the PR |

The 10 skips are the haptics lab: `test.skip(!served, 'this build has no haptic
lab (production export)')`. It is a development route by design.

## Measured numbers

Production export, loopback server, 5 runs each, fresh browser context per run
(method and raw JSON in `07-performance.md`):

| Measure | Min | Median | Max |
| --- | ---: | ---: | ---: |
| Cold boot (document → mounted shell) | 1627 ms | **1641 ms** | 1716 ms |
| Route change (Home → Learn) | 97 ms | **101 ms** | 105 ms |
| Lesson start (Start lesson → first card) | 77 ms | **93 ms** | 96 ms |

No device measurement exists. These are desktop Chromium on the owner's laptop.

## Remaining risk

- **A saturated machine can slow the app's own async work.** Several historical
  failures were arrival-timing, not product behaviour; the fixes here removed
  the causes found, but a slow CI runner remains the place a new timing
  assumption would break first.
- **The sweep's clipping heuristic is text-geometry based.** It names every
  offender, and it found three real clips, but a deliberately ellipsised label
  must be excluded by hand.
- **WebKit is not Safari.** See the next section.
- **Haptics cannot be felt in a browser.** The engine reports `system-managed` on
  iOS-web and never claims a tick it did not feel.

## Needs physical iPhone verification

None of these can be confirmed by Chromium or WebKit on a desktop:

1. **Installed Home Screen launch with no network.** Add to Home Screen, open the
   icon offline: the shell must paint from the worker cache.
2. **Cold start restoring the last in-app URL.** iOS relaunch behaviour; the
   withdrawn STAB-005 claim must not be made without it.
3. **Service-worker update across two real deployments in Safari.** The waiting
   worker, the reload and the absence of a stale-chunk crash are Chromium-tested
   only.
4. **Standalone geometry:** the status-bar band (`black`, `viewport-fit=cover`)
   and the home-indicator inset in an installed window, including the dock.
5. **Speech after backgrounding.** iOS stops synthesis on background; the
   controller must recover on the next request without a stuck queue.
6. **Two utterances never overlap on a device speaker** — the queue is
   unit-tested, the audio is not.
7. **A missing Persian voice** (`fa-IR`) is reported, not silently replaced.
8. **The first tap after load actually speaks** (the gesture rule in Safari).
9. **VoiceOver reading order and rotor behaviour** on the five destinations, the
   session card and the settings rows.
10. **Haptics:** whether the tick is felt, and the three methods the lab benches.
11. **Dynamic Type / 200% text in an installed window**, beyond the emulated
    checks.
12. **Reduced Motion honoured by the system setting** on a real device.

## Documents

`04-ui-sweep.md`, `05-pwa-offline.md`, `06-speech.md`, `07-performance.md`,
`08-security-accessibility.md`, `09-test-coverage.md`,
`10-release-readiness.md`, `11-stage-c-summary.md`, this report.
