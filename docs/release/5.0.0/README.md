# 5.0.0 "Mobile-first" — the evidence

The release is the plan in `docs/ui-redesign-5.0.md`, shipped in six phases. This
folder holds what Phase 7 measured, what it looked at, and what a desktop browser
cannot prove.

- `journeys/` — the twelve screens the three journeys touch, at 320 × 568,
  390 × 844 and 430 × 932, in Chromium and WebKit (72 images).
- `trust/` — the four surfaces Phase 6 added: the 404, the install row on Today,
  the update bar above the dock, and the lab tag (24 images, 320/390/430 in both
  engines).

## Live

| What | Value |
| --- | --- |
| Merge commit on `main` | `15358f016edcce201224a0a5795d4ae93094e826` (PR #70, squash) |
| Head that CI proved | `dd910cae4f4232a6e62471304f22245ca8be723d` |
| Vercel deployment | `dpl_H781FfHWTLzbGK9U8jNcmmCNUq6H` — READY, `readySubstate` PROMOTED |
| `https://memora-hazel-nine.vercel.app/` | 200 |
| `https://memora-hazel-nine.vercel.app/session` | 200 |
| `https://memora-hazel-nine.vercel.app/settings` | 200 |
| Version shown by Settings on the live site | 5.0.0 |
| CI | 13 of 13 checks green on `dd910ca`; one `e2e (production export)` job failed in setup first (apt could not reach `packages.microsoft.com`, 403) and passed on re-run |

Every shot comes from a deterministic v4 fixture: 28 words started, 28 reviews,
4 ready, 4 overdue. The trust set is captured against a development server,
because the update bar needs a waiting worker (a development-only test hook stands
in for one) and the labs exist only in a development build. The journey set is
captured against the production export.

Regenerate:

```bash
# trust set — the update bar and the labs need a development server
npx expo start --web --port 8099
WIDTHS=320,390,430 ENGINES=chromium,webkit \
  BASE_URL=http://127.0.0.1:8099 \
  node --import ./scripts/ts-resolve.mjs scripts/capture-release-5.0.mjs

# journey set — the production export, served by the repo's own script
npm run build:web && node scripts/serve-dist.mjs --port=3227 &
WIDTHS=320,390,430 ENGINES=chromium,webkit CAPTURE_PORT=3187 \
  node --import ./scripts/ts-resolve.mjs scripts/capture-quiet-focus.mjs release /tmp/5.0.0
```

## What was measured on the release tree

| Check | Result |
| --- | --- |
| `npx tsc --noEmit` | 0 |
| `npm run check:design` | 0 violations |
| `npm test` | 862 passed, 0 failed |
| `npm run test:surfaces` | 0 |
| `npm run test:fixtures` | 0 |
| `npm run test:engine` | 0 |
| `npm run build:web` | 0 |
| `npm run test:boot` | 0 |
| `npm run test:e2e` (dev server) | 377 passed, 0 failed (9.7 min) |
| Route audit (8 specs, §7.3) | 124 passed |
| Behaviour baseline (Phase 0) | 4 flows match field for field |

## The environment sweep

`scripts/verify-5.0.mjs` loads all 24 routes in both engines at 320, 390 and
430 px, at 100 % and 200 % browser text, on the production export: 12
configurations, 288 route runs. Per run it counts axe violations (WCAG 2.2 AA),
targets under 44 px, focus-ring misses on six Tab stops and document overflow. At
200 % it also counts clipped text on the twelve journey screens.

| Engine | Width | 100 % | 200 % |
| --- | --- | --- | --- |
| Chromium | 320 | 0 findings | 2 findings |
| Chromium | 390 | 0 findings | 0 findings |
| Chromium | 430 | 0 findings | 0 findings |
| WebKit | 320 | 0 findings | 3 findings |
| WebKit | 390 | 0 findings | 0 findings |
| WebKit | 430 | 0 findings | 0 findings |

Totals across 288 runs: **0 axe violations, 0 focus-ring misses, 0 horizontal
overflow, 2 undersized targets, 3 clipped text runs.** All five findings are at
320 px with 200 % text, and none is at 100 %:

1. **WebKit, `/home` and `/session`** — the app bar wordmark ("Memora") clips to
   "Me…" at 320 px with 200 % text. Open.
2. **Chromium, `/settings`** — the "Reduce motion" row label clips 11 px inside
   its 45 px box. Open.
3. **Both engines, `/level/A1`** — a lesson row measures 37 px wide inside a
   597 px tall link. The row is full width to the eye; the number comes from the
   stretched link's box. To confirm or fix.

## Landscape and offline

- Landscape 844 × 390: the session scrolls and has no horizontal overflow in both
  engines. The sweep's rating selector found no rating buttons, so the "four
  ratings stay 44 px" line was not measured by it; `session-chrome.spec.ts` and
  `phase13.spec.ts` cover the rating grid at the standard viewport.
- Offline cold start on the plain `serve-dist` server (port 3227): the service
  worker registered no cache after one warm load, so the reload was blank. The
  offline contract is proven by `npm run test:boot` (`offline.spec.ts`), which
  starts the export through its own server and passes. The cold-start row is
  therefore **not verified** by this sweep.

## Still need Hadi's own phone

These four environments cannot be proven from a desktop browser. Each one is open
for a manual check:

| # | Environment | What to look at |
| --- | --- | --- |
| E1 | iPhone Safari, 390 × 844, browser tab | The dock does not move when the toolbar collapses; the keyboard covers the layout viewport, so a spelling step keeps the field, **Check answer** and the verdict visible |
| E2 | iPhone, installed PWA (standalone) | Insets 59/34: the bar starts below the status bar, the dock clears the home indicator, the last row clears the dock; every stack screen keeps its own back control; the update bar appears once |
| E3 | Android Chrome, 360 × 800 | The keyboard resizes the layout viewport and the typed block does not jump twice; system Back closes the sheet, then leaves the screen; the install prompt appears on the Today row |
| E4 | Landscape, 844 × 390, on a phone | The session still fits and scrolls, the dock clears the home indicator, and the four ratings stay 44 px under a real thumb |

E5 (200 % text at 320 and 390) and E6 (offline cold start) are partly covered by
the sweep above, with the five findings listed there.
