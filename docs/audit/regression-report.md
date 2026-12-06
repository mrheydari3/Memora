# Phase Ten regression report

Tree: `repair/v4-audit`, starting at `27c0dec93328ac810d5201a6ba3f8d5ff840ff48`, plus the Phase Ten commit(s). Run date: 2026-12-06. Host: macOS arm64, Node v26.7.0, npm 11.19.0.

## Clean-room method

1. Confirmed the pushed tree and lockfile (`sha256 bd2d057ec1a0502ec864ac400de3168c8fd87bf2522356b2d29333b4182c32a0`).
2. Ran `npm ci` with no reused `node_modules`: exit 0, **643 packages**.
3. Installed Playwright's three browser builds into the local path used by the boot config (`PLAYWRIGHT_BROWSERS_PATH=0 npx playwright install chromium firefox webkit`). These are not npm dependencies; the first boot attempt failed solely because `npm ci` had removed the local binaries.
4. Ran every gate on that one install, then the production flow and the cross-browser smoke.

Counts in the tables below are the Phase Ten measurements on `443e903`, not the
current tree. After that tree merged, `3913333` and `65d2934` added the tab-icon
and dock contracts, so `main` now runs e2e **121/121** and counts **62 files** in
the design guard; unit **377/377** and boot **18/18** are unchanged.

## Gate table

| Gate | Result |
| --- | --- |
| `npm ci` | exit 0; 643 packages; 8 advisories |
| `npx tsc --noEmit` | **0 errors** |
| `npm test` | **377/377** (374 core + 3 service-worker) |
| `npm run test:surfaces` | **11/11**; 54 surfaces / 22 routes |
| `npm run test:fixtures` | **13/13** |
| `npm run check:design` | clean, **61 files** |
| `npm run test:e2e` | **119/119** on Chromium (dev server) |
| `npm run test:boot` | **18/18** on the exported build |
| `npm run build:web` | exit 0; 90 files / 15,744 KiB |
| `npm run deploy:prepare` | exit 0; 35 files / 5,248 KiB |
| Firefox/WebKit smoke | **22/22** (11 tests each) |
| Production flow | **3/3** |

No test was skipped, weakened or deleted. Phase Ten added one boot spec with three tests and one cross-browser config; the totals rose from boot 15 to 18. The e2e total stayed 119.

## Production-build flow pass

`tests/boot/production-flow.spec.ts` runs against `dist/` on a loopback SPA server, one worker. It passed 3/3:

| Flow | Assertion |
| --- | --- |
| Fresh install / onboarding | Empty storage lands on Home with the first lesson CTA. There is no separate onboarding wizard in v4; Home is the onboarding surface. |
| Lesson | Start the recommended lesson, reveal meaning, answer one recall, reload mid-session, see “Resumed” and the same denominator |
| Review | Home → Review 4 words → rate one → reload/resume → finish → Results |
| Statistics | After the review, 32 scheduled reviews and the seven-day activity render |
| Settings | The v4 study-room ledger and controls render |
| Cold deep link | New context opens `/word/en-a1-0001` directly; “hi” and “سلام” render |
| Offline cold load | Real switch, one online reload, network cut, reload settings opens from cache; `/statistics` (never visited) returns **503** with the offline panel |
| Desktop | Home, review, Statistics and Settings at 1440×900 |

Fifteen captures are in `screenshots/phase10/` (ignored workspace evidence, not committed): 01–15 covering 390×844 and 1440×900. The visual check found no clipping, blank frame, horizontal overflow or layout change. The offline 503 panel intentionally uses the static document rather than the React shell.

## Full production e2e attempt

The complete 119-test suite was also run against `dist/` with four workers: **112 passed, 7 failed**. This is recorded because it is not the same as the dev-server gate, and it must not be reported as a clean production run.

| Failure | Classification |
| --- | --- |
| `startup.spec.ts` both tests | Development-only `memora:test:hydrate-delay` seam is compiled out of production; the assertion cannot observe the mid-hydration window. The production boot deep-link tests and the flow spec cover the real hand-off. |
| `phase7.spec.ts` “development preview removes a stale worker” | The spec explicitly asserts Metro preview behavior; the export is supposed to own a worker. |
| `a11y.spec.ts` Home color contrast | Passed when run alone; a 4-worker contention artifact, not reproducible. |
| `a11y.spec.ts` Practice, `phase4.spec.ts` Review, `phase8.spec.ts` 1440 axe | Each timed out only under the four-worker production run and passed individually with one worker. Static-server contention, not an app failure. |

The contention group is 4/4 green in isolation; the dev-only group is 3/3 intentional test portability limits. The dedicated flow spec is the production acceptance evidence. No production test failure was waived in the dev gate.

## Browsers

| Browser | Version | Scope | Result |
| --- | --- | --- | --- |
| Chromium | 156.0.8078.4 (Playwright headless shell) | Full 119 e2e, 18 boot, 3 flow | pass |
| Firefox | 157.0 (Playwright v1555) | `shell.spec.ts` + `statistics.spec.ts` against the export | **11/11** |
| WebKit | 27.2 (Playwright v2370) | same 11 tests | **11/11** |

Firefox and WebKit both launched on this host. WebKit is not iOS Safari: it is the desktop WebKit build, with no iPhone notch, home indicator, installation gesture or Safari storage eviction.

## Dependency advisories

`npm audit` reports **8 records**: 6 moderate, 1 high, 1 critical. The critical is transitive `cross-spawn` (Windows command-injection advisories); the high is transitive `ws` (unbounded pong memory). Both are in Expo/tooling paths, not in the exported browser bundle or the static worker. `npm audit --omit=dev` still lists the same tree. The suggested automated fix is a breaking Expo 52 change, which is not appropriate for this SDK 58 branch. This is a maintenance risk to schedule, not a release blocker for a static, account-free web app.

## Limitations

- No phone or tablet run; no real iOS Safari or standalone PWA.
- No throttled-network, battery, memory-pressure or cold-disk run. The 4× CPU checks use CDP emulation.
- No real screen reader (VoiceOver/TalkBack/NVDA); axe, names and keyboard are the automated evidence.
- Browser pinch zoom is not simulated; 200% is CSS text scaling.
- Vercel's hosted build was not run; only the local export and deployment preparation are verified.
- No production deploy, merge or tag was performed.
