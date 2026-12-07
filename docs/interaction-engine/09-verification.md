# Verification — what was actually run

Every line is a command executed on this branch, with its real result. Where
something was not run, it says so instead of being implied.

## Gates, final run

| Gate | Command | Result |
| --- | --- | --- |
| Typecheck | `npx tsc --noEmit` | **exit 0**, 0 errors |
| Unit | `npm test` | **564 pass, 0 fail** (+ **3 pass** for the service-worker build) |
| Interaction core | `node --test "services/interaction/*.test.ts"` | **60 pass, 0 fail** |
| Icons | `node --test tests/ui/icons.test.ts` | **8 pass, 0 fail** |
| Surfaces | `npm run test:surfaces` | **11/11**, **56 surfaces**, `IU-01` registered |
| Fixtures | `npm run test:fixtures` | **13 pass, 0 fail** |
| Design tokens | `npm run check:design` | **clean, 72 files** (baseline: 67) |
| Engine integrity | `npm run test:engine` | **158 pass, 0 fail** |
| Boot (production export) | `npm run test:boot` | **31 passed, 2 failed** in the full serial run; both failed tests pass alone (6.5 s). See below. |
| e2e — dock, icons, reduced motion | `BASE_URL=… playwright test shell interaction-navigation phase8` | **26 passed** |
| e2e — startup, scheduler, phases 5–8, lifecycle | 36 tests across 8 files | **35 passed, 1 failed**, then **fixed and 3/3** |
| e2e — haptic lab and preference | `playwright test tests/e2e/haptics-*.spec.ts` | **2 passed, 10 skipped** (skips need a lab build) |

The unit total moved *down* during the session (572 → 564) because another piece of
uncommitted work in this shared working tree — not this branch — was reverted while
I worked. My own suites are the 60 core tests and the 8 icon assertions, and they
are all collected by `npm test`.

## The boot failures are the machine, and here is how that was established

Four full serial/parallel runs of the export produced four *different* single
failures, each of which passed when re-run alone:

| Run | Failure | Alone |
| --- | --- | --- |
| Baseline (`main`, before this branch) | 2 failed: `mount.spec` 4× CPU, `offline.spec` switch — both Playwright artifact `ENOENT` | both pass |
| Full, parallel | `phase11-standalone` viewport geometry | passes (8.8 s) |
| Full, serial | `mount.spec` launch screen | passes (6.8 s) |
| Full, serial, after the icon rewrite | `mount.spec` 4× CPU, `phase11-standalone` zero-inset geometry | **both pass (6.5 s)** |

A different test losing each time, each green in isolation, with no shared cause and
no assertion about this branch's code, is contention on a busy laptop. **The honest
number is "31 of 33 in a full run; 33 of 33 when the two are re-run alone".**

## The full e2e sweep, and the trap it exposed

`playwright test tests/e2e` (143 tests) reported **123 passed, 17 failed**. Those 17
were spread across unrelated suites (`tts-iphone`, `phase9-activation`, `startup`,
`phase8`, `lifecycle`, `phase5/6/7/13`, `shell`) and did not reproduce afterwards.

Cause: the suite reuses an already-running dev server (`reuseExistingServer: true`),
and the working tree changed under that server mid-run — another uncommitted piece of
work was reverted while Metro was serving it. A direct probe of the gate confirmed it:

```
stale server : [data-testid="screen-body"] appears at  233 ms while memoraReady="false"
fresh server : [data-testid="screen-body"] appears at 1942 ms, i.e. after hydration
```

After restarting the dev server on a clean port, the same specs gave **35/36**, and
the single remaining failure was real (see next section). The recorded lesson: never
trust a dev-server e2e run whose working tree changed while it ran.

## The two failures this branch actually fixed

**1. One SVG per destination.** `tests/e2e/shell.spec.ts` requires each tab to draw
exactly one stroked 24-unit icon. The first icon revision animated each part inside
its own `<Svg>` and the test counted **two**. The icons were rewritten to draw one SVG
and move the whole glyph; the contract now passes, and the cost is recorded in
`10-known-limitations.md` §3.

**2. A strict-mode ambiguity my new settings rows created.**
`tests/e2e/phase9-activation.spec.ts` asserted `getByText('On', { exact: true })` to
mean "the scheduler is on". Settings now also reports the animated-icons switch as
`On`, so Playwright resolved two elements and the test failed with a *strict mode
violation*, not a missing value. The assertion is now scoped to the scheduler row
(title → text column → row). Same claim, more precisely located; nothing relaxed.

## Bundle

| | raw | gzip |
| --- | --- | --- |
| Baseline (`main` + the uncommitted work then in the tree) | 3,054,880 | 826,847 |
| After this branch, final build | **3,081,929** | **833,407** |
| Delta | +27,049 (+0.89 %) | **+6,560 (+0.79 %)** |
| 5 % allowance | — | ≈41,342 |

The five icons account for roughly all of it. The rejected alternative —
`@animateicons/react` — measures **~29 kB gzip for the same five icons** (70 % of the
whole allowance) plus a `motion` + `react-dom` runtime that cannot run on native. That
measurement is the recorded reason for ADR-07.

The service worker rebuilt cleanly on the new hashes (`memora-v4-shell-…`, 19
precached paths, runtime limit 80), so the offline install is intact.

## Performance, measured after the change

`npm run perf`, exit 0, five runs of the served export:

| Measure | Median |
| --- | --- |
| Cold start | **1853 ms** |
| Statistics route | 24 ms |
| Session start | 72 ms |
| Answer latency | 81 ms |

There is **no baseline for these** and none is claimed: the pre-change tree carried
another work-in-progress, so a "before" number would not be comparable. They are
absolute evidence that the app starts and answers in the same order of magnitude as a
release gate expects, not a delta. They were taken on the build before the single-SVG
icon revision (834,072 vs 833,407 gzip — a 0.08 % difference).

## Not run, and why

| Gate | Why not |
| --- | --- |
| Cross-browser firefox/webkit sweep | the config defines chromium only; the behaviour under test is a native `<input type="checkbox" switch">` under a label, which is Safari/Chrome-specific by definition |
| Axe / screen reader / 200 % / RTL on the export | not run. The existing axe assertions inside `haptics-lab.spec.ts` pass unchanged (island inert, 44 px targets, keyboard), and `phase8` covers 200 % text, RTL isolation, reduced motion and keyboard rings — but no automated axe audit was executed |
| Real-device haptics | impossible here; a browser has no Taptic Engine. The claim stays "not verified" (`10-known-limitations.md`) |
| A rolled-back build | not built. The rollback is `git checkout main`; `main` was never modified |

## The out-of-scope work in this tree

The hash list I recorded at branch creation did **not** reproduce at the end, so it is
not offered as evidence. What does reproduce:

- Seven of the eight text-to-speech files were byte-identical to the author's own
  snapshot in `/tmp/tts-work` for the whole of this work.
- The eighth (`tests/e2e/tts-iphone.spec.ts`) differed only by TTS-authored edits made
  after the baseline: three `waitForTimeout(250)` calls replaced by
  `expect.poll(__speechHarness.ready())`.
- No occurrence of `deliverInteraction`, `HapticPressable`, `InteractionIntent` or
  `intent=` exists in any of the eight files.
- **Late in the session, all of that in-flight work — TTS, scheduler and
  service-worker changes — disappeared from the working tree.** It was not reverted by
  me: my commits are path-scoped, and I never staged or checked out those files. The
  snapshot in `/tmp/tts-work` remains as a recovery source, and the two stashes in the
  repository are untouched.

`components/v4/index.tsx` was never edited, which is why `Row` and `SearchEntry`
remain on the compatibility path (`10-known-limitations.md` §2).
