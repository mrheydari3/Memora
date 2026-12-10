# 4.4.2 “Mobile Visual Harmony” — release report

Branch `fix/4-4-2-mobile-visual-harmony`, from `main` `f6be218` (4.4.1).
Owner-approval work: **not merged, not promoted**. A pull request and a Vercel
preview are the end of this release.

## 1. What changed

Sixteen mobile fixes, all at shared-component level or in one screen, all
documented with root cause and evidence in
[`docs/audit/mobile-visual-harmony.md`](mobile-visual-harmony.md). In one line:
Settings lost its last v3 geometry and its clipped ledger labels; three-figure
strips and the seven-day forecast stopped leaving an orphan cell; the four answer
tiles fill the column between the prompt and the dock; every page has one `h1`;
the duplicate copy on Learn, Practice, Lesson, Word and Results is gone; the Unit
page draws lesson rows like Learn; the offline notice lost an inert button; and
the last hand-written press styles now use the shared spring.

Nothing was added: no dependency, no token, no colour, no icon, no route, no
feature. The rating controls, the icon pack, the engines, the storage layer, the
curriculum and the session rules are untouched.

## 2. Gates

| Gate | Result |
| --- | --- |
| `npx tsc --noEmit` | 0 errors |
| `npm test` | 828 + 5 passed, 0 failed |
| `npm run test:engine` | 169 passed, 0 failed |
| `npm run test:surfaces` | passed, 0 failed |
| `npm run test:fixtures` | passed, 0 failed |
| `npm run check:design` | clean, 80 files, 0 violations |
| `npm run build:web` | exported, service worker stamped |
| `npm run test:boot` | 37 passed, 0 failed |
| `npm run test:e2e` | 262 passed; 1 known red (`phase7.spec.ts:11`, documented in `docs/e2e-known-red.md`); 4 `stage-c-sweep` failures from a Playwright artefact-directory clash, all green on rerun (33/33 in `phase6` + `stage-c-sweep`) |
| `npx playwright test --config playwright.cross-browser.config.ts` | 532 passed, 20 skipped, 8 failed — every failure a documented known red (Chromium + WebKit; see §3) |
| `tests/e2e/mobile-visual-harmony.spec.ts` (new) | 5 passed |

The four documented export failures (`phase6:89`, `phase7:11`, `startup:11`,
`startup:27`) are unchanged and are not counted as this release’s failures.

## 3. Cross-browser

Chromium and WebKit against the 4.4.2 production export.

`playwright.cross-browser.config.ts` points at the whole `tests/e2e` directory and
runs it on both engines. Result against the 4.4.2 export: **532 passed, 20
skipped, 8 failed** in 26.9 minutes, and every failure is one of the documented
known reds below. (The known-red note that the config runs three specs is stale:
it runs what the directory holds. CI still passes those three as positional
arguments.)

| Failure | Engine | Status |
| --- | --- | --- |
| `phase7.spec.ts:11` | both | known red, documented, dev-only server-worker check |
| `startup.spec.ts:27` | Chromium | known red, documented |
| `tab-bar-gestures.spec.ts` 70, 90, 111, 129, 160 | WebKit | known red, documented; they fail on unmodified `main` `99d26e5` too |

The 20 skips are the `haptics-lab` “iOS web” block, which needs a WebKit build
with the iOS user agent; they skip the same way on `main`.

Reproduce:

```bash
node scripts/serve-dist.mjs --port=3194 --root=dist &
BASE_URL=http://127.0.0.1:3194 npx playwright test --config playwright.cross-browser.config.ts
```

## 4. Bundle size

Entry chunk, uncompressed, measured on both builds:

| Build | Entry chunk | All JS |
| --- | --- | --- |
| 4.4.1, the live deployment | 2,005,520 B (1.913 MiB) | ~3.51 MiB (documented, not re-measured) |
| 4.4.2, this branch's export | 2,006,865 B (1.914 MiB) | 3,564,728 B (3.40 MiB), 16 files |

The entry chunk grew by **1,345 bytes (+0.07 %)** — the few guards and the shared
press hook — and stays inside the ±1 % the brief allows. The all-JS figure is
0.11 MiB below the 3.51 MiB the 4.4.1 release recorded; the two figures came from
different points in the release cycle, so read them as “unchanged in practice”,
not as a saving. No bundling, loading, caching or splitting behaviour was changed.

**No timing comparison.** The repo's harness (`npm run perf`) cannot run against
the current app, on this branch or on `main`: it waits for a `Home` tab and then
a `Review` tab, and the four destinations have been Today · Learn · Practice ·
You since 4.4.0. Rewriting the harness is a separate job, so this release claims
no startup or session timing — only the byte counts above and a first-paint path
that 4.4.2 did not touch.

## 5. Visual evidence

- `artifacts/mobile-visual-harmony/before/` — 4.4.1, live deployment, 300 mobile
  shots + 14 desktop shots.
- `artifacts/mobile-visual-harmony/after/` — 4.4.2, local production export, the
  same 314 shots.
- `artifacts/mobile-visual-harmony/sheets/` — 300 side-by-side mobile sheets and
  14 desktop sheets.
- `artifacts/mobile-visual-harmony/diff/` — one pixel diff per sheet.
- `comparison.json` (mobile) and `comparison-wide.json` (desktop): the changed
  pixel share per route, viewport and engine.

Desktop changed on two routes only, and only because a redundant label was
deliberately removed: Learn (12.6%) and You (8.6%). Today, Practice, Settings,
Statistics and the session are pixel-identical at 1280×900.

## 6. What the owner should check

1. **The preview on an iPhone.** Vercel preview deployments in this team sit
   behind SSO; the URL is in the pull request. If it asks for a Vercel login on
   the phone, that is the protection, not a broken build.
2. **Settings on the phone.** It is the largest visual change in the release.
3. **The four answer tiles** on a tall phone and on a small one, before and after
   answering.
4. **A physical device pass** for the on-screen keyboard and the installed PWA,
   which this run could not measure (see §6 of the audit).

## 7. Pull request and preview

- Pull request: **#55** — https://github.com/mrheydari3/Memora/pull/55
- Preview: https://memora-au92p4yni-whosthehadi-3484.vercel.app (branch alias
  https://memora-git-fix-4-4-2-mobile-visual-harmony-whosthehadi-3484.vercel.app)
- Both answers `302` to `vercel.com/sso-api`, so the preview needs a Vercel login.
  That is the team's deployment protection, not a broken build. Turning previews
  public is a one-switch change in the project's Deployment Protection settings;
  it was **not** changed here, because it is the owner's security decision.

Nothing is merged and nothing is promoted: `main` is still `f6be218` (4.4.1) and
production still serves 4.4.1.
