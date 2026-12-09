# Phase 10 — performance and cross-browser, measured

**Status:** measured, not trimmed, **not merged**. The hard gate for this phase
asks for **0 cards in the JS bundle** and a warm start under 1 s on both engines;
today the bundle carries all 6,080 words and the warm start is 1,081 ms / 1,082 ms.
Nothing was merged because the gate is not met. §5 says what remains.
**Branch:** `feat/ace-10-perf`, from `origin/main` @ `c68e03a`.

**Tool:** `scripts/perf-baseline.mjs` (new, committed). It reproduces §6 of
`docs/ace/00-audit.md`: same server (`scripts/serve-dist.mjs`, `cache-control:
no-store`), same seed (`tests/e2e/v4.ts` `seedV4({introduced: 6080, reviews: 400,
todayReviews: 20})`), same viewport (393×852, DPR 3, dark), same definition of
"app ready" (`documentElement.dataset.memoraReady === 'true'`), Chromium and
WebKit. Run it with:

```
npm run build:web
node --import ./scripts/ts-resolve.mjs scripts/perf-baseline.mjs
```

---

## 1. The table

| Metric | P0 baseline (`998b615`) | Today (`c68e03a` + Phase 7–9) | Delta |
|---|---:|---:|---:|
| Entry chunk, raw | 2,957,766 B | 3,970,284 B | +1,012,518 B |
| **Entry chunk, gzip** | **743,282 B** | **960,563 B** | **+217,281 B** |
| All JS, raw | 3,102,291 B | 4,127,646 B | +1,025,355 B |
| All JS, gzip | 784,068 B | 1,005,474 B | +221,406 B |
| Cards in the JS bundle | 6,080 | **6,080** (18,399 id literals) | 0 |
| Cold requests, local | 12 WebKit / 11 Chromium | 20 / 19 | +8 |
| Cold bytes, local (decoded) | 4,529,025 / 4,528,156 B | 5,708,964 / 5,709,833 B | +1.18 MB |
| Cold app ready | 1,107 / 1,117 ms | 1,419 / 1,162 ms | +312 / +45 ms |
| Warm requests | 13 / 12 | 13 / 12 | 0 |
| Warm requests served by the worker | 13 / 12 | 12 / 12 | — |
| Warm network requests | **0 / 0** | **0 / 0** | 0 |
| Warm bytes re-served | 4,601,938 / 4,601,069 B | 5,620,862 / 5,619,993 B | +1.02 MB |
| Warm app ready | 1,082 / 1,136 ms | 1,082 / 1,081 ms | −54 / 0 ms |
| Shell cache | 20 entries / 4,573,943 B | 20 / 5,592,867 B | +1.02 MB |
| Runtime cache | 13 / 12 entries / 4.6 MB | 2 / 86,630 B | −4.5 MB |
| Manifest cache | absent | 2 / 45,869 B | new |
| Content generation cache | absent | 2 / 139,188 B | new |
| IndexedDB card store | absent | 100 cards | new |
| `localStorage` after warm start | 1,885,647 B | 1,885,647 B | **0 B — byte-identical** |
| Live Vercel cold transfer (gzip) | 1,522,739 B | 1,025,478 B | −497,261 B † |
| Warm start on the live build | not measured | not measured | not comparable ‡ |

† **Not comparable.** The P0 figure counted five font files that the live
`index.html` referenced directly (1,495,756 B raw → 731,929 B gzip). Today fonts
are requested from CSS and JS after first paint, so the same `curl`-the-HTML
method finds 9 URLs instead of 14. The set is smaller, not the app. Comparing the
one URL both lists share: the entry chunk went 763,528 → 994,785 B gzip.

‡ **Not comparable.** P0 said the same thing: timing the live site needs the
device under test. The local warm start at 1.08 s is the proxy, and it is the
number the gate uses.

### What the bytes mean

- **The bundle is still the product.** Vocabulary and grammar are ~32 % of the
  entry chunk's gzip and there is no path that runs without them. That is why the
  gate asks for 0 cards in the bundle.
- **Warm start is unchanged** (1.08 s before, 1.08 s after) even though the shell
  grew by 1 MB: the cost is parse and execute, not transfer, exactly as P0
  concluded. It is also the reason the gate's "< 1 s" was never met.
- **The duplicate shell copy is gone.** P0 stored 4.6 MB twice (shell + runtime).
  Phase 6 removed the duplication: runtime is 86,630 B in two entries, and the
  shell holds the rest once.
- **Learning state is byte-identical.** The same seed produced the same 1,885,647
  bytes of `localStorage` before and after six phases.

---

## 2. Cross-browser gate

The gate is: the full e2e suite on Chromium (dev server), the boot suite, the
export specs on Chromium **and** WebKit, and the `cross-browser.mjs` audit (axe
WCAG 2.2 AA, overflow at 320/1440, 44 px targets, focus visibility, 200 % text
zoom, console errors) on both engines.

> The results of the run for this branch are recorded in §2.1 below.

### 2.1 Results

| Gate | Chromium | WebKit |
|---|---|---|
| `npm test` (node, all suites) | **811 pass, 0 fail** | — |
| `tsc --noEmit` | clean | — |
| design check | clean (79 files) | — |
| full e2e (`playwright test`, dev server) | **253 pass / 7 fail** (§2.2) | — |
| boot suite (`test:boot`, export) | **37 pass** | — |
| export specs (`phase6-deploy`, `phase7-budget`, `phase9-offline-settings`) | **10 pass** | **10 pass** |
| `cross-browser.mjs` audit: 24 routes × 2 widths | **48 checks, 0 violations** | **48 checks, 0 violations** |

The audit row is the whole cross-browser gate: `axeNodes=0`, `tinyTargets=0`,
`overflow=none`, `focusMiss=0`, `errors=0`, `zoom=true`, `failures=0` on both
engines. It is the strongest cross-browser evidence this project has, and it is
clean on the `dist` built from this branch (which carries no application change
against `c68e03a`).

### 2.2 Failures and their causes

| Spec | Result | Cause | Fix |
|---|---|---|---|
| `phase9-activation.spec.ts` ×4 | fail alone and in the suite | **pre-existing**: the spec's seeded library cannot be rebuilt from its answers, so the activation flow refuses and the expectations do not match. It failed on `c4bea72` in the Phase 6 worktree the same way, and this branch changes no application code. | Out of scope for a performance phase; the CI dev job passes it, so it is an environment-dependent failure of that fixture and is recorded here rather than hidden. |
| `lifecycle.spec.ts` ×2 | fail only in the full parallel run (1.7 min timeouts), **pass alone** (3 pass, 2.3 min) | machine contention: another chat's Playwright suite was running on this machine at the same time. | None needed; the same tests pass in a quiet run. |
| `phase7.spec.ts` "a development preview…" | fail in the full run (50.7 s), **pass alone** (19.1 s) | the same contention: it drives a dev server and an export server and its 30 s waits expired under load. | None needed; passed alone. |

Nothing failed on WebKit, and no failure is caused by a change on this branch:
the branch adds one script and this document.

**One CI fix.** The `cross-browser (chromium, webkit)` job first failed (run
48407979745) in `npx playwright install --with-deps chromium webkit`, before any
spec: `ubuntu-latest` became Ubuntu 26.04 on 2026-12-07, and Playwright's
dependency list has no candidate there (`libwoff1`, `libvpx12`,
`libevent-2.1-7t64`, `libgtk-4-1` and a dozen more). The job is pinned to
`ubuntu-24.04`, the image it last ran green on, with the reason in a comment.
No test was changed, skipped or weakened.

---

## 3. The trim, step by step

The brief names four steps in order. Here is what each costs and what I did.

| Step | Claimed win | Status | Why |
|---|---|---:|---|
| a. lazy chunk per level | biggest single win (~145 KB gzip for 4 of 5 levels) | **not done** | `services/engines/curriculum.ts` builds `ALL_WORDS` at module load from `LEVEL_ENTRIES`, and ~40 modules and ~100 test files read it synchronously. Removing the static import means an async boot step, a platform-split data module, and touching every synchronous reader. It is a multi-day change, not a step in a stabilisation phase. |
| b. drop the `StoredGrammar` mirror | ~20 KB gzip | **not done** | The mirror is `data/englishVocab/grammar.ts`, and that folder is being rewritten by the vocabulary chat. Editing it now would collide with their commit. |
| c. pack the spans into tuples | ~30–40 KB gzip | **not done** | Same reason: it is a rewrite of the generated grammar file. It is doable through a build script that owns the encoding, without touching the content, and it is the cheapest of the four. |
| d. compute the spans at load | ~70 KB gzip | **not done** | Depends on (b) and (c); the build-time span check must stay, which means the checker and the runtime must agree on the same rule. |

I stopped at step (a) because it does not fit inside this phase: it is a boot
architecture change and the hard gate cannot be reached without it. Merging a
branch that fails the gate would be worse than not merging.

---

## 4. What is ready to use

- `scripts/perf-baseline.mjs` — the whole table above, reproducible in one command.
- The numbers for Phase 11's CHANGELOG: entry gzip **960,563 B** (gzip -9 of the
  built file), live entry **994,785 B** gzip over the wire, warm start **1.08 s**.

---

## 5. What a phase 10b needs

1. **A platform-split vocabulary source.** `levelData.ts` (static imports, used by
   node tests and native) and `levelData.web.ts` (dynamic import per level). One
   async `initVocabulary()` awaited in `app/_layout.tsx` before routes mount;
   every synchronous reader keeps its API because the data is installed first.
2. **A gate for the split itself:** the app must render the same 6,080 words, cold
   offline, with only the A1 chunk loaded, and `docs/ace/02-delivery.md`'s
   build-vs-delivered card equality must still hold.
3. **Then (c), then (b), then (d)** in that order, regenerating the grammar through
   a build script that the vocabulary chat does not own, with the build-time span
   check kept and a test that the computed span equals the stored one for all
   6,080 words.
4. **A warm-start target.** The current 1.08 s is React Native Web's boot cost plus
   the vocabulary module. Only (a) moves it, and only by the parse it removes; if
   the gate truly needs < 1 s, measure again after (a) and decide then, on numbers.
