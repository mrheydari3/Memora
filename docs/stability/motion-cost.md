# Motion cost, measured

Two production exports of the same app, measured on the same machine, with the
same seed and the same real presses:

| Build | Commit | What it is |
| --- | --- | --- |
| before | `3aa7e85` | the live build Hadi tested on his iPhone 15 Pro |
| after | `54945ea` | this branch: animated icons removed, remaining motion lightened |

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
| `dock` after | 128 | **13** | 5.4 | 111 | 19.8 | 122.7 |
| `screen` before | 89 | 3 | 2.1 | 42 | 7.2 | 51.8 |
| `screen` after | 89 | 3 | 2.9 | **20** | 4.0 | 39.9 |
| `session` before | 113 | **34** | 5.3 | 65 | 10.1 | 107.9 |
| `session` after | 113 | **7** | 2.9 | 58 | 9.1 | 102.9 |
| `settings` before | 84 | 5 | 2.0 | 44 | 8.0 | 60.0 |
| `settings` after | 84 | 4 | 1.9 | **32** | 5.4 | 48.7 |

What moved, and why:

- **Dock layouts: 122 → 13 (−89%).** Every tab press used to spring the lens
  `width`, a layout property that cannot run on the native driver, so each frame
  of every lens move forced a layout pass. The lens now travels as `translateX`
  and its width is written once, behind a ref guard so a drag does not rewrite it.
- **Screen style recalcs: 42 → 20 (−52%).** The full-screen body no longer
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

| Scenario | Frames before | Long frames before | Max gap before | Frames after | Long frames after | Max gap after |
| --- | --- | --- | --- | --- | --- | --- |
| `dock` | 141 | 4 | 52 ms | 141 | **3** | 58 ms |
| `screen` | 91 | 2 | 34 ms | 90 | **1** | 34 ms |
| `session` | 118 | 3 | 49 ms | 119 | **2** | 51 ms |
| `settings` | 90 | 2 | 40 ms | 89 | 2 | 44 ms |

Read this honestly: on a desktop WebKit the gain is a dropped frame or two per
path, not a transformation. The layout work the Chromium table shows is real and
engine-independent, but a desktop WebKit run cannot reproduce an iPhone 15 Pro's
thermal state or its GPU. **The phone remains the only device that can confirm
the feel**, which is why the PR asks Hadi to walk the same four paths on it.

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
