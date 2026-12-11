# e2e specs that are red or flaky on `main`

Recorded 2026-12-08 against `main` at `e9b0a0e`, while landing the two-example
vocabulary content (PR #29). **None of these are caused by content changes.**
Before you assume a vocabulary or curriculum edit broke one of them, check this
list and reproduce it on unmodified `main`.

## Measured baseline for 4.4.0, on `main` at `f48da7c`

Before 4.4.0 touched anything, the full gate set ran on an untouched worktree at
`f48da7c` (4.3.0). This is the number the release was compared with:

| Gate | 4.3.0 baseline |
| --- | --- |
| `npx tsc --noEmit` | 0 errors |
| `npm run check:design` | clean, 80 files |
| `npm test` · `test:surfaces` · `test:fixtures` · `test:engine` | exit 0 |
| `npm run build:web` | exported |
| `npm run test:boot` (export) | **37 passed** |
| export e2e (`BASE_URL=… playwright test`) | **260 passed, 4 failed, 10 skipped** |
| cross-browser (`chromium` + `webkit`, 24 routes × 320/1440) | **0 violations, 0 failures** on both |
| dev-server e2e (`npm run test:e2e`) | **261 passed, 1 failed** |

The four export-only failures, all pre-existing and none on a screen 4.4.0
changed in behaviour:

- `tests/e2e/phase6.spec.ts:89` — sound, speech, card-reading and autoplay
  switches survive a reload.
- `tests/e2e/phase7.spec.ts:11` — a development preview removes a stale worker.
  This one also fails on the dev-server run, and it is the same contention case
  recorded below.
- `tests/e2e/startup.spec.ts:11` and `:27` — the hydration-delay specs. They
  depend on the development hydrate hook, so they do not hold against the
  production export.

Reproduce any of them on `f48da7c` before reading a red run as a 4.4.0
regression.

## Was red: the four scheduler-activation specs — now green

`tests/e2e/phase9-activation.spec.ts` — the four tests at lines 42, 65, 84 and
108. **Re-checked 2026-12-10 on `main` at `410146b`:** all four pass (5.1–14.6 s)
in a full dev-server run and in the production export. The entry is kept so the
history is readable, not because it is still red. What was recorded on
2026-12-08 at `e9b0a0e`:

They failed on unmodified `main` with the same locators and the same errors as on
a feature branch:

```
Error: expect(locator).toBeVisible() failed
Locator: getByText(/FSRS-7 · 4 of 4 words use it/)
Error: element(s) not found
  at tests/e2e/phase9-activation.spec.ts:47
```

and, across the four: one `getByTestId('engine-setup-notice')` miss, one
`toContainText` miss, and two `locator.click` timeouts at 90 s.

Evidence for "pre-existing": `npx playwright test tests/e2e/phase9-activation.spec.ts
--workers=1` on a detached `e9b0a0e` worktree gives `1 passed, 4 failed` with the
identical locator/error histogram, and the same happens at `9fd5330`.

They are a real defect in the scheduler-migration surface. They are **not** the
vocabulary gate, and fixing them belongs to whoever owns that surface.

## Flaky under load: one practice reload spec

`tests/e2e/practice.spec.ts:597` — "practice answers survive a reload through the
chunked v4 save path".

- Alone, `--workers=1`: passes, twice in a row (16.7 s, 16.4 s).
- In a full `npm run test:e2e` at 4 workers on a busy machine: fails as a
  1.7-minute timeout.

Same class of flake: the whole practice/review/a11y family (`practice.spec.ts`,
`review-start.spec.ts`, `phase7.spec.ts`, `phase8.spec.ts`) can time out when the
dev server is still compiling under parallel load. Those specs pass 43/43 when
re-run in isolation at `--workers=2`.

**Rule:** reproduce a suspected e2e failure at `--workers=1` before you touch
source. If it passes alone and fails only in the full parallel run, it is
contention, not a regression.

## One preview-cleanup spec under load, on the dev server and the export

`tests/e2e/phase7.spec.ts:11` — "a development preview removes a stale worker and
never registers one".

In a full `npm run test:e2e` at 4 workers it failed the 45 s wait for
`document.documentElement.dataset.memoraOffline === 'cleaned'`: the cleanup
arrived late. It also failed on both engines in the cross-browser run against the
production export on 2026-12-11, while nothing else ran on the machine. Alone at
`--workers=1` on the same tree it passes in 3.9 s, and the `e2e (dev server)` CI
job is green on the same sha. Same class as the practice
and review timeouts above — contention while the Metro server compiles, not a
defect. Re-run the spec alone before you read it as one.

## Expected console noise: a `/session` asset 404

`scripts/cross-browser.mjs` exits 1 on a single console error per engine:

```
/session: Failed to load resource: the server responded with a status of 404
```

`pageErrors` and `failedRequests` are both empty, and `main` logs the same 404 in
both Chromium and WebKit, so it is a missing asset reference, not a broken page.
Axe (0 nodes), small targets (0), overflow (none), focus rings (0 misses) and
200 % zoom all pass on the same run.

**Re-checked 2026-12-10 on the 4.3.0 tree:** the audit exits 0. Both engines
report `routes=48 axeNodes=0 tinyTargets=0 overflow=none focusMiss=0 errors=0
zoom=true failures=0`, so the 404 did not recur on this run. The entry stays as
history, not as a known failure.

## First recorded: WebKit cancels the dock's touch drag, 5 specs

`tests/e2e/tab-bar-gestures.spec.ts` — lines 70, 90, 111, 129 and 160. They pass
in Chromium and fail in WebKit on a production export built from unmodified
`main` at `99d26e5` (`5 failed`, 2.4–3.1 s each), and the same five fail on the
same tree with only presentation changes. So they predate this branch.
`playwright.cross-browser.config.ts` points at the whole `tests/e2e` directory,
so a cross-browser run does drag them in and turns red for a reason a UI change
did not cause; the CI job that passes `phase6-deploy`, `phase7-budget` and
`phase9-offline-settings` as positional arguments is the narrower one. **Re-checked
2026-12-10 on the 4.4.2 tree:** the same five fail in WebKit, the same five pass
in Chromium, and 532 other tests pass on both engines.

The five cover touch-cancel and drag-from-an-inactive-tab. Recording it here so
the next reader does not treat a red full-directory WebKit run as a regression.
Whoever owns the dock gesture layer can take it.

## What *is* the vocabulary gate

`npm test` covers the content contract in `data/englishVocab/grammar.test.ts`:
exactly two sentences per entry, each containing a valid form of its headword,
each a real sentence (capital opening, terminal mark), every stored span
re-derived from its sentence, no duplicate anywhere in the pack, no Persian text.
`node --import ./scripts/ts-resolve.mjs scripts/audit-vocab.mjs` runs the same
rules offline and prints the offending sentence and id.


## Flaky, content-dependent: the practice choice layout spec

`tests/e2e/practice.spec.ts:446` — "choice options fill the phone body and stay
usable in landscape and at 200% text".

Recorded 2026-12-09 against `main` at `7d73426` (R3 content, PR #39). The branch
that found it, `feat/ace-10-perf`, changes **no** application code — its diff
against `main` is one document, one script and one CI runner line.

**Evidence**

- CI run [48411684233](https://github.com/mrheydari3/Memora/actions/runs/48411684233),
  job `e2e (production export)`: 1 failed, this spec, at the 200 % text step
  (`expect(zoomed.overflow).toBeLessThanOrEqual(1)` — received `22`). The failure
  snapshot shows option 3 as
  `یک (تخصیص گر)؛ [نشانه اسامی نامعین قبل از حروف صدادار] (تخصیص گر)`.
- The same failure reproduces on a `dist` built from `main` at `7d73426`:
  in 13 local runs of this single spec, 2 failed, one at the 200 % overflow
  check (22 px) and one at the portrait equal-height check
  (`practice.spec.ts:460`, received `21.999984741210938`), and the next 10 runs
  in a row passed.
- CI on `main` at `7d73426` (run 48407809001) is green: the same code passes when
  the distractor draw is benign.

**Cause**

The four option texts must have the same line count for the layout law to hold:
the tile is `body` text (line height 22) + 24 px of padding, minimum height 64.
One line → 64 px. Two lines → 68 px. Three lines → 90 px. The spec requires the
four tiles to be within 1 px of each other, so any option that wraps while the
others do not is a failure by construction.

Practice options are drawn with `shuffle()` (`Math.random`), so whether a long
gloss (the R3 rebuild added dictionary-style glosses such as the one above) lands
in the four options is a coin toss per session. That is the flake.

**Not a test to weaken.** The spec states a design law ("four equal answer
tiles, no horizontal overflow, at 100 %, 150 % and 200 % text") and it is right.
The fix belongs to the content: an answer option is a short meaning, not a
dictionary sense. Either the glosses that are used as options are shortened in
R4/R5, or the option list must change its layout law on purpose (a design
decision, not a stabilisation one).

**Rule:** this spec must not be deleted, skipped or given a longer timeout.
Re-run the `e2e (production export)` job when it trips; if it fails twice in a
row on the same sha, the content that drew that session is the suspect.

**Re-checked 2026-12-10 on R5 content (`465c8c3`), and it did not appear.** Five
runs of this spec alone on the R5 build passed, and it passed inside three full
export runs: after (c) (`dfa5784`), after (b) (`dd54def`) and after (a)
(`1db83f0`) — 256 pass / 0 fail each time. The entry is kept because the cause is
a draw, not a fixed case: one long gloss in the four options is still enough to
trip the equal-height law, and R5 only reduced how often a long gloss is drawn.
The spec stays as it is.
