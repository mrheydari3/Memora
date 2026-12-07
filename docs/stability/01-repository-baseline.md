# 01 — Repository baseline

## Identity

| Item | Value |
| --- | --- |
| Repository | `mrheydari3/Memora` |
| Baseline commit | `3aa7e85` — "fix(session): keep practice feedback in the option row and stop a closed run from blocking Review (#20)" |
| Baseline branch | `main` |
| Working branch | `fix/global-stability`, created from `3aa7e85` |
| Worktree | `/Users/mrh3ydari/Desktop/Memora-stability` (the shared checkout was left on `main`, clean) |
| Recorded | 2026-12-07 |

The branch is pushed and every commit in this stage is on it. The shared checkout
was never edited: the first edit attempt landed there by mistake, was reverted
byte-for-byte (`git status` clean), and replayed onto this worktree before any
verification ran.

## Environment

| Item | Value |
| --- | --- |
| OS | macOS (darwin), arm64 |
| Node | v26.7.0 (`engines` requires >= 24) |
| Install | `npm ci` → 684 packages, committed lockfile unchanged |
| Browsers | Playwright 1.64.1; Chromium and WebKit from the local browser cache |
| Build | `expo export --platform web` (SDK 58, RN 0.88, React 19.3) |

## What the application is, verified from the code

A static Expo web export, local-first, with no application server:

- `app/` holds the Expo Router screens (`(tabs)` for Home/Learn/Review/Practice/
  Profile, plus Session, Results, Statistics, Settings and the two labs).
- `services/engines/` is the learning engine (curriculum, sessions, ledger,
  statistics) with no storage or React imports.
- `services/memory-engin/` is the FSRS-7 seam; `live.ts` is the single place that
  decides which scheduler applies to an answer.
- `services/storage/` owns the versioned root, chunked history, migration,
  backups, the IndexedDB move and cross-tab merge.
- `services/interaction/` is the Unified Interaction Engine; `interaction-runtime.ts`
  is its only composition root.
- `worker.mjs` serves the built assets and returns the SPA document; it runs no
  application code. `vercel.json` builds the same export and rewrites
  extensionless paths to `index.html`.

## Baseline gates (before any change)

Run in the worktree at `3aa7e85`, with the repo's own commands:

| Command | Result |
| --- | --- |
| `npx tsc --noEmit` | exit 0, no diagnostics |
| `npm test` | 573 / 573 unit; 3 / 3 service-worker build |
| `npm run test:engine` | 158 / 158 |
| `npm run test:surfaces` | 11 / 11 assertions; **56 surfaces, 24/24 routes** |
| `npm run test:fixtures` | 13 / 13 |
| `npm run check:design` | clean, 72 files |

The README at this commit claims 54 surfaces / 22 routes and 119 browser tests;
the measured values are 56 / 24 and 154. The drift is recorded as STAB-033.

## What changed in this stage

| Commit | Change |
| --- | --- |
| `df6d6a7` | One motion cue per accepted press (STAB-001) |
| `1ccbd39` | Learning steps exempt from the daily review allowance (STAB-002) |
| `85fed77` | Offline shell for every navigation — **reverted**, see below |
| `06a5445` | Chunk writes stay in the bulk store; a paused save retries (STAB-003, STAB-004) |
| `3c553da` | Revert of `85fed77` after the production boot suite showed it contradicted a tested contract |
| `737d92a` | Cross-browser gate scoped to Chromium + WebKit |
| `7f8c18e` | README claims and `docs/stability/01–03` |

## Gates after the fixes

| Gate | Result | Notes |
| --- | --- | --- |
| `npx tsc --noEmit` | exit 0 | |
| `npm test` | **582 / 582** + 3 / 3 worker | +9 regression tests |
| `npm run test:engine` | 158 / 158 | unchanged |
| `npm run test:surfaces` | 11 / 11; 56 surfaces, 24/24 routes | |
| `npm run test:fixtures` | 13 / 13 | |
| `npm run check:design` | clean, 72 files | |
| `npm run build:web` | exit 0 | 19 precached paths, worker stamped |
| `npm run test:boot` | **33 / 33** | against `dist/`, production flow included |
| `npm run test:e2e` | **154 / 154** | Chromium, against this branch's own dev server |
| Cross-browser smoke | **26 / 26** | Chromium 13 + WebKit 13, shell + statistics specs, against this branch |

## Reproduction

```bash
git worktree add -b fix/global-stability ../Memora-stability 3aa7e85
cd ../Memora-stability && npm ci

npx tsc --noEmit
npm test
npm run test:engine
npm run test:surfaces
npm run test:fixtures
npm run check:design
npm run build:web
npm run test:boot

# The browser suite reuses whatever listens on localhost:8081. On a machine with
# another checkout already serving that port, point it at a server for *this*
# tree instead of letting it reuse a foreign build:
BROWSER=none npx expo start --web --port 8093
BASE_URL=http://127.0.0.1:8093 npm run test:e2e
```

### The port hazard, recorded

The first full browser run reported 125 passed / 19 failed, with every failure in
the specs PR #20 had just added. The cause was not the code: port 8081 was held by
`scripts/serve-dist.mjs --root=/Users/mrh3ydari/Desktop/Memora/dist`, a static
export from the shared checkout built before PR #20, and `reuseExistingServer`
accepted it. The same suite against a server for this worktree passed 154/154.
This is STAB-024 in the registry; it is why the reproduction above sets an
explicit port and `BASE_URL`.

## Baseline limitations

- The repository's own baseline for `test:e2e` and `test:boot` was not captured
  before the fixes: those suites were run after them, and the invalid run is kept
  in the record rather than discarded.
- No physical device, real screen reader, throttled network or Safari-on-iOS run
  is part of this baseline.
- Performance is not measured in this document; that is stage C work and
  `08-performance-benchmarks.md` does not exist yet.
