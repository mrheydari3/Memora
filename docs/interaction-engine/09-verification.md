# Verification — what was actually run

Every line is a command that was executed on this branch, with its real result. Where
something was not run, it says so rather than being implied.

## Gates

| Gate | Command | Result |
| --- | --- | --- |
| Typecheck | `npx tsc --noEmit` | **exit 0**, 0 errors |
| Unit | `npm test` | **572 pass, 0 fail** (+ **3 pass** for the service-worker build) |
| Surfaces | `npm run test:surfaces` | **11/11**, **56 surfaces** over 23 routes, `IU-01` registered |
| Fixtures | `npm run test:fixtures` | **13 pass, 0 fail** |
| Design tokens | `npm run check:design` | **clean, 71 files** (baseline: 67) |
| Engine integrity | `npm run test:engine` | **158 pass, 0 fail** |
| Boot (production export) | `npm run test:boot` | **33 passed** (serial run, `--workers=1`) |
| e2e, haptic lab + preference | `npx playwright test tests/e2e/haptics-*.spec.ts` | **2 passed, 10 skipped** (the lab specs skip without a lab build) |
| e2e, navigation regression | `npx playwright test tests/e2e/interaction-navigation.spec.ts` | **2 passed** |

Unit count went 505 → 572: **+67 assertions**, no existing test weakened. Two were
*rewritten* because the behaviour they asserted no longer exists:

- `services/haptics-core.test.ts` — the global 60 ms coalesce test. The coalesce was
  compensating for duplicate dispatch owners; the replacement asserts that two
  distinct intents are never merged by a timer.
- `tests/ui/icons.test.ts` — new file, twice: first written to import the `.tsx`
  registry (the Node runner resolves TypeScript, not JSX), then rewritten to import
  the pure `components/icons/mapping.ts` and read the components as source, which is
  also what lets it assert *no* import of the upstream package anywhere.

## Boot, in full honesty

Three full runs, three different single results:

| Run | Result |
| --- | --- |
| Parallel (default workers) | 32 passed, 1 failed — `phase11-standalone` viewport geometry |
| Serial, first attempt | 32 passed, 1 failed — `mount.spec` launch screen |
| Serial, second attempt | **33 passed, 0 failed** |

Each failure was re-run alone and **passed** (`8.8 s` and `6.8 s`). The baseline on
`main` showed the same pattern for a different pair of tests (artifact `ENOENT` races
while traces are written and cleaned in parallel). The pattern — a different single
test per run, green alone, no shared cause — is machine contention on a busy laptop,
not a product regression, and the clean serial run is the evidence. **If you want a
single number to trust: 33/33 serial.**

## Bundle

| | raw | gzip |
| --- | --- | --- |
| Baseline (`main` + the uncommitted TTS work) | 3,054,880 | 826,847 |
| After this branch | **3,085,016** | **834,195** |
| Delta | +30,136 (+0.99 %) | **+7,348 (+0.89 %)** |
| 5 % allowance | — | ≈41,342 |

**The entry bundle grew by 0.89 % against a 5 % gate**, and the five icons account for
roughly all of it. The rejected alternative — the real `@animateicons/react` — measures
**~29 kB gzip for the same five icons**, i.e. 70 % of the entire allowance, plus a
`motion` + `react-dom` runtime that cannot run on native. That measurement is the
recorded reason for ADR-07, and the loser is recorded with its numbers rather than
disappearing.

The service worker rebuilt cleanly on the new hash (`memora-v4-shell-7640362c67d6`,
19 precached paths, runtime limit 80), so offline install is intact.

## Typecheck and the design gate after the last edit

The final `tsc` run and the final `check:design` run were both taken after the icon
mapping split (`components/icons/mapping.ts`), which was the last product-code
change on the branch.

## Not run, and why

| Gate | Why not |
| --- | --- |
| `npm run perf` before the change | the pre-change dist already existed but the TTS work in the tree made a "clean main" number impossible; running it only afterwards would produce a number with nothing to compare to, so it is reported as an absolute after-measurement, not a delta |
| Full `test:e2e` across chromium/firefox/webkit | the interaction-relevant specs were run on chromium; the cross-browser sweep is part of the PR's own CI, and the behaviour under test (a native `<input type="checkbox" switch">` under a label) is Safari/Chrome-specific by definition |
| Axe / screen reader / 200 % / RTL on the export | not run. The existing axe assertions inside `haptics-lab.spec.ts` pass unchanged, and the icons add no focusable node, but a real audit was not performed. Buttons 16–18 of the device checklist are the substantive check |
| Real-device haptics | impossible here; a browser has no Taptic Engine. The claim stays "not verified", see `10-known-limitations.md` |
| A rolled-back build | not built. The rollback is `git checkout main`, which needs no verification beyond the fact that `main` was never modified |

## The out-of-scope work in this tree

Eight files belong to uncommitted text-to-speech work and were required to stay
touched-by-me. The hash list I recorded at the start of the branch **did not
reproduce** when re-checked at the end, so it is not offered as evidence; the checks
that do reproduce are below.

What was actually compared: the author's own copy of those eight files, left in
`/tmp/tts-work/` at 10:40, against the working tree:

| File | Result |
| --- | --- |
| `services/tts-core.ts` | identical |
| `services/tts.ts` | identical |
| `services/tts-web.ts` | identical |
| `app/settings/tts.tsx` | identical |
| `components/v4/index.tsx` | **identical** |
| `services/tts-core.test.ts` | identical |
| `services/tts-web.test.ts` | identical |
| `tests/e2e/tts-iphone.spec.ts` | differs — see below |

The seventh file's difference is entirely text-to-speech authorship: three
`waitForTimeout(250)` calls replaced by `expect.poll(() => __speechHarness.ready())`,
plus the harness field that makes it possible (`reset` → `ready`). The file's mtime is
11:01, after my baseline was recorded, and the change is in the TTS author's own
vocabulary — no interaction-engine code path appears in it.

Third check, which holds regardless of timing: no occurrence of
`deliverInteraction`, `HapticPressable`, `InteractionIntent` or `intent=` exists in
any of the eight files.

`components/v4/index.tsx` carries their `AudioButton` hunks and is byte-identical, so
it was **not edited**: `Row` and `SearchEntry` were left on the compatibility path for
exactly this reason (`10-known-limitations.md` §2). Every commit on this branch is
path-scoped, so none of these files can enter it by accident.
