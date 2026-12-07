# ADR 0006 — One scheduler seam, two engines installed at once

- **Status:** accepted (Phase 1)
- **Date:** 2026-12-06
- **Supersedes:** nothing
- **Related:** ADR 0002 (FSRS-7 adoption), ADR 0003 (replay migration), ADR 0004
  (storage and ledger growth)

## Context

Phase 1 has to put FSRS-7 (`ts-fsrs` 6.0.1) into the repository without changing
what the app does today. The app still schedules every lesson and review through
`ts-fsrs@5.4.1`, in three files:

- `services/engines/memory.ts` — the v4 engine itself;
- `data/schedulers/fsrs.ts` — the per-deck wrapper;
- `data/fsrs-params.ts` — the per-deck parameter cache.

Phase 2 migrates those call sites onto the new engine and Phase 3 replays stored
history into it, so for one phase both versions must exist in one install. The
two versions cannot share the package name: `ts-fsrs` 6 renamed the card shape,
made the scheduler async, changed the default model to FSRS-7 and changed the
review log. A single upgrade would rewrite the app's scheduling path in a phase
that is explicitly not allowed to change behaviour.

There is a second seam problem behind the first. Phase 12 has to reconcile
deck-level FSRS settings, which are stored on decks but never reach the
scheduler (recorded as a defect in Phase 0). Whatever Phase 1 builds must let a
deck's values reach the model without editing the adapter.

## Decision

1. **`ts-fsrs` is the new engine (6.0.1).** Any new code that writes
   `from 'ts-fsrs'` gets FSRS-7. The old build stays installed as the npm alias
   **`ts-fsrs-v5@npm:ts-fsrs@5.4.1`**, and only the three legacy files import
   it. Phase 2 removes the alias.

   The alternative — keeping `ts-fsrs` at 5.4.1 and adding a `ts-fsrs-v6` alias
   for the new engine — was rejected: it leaves the canonical package name
   pointing at the model the programme is retiring, so the obvious import in a
   new file would be the wrong one.

2. **One adapter, `services/memory-engin/adapter.ts`.** It describes the library
   structurally, takes an already-built scheduler, and returns result objects
   for create, rate, preview, retrievability, validate, due, replay, rollback,
   parameter sets, fractional-day elapsed time and diagnostics. Nothing else
   may call the scheduler: a test reads the source tree and fails on a new
   runtime import of either package outside the allowed files.

3. **One bootstrap, `services/memory-engin/bootstrap.ts`.** It is the only
   module that imports `ts-fsrs` at runtime. It builds the scheduler once per
   policy id, joins concurrent callers onto one promise, returns a typed
   `model-unavailable` failure, never caches a failure, and performs no network
   or storage I/O. The adapter takes the built scheduler; the bootstrap takes the
   policy.

4. **Policy is resolved before the adapter.** `resolvePolicy()` and
   `resolveDeckPolicy()` turn a partial or per-deck value set into a frozen
   `ResolvedPolicy` with a values-only id. The adapter consumes that object and
   never reads a deck. Two decks with identical settings share one id and one
   scheduler instance, which is what makes Phase 12 a configuration change
   rather than an adapter change.

5. **The model stamp is written on every record.** A record carries engine,
   model, library, weights token and policy id (116 of its 429 bytes). The
   alternative — a single global "current model" field — was rejected because it
   cannot answer "which weights produced this stability?" after a weights update
   or a rollback. The cost is recorded in ADR 0004's terms and Phase 7 owns
   bounding it.

6. **The exported build proves itself through a lazy diagnostics chunk.** The
   app shell imports a small installer that publishes a frozen, non-enumerable
   `window.__memoraEngine.probe()`. The engine and the FSRS-7 model chunk load
   only when `probe()` is called; a normal learner never fetches them. This
   costs 3,054 bytes of entry JavaScript and a 37,331-byte shared chunk in the
   precache, and it is what makes "FSRS-7 runs in the export" a measured fact
   rather than a claim about the source tree.

## Consequences

- The app's scheduling path is byte-identical: building with the diagnostics
  wiring removed produces the Phase 0 entry bundle exactly (2,977,810 bytes) and
  the same service-worker hash (`memora-v4-shell-8401aaff6363`). The dependency
  swap alone changes nothing until Phase 2.
- The repository requires **Node 24**. `ts-fsrs` 6.0.1 declares
  `engines.node >= 24.0.0`; Node 22 is no longer a supported runtime, and every
  CI job moved to 24 while keeping its name and commands.
- Two scheduler implementations exist for one phase. The import guard test is
  what keeps that boundary real; it must be extended, not relaxed, when Phase 2
  moves a file.
- `allowModelOverride` is set to `false` in the shipped policy. FSRS-7 otherwise
  lets a model interval skip the 1m/10m steps: Good on a new card would become
  five days instead of ten minutes. The step behaviour for Again/Hard/Good now
  matches 5.4.1; Easy on a new card still moves from 9 days to 57 because that
  is a model change, not a policy one, and Phase 2 must show it to the owner
  before the app adopts FSRS-7.
- A failure cannot add a review event: `rate()` returns an event only on
  success, and the adapter has no storage access. Tests compare the record's
  exact bytes before and after an injected scheduler failure.

## Alternatives considered

- **Upgrade in place and keep one version.** Rejected: it would change scheduling
  behaviour in a phase whose acceptance criterion is "nothing changes".
- **Vendor the old build into the repository.** Rejected: a copied library would
  bypass the lockfile, the licence metadata and the dependency update path for
  one phase of overlap.
- **Rewrite the legacy files onto the new API immediately.** Rejected: that is
  Phase 2, and it changes due dates the moment it lands.
- **Skip the diagnostics wiring and test under Node only.** Rejected: Phase 0
  measured a difference between the dev server and the export twice; a Node-only
  check cannot prove the export bundles the scheduler.

## Evidence

- No-wiring rebuild: entry 2,977,810 B, worker `memora-v4-shell-8401aaff6363`,
  17 precached paths — identical to Phase 0.
- Wired build: entry 2,980,864 B (+3,054), worker `memora-v4-shell-c74479217f40`,
  19 precached paths, 12 critical.
- Exported-build probe: engine 7.0.0, model FSRS-7, `ts-fsrs@6.0.1`, weights
  checksum `b5bdeec7` (34), fractional 10-minute step (`0.006944` days), four
  previews, retrievability 0.973448, validated `learning`; the browser fetched
  `bootstrap-*.js` and `fsrs-7-*.js` only when the probe ran.
- `npm run test:engine`: 65 tests. Import guard: no runtime `ts-fsrs` import
  outside `bootstrap.ts`, no `ts-fsrs-v5` import outside the three legacy files.
