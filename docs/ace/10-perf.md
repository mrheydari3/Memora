# Phase 10 — performance and cross-browser, measured

**Status:** measured, **not trimmed**, gate **not met**. The hard gate asks for
**0 cards in the JS bundle** and a warm start under 1 s on both engines. Today
the entry chunk carries all 5,746 cards and the warm start is 1,080 ms (WebKit) /
1,115 ms (Chromium). §5 says what each trim step needs.

This branch is Phase **10a**: the measurement, the tool that produces it, the
cross-browser gate, a CI runner fix and one known-red record. The trim (10b) is
not in it, on purpose — `data/englishVocab` is being rewritten by the vocabulary
chat in R4 and R5, and every trim step touches it.

**Branch:** `feat/ace-10-perf`, merged with `main` at `7d73426` (R3 content,
5,746 cards). The first pass of these numbers was taken at `c68e03a` with 6,080
cards; §1 gives both, because the difference is the content, not the app.

**Tool:** `scripts/perf-baseline.mjs`. It reproduces §6 of `docs/ace/00-audit.md`:
same server (`scripts/serve-dist.mjs`, `cache-control: no-store`), same seed
(`tests/e2e/v4.ts` `seedV4({introduced: 6080, reviews: 400, todayReviews: 20})`),
same viewport (393×852, DPR 3, dark), same definition of "app ready"
(`documentElement.dataset.memoraReady === 'true'`), Chromium and WebKit.

```
npm run build:web
node --import ./scripts/ts-resolve.mjs scripts/perf-baseline.mjs
```

---

## 1. The table

| Metric | P0 baseline (`998b615`) | Today (`7d73426` content) | Delta |
|---|---:|---:|---:|
| Entry chunk, raw | 2,957,766 B | 3,892,062 B | +934,296 B |
| **Entry chunk, gzip** | **743,282 B** | **940,190 B** | **+196,908 B** |
| All JS, raw | 3,102,291 B | 4,049,424 B | +947,133 B |
| All JS, gzip | 784,068 B | 985,100 B | +201,032 B |
| Cards in the JS bundle | 6,080 | **5,746** (17,363 id literals) | −334 |
| Cold requests, local | 12 WebKit / 11 Chromium | 20 / 19 | +8 |
| Cold bytes, local (decoded) | 4,529,025 / 4,528,156 B | 5,629,136 / 5,628,267 B | +1.10 MB |
| Cold app ready | 1,107 / 1,117 ms | 1,258 / 1,179 ms | +151 / +62 ms |
| Warm requests | 13 / 12 | 13 / 12 | 0 |
| Warm requests served by the worker | 13 / 12 | 12 / 12 | — |
| Warm network requests | **0 / 0** | **0 / 0** | 0 |
| Warm bytes re-served | 4,601,938 / 4,601,069 B | 5,542,640 / 5,541,771 B | +0.94 MB |
| Warm app ready | 1,082 / 1,136 ms | 1,080 / 1,115 ms | −2 / −21 ms |
| Shell cache | 20 entries / 4,573,943 B | 20 / 5,514,645 B | +0.94 MB |
| Runtime cache | 13 / 12 entries / 4.6 MB | 2 / 86,630 B | −4.5 MB |
| Manifest cache | absent | 2 / 43,210 B | new |
| Content generation cache | absent | 2 / 226,198 B | new |
| IndexedDB card store | absent | 100 cards / 253,952 B | new |
| `localStorage` after warm start | 1,885,647 B | 1,785,113 B | see below |
| Live Vercel cold transfer (gzip) | 1,522,739 B | 1,012,693 B | not comparable † |
| Warm start on the live build | not measured | not measured | not comparable ‡ |

For continuity, the same tool at `c68e03a` (6,080 cards) measured: entry
**960,563 B** gzip, all JS 1,005,474 B gzip, 18,399 id literals, warm ready
1,082 / 1,081 ms, live entry 994,785 B gzip. The R3 content removed 334 cards and
20,373 bytes of entry gzip; nothing in this branch changed the app.

† **Not comparable.** The P0 figure counted five font files that the live
`index.html` referenced directly (1,495,756 B raw → 731,929 B gzip). Today fonts
are requested from CSS and JS after first paint, so the same `curl`-the-HTML
method finds 9 URLs instead of 14. The set is smaller, not the app. Today's live
entry chunk is **974,676 B** gzip over the wire.

‡ **Not comparable.** P0 said the same thing: timing the live site needs the
device under test. The local warm start is the proxy, and it is the number the
gate uses.

### On `localStorage` (learning state)

P0 and `c68e03a` both wrote **1,885,647 B** from this seed — byte-identical
across six phases. Today's seed writes **1,785,113 B** because the R3 rebuild
removed 334 cards from the curriculum, so the same 6,080-word seed names fewer
existing ids. The branch itself changes no storage code: its diff against `main`
is one document, one script and one CI runner line. The learning-state gate is
therefore met **by this branch** (no change), and the byte difference belongs to
the content merge.

### What the bytes mean

- **The bundle is still the product.** Vocabulary and grammar are about a third
  of the entry chunk's gzip, and no route runs without them. That is why the gate
  asks for 0 cards in the bundle.
- **Warm start is unchanged** (1.08–1.12 s) although the shell grew by about
  1 MB: the cost is parse and execute, not transfer, as P0 concluded. It is also
  why the gate's "< 1 s" was never met.
- **The duplicate shell copy is gone.** P0 stored 4.6 MB twice (shell + runtime).
  Runtime is now 86,630 B in two entries.
- **A warm start makes zero network requests** on both engines, and every one of
  the 12 worker-served requests comes from the shell cache.

---

## 2. Cross-browser gate

The gate is: the full e2e suite on Chromium (dev server), the boot suite, the
export specs on Chromium **and** WebKit, and the `cross-browser.mjs` audit (axe
WCAG 2.2 AA, overflow at 320/1440, 44 px targets, focus visibility, 200 % text
zoom, console errors) on both engines.

| Gate | Chromium | WebKit |
|---|---|---|
| `npm test` (node, all suites) | **811 pass, 0 fail** | — |
| `tsc --noEmit` | clean | — |
| design check | clean (79 files) | — |
| full e2e (`playwright test`, dev server, at `c68e03a` content) | **253 pass / 7 fail** (§2.2) | — |
| boot suite (`test:boot`, export) | **37 pass** | — |
| export specs (`phase6-deploy`, `phase7-budget`, `phase9-offline-settings`) | **10 pass** | **10 pass** |
| `cross-browser.mjs` audit: 24 routes × 2 widths | **48 checks, 0 violations** | **48 checks, 0 violations** |
| export suite (`BASE_URL`, 266 tests) | **256 pass / 0 fail**, then re-run on `7d73426` content: `practice.spec.ts:446` flaked twice in 13 runs (see known-red) | — |

The audit row is the strongest cross-browser evidence this project has:
`axeNodes=0`, `tinyTargets=0`, `overflow=none`, `focusMiss=0`, `errors=0`,
`zoom=true`, `failures=0` on both engines.

### 2.2 Failures and their causes

| Spec | Result | Cause | Fix |
|---|---|---|---|
| `phase9-activation.spec.ts` ×4 | fail alone and in the suite | **pre-existing**: recorded in `docs/e2e-known-red.md` at `e9b0a0e`; the seeded library cannot be rebuilt from its answers. This branch changes no application code. | Not this phase's surface; the CI dev job passes it, so it is environment-dependent there. |
| `lifecycle.spec.ts` ×2 | fail only in the full parallel run (1.7 min timeouts), **pass alone** | machine contention: another chat's Playwright suite ran on this machine at the same time. | None needed. |
| `phase7.spec.ts` "a development preview…" | fail in the full run (50.7 s), **pass alone** (19.1 s) | the same contention. | None needed. |
| `practice.spec.ts:446` (export job) | fails about 1 run in 7 | **content-dependent flake, on `main` too**: the R3 glosses are long enough to wrap, and the four tiles must have the same line count. Full evidence in `docs/e2e-known-red.md`. | Shorten the long glosses in R4/R5, or change the layout law on purpose. The spec is not touched. |

Nothing failed on WebKit, and no failure is caused by a change on this branch.

**Two CI fixes, both in the `cross-browser (chromium, webkit)` job.**

1. `ubuntu-latest` became Ubuntu 26.04 on 2026-12-07, and Playwright's
   dependency list has no candidate there (`libwoff1`, `libvpx12`,
   `libevent-2.1-7t64`, `libgtk-4-1` and a dozen more). Run 48407979745 failed in
   `npx playwright install --with-deps chromium webkit`, before any spec. The job
   is pinned to `ubuntu-24.04`.
2. The pin alone was not enough (run 48423739939 failed the same way on 24.04:
   `libwoff1`, `libvpx9`, `libevent-2.1-7t64` "Unable to locate package"). The
   log shows the install fetching only the Microsoft repository, so the apt lists
   were empty. The step now runs `apt-get update -y` first and retries once.

No test was changed, skipped or weakened in either fix.

---

## 3. The trim, step by step

Phase 10b records the work and its numbers in `docs/ace/10b-trim.md`. Step (c)
was the first: the spans are packed, worth 23,300 B of entry gzip, and the gate
still fails because the cards are still in the bundle.

| Step | Win | Why it is not in 10a | What it needs |
|---|---:|---|---|
| a. lazy chunk per level | largest (about 4/5 of the vocabulary gzip) | A boot architecture change, not a stabilisation step. | A platform-split vocabulary source (`levelData.ts` for node and native, `levelData.web.ts` for web with one dynamic import per level), one `await initVocabulary()` in `app/_layout.tsx` before routes mount, and an audit of every synchronous reader of `ALL_WORDS` (about 40 modules, ~100 test files). Keep the build-time card check and assert that A1-only boots the same 5,746 cards cold. |
| b. drop the `StoredGrammar` mirror | ~20 KB gzip | Rewrites `data/englishVocab/grammar.ts`, which R4/R5 own right now. | Generate the mirror from the source of truth in one build script, then delete the duplicate; the span check must run on the generated file. |
| c. pack the spans into tuples | ~30–40 KB gzip | Same file, same owner. | A build-side encoder plus a runtime decoder, with a test that every decoded span equals the stored one for all 5,746 words. Cheapest of the four once R4/R5 land. |
| d. compute spans at load | ~70 KB gzip | Depends on (b) and (c). | One shared slice-builder used by both the build check and the runtime, and a test that pins every word's spans against a frozen fixture. |

**Order I would do it in:** (c) → (b) → (a) → (d).

- (c) first: it is the smallest change, it does not need the boot to change, and
  it proves the encode/decode round trip while the span check still guards it.
- (b) next: with the encoder in place, dropping the mirror is mechanical.
- (a) after the content settles: it is the only step that moves the warm start,
  and it is the riskiest, so it should land alone with its own gate.
- (d) last, and only if the build-time span check still runs on every build.

---

## 4. What Phase 11 can use

- `scripts/perf-baseline.mjs` — the whole table above, reproducible in one command.
- For the CHANGELOG: entry gzip **940,190 B**; live entry **974,676 B** gzip over
  the wire; warm start **1.08 s** WebKit / **1.12 s** Chromium; **0** network
  requests on a warm start; **5,746** cards in the curriculum.

---

## 5. What a 10b needs, in one paragraph

Stop shipping the curriculum in the entry chunk. Ship A1 and load the other four
levels on demand, behind one async boot step, with a platform-split data module so
the ~800 node tests keep their synchronous reads. Then, in the order above, remove
the duplicate grammar mirror, pack the spans, and compute them at load — with the
build-time span check kept after every step. Measure after each step and stop when
a step stops paying for itself. The learning state, the card store, the prefetch,
the budget manager and the offline Settings section must behave exactly as they do
now; none of them may be re-tested differently to make a step look green.
