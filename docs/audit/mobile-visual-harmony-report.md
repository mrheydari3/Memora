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

The wide layout did not move. The capture script ran at 1280×900 in
Chromium and WebKit against the live 4.4.1 deployment and against this branch's
export, and the comparison script counted changed pixels per route.

The wide layout takes none of this pass's branches: the notice, the filter rails
and the lesson rows all check `useResponsive().mobile`. To prove it instead of
assuming it, the same 1280×900 set was captured twice minutes apart — once from
this head and once from `d4bba9d`, the head before this pass — and the two were
compared to each other: **three shots differ of sixty-two** (`results` and
`session-reveal`, 710–1,040 px), all inside the animated counters. That is the
noise the archive already records, and it is the only difference this pass adds.

Against the frozen 4.4.1 set, **44 of the 60 shots are pixel-identical and the
other 16 differ by 133–11,150 px of 4,608,000 (at most 0.24 %)**. The bounding box
of every diff sits inside a single line that follows the clock: the greeting,
streak line and week strip at the top of Today, Learn, Library and launch, "Good
evening" on You, the Learn footer, the statistics range labels, the Results footer
and one WebKit reveal line. The diff images show text, never a moved box. The routes: `today`,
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
| `npm run check:design` | clean, 81 files, 0 violations |
| `npm run build:web` | exported |
| `npm run test:boot` | 37 passed, 0 failed |
| `npm run test:e2e` | **272 passed, 0 failed, 0 skipped** (5.8 min) |
| Chromium + WebKit, whole suite, run alone | **540 passed, 20 skipped, 8 failed — every red is in `docs/e2e-known-red.md`** |
| `a11y` + `phase8` + `phase13` + `practice` | 121 passed, 0 failed |

The cross-browser suite ran alone on the final head, on Chromium and WebKit over
the production export: **540 passed, 20 skipped, 8 failed**. All eight are listed
in `docs/e2e-known-red.md`, and none is new:

- `phase7.spec.ts:11` on both engines — the preview-cleanup wait, the recorded
  dev-server flake.
- `startup.spec.ts:27` — the hydration-delay spec, recorded as export-only
  because it depends on the development hydrate hook.
- `tab-bar-gestures.spec.ts` at lines 70, 90, 111, 129 and 160, WebKit — the five
  dock-gesture specs that fail on unmodified `main` too.

Earlier runs of this suite, made while the unit suite and the boot gate ran at
the same time, showed eight extra timeouts. Those were contention: re-run alone
they passed or skipped. This run had nothing else on the machine, which is why it
is the number to read.

One regression was caught in this pass and fixed: the first version of the Unit
row carried a written label, and `a11y.spec.ts` plus the `phase8` 390 px sweep
failed it under WCAG 2.5.3 because the label dropped the visible count. The row
now names itself from its text, like Learn's rows, and both are green.

## 5. Visual evidence

Six viewports per engine: 320×568, 360×640, 375×667, 390×844, 393×852, 430×932,
plus 1280×900 for the desktop check.

- `artifacts/mobile-visual-harmony/before/` — 4.4.1: 428 images.
- `artifacts/mobile-visual-harmony/after/` — 4.4.2 on the final head: 434 images.
- `artifacts/mobile-visual-harmony/sheets/` — 368 phone sheets + 60 desktop sheets.

The whole set was captured again on the final head, not only the changed screens,
so every sheet shows the code that ships.

**Desktop, 1280×900:** 44 of the 60 shots are pixel-identical to 4.4.1 and the
other 16 differ by 133–11,150 px of 4,608,000, at most 0.24%. The diff bounding boxes put every
changed pixel inside clock-driven text — the greeting, the streak line, the week
strip, the statistics range labels and one footer line on Results. No layout
block moved.

**Phone, six widths:** 134 of the 368 shots are pixel-identical and 234 changed,
which is the point of the release. The biggest are `results` (46.5% at 430),
`unit` (41.6%), `settings` (30.1%), `level` (28.7%), `session-choice` (27.2%),
`you` (26.7%), `learn` (22.8%) and `statistics` (18%). Eleven routes stay within
0.5%: `difficult`, `not-found`, `practice`, `review`, `saved`, `saved-empty` and
the five static session steps.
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
- Served entry chunk: `entry-d39ef8aea3e35b1f10dabdd8261d2a9e.js`
- Checked from the Mac: `/`, `/home`, `/settings` and `/manifest.json` all answer
  `200`.

It serves the same production export the gates ran against. It is not the Vercel
preview and it is not production.

## 7. Pull request

**#55** — https://github.com/mrheydari3/Memora/pull/55. Open, not merged, and
ready for review: the title and body carry the phone fixes, the desktop result,
the gate numbers on the code head `e821ca6` (everything after it is docs), the eight
known reds with their note file, and the
line that it waits for the owner's iPhone test. Branch is up to date with `main`
(`f6be218`, zero commits behind). The Vercel preview exists but sits behind the
team's SSO; the local URL above is the build to test.

## 8. What the owner should check

On the phone (390 px), in this order:

1. **Today** — the greeting, the streak line and the week strip draw once, with no
   jump, and the counters settle.
2. **Results** — the score and "Back to Today" are clear. If a storage notice is
   on screen, it takes its own row above them, never over them.
3. **Dictionary** — the ten filter chips take two rows and the first cards stay
   on screen below them.
4. **Unit → a lesson row** — with VoiceOver on, the row says "Practise this lesson ·
   …" before the lesson name.
5. **A live session** — the four answer tiles fill the column above the dock,
   before and after answering. Here the notice still floats above the dock; that
   is the documented limit, not a fault.
6. **The installed PWA and the on-screen keyboard** — the two things no browser run
   can measure.

At 320 px, if he can borrow a narrow phone or shrink a desktop window: Settings
reads its three ledger labels in full, and the Dictionary chips still hold two
rows. The 320 px sheets in `artifacts/mobile-visual-harmony/sheets/` show both.
