# 10 — Release readiness

## Gates, as run on `feat/stage-c-hardening`

| Gate | Command | Result |
| --- | --- | --- |
| typecheck | `npx tsc --noEmit` | **pass**, no output |
| unit | `npm test` | **626 pass, 0 fail** + 3 worker-build tests |
| engine integrity | `npm run test:engine` | **169 pass, 0 fail** |
| memory engine | `npm run test:engine` (the CI job's command) | **169 pass, 0 fail** |
| storage | `node --import ./scripts/ts-resolve.mjs --test "services/storage/**/*.test.ts"` | **130 pass, 0 fail** |
| surfaces | `npm run test:surfaces` | **11 pass** (24 routes) |
| fixtures | `npm run test:fixtures` | **13 pass** |
| design files | `npm run check:design` | **clean**, 69 files |
| production build | `npm run build:web` | **pass** — `memora-v4-shell-979021da81a5`, 19 precached paths |
| boot / offline | `npm run test:boot` | **34 pass, 0 fail** |
| e2e (export) | `BASE_URL=… npx playwright test` | see below |
| e2e (dev) | `BASE_URL=… npm run test:e2e` | see below |
| cross-browser | `node scripts/cross-browser.mjs` | see below |

The export and dev suites both execute the 24-route axe census and the 25-test
three-width sweep. Their exact counts are in `12-release-report.md` with the CI
run that produced them.

## Two failures this stage found and fixed

Running the gates found two real defects that inspection had missed, both
introduced by Stage C's own changes:

1. **Matching could never finish after a wrong join.** The tap rewrite
   (STAB-020) left both sides selected while the 520 ms error flash ran, so the
   learner's next tap joined the new word to the *previous wrong* meaning. Every
   subsequent tap made another wrong join, and the round never completed. Fixed
   in `app/session.tsx`: a new tap clears the flash, and a wrong join clears both
   sides at once so the timer only owns the colour. Reproduced 3/3 before, passes
   2/2 after ("a stale wrong-pair timer cannot clear the next round selection").

2. **Listening practice was unreachable on a default profile.** STAB-022 blocks
   the tile when Text-to-Speech is off — correct, because the exercise cannot be
   performed without audio — but the session-integrity spec started Listening on
   defaults, where speech is off by design. The spec now turns speech on first,
   the way Settings does; the assertions are unchanged.

A third finding was a genuine layout defect at 320 px: the four review-rating
chips (Again / Hard / Good / Easy) let their icon-plus-label row run past the
chip edge. The label now shrinks and the row wraps, and the haptics-lab sweep at
320/390/1440 passes.

A fourth was **not** Stage C's: `haptics-preference` "the default-on preference
turns off" failed 2 of 8 runs against `main` (`a82aa8f`) built in its own
worktree, with the same assertion. A synthetic touch tap on the settings switch
is occasionally dropped while the pane's entrance transform settles; the spec now
presses with `click`, which these desktop-Chromium projects dispatch as real
pointer input. 10 of 10 runs pass afterwards. Recorded as STAB-040.

## What is deliberately not claimed

- **No physical-device verification.** Every browser result here is Chromium or
  WebKit on a desktop OS. The iPhone-only list is in `12-release-report.md`.
- **No coverage percentage.**
- **No Firefox.** Not installed, not in any config, not in CI.
- **WebKit ≠ Safari.** It is the closest available engine, and the boot suite
  already records that the installed-window geometry is a device property.

## Remaining risk

| Risk | Severity | Mitigation |
| --- | --- | --- |
| iOS resumes backgrounded speech differently from WebKit desktop | medium | controller recovers on the next request; unit-tested; device check listed |
| A real Safari service-worker update behaves differently from Playwright's | medium | two-deploy update is covered in Chromium; device check listed |
| Practice timing suites are sensitive to a saturated machine | low | each fix above removed a real cause; the remaining ones are `expect.poll` based |
| The 24-route sweep relies on a text-clipping heuristic | low | it names every offender in the failure, and three real clips were found and fixed |
