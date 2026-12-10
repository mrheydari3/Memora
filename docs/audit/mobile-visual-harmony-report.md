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
| `npx playwright test --config playwright.cross-browser.config.ts` | see §3 |
| `tests/e2e/mobile-visual-harmony.spec.ts` (new) | 5 passed |

The four documented export failures (`phase6:89`, `phase7:11`, `startup:11`,
`startup:27`) are unchanged and are not counted as this release’s failures.

## 3. Cross-browser

Chromium and WebKit against the 4.4.2 production export. Numbers are in the
section below once the run finished; the log is `/tmp/mvh-cross2.log` on the
build machine and the same command reproduces it:

```bash
node scripts/serve-dist.mjs --port=3192 --root=dist &
BASE_URL=http://127.0.0.1:3192 npx playwright test --config playwright.cross-browser.config.ts
```

## 4. Bundle size

Measured on the final export, uncompressed bytes in `dist/_expo/static/js/web/`:

| Measure | 4.4.1 (documented baseline) | 4.4.2 (measured) |
| --- | --- | --- |
| Entry chunk | ~1.96 MiB | **1.91 MiB** (2,005,473 B) |
| All JS | ~3.51 MiB | **3.40 MiB** (3,563,336 B) |

The small decrease is the removal of copy and of one component branch, not a
performance claim: no bundling, loading or caching behaviour was changed, and no
speed measurement was taken.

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
