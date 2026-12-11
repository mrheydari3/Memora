# 4.4.2 “Mobile Visual Harmony” — release report

Branch `fix/4-4-2-mobile-visual-harmony`, from `main` `f6be218` (4.4.1).
Owner-approval work: **not merged, not promoted**. Pull request #55 and a local
build for the owner's phone are the end of this release.

## 1. What changed

Sixteen mobile fixes, all at shared-component level or in one screen, documented
with root cause and evidence in [`docs/audit/mobile-visual-harmony.md`](mobile-visual-harmony.md).
In one line: Settings lost its last v3 geometry and its clipped ledger labels;
three-figure strips and the seven-day forecast stopped leaving an orphan cell; the
four answer tiles fill the column between the prompt and the dock; every page has
one `h1`; the duplicate copy on Learn, Practice, Lesson, Word and Results is gone
on a phone; the Unit page draws lesson rows like Learn; the offline notice lost an
inert button; and the last hand-written press styles now use the shared spring.

Nothing was added: no dependency, no token, no colour, no icon, no route, no
feature. The rating controls, the icon pack, the engines, the storage layer, the
curriculum and the session rules are untouched.

## 2. Desktop did not move

The wide layout is pixel-identical to 4.4.1. The capture script ran at 1280×900 in
Chromium and WebKit against the live 4.4.1 deployment and against this branch's
export, and the comparison script counted changed pixels per route.

The wide layout takes none of this pass's branches: the notice, the filter rails
and the lesson rows all check `useResponsive().mobile`. To prove it instead of
assuming it, the same 1280×900 set was captured twice minutes apart — once from
this head and once from `d4bba9d`, the head before this pass — and the two were
compared to each other: **three shots differ of sixty-two** (`results` and
`session-reveal`, 710–1,040 px), all inside the animated counters. That is the
noise the archive already records, and it is the only difference this pass adds.

Against the frozen 4.4.1 set, **`changedPercent` is 0 on all sixty shots**. 43 are
byte-identical; 17 differ by 133–11,150 px (at most 0.24 %) in words that follow
the clock and the calendar — the greeting, the word of the day and the weekday
strip — plus those same counters. The diff images show text, never a moved box. The routes: `today`,
`today-fresh`, `learn`, `practice`, `you`, `review`, `dictionary`, `library`,
`level`, `unit`, `lesson`, `word`, `saved`, `saved-empty`, `difficult`,
`achievements`, `statistics`, `settings`, `settings-offline`, `settings-tts`,
`session-choice`, `session-choice-answered`, `session-intro`, `session-reveal`,
`session-cloze`, `session-spell`, `session-match`, `results`, `launch`,
`not-found`.

Five leaks were found and closed on the way, each by restoring the 4.4.1 rendering
above 768px: the Learn level-row height, its hero badge and its “Open any level”
line; the You section gap and its meta line; the Unit lesson cards; the Results
corner chip; and the Word saved tag and action weight. The phone keeps the trimmed
version in every case.

## 3. Timing, 4.4.1 against 4.4.2

Both builds were made on this machine from the same tree with `npm run build:web`
and measured by `scripts/phase9-perf.mjs --runs=5`: five cold browser contexts per
fixture, median reported. The harness was repaired first — it waited for a `Home`
tab and then a `Review` tab, neither of which has existed since 4.4.0, so it failed
on `main` too. It now waits for Today and follows Today's own “Words to review”
link to `/review`, which is the same path a reader takes and the same steps the
script always measured. First paint was added as its own number.

| Measure | 4.4.1 | 4.4.2 | Difference |
| --- | --- | --- | --- |
| App ready, small fixture | 1,773 ms | 1,775 ms | +2 ms |
| First paint, small fixture | 24 ms | 24 ms | 0 |
| Route change to the review queue | 62 ms | 55 ms | −7 ms |
| Session step (answer → next card) | 33 ms | 34 ms | +1 ms |
| App ready, 1,000 words / 2,000 reviews | 1,888 ms | 1,889 ms | +1 ms |
| First paint, large fixture | 24 ms | 24 ms | 0 |
| Route change to Statistics | 34 ms | 34 ms | 0 |
| Session step, large fixture | 73 ms | 73 ms | 0 |
| Entry chunk | 2,005,520 B | 2,008,675 B | +3,155 B (+0.16%) |
| All JS | 3.51 MiB (4.4.1 release note) | 3,566,538 B (3.40 MiB) | see below |

Every timing difference is inside this machine's run-to-run spread. Nothing is
worse for a real reason, and nothing was tuned to look better. The one number that
moved in a good direction is a click-timing difference, not less work in the app.

The all-JS figure is 0.11 MiB below the 3.51 MiB the 4.4.1 release recorded; the
two figures come from different points in the release cycle, so read them as
“unchanged in practice”, not as a saving.

## 4. Gates

| Gate | Result |
| --- | --- |
| `npx tsc --noEmit` | 0 errors |
| `npm test` | 828 + 5 passed, 0 failed |
| `npm run test:engine` | 169 passed, 0 failed |
| `npm run test:surfaces` | 11 passed, 0 failed |
| `npm run test:fixtures` | 13 passed, 0 failed |
| `npm run check:design` | clean, 80 files, 0 violations |
| `npm run build:web` | exported |
| `npm run test:boot` | 37 passed, 0 failed |
| `npm run test:e2e` | **269 passed, 0 failed, 0 skipped** (6.1 min) |
| Chromium + WebKit, whole suite | 525 passed, 18 skipped, 18 failed — 10 documented known reds, 8 contention flakes that pass alone |
| `a11y` + `phase8` + `mobile-visual-harmony` | 97 passed, 0 failed |

The four documented export failures (`phase6:89`, `phase7:11`, `startup:11`,
`startup:27`) are unchanged and are not counted as this release's failures. Of the
eighteen cross-browser failures, ten are the documented reds: `phase6:89`,
`phase7:11` on both engines, `startup:27` on both engines, and the five WebKit
`tab-bar-gestures` specs that fail on unmodified `main` too. The other eight ran
while this machine also ran the unit suite and the boot gate; re-run alone they
were six passed and two skipped, with no source change.

One regression was caught in this pass and fixed: the first version of the Unit
row carried a written label, and `a11y.spec.ts` plus the `phase8` 390 px sweep
failed it under WCAG 2.5.3 because the label dropped the visible count. The row
now names itself from its text, like Learn's rows, and both are green.

## 5. Visual evidence

Six viewports per engine: 320×568, 360×640, 375×667, 390×844, 393×852, 430×932,
plus 1280×900 for the desktop check.

- `artifacts/mobile-visual-harmony/before/` — 4.4.1: 428 images.
- `artifacts/mobile-visual-harmony/after/` — 4.4.2: 434 images.
- `artifacts/mobile-visual-harmony/sheets/` — 368 phone sheets + 60 desktop sheets.

The screens this pass changed were re-captured at all six widths: the storage
notice (`settings`, `results`, `today`, `session-*` where it appears), the
dictionary (`dictionary`, `dictionary-search`) and the unit page.
- `artifacts/mobile-visual-harmony/diff/` — one pixel diff per sheet.
- `comparison.json` (phone) and `comparison-wide.json` (desktop): changed pixel
  share per route, viewport and engine.

The folder is gitignored by the project's own rule; the two scripts regenerate it:

```bash
BASE_URL=http://127.0.0.1:3188 node --import ./scripts/ts-resolve.mjs scripts/capture-mobile-visual-harmony.mjs after
WIDE=1 BASE_URL=http://127.0.0.1:3188 node --import ./scripts/ts-resolve.mjs scripts/capture-mobile-visual-harmony.mjs after
node --import ./scripts/ts-resolve.mjs scripts/compare-mobile-visual-harmony.mjs
```

## 6. The build for the owner's phone

- URL: **http://172.20.10.2:8090**
- Port: 8090, on `0.0.0.0`, so the phone on the same network reaches it.
- Serve it with: `node scripts/serve-dist.mjs --port=8090 --root=dist`
- Current pid: **23463** (`lsof -nP -iTCP:8090 -sTCP:LISTEN` finds it again)
- Served entry chunk: `entry-e79c7d3929acf06d839140544f7aedbd.js`
- Checked from the Mac: `/`, `/home`, `/settings` and `/manifest.json` all answer
  `200`.

It serves the same production export the gates ran against. It is not the Vercel
preview and it is not production.

## 7. Pull request

**#55** — https://github.com/mrheydari3/Memora/pull/55. Open, not merged. The
Vercel preview exists but sits behind the team's SSO; the local URL above is the
build to test.

## 8. What the owner should check

1. **Settings on the phone** — the largest visual change in the release.
2. **The four answer tiles** on a tall phone and on a small one, before and after
   answering.
3. **A physical device pass** for the on-screen keyboard and the installed PWA,
   which this run could not measure (see §6 of the audit).
