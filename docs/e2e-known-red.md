# e2e specs that are red or flaky on `main`

Recorded 2026-12-08 against `main` at `e9b0a0e`, while landing the two-example
vocabulary content (PR #29). **None of these are caused by content changes.**
Before you assume a vocabulary or curriculum edit broke one of them, check this
list and reproduce it on unmodified `main`.

## Recorded 2026-12-13 on 5.1.0 (`87f5236`)

| Entry | State on the 5.1.0 tree |
| --- | --- |
| `haptics-lab.spec.ts:159` "iOS web · the island is inert to assistive tech and to the keyboard" | A load flake, not a red. The full four-worker dev run reported `color-contrast: 5` on the lab screen; the same test passes alone at one worker, and the whole `a11y.spec.ts` file passed 76 of 76 twice at four workers on the same export build. Left exactly as it is by the 5.1.0 owner's decision: it must be fixed on its own, not by loosening the check. |
| `a11y.spec.ts` axe contrast on `/practice` and `/dictionary` | Was the same class of reading: axe measured a colour while a fade and a font swap were in flight. Fixed in the wait, not the threshold: `settle` now waits for `document.fonts` and for `document.getAnimations()` to stop before its layout pause. Full cross-browser run after the fix: **658 passed, 0 failed**. |

## Re-checked 2026-12-11 on 4.5.1 (`6f5e88b`), before 5.0 phase 0

The arithmetic below still holds, and one line reference had drifted:

| Entry | State on the 4.5.1 tree |
| --- | --- |
| `practice.spec.ts` choice-layout flake | Still a content-draw flake, not a red. It passed in the dev run (309 passed, 0 failed) and in the export run. Line moved 446 → **447**. |
| `practice.spec.ts` reload flake | Still load-dependent, not a red. Passed in the full 4-worker dev run. Line moved 597 → **598**. |
| The four scheduler-activation specs | Still green, as recorded on 2026-12-10. They passed in the same dev run. |
| The export-only specs (`phase6.spec.ts:89`, `startup.spec.ts:11` and `:27`) | Unchanged: they are scoped to the dev suite or excluded by config, and the export job's grep-invert still names them. |
| `phase7.spec.ts:11` (preview cleanup), the five WebKit dock-gesture specs, the hydration specs, the `/session` 404 noise | Still closed; no run since has reopened them. |

No new red appeared on the 4.5.1 tree: the full dev-server suite passed 309 of
309 with nothing skipped. The two 5.0 phase 0 specs added on that tree
(`deep-links.spec.ts`, `baseline.spec.ts`) pass in the dev suite, in the export
and in Chromium + WebKit, so they are not on this list.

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

`tests/e2e/practice.spec.ts:598` — "practice answers survive a reload through the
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

## Closed in 4.4.3 — the preview-cleanup spec

`tests/e2e/phase7.spec.ts:11` — "a development preview removes a stale worker and
never registers one" — is **no longer a known red**, and this line is removed.

It asserted preview behaviour and was being run against a production export in
the cross-browser gate, where a worker is owned on purpose and `Only online in
this preview` is not on the page. That part was the wrong environment. It keeps
every assertion and runs in the dev-server suite; the export and cross-browser
configs ignore it (`testIgnore`), the same way the four export-only specs are
scoped.

On the dev server it also caught a real defect, and the app was fixed rather
than the spec. The preview cleanup could leave `memora-v4-runtime-__MEMORA_BUILD__`
behind: ownership was proven only by the marker inside a shell cache, which an
unstamped worker never finishes, and one sweep could be outrun by a cache write
the worker was still completing. `services/offline.ts` now treats the unstamped
build's caches as its own, starts the cleanup when the page is idle, and sweeps
until it settles. Measured on the final 4.4.3 head: **12/12 runs at 4 workers**,
and the export/cross-browser runs no longer attempt it.

## Closed in 4.4.3 — the hydration specs

`tests/e2e/startup.spec.ts:27` — "every progress route waits for learning
hydration before painting" — is **no longer a known red**, and this line is
removed. Both specs in that file hold the launch open with
`memora:test:hydrate-delay`, and `store/useLearningStore.ts` reads that seam only
when `NODE_ENV !== 'production'`, so against an export the route body is already
mounted (`toHaveCount(0)` received `1`) and the spec cannot observe what it
asserts. They keep every assertion and run in the dev-server suite; the export
and cross-browser configs ignore the file by config.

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

## Closed in 4.4.3 — the five WebKit dock-gesture specs

`tests/e2e/tab-bar-gestures.spec.ts` — lines 70, 90, 111, 129 and 160 — are **no
longer known reds**, and they are removed from this list. The app was right and
the test was wrong.

Recorded first on 2026-12-08 at `99d26e5`: `5 failed` in WebKit, 2.4–3.1 s each,
the same five green in Chromium. The failure was never the dock: the helper sent
its touch points through `page.context().newCDPSession(page)`, which throws
`CDP session is only available in Chromium` in WebKit, so no pointer was ever
delivered. A synthetic `TouchEvent` cannot replace it either — WebKit has no
`Touch` constructor and refuses plain objects in the `TouchEvent` init dict.

The drag now uses Playwright's mouse in both engines, which reaches the same
`PanResponder` through React Native Web's responder system, and the cancel path
dispatches the `touchcancel` the browser sends. Every assertion is unchanged.
Measured on the final 4.4.3 head: **5/5 pass in Chromium and 5/5 in WebKit**.

## What *is* the vocabulary gate

`npm test` covers the content contract in `data/englishVocab/grammar.test.ts`:
exactly two sentences per entry, each containing a valid form of its headword,
each a real sentence (capital opening, terminal mark), every stored span
re-derived from its sentence, no duplicate anywhere in the pack, no Persian text.
`node --import ./scripts/ts-resolve.mjs scripts/audit-vocab.mjs` runs the same
rules offline and prints the offending sentence and id.


## Flaky, content-dependent: the practice choice layout spec

`tests/e2e/practice.spec.ts:447` — "choice options fill the phone body and stay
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
