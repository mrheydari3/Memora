# Phase 1 — FSRS-7 scheduler foundation

- **Status:** complete on `feat/memory-engin-7`
- **Started from:** `51fcf38` (Phase 0)
- **Engine version:** 7.0.0 · **Model:** FSRS-7 · **Library:** `ts-fsrs` 6.0.1
- **App version:** unchanged at 4.0.0; it still schedules with the 5.4.1 alias

This phase installs the engine seam. It upgrades the library, proves the export
bundles and executes FSRS-7, adds one bootstrap, one adapter, one policy object,
one record shape and the tests around them — and changes nothing about how the
app schedules. Phase 2 is the migration onto this seam; Phase 3 replays history
into it.

## 1. Dependency and runtime

| Item | Before | After | Why |
| --- | --- | --- | --- |
| `ts-fsrs` | 5.4.1 | **6.0.1** | FSRS-7, `stabilityFast`, fractional `scheduledDays`, async `DefaultScheduler` |
| `ts-fsrs-v5` (alias) | — | **`npm:ts-fsrs@5.4.1`** | keeps the three legacy call sites byte-identical for one phase |
| `@open-spaced-repetition/srs-kit` | — | 1.0.1 (transitive) | 6.0.1's scheduler core |
| Node | `>=22.13.0` | **`>=24.0.0`** | 6.0.1 declares `engines.node >= 24.0.0` |

Node 24 is not a preference; it is the pinned library's requirement. The pins
that matter were updated, and each is a one-line change with the reason next to
it:

- `package.json` `engines.node`: `>=24.0.0`;
- `.github/workflows/ci.yml`: one `env.NODE_VERSION: '24'`, every job reads it —
  **job names, steps and commands are untouched** so their recorded totals stay
  comparable;
- `.github/workflows/perf.yml`: `'24'` (the informational perf job must match);
- `README.md`, `CONTRIBUTING.md`, `docs/deployment.md`: "Node 24+" with the
  `ts-fsrs` reason;
- `tests/boot/deployment.spec.ts`: the deployment contract now asserts the 24
  pin instead of 22.13 (the assertion is as strict as before, not relaxed).

Historical documents (`docs/audit/*`, `docs/memory-engin/phase-0-baseline.md`)
keep their Node 22 numbers: they record the state they measured, not the current
one.

**How both engines stay installed.** `ts-fsrs` is the new engine; the old build
is the npm alias `ts-fsrs-v5`. The three legacy files import the alias:
`services/engines/memory.ts`, `data/schedulers/fsrs.ts`, `data/fsrs-params.ts`.
The prototype's duplicate (`prototype/memora-v4/src/lib/memory.ts`) is marked
LEGACY with its Phase 2 schedule; it is excluded from the app bundle and the
root TypeScript project, so it keeps importing its own copy.

## 2. The seam

```
services/memory-engin/
  types.ts        record, event, log, model identity, the six card kinds
  errors.ts       EngineFailure vocabulary (JSON-safe, never throws across)
  checksum.ts     FNV-1a over canonical JSON (policy ids, weights tokens)
  policy.ts       SchedulerPolicy, defaults, validation, deck seam
  identity.ts     engine/model/library/weights provenance
  record.ts       construction, classification, structural validation
  adapter.ts      the public scheduler surface
  bootstrap.ts    the only runtime import of ts-fsrs
  diagnostics.ts  frozen window.__memoraEngine probe (lazy engine load)
  index.ts        barrel
```

### Adapter surface

Every method returns a result object; none throws to the caller.

| Method | Returns | Notes |
| --- | --- | --- |
| `create({wordId, now, introducedAt?})` | record | never-studied or introduced; no model state is invented |
| `rate(record, rating, now)` | `{record, event, log, intervalDays}` | the only way to earn an event |
| `preview(record, now)` | four `{rating, dueAt, intervalDays, scheduledDays, state}` | sorted Again→Easy |
| `retrievability(record, now)` | `{value, elapsedDays}` | `null` before the first rating |
| `validate(record)` | `kind` or `invalid` + issues | structural check plus the library's own schema |
| `due(record, now)` | `{kind, due, dueAt, elapsedDays}` | exact timestamp comparison; no calendar days |
| `replay({wordId, history, now})` | `{record, events, logs, steps}` | uses the library's `forward`; order and future rows are rejected |
| `rollback(record, log)` | record | exact inverse; restores `introduced` when the first rating is undone |
| `parameterSets()` | active policy, weights provenance, available sets | Phase 12 reads this |
| `elapsedDays(record, now)` | fractional days | 1.5 days is 1.5, not 1 |
| `diagnostics()` | engine, model, library, policy, capabilities | JSON-safe |

### Bootstrap semantics

One `bootEngine(options)` per policy id.

| Situation | Defined behaviour |
| --- | --- |
| concurrent init | six simultaneous calls join one promise; the factory runs once |
| success | cached by policy id; later calls resolve synchronously from cache |
| failure | typed `model-unavailable`, `retryable: true`, `attempts` reported; **not cached**, so the next call is a real retry |
| retry | default 2 attempts; injectable `waitBeforeRetry`; per-attempt cause kept |
| offline start | no network, no timers, no storage; a test boots with a throwing `fetch` and asserts zero calls |
| bad policy | `policy-invalid` before any scheduler is constructed |
| fractional days off | boot refused: a future library build that rounds days cannot slip in |
| weights mismatch | refused: a custom set whose checksum differs from the running weights cannot be stamped as provenance |

**A scheduler failure changes nothing.** `rate()` validates first, calls the
library inside a try, and returns `{ok:false, error}` with no record, no event
and no log. The adapter has no storage access, so "adds no review event" is
structural: the success path is the only place an event exists. Tests compare a
record's exact bytes before and after an injected `review`, `preview` and
`forgettingCurve` failure, and assert the card keeps its stability, due date
and kind.

### The import guard

`tests/memory-engin/imports.test.ts` reads `app/`, `services/`, `data/`,
`store/`, `components/` and `motion/`:

- a runtime import of `ts-fsrs` is allowed only in `bootstrap.ts`;
- a runtime import of `ts-fsrs-v5` is allowed only in the three legacy files;
- every legacy file must say LEGACY and name Phase 2;
- the prototype file must be marked as not part of the app bundle.

Type-only imports are allowed: `adapter.ts` describes the library structurally
and constructs nothing.

## 3. Policy

One frozen object, `SchedulerPolicy`, with today's values as the defaults:

| Field | Default | Validation |
| --- | --- | --- |
| `desiredRetention` | 0.90 | 0.70–0.97 |
| `maximumIntervalDays` | 36,500 | integer 1–36,500 |
| `learningSteps` | `['1m', '10m']` | 1–8 steps, `^[1-9]\d{0,3}[mhd]$`, each < 24 h, no duplicates |
| `relearningSteps` | `['10m']` | same |
| `graduatingIntervalDays` | 1 | integer 1–36,500, ≤ maximum |
| `enableFuzz` | true | boolean |
| `enableShortTerm` | true | boolean |
| `allowModelOverride` | **false** | boolean |
| `weights` | shipped | shipped, or exactly 34 finite values with a source label |

`resolvePolicy()` merges, validates, freezes and assigns a values-only id;
invalid input returns every issue and never a policy. `resolveDeckPolicy(deckId,
values)` is Phase 12's entry point: it produces the same `ResolvedPolicy`, so
per-deck settings reach the model without the adapter learning what a deck is.

**Why `allowModelOverride: false`.** FSRS-7 defaults it to `true`, which lets a
long model interval bypass the learning steps. Measured on the pinned build, a
new card with 1m/10m steps:

| Rating | 5.4.1 (shipped v4) | 6.0.1, override on (default) | 6.0.1, override off (this policy) |
| --- | --- | --- | --- |
| Again | Learning +1m | Learning +1m | Learning +1m |
| Hard | Learning +6m | Learning +860m | Learning +6m |
| Good | Learning +10m | Review +5d | Learning +10m |
| Easy | Review +9d | Review +57d | Review +57d |

The first three ratings now behave as they do today. **Easy is a model change,
not a policy change**: FSRS-7's weights give a new card a 57-day first interval
against 5.4.1's 9 days. Phase 2 must put that in front of the owner before the
app adopts FSRS-7; nothing in Phase 1 does.

## 4. Record and states

```
{ wordId, introducedAt, lastReviewAt, dueAt, reps, lapses,
  schedule: { stability, stabilityFast, difficulty, state, scheduledDays, learningStep } | null,
  model: { engine: '7.0.0', model: 'FSRS-7', library: 'ts-fsrs@6.0.1',
           weights: 's:b5bdeec7', policy: 'pf207e78b' } }
```

- **Exact timestamps.** Every date is an ISO string with milliseconds and is
  rejected unless `new Date(s).toISOString() === s`. No timezone drift, no
  dropped milliseconds.
- **Six kinds, never collapsed.** `never-studied` (no record), `introduced`
  (record, no rating), `learning`, `review`, `relearning`, `invalid`. `invalid`
  is never treated as new: rate, preview, due and retrievability all refuse it
  and leave the bytes alone.
- **Counters.** `reps` and `lapses` are stored on the record; a scheduled card
  has at least one rep.
- **Model stamp on every record.** 116 of the record's bytes name the engine,
  model, library, weights checksum and policy id. A real record with one rating
  measures **429 bytes**; an introduced record measures 248. At 6,080 words that
  is roughly **2.5 MB of scheduling records**, about 705 KB of it stamps. That is
  the price of "which weights produced this state?" being answerable after an
  update or a rollback. Phase 7 (bounded root) owns reducing it — interning the
  stamp per chunk is the obvious move — and the record test fails if the shape
  grows past 480 bytes.

## 5. Export bundle and runtime proof

All three builds are `npm run build:web` on the same machine, same lockfile.

| Build | Entry JS | Total initial JS | Precached | Worker hash |
| --- | ---: | ---: | ---: | --- |
| Phase 0 baseline | 2,977,810 | 2,977,810 | 17 (10 critical) | `memora-v4-shell-8401aaff6363` |
| Phase 1, v6 installed, **diagnostics wiring removed** | **2,977,810** | 2,977,810 | 17 | **`memora-v4-shell-8401aaff6363`** |
| Phase 1, wired | 2,980,864 | 3,018,195 | 19 (12 critical) | `memora-v4-shell-c74479217f40` |

The middle row is the important one: installing 6.0.1 and moving the legacy
files onto the alias changes the app bundle by **zero bytes** and produces the
same service-worker hash. The upgrade is inert until Phase 2.

Attribution of the wired delta:

| Piece | Bytes | Loaded |
| --- | ---: | --- |
| entry growth (diagnostics installer + module wiring) | +3,054 | at boot |
| `__common-*.js` (shared chunk Metro now hoists) | 33,519 | at boot |
| `__expo-metro-runtime-*.js` | 3,812 | at boot |
| **initial cost** | **+40,385 (+1.36%)** | |
| `bootstrap-*.js` (engine, adapter, library core) | 76,475 | only when `probe()` runs |
| `fsrs-7-*.js` (FSRS-7 model) | 7,983 | only when `probe()` runs |
| `fsrs-3/4/4.5/5/6` chunks the library can load by version | 20,564 | never, in this app |
| **lazy cost** | **105,022** | |

CSS is unchanged at 12,224 B. The precache grew by the two shared chunks
(37,331 B); the engine and model chunks are runtime-cache only, so a learner who
never probes does not download them.

**Runtime proof.** `npm run test:engine:runtime` serves `dist/`, opens Chromium,
waits for `window.__memoraEngine`, calls `probe()` and records which chunks the
browser fetched. Result on the wired build:

```
engine 7.0.0 · model FSRS-7 · ts-fsrs@6.0.1 · policy pf207e78b
weights shipped, checksum b5bdeec7, 34 values
rated: learning, dueAt 2026-01-01T00:10:00.000Z (0.006944 days)
       stability 3.9221, stabilityFast 3.13768, difficulty 3.530724, reps 1
preview: 4 items · retrievability 0.973448 · validated: learning · 25 ms
chunks fetched at probe: bootstrap-dcfb7a7f…, fsrs-7-c9c7742e…
```

So the FSRS-7 path is not only bundled: it executes in the exported build and
returns a `stabilityFast`, which only FSRS-7 has.

Cold start was **not** re-measured in this phase. The initial-JS delta is
40,385 B, and the engine's own 84 KB is not on the boot path; a timing claim
would need the Phase 0 harness and is left for the phase that changes scheduling.

## 6. Gates

`^` = run in this phase. Totals are the same suites as Phase 0 unless stated.

| Check | Command | Phase 0 | Phase 1 |
| --- | --- | ---: | ---: |
| TypeScript | `npx tsc --noEmit` | 0 errors | **0 errors** |
| Unit / domain | `npm test` | 479 | **479** (476 + 3 service-worker) |
| Surfaces | `npm run test:surfaces` | 11 | **11** |
| Fixtures | `npm run test:fixtures` | 13 | **13** |
| Design tokens | `npm run check:design` | 62 files | **62 files, clean** |
| Engine + intelligence | `services/engines/**`, `data/intelligence/**` | 168 | **168** |
| Engine foundation (**new**) | `npm run test:engine` | 13 | **65** (13 fixtures + 52 new) |
| Boot (export) | `npm run test:boot` | 26/26 | **26/26** |
| e2e (dev server, port 8090) | `BASE_URL=… npx playwright test` | 121 tests, 119 pass, 2 known flakes | **121 tests, 121 pass** |
| Runtime probe (export) (**new**) | `npm run test:engine:runtime` | — | **pass** |

e2e ran against a dev server on port 8090; the checkout on 8081 was never
touched. All 121 tests passed on this run, including the two specs that flake on
the dev server (`tests/e2e/phase7.spec.ts:11` and
`tests/e2e/startup.spec.ts:27`), so neither known flake appeared and no new
failure did either. A green run does not retire those flakes; they remain
recorded as known.

CI: `test:engine` is now a job (`memory-engine`, `npm run test:engine`) on Node
24. Every existing job keeps its name and commands; only the Node version
changes, through the one `NODE_VERSION` env value. `baseline:engine` stays local
because it rebuilds and measures.

## 7. Behaviour

**Nothing changed for the app.** The evidence is stronger than "tests pass":

- the no-wiring build is byte-identical to Phase 0 (entry bundle and service
  worker hash);
- the legacy files import the same 5.4.1 code through the alias, and the golden
  FSRS-6 tests in `data/schedulers/fsrs.test.ts` pass unchanged;
- 479 unit, 11 surface, 13 fixture, 168 engine and 26 boot tests match their
  Phase 0 results, and the e2e suite passed 121/121;
- no route, screen, style, curriculum or storage key was edited.

Two things are visible in the shipped bundle:

1. `window.__memoraEngine` exists (frozen, non-enumerable, read-only). No
   scheduling path reads it; it is how the export proves itself.
2. The service worker precaches two shared chunks it did not before (+37,331 B).

## 8. Decisions the owner should know about

- **Node 24 across CI.** Forced by `ts-fsrs` 6.0.1. All eleven jobs moved; names
  and expectations are untouched, but their runtime is different from the runs
  recorded in earlier phases.
- **Easy on a new card: 9 days → 57 days under FSRS-7.** Model change, not
  policy. Phase 2 must decide whether to accept it, gate Easy behind a policy
  override, or keep 5.4.1 for graduation until Phase 12.
- **Per-record model stamp costs ~1.15 MB at full curriculum** (116 B × 6,080).
  Implemented because the phase asked for provenance on every record; Phase 7
  should intern it. If the owner prefers, the stamp can move to a per-chunk
  header in Phase 2 without changing the adapter.
- **The adapter's `rollback` needs the rating's log.** Phase 1 returns it from
  `rate()` and stores nothing; Phase 3's ledger is where it will live.
- **Deck settings still do not reach the scheduler** (the Phase 0 defect). The
  policy seam is ready for Phase 12; this phase deliberately did not touch
  `resolveFsrsParams`.
- **The alias is temporary.** Phase 2 removes `ts-fsrs-v5` and extends the
  import guard to forbid it entirely.

## 9. Reproduction

```bash
npx tsc --noEmit
npm test
npm run test:engine
npm run test:surfaces
npm run test:fixtures
npm run check:design
npm run test:boot
npm run build:web && npm run test:engine:runtime
BASE_URL=http://localhost:8090 npx playwright test   # after `npx expo start --web --port 8090`
```

To reproduce the attribution: remove the `installEngineDiagnostics` import and
call from `app/_layout.tsx`, rebuild, and compare the entry bundle with
`2,977,810`; restore and rebuild for the wired numbers.

## 10. What Phase 2 inherits

- a scheduler that can be built once, async, with typed failure and no state;
- a policy object a deck can resolve into;
- an adapter with replay and rollback already proven, so migration can be
  "replay the ledger, keep the due date";
- a record whose model stamp makes a mixed-model store visible instead of
  silent;
- an import guard that will fail the moment a file bypasses the seam.
