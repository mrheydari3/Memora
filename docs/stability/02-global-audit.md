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

Counts at the end of stage A: **0 P0, 4 open P1 (all fixed this stage), 14 P2,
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
- Cross-browser WebKit run on this branch.
- Physical iPhone 15 Pro / iOS Safari / installed-PWA checks.

## Limitations

- The audits ran on the author's machine (macOS, Node 26.7.0). A probe proves the
  code path; it does not prove a device.
- No probe here can observe a haptic tick, a screen-reader announcement, or iOS
  Safari's speech engine. Those remain pending-device items.
- Firefox is out of scope for this project. Cross-browser means Chromium and
  WebKit, and any Firefox reference in older copy is documentation drift, not a
  gate.
