# Memory Engin 7.0

This folder holds the engineering record for Memory Engin 7.0: the memory engine
the app schedules with. FSRS-6 remains only for a word whose stored answers
cannot be replayed, as described in
[../learning-engine.md](../learning-engine.md).

The engine has its own version, **7.0.0**. The app stays **4.0.0**. The two are
not the same release stream, and nothing here changes the UI, the routes, the
design tokens or the curriculum.

## Documents

| Document | What it fixes |
| --- | --- |
| [phase-0-baseline.md](phase-0-baseline.md) | The measured starting state: git, environment, bundle, runtime, storage, gates and the FSRS-6 behaviour as the code actually is. |
| [phase-1-scheduler-foundation.md](phase-1-scheduler-foundation.md) | The FSRS-7 seam: dependency and Node 24, one bootstrap, the adapter surface, policy, record and card kinds, the measured export delta and the runtime proof. |
| [phase-10-default-engine.md](phase-10-default-engine.md) | FSRS-7 as the default: the launch move for a stored library, the default for an empty one, the all-or-nothing move, and the persisted return to the previous scheduler. |
| [adr/0001-engine-versioning-independence.md](adr/0001-engine-versioning-independence.md) | Why the engine has a version of its own. |
| [adr/0002-fsrs-7-adoption.md](adr/0002-fsrs-7-adoption.md) | Why FSRS-7 through `ts-fsrs` 6.0.1, and why FSRS-6 state cannot be converted into it. |
| [adr/0003-replay-migration.md](adr/0003-replay-migration.md) | How existing installations move: replay through the official scheduler, due dates preserved, `stabilityFast` never invented. |
| [adr/0004-storage-and-ledger-growth.md](adr/0004-storage-and-ledger-growth.md) | What the stored ledger costs and what must stay bounded. |
| [adr/0005-ledger-as-canonical-evidence.md](adr/0005-ledger-as-canonical-evidence.md) | The ledger is evidence; memory state, mastery and analytics are projections of it. |
| [adr/0006-scheduler-seam-and-dual-version.md](adr/0006-scheduler-seam-and-dual-version.md) | One adapter and one bootstrap, two library versions installed for one phase, the policy seam and the per-record model stamp. |
| [plan-phases-1-16.md](plan-phases-1-16.md) | The dependency-ordered map for the remaining fifteen phases. Not implemented. |
| [phase-0/](phase-0/) | Raw measurement output quoted by the baseline (JSON, `sw-meta.json`). |

## Status

| Phase | State |
| --- | --- |
| 0 — baseline, fixtures, ADRs | Complete |
| 1 — FSRS-7 scheduler foundation | Complete |
| 2–9 — adapter, replay migration, ledger, activation and storage | Complete; see `phase-2.md` … `phase-9-activation-ui.md` |
| 10 — FSRS-7 is the default scheduler | Complete and merged |
| 11–16 | Planned, not started |

## Rules this programme keeps

- Offline-first web/PWA. No accounts, no cloud, no backend, no external AI
  calls, no analytics, no paid infrastructure.
- No curriculum replacement, no visual redesign, no identity or route change, no
  progress loss, no fabricated analytics, no native migration.
- Every engine decision lands as an ADR here before the code that depends on it.
- Existing tests are never weakened, skipped or deleted to make a phase pass.
- English only in code, comments, commits and documents.
- Nothing merges to `main`, is tagged or is deployed without the owner's
  explicit authorization.

## Fixtures

The reproducible fixtures live in `tests/memory-engin/`:

```bash
npm run test:engine          # 158 tests: fixtures, the scheduler foundation and the launch default
npm run test:engine:runtime  # serves dist/ and proves FSRS-7 executes in the export
npm run baseline:engine      # storage baseline, writes docs/memory-engin/phase-0/baselines/
```

They are the ten states a later phase must not silently change: fresh learner,
beginner, experienced learner, full curriculum, long review history, interrupted
session, v3-migrated store, existing v4 store, quota failure and cross-tab
conflict. Each one declares its record counts, its storage layout and a SHA-256
digest of its durable bytes, so a diff is a fixture failure rather than a
surprise in production.
