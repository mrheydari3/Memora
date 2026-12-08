# e2e specs that are red or flaky on `main`

Recorded 2026-12-08 against `main` at `e9b0a0e`, while landing the two-example
vocabulary content (PR #29). **None of these are caused by content changes.**
Before you assume a vocabulary or curriculum edit broke one of them, check this
list and reproduce it on unmodified `main`.

## Always red: the four scheduler-activation specs

`tests/e2e/phase9-activation.spec.ts` — all four tests at lines 42, 65, 84 and 108.

They fail on unmodified `main` with the same locators and the same errors as on a
feature branch:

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

## Expected console noise: a `/session` asset 404

`scripts/cross-browser.mjs` exits 1 on a single console error per engine:

```
/session: Failed to load resource: the server responded with a status of 404
```

`pageErrors` and `failedRequests` are both empty, and `main` logs the same 404 in
both Chromium and WebKit, so it is a missing asset reference, not a broken page.
Axe (0 nodes), small targets (0), overflow (none), focus rings (0 misses) and
200 % zoom all pass on the same run.

## What *is* the vocabulary gate

`npm test` covers the content contract in `data/englishVocab/grammar.test.ts`:
exactly two sentences per entry, each containing a valid form of its headword,
each a real sentence (capital opening, terminal mark), every stored span
re-derived from its sentence, no duplicate anywhere in the pack, no Persian text.
`node --import ./scripts/ts-resolve.mjs scripts/audit-vocab.mjs` runs the same
rules offline and prints the offending sentence and id.
