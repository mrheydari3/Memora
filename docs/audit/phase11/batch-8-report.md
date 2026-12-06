# Batch 8 — automated quality gates

Closed 2026-12-06 on `repair/v4-production-hardening`. Before this batch the
repository had no `.github/` at all: every gate was a command a person ran on
their own machine, and nothing stopped a red branch from merging.

## What runs

`.github/workflows/ci.yml` — required. Triggers: `push` and `pull_request` to
`main` and `repair/v4-production-hardening`. Concurrency group
`ci-<workflow>-<ref>` with `cancel-in-progress: true`, so a superseded push
cancels the run it replaces instead of queueing behind it. Node 22 (the floor in
`package.json` is `>=22.13.0`; the runner resolves 22.23.5), `actions/setup-node`
with `cache: npm` keyed on `package-lock.json`, `npm ci` in every job.

| Job | Command | What it proves | 0373d42 |
| --- | --- | --- | --- |
| `typecheck` | `npx tsc --noEmit` | strict types across `app/`, `services/`, `data/` | 0.5 min |
| `unit` | `npm test` | every `data/**` and `services/**` suite plus the service-worker build test | 0.5 min |
| `engine integrity` | `services/engines/**`, `data/intelligence/**` | scheduler, memory, curriculum, Persian text, goals, stats stay correct | 0.3 min |
| `storage and concurrency` | `services/storage/**` | interleaving, serial queue, persistence, merge, backup, recovery, schema | 0.3 min |
| `design tokens` | `npm run check:design` | no colour, spacing or type value outside the tokens | 0.3 min |
| `surfaces and fixtures` | `test:surfaces`, `test:fixtures` | every screen still exports what the router mounts; fixtures keep their shape | 0.2 min |
| `production build` | `npm run build:web` + export assertions | the export builds, has `index.html`, `sw.js` and a web bundle; `dist` uploaded as an artifact | 0.8 min |
| `e2e (dev server)` | `npm run test:e2e` | the 121-spec audit suite against Metro on 8081 | 6.7 min |
| `e2e (production export)` | `npx playwright test` with `BASE_URL` at the served export | the same suite against the shipped build | 5.7 min |
| `boot and offline (export)` | `npm run test:boot` | first tab mounts under 4× CPU, offline reload, deployment, cache, install, upgrade, production flow | 2.1 min |
| `cross-browser` | `node scripts/cross-browser.mjs` | Chromium 156, Firefox 157, WebKit 27.2: axe WCAG 2.2 AA, overflow at 320/1440, 44 px targets, focus rings, 200% text zoom, console and request errors — 12 routes × 2 widths per engine | 4.6 min |

No job uses `continue-on-error`, no command is wrapped in `|| true`, and no
suite is skipped for being slow. Playwright browsers are cached on
`~/.cache/ms-playwright` keyed on the lockfile and installed with
`--with-deps`; the cache was cold on the first run and warm afterwards.

`.github/workflows/perf.yml` — informational. `schedule` (Mondays 03:00 UTC) and
`workflow_dispatch` only, `continue-on-error: true`, uploads
`performance-ci.json` (3 runs per scenario). A shared runner is too noisy to
gate timing, so it reports and never blocks.

## Evidence

First run, `b035389`: `https://github.com/mrheydari3/Memora/actions/runs/47655140869`.
Ten jobs passed and `boot and offline (export)` failed 55 seconds in, before it
reached a test: `playwright.boot.config.ts` sets
`PLAYWRIGHT_BROWSERS_PATH ??= '0'` to use the workspace's
`node_modules/.local-browsers`, and a fresh runner has neither that directory
nor an environment override, so the browser was never found. The fix is in the
workflow, not the config: a workflow-level
`PLAYWRIGHT_BROWSERS_PATH: /home/runner/.cache/ms-playwright` matching the
cache path, plus the fontconfig file the Linux boot run needs and a
`test-results` upload on failure. That run was then cancelled by the next push,
which is the concurrency rule doing its job.

Second run, `0373d42`: `https://github.com/mrheydari3/Memora/actions/runs/47655544864`.
Complete, conclusion `success`, 7.2 minutes of wall clock with every job in
parallel; per-job times are the column above. The slowest is the dev-server
suite at 6.7 minutes.

Reading the run: `gh` is not installed on this machine, so the numbers above
come from the GitHub REST API for the public repository
(`/repos/mrheydari3/Memora/actions/runs/<id>` and `.../jobs`), which reports
status, conclusion and per-job start/finish times directly.

## What the export suite cannot assert

The audit suite was written against the dev server. Run unchanged against the
export before writing the workflow, it gave **115 passed, 6 failed**, and all
six failures are about the dev server:

- `phase7` — "a development preview removes a stale worker and never registers
  one" asserts the copy `Only online in this preview`, which only a dev build
  renders. A production export registers its worker by design.
- `startup` — "the route stays unmounted until both stores finish hydrating" and
  "every progress route waits for learning hydration before painting" expect the
  pre-hydration skeleton to be observable. Against the export the storage read
  resolves before the first commit of the route, so the skeleton never paints.
- `phase6` — three sound, speech and autoplay specs flip a switch, reload and
  expect the old value, which holds only while the dev build is slow enough to
  keep the write from landing before the reload.

So both paths are gated rather than one being dropped: `e2e (dev server)` runs
all 121, and `e2e (production export)` runs the same suite with those six
inverted by title in the workflow. The export's own behaviour is covered
additionally by `boot and offline` and by the cross-browser audit, both of which
run against `dist`.

## Repository changes needed to make the jobs run

- `.github/workflows/ci.yml`, `.github/workflows/perf.yml` — new.
- `scripts/cross-browser.mjs` — `ROUTES` still named the retired `/deck`,
  `/study` and `/quiz` paths; it now names the five destinations and the screens
  behind them (`/learn`, `/practice`, `/dictionary`, `/level/A1`,
  `/lesson/l-a1-01`, `/word/en-a1-0001`, `/statistics`, `/settings`, plus
  `not-found`). Audit tooling only.
- `playwright.boot.config.ts` was not changed: the workflow overrides the
  browsers path for the runner instead, so the local workspace keeps its
  `node_modules/.local-browsers` behaviour.

No application code changed in this batch. The only non-workflow edit is the
route list in the cross-browser script.

## Local gates

| Gate | Result |
| --- | --- |
| `npx tsc --noEmit` | 0 |
| `npm test` | 467 + 3, 0 failed |
| `test:surfaces` | 11 |
| `test:fixtures` | 13 |
| `check:design` | clean, 62 files |
| `test:e2e` (alone) | 121 passed, 4.7 min |
| `test:boot` | 21 passed, 55 s (re-run against the fresh export) |
| `build:web` | ok, worker `memora-v4-shell-5bee6f002a95` |

`build:web` produced the same worker hash as batch 7, which is the check that
this batch touched no app code.

## Left to gate

1. **Branch protection.** "Required-green before merge" is a repository setting,
   not a file: Settings → Branches → protect `main` and
   `repair/v4-production-hardening`, require status checks `typecheck`, `unit`,
   `engine integrity`, `storage and concurrency`, `design tokens`,
   `surfaces and fixtures`, `production build`, `e2e (dev server)`,
   `e2e (production export)`, `boot and offline (export)`, `cross-browser`, and
   disable direct pushes. The API user behind this work is not a repository
   admin, so it was not applied.
2. **The weekly perf run has not executed yet.** Its first scheduled run is
   Monday 03:00 UTC; the workflow itself has not been dispatched, so its job
   conclusions are unproven.
3. **A pull_request run has not been seen.** Every run so far is a `push` to the
   branch; the same workflow is configured for PRs into `main` and this branch,
   but until a PR exists that trigger is untested.
