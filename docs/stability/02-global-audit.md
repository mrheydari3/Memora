# 02 — Global audit

Stage A audit of Memora at `3aa7e85` (`main`, after PR #20), run on branch
`fix/global-stability`. This document records what was inspected, what was
reproduced, and what is still unaudited. It is not a plan: the findings are in
[03-defect-registry.md](03-defect-registry.md).

## Method

1. Read the repository structure, the build pipeline, the CI gates and the
   architecture documents, then verified each architectural claim against the
   code it describes.
2. Audited five areas in parallel, each with its own probes:
   - session lifecycle and the Unified Interaction Engine
   - storage, migration and data integrity
   - Memory Engin 7 / FSRS-7 scheduling
   - PWA, offline, speech and global UI
3. Every claimed defect was reproduced before it entered the registry. Probes ran
   with `node --import ./scripts/ts-resolve.mjs` against the real modules; the
   service worker was run in a `node:vm` harness with a fake CacheStorage, the
   same harness the repository already uses for its worker tests.
4. A candidate that the existing suites contradicted was withdrawn, not argued
   with. One such case is recorded in the registry (STAB-005).
5. Fixes were written only for reproducible P1 defects in this stage. Each one
   carries a regression test that fails on the pre-fix code path.

## Architecture verified from the code

| Claim | Where it is true |
| --- | --- |
| Expo SDK 58 / RN 0.88 / React 19.3 web export | `package.json`, `app.json` (`platforms: ["web"]`) |
| FSRS-7 is the default scheduler, FSRS-6 is legacy | `services/storage/engineDefault.ts`, `services/memory-engin/live.ts` (`schedulingModeFor`) |
| One scheduler seam, one decision point | `services/memory-engin/live.ts`; `services/engines/session.ts` never imports `ts-fsrs` |
| Practice never touches the schedule | `recordAnswer(..., scored=false)` in `services/engines/session.ts`; probe and test |
| One ledger row per graded interaction, idempotent by key | `services/engines/ledger.ts`; `answerKey()` in `session.ts` |
| One interaction → one canonical event → policy → channels | `services/interaction/coordinator.ts` |
| Storage: one root, atomic swap, chunked history, writer token | `services/storage/persistence.ts`, `chunkLayout.ts`, `backend.ts` |
| A local-first app with no account or server | `vercel.json` (static export + SPA rewrite), `worker.mjs` |

## What was positively verified (evidence)

- **Engine determinism and timezone independence.** Identical input produced an
  identical digest under `TZ=UTC`, `America/New_York`, `Europe/Berlin` and
  `Asia/Tehran`; DST-boundary steps stayed exact (`0.00694` days). Replay of a
  history matched sequential rating field for field, and rollback restored the
  prior card with zero differing fields.
- **Interval ceiling.** No generated interval exceeded 36,500 days.
- **Practice immutability.** On an introduced FSRS-7 word, practice changed only
  `exposures`/`correct`; every FSRS field, the review log and `newByDay` were
  untouched.
- **Duplicate and invalid answers.** A repeated option, a rating before reveal,
  and a rating on an advanced step are all refused with a typed reason and no
  state mutation. One accepted review writes exactly one review row and one
  ledger row.
- **Undo.** Restores the prior due date byte-for-byte, removes the review row,
  and appends a compensating ledger row at a higher sequence number.
- **Storage round-trip.** A 1,200-word / 3,000-review library round-tripped
  through 42 chunks exactly; a chunk-write quota failure left the root
  byte-identical; a stale save was refused as a conflict; merge unioned disjoint
  rows without loss; `migrateProgressLayout` was idempotent and failure-safe.
- **Interaction policy.** A disabled control suppresses haptic, motion and
  colour; a fake outcome is refused before any channel runs; a suppressed
  duplicate dispatches nothing.
- **Production export boots.** 33/33 boot tests against `dist/`, including the
  installed-PWA offline flow and the never-visited-route contract.

## Findings

Counts at the end of stage A: **0 P0, 4 open P1 (all fixed this stage), 15 P2,
7 P3.** One P1 candidate was withdrawn as intentional behaviour. Full detail is
in the registry.

The P1 defects concentrate in two places, and both are resource-bound rather
than logic-bound: the interaction lifecycle emitted a cue on press-in as well as
acceptance, and the storage layer let a moved library keep writing chunks into
the local quota while its save pause never lifted.

## Audited but not yet executed

These are stage-B/C work and are listed so they are not mistaken for passes:

- Statistics content correctness, full UI sweep at 320/390/1440, modal and
  keyboard behaviour, focus order.
- Accessibility beyond the existing axe route sweep (screen reader, focus traps).
- Dependency vulnerability scan and secret/input handling review.
- Performance measurement (startup, transitions, scheduler time, memory) —
  `scripts/phase9-perf.mjs` exists and has not been run on this branch.
- Physical iPhone 15 Pro / iOS Safari / installed-PWA checks.

## Limitations

- The audits ran on the author's machine (macOS, Node 26.7.0). A probe proves the
  code path; it does not prove a device.
- No probe here can observe a haptic tick, a screen-reader announcement, or iOS
  Safari's speech engine. Those remain pending-device items.
- Firefox is out of scope for this project. Cross-browser means Chromium and
  WebKit, and any Firefox reference in older copy is documentation drift, not a
  gate.

## Stage B — what this stage verified

Stage B added depth rather than breadth: engine boundaries, storage stress, and
the four data-truthfulness defects the stage-A audit had only described.

### Memory Engin 7

- `tests/memory-engin/stage-b-properties.test.ts` — 9 tests on the real booted
  scheduler: determinism (identical record/rating/instant → byte-identical
  record, event, log and preview); a DST spring-forward day measures exactly
  23/24 elapsed days rather than a calendar-day guess; an Easy chain reaches the
  36,500-day ceiling without a non-finite date; NaN/Infinity/garbage are refused
  as `invalid-record` while the legacy path always returns a finite record; a
  rating before reveal is refused and changes nothing; a repeated submission is
  refused as `duplicate-answer` with one row, one ledger entry and one update;
  an interrupted session leaves exactly one review; undo restores the record byte
  for byte; practice moves no scheduling field.
- `tests/memory-engin/clock-skew.test.ts` — 2 tests for a backwards clock, both
  schedulers (STAB-012).
- Boundary coverage that already existed in `boundary.test.ts` and the stage-A
  session tests was re-run, not duplicated.

### Storage

- `services/storage/stage-b-stress.test.ts` — 13 tests through the production
  entry points: empty round-trip byte identity; the full 6,080-word fixture
  (122 chunks, 6,915-byte root against a 512,000 budget) reloading deep-equal;
  a 2,000-row history kept in order; a legacy v3 store migrated once with a
  byte-identical no-op second run; a deleted chunk rejected by count while a
  semantically corrupt memory record is handed through untouched (repair belongs
  to the engine, STAB-013); a migration that throws mid-way leaving every legacy
  key intact and completing on retry; quota exhaustion leaving the previously
  committed library reloadable with no orphan keys; a failed root write then a
  successful retry that includes the pending answer; a pause between chunk write
  and root swap where a reader sees either the complete old or complete new
  library, never a mix; two tabs each saving one answer with a third load seeing
  both, no duplicates; a split store writing zero local chunk keys and draining
  3,000 stale local chunks once, with a failed verification removing nothing.

### Session lifecycle and interaction

- `services/engines/session.test.ts` — "closing a practice run changes no
  schedule, and Review still opens immediately" (the PR #20 path with the
  schedule asserted field by field).
- Interaction dedupe, disabled controls, reduced motion, a throwing driver, rapid
  repeats, cancel and the bounded diagnostic ring were already covered by
  `services/interaction/*.test.ts` and were re-run, not rewritten.
- Reload during a session, rapid tab switching and concurrent tabs are covered by
  the browser suites (`lifecycle`, `interaction-navigation`, `tab-bar-gestures`)
  and the storage tab tests; no new defect surfaced there.

### What stage B did not do

- A real screen reader, dependency-vulnerability scan, performance measurement,
  UI sweep at three widths beyond the existing e2e checks, and every
  physical-device item remain for stage C or the owner.
- A genuine process kill mid-write is modelled by pausing the writer; a torn
  transaction on a device is still unproven.

### Gates on this head

| Gate | Result |
| --- | --- |
| `npx tsc --noEmit` | exit 0 |
| `npm test` | 602 / 602 + 3 / 3 service-worker build (stage A: 582) |
| `npm run test:engine` | 169 / 169 (stage A: 158; +9 properties, +2 clock skew) |
| `npm run test:surfaces` | 11 / 11; 56 surfaces, 24/24 routes |
| `npm run test:fixtures` | 13 / 13 |
| `npm run check:design` | clean, 72 files |
| `npm run build:web` | exit 0, 19 precached paths, worker stamped |
| `npm run test:boot` | 33 / 33 against the export |
| `npx playwright test` | 192 / 192, exit 0, against this branch's own dev server |
| Cross-browser smoke | 26 / 26 — Chromium 13 + WebKit 13 |

Three full browser runs were made. Run 1: 153/154 (the development-preview
service-worker poll timed out under load). Run 2: 153/154 (the reverse-feedback
footer assertion matched the word "your" inside the static footer sentence). Both
failed only under the parallel suite and passed alone; both were test-side and are
registered as STAB-025/026 and corrected. Run 3, after the corrections, passed
154/154.

CI found one more, on head `c826db0`: the `e2e (dev server)` job failed 1 of 154
with `page.goto … Test timeout of 90000ms exceeded` while navigating to
`/profile`. No assertion failed and no layout was reported wrong. The responsive
sweep in `phase13.spec.ts` loaded five routes at five widths — 25 dev-server
navigations — inside one test, so its whole cost sat against the single 90 s
per-test budget; it measured 1.1m here, and CI, whose per-load cost is higher,
crossed 90 s mid-sweep. Its sibling in the same file needs 28 s for seven loads
on CI. Two sweeps in `a11y.spec.ts` have the same shape and the same exposure —
the 44px and 320px-overflow checks each loaded all 18 routes in one test, and CI
measured both at 1.4m against that same 90 s budget; they then failed the same
way in the next local run. All three are now one test per width, or one per
route, the shape the axe checks in that file already use, with an explicit budget
where a sweep keeps several loads. Every assertion is kept; nothing is skipped,
retried or given a global retry. The responsive sweep passed 25 of 25 when
repeated five times across four workers, and the suite is 192 tests. Registered
as STAB-037.

The same push then failed the other browser job: `e2e (production export)` reported
`installed PWA insets: option 4 ends (686) above the footer (661)` in the practice
card. Nothing in the app had changed — the check measured the card at scroll 0
before the safe-area insets had been applied, before the Inter faces had swapped
in, and before it knew whether the randomly drawn prompt would wrap; a long prompt
makes the card taller than the scrolling body, which is why the fourth option sat
below the fold. The same card, scrolled into view, sat nine pixels clear, and it
reproduced at 1 in 6 and 4 in 16 export runs. The check now waits for the fonts,
frames until the geometry stops moving, and measures the list on screen; the
assertions themselves are unchanged. 32 of 32 repeats pass against the export and
12 of 12 against the dev server. Registered as STAB-039.

Not run this stage: `npm run perf` (no before/after numbers were produced, so none
are claimed), a dependency-vulnerability scan, the full suite on WebKit, a real
screen reader, and every physical-device check.
