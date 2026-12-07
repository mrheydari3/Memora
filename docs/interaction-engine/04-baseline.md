# Baseline, measured before the change

Captured on `feat/unified-interaction-engine`, cut from `main` `d8bdb91`, before
any product code was written. Commands and their real exit codes.

## Gates

| Gate | Command | Result |
| --- | --- | --- |
| Typecheck | `npx tsc --noEmit` | exit 0, **0 errors** |
| Unit | `npm test` | **505 pass**, 0 fail, 4.57 s + **3 pass** (service-worker build) |
| Surfaces | `npm run test:surfaces` | **11/11**, 55 surfaces over 22 routes |
| Design tokens | `npm run check:design` | clean, **67 files** |
| Boot (export) | `npm run test:boot` | **30 passed, 2 failed** — see below |
| Bundle | `npm run build:web` | exit 0 |

### The two boot failures at baseline

Both failed with Playwright *artifact* errors, not assertion errors:

```
Error: browserContext.close: ENOENT …/test-results/.playwright-artifacts-1/traces/586fc…trace
Error: ENOENT …/test-results/.playwright-artifacts-1/b413…zip
  [chromium] › tests/boot/mount.spec.ts:88 › a deep link that is not a tab also renders under 4× CPU
  [chromium] › tests/boot/offline.spec.ts:84 › the real switch registers once, survives reload and reopens with no network
```

They were re-run in isolation and **both passed** (`2 passed (6.4s)`). The failure
was the artifact directory being cleaned while a parallel worker wrote its trace, not
a product regression. It is recorded here because a baseline that reports 30/32
without the reason would be misleading, and because the same flake must not be read
as damage caused by this branch.

## Bundle

```
dist/_expo/static/js/web/entry-*.js   3,054,880 bytes raw
gzip -c … | wc -c                       826,847 bytes gzip
```

**The 5 % allowance this project applies to the entry bundle is therefore
≈41.3 kB gzip** (`0.05 × 826,847`).

Caveat, stated because it affects how the comparison is read: the working tree
carries uncommitted text-to-speech work in eight files (out of scope, owned
elsewhere). The baseline above was built from a tree containing that work, and the
after-measurement was taken with those eight files byte-identical — their hashes are
recorded in `09-verification.md`. Both numbers therefore include the same TTS code,
so the delta between them is attributable to this branch. They are not "clean main"
numbers, and this document does not claim they are.

## Reproduced

Rebuilding twice on the same tree produced the identical entry file
(`entry-0b8a8400….js`, 3,054,880 / 826,847), so the measurement is stable enough for
a before/after comparison.

## Not measured at baseline

- `npm run perf` (cold start, session, answer latency): it needs a served build and
  takes minutes per run. Running it only after the change would produce a number
  with nothing to compare it to, so the report states the **after** numbers and
  treats them as absolute evidence rather than as a delta. This is a limitation of
  the evidence, not a claim of no regression.
- Real-device haptics, a real screen reader and installed-PWA behaviour: none of
  these are measurable on this machine, at any point in the work.
