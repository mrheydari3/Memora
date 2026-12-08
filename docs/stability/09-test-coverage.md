# 09 — Test coverage after Stage C

## Suites and what each one is for

| Gate | Command | Tests | What it proves |
| --- | --- | ---: | --- |
| typecheck | `npx tsc --noEmit` | — | the whole tree, including specs, compiles |
| unit | `npm test` | 638 + 3 | engines, storage, interaction, data, UI copy, build stamping |
| engine integrity | `npm run test:engine` | 169 | FSRS-7 on every path that touches a schedule |
| memory engine | `npm run test:memory` | see below | the live engine over stored histories |
| storage | `npm run test:storage` | 130 | schema, migration, chunking, recovery, two-tab merge |
| surfaces | `npm run test:surfaces` | 11 | every route in the census renders the shell it declares |
| fixtures | `npm run test:fixtures` | 13 | the seeded libraries stay valid and deterministic |
| design files | `npm run check:design` | 71 files | no stray hex, no second palette, tokens only |
| boot / offline | `npm run test:boot` | 34 | the production export with the network cut |
| e2e (export) | `BASE_URL=… npx playwright test` (CI selection) | 221 passed, 10 skipped | the whole app against the built export |
| e2e (dev) | `npm run test:e2e` | same specs | the same app against Metro |
| cross-browser | `npx playwright test -c playwright.cross-browser.config.ts` | Chromium + WebKit | the same contracts in two engines |

The 10 skips are the haptics lab on a production export: `test.skip(!served,
'this build has no haptic lab (production export)')`. The lab is a development
route by design (STAB-022's sibling), and the skip is guarded by the build, not
by a browser or a mood. No test was skipped to make this stage pass.

## What Stage C added

| File | New tests | Covers |
| --- | ---: | --- |
| `services/engines/stage-c.test.ts` | 9 | STAB-014, 015, 016, 017, 018, 019, 020, 023 |
| `services/interaction/stage-c.test.ts` | 4 | STAB-017, 018, 019 at the coordinator boundary |
| `tests/ui/served-copy.test.ts` | 2 | STAB-033, 034 |
| `scripts/dev-port.test.ts` | 2 | STAB-024 |
| `services/tts-core.test.ts` (appended) | 4 | the utterance queue (doc 06) |
| `tests/e2e/stage-c-sweep.spec.ts` | 25 | 24 routes × 3 widths, plus the focus-ring walk |
| `tests/e2e/a11y.spec.ts` (widened) | +6 routes | 18 → 24 routes under axe |

## Suites that were corrected, not weakened

Two assertions changed because they encoded the defect:

- `boundary.test.ts` — a two-pair round with one correct and one wrong pair.
  Under STAB-020's derived correctness that state is impossible: a wrong join
  misses both words. The test now asserts a clean round, and a new test covers
  the mixed case.
- `session.test.ts`, `ledger.test.ts`, `boundary.test.ts`,
  `stage-b-properties.test.ts` now install the scheduling engine in
  `test.before`, as hydration does. A library with no engine is deliberately
  unscheduled after STAB-015; without the install the fixtures were testing that
  refusal, not the behaviour they name.

## Coverage gaps, stated

- No coverage percentage is claimed. `node --test` here has no instrumented run,
  and a line percentage over a React tree says little about the schedules.
- The interaction engine's motion channel is asserted through the coordinator,
  not through pixels; the sweep asserts the visual result of a route.
- WebKit is not Safari (see `12-release-report.md`).
- Cold boot under CPU throttling is asserted structurally (a tab mounts at 4×
  CPU), not timed.
