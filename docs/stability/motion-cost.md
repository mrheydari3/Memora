# Motion cost, measured

> **Later change.** The owner asked for the icons to stay static but the page and
> button motion to feel as it did before the Interaction Engine. The dock lens
> width spring, the focus-replayed 260 ms page entrance and the 40 ms stagger were
> restored afterwards, so the `after` column below describes commit `bc3485c`, not
> today's build. The icons, and the removal of the motion channel, are unchanged.

Two production exports of the same app, measured on the same machine, with the
same seed and the same real presses:

| Build | Commit | What it is |
| --- | --- | --- |
| before | `3aa7e85` | the live build Hadi tested on his iPhone 15 Pro |
| after | `bc3485c` | this branch: animated icons removed, remaining motion lightened |

Harness: `scripts/motion-cost.mjs`. It serves one `dist/`, seeds the v4 root the
e2e suite uses (40 words introduced, 4 due, 28 recorded reviews), and drives the
four paths a person actually walks with real clicks — no synthetic scroll, no
route injection:

| Scenario | What it does |
| --- | --- |
| `dock` | Home → Learn → Review → Practice → Profile: four lens moves, four screens |
| `screen` | Home → Statistics → back: a screen mount and its exit |
| `session` | Review → start → Show answer → Good → the next card |
| `settings` | Profile → Settings → the haptic row twice |

Each sample opens a fresh browser context (cold localStorage, cold caches),
launches at `/home`, waits for the launch layers to clear, then measures a window
that starts before the first press and ends 700 ms after the last one. Five runs
per scenario; the median is reported. Reproduction:

```bash
npm run build:web
node --import ./scripts/ts-resolve.mjs scripts/motion-cost.mjs --label=after
node --import ./scripts/ts-resolve.mjs scripts/motion-cost.mjs \
  --label=before --dist=audit/dist-before        # a build of 3aa7e85
node --import ./scripts/ts-resolve.mjs scripts/motion-cost.mjs \
  --label=after-webkit --engine=webkit
```

Viewport 390×844, DPR 3, touch enabled — the same CSS pixels as the phone, not the
phone's CPU. Raw JSON lands in `audit/` (gitignored).

## Chromium

Counters come from CDP `Performance.getMetrics` as deltas across the window, so
they count only work the interaction caused. Durations in milliseconds.

| Scenario | Frames | Layouts | Layout ms | Style recalcs | Style ms | Script ms |
| --- | --- | --- | --- | --- | --- | --- |
| `dock` before | 131 | **122** | 16.1 | 132 | 24.5 | 148.5 |
| `dock` after | 130 | **13** | 5.7 | 113 | 19.6 | 125.0 |
| `screen` before | 89 | 3 | 2.1 | 42 | 7.2 | 51.8 |
| `screen` after | 89 | 3 | 2.3 | **21** | 3.4 | 35.8 |
| `session` before | 113 | **34** | 5.3 | 65 | 10.1 | 107.9 |
| `session` after | 112 | **7** | 2.7 | 58 | 8.9 | 95.8 |
| `settings` before | 84 | 5 | 2.0 | 44 | 8.0 | 60.0 |
| `settings` after | 84 | 4 | 2.0 | **32** | 5.7 | 47.0 |

What moved, and why:

- **Dock layouts: 122 → 13 (−89%).** Every tab press used to spring the lens
  `width`, a layout property that cannot run on the native driver, so each frame
  of every lens move forced a layout pass. The lens now travels as `translateX`
  and its width is written once, behind a ref guard so a drag does not rewrite it.
- **Screen style recalcs: 42 → 21 (−50%).** The full-screen body no longer
  translates on entrance — it fades — and it no longer replays that entrance on
  every focus, only on mount.
- **Session layouts: 34 → 7 (−79%).** The animated glyphs registered a controller
  per destination and re-rendered the tab on each navigation while the session was
  live; that path is gone.
- **Settings style recalcs: 44 → 32 (−27%).** The same removal, on a screen with
  more rows.

Frames painted are unchanged in every scenario, and no scenario gained a long
frame. This is the point: the work per frame went down, the number of frames did
not.

## WebKit

Same harness, same build, `--engine=webkit`, because Safari is what Hadi runs.
CDP counters do not exist here, so this table is frames only.

| Scenario | Long frames before | Long frames after (two runs) |
| --- | --- | --- |
| `dock` | 4 | 3, 4 |
| `screen` | 2 | 1, 2 |
| `session` | 3 | 2, 3 |
| `settings` | 2 | 2, 2 |

Read this honestly: **desktop WebKit shows no reproducible difference.** The
second run on the final build landed on the baseline numbers, so the run-to-run
variation (±1–2 long frames on this machine) is as large as the effect. The
layout work the Chromium table shows is real and engine-independent, but a
desktop WebKit run cannot reproduce an iPhone 15 Pro's CPU, thermal state or GPU.
**The phone remains the only device that can confirm the feel**, which is why the
PR asks Hadi to walk the same four paths on it.

## What was not measured

- **Native iOS.** `expo-haptics` and the native driver are outside this harness;
  no claim is made about them.
- **Reduced motion.** Honoured by `motion/`, and covered by
  `scripts/reduced-motion.mjs` against a dev server, not re-measured here.
- **Firefox.** Out of scope for this project by policy.
- **Startup.** Unchanged by this branch and measured separately by
  `scripts/phase9-perf.mjs`.

## The budget this leaves

No budget is asserted, because a budget needs a phone baseline first. The shape
of one, if it is added later: the dock path should stay under 20 layout passes per
five presses, and no scenario should add a long frame against its before column.
