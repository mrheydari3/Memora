# 07 — Performance measurements

## Method

`scripts/stage-c-perf.mjs` (also `npm run perf:stage-c`). It launches Chromium
through Playwright, seeds one deterministic library (`buildV4Root` from
`tests/e2e/v4.ts`: 40 introduced words, 4 due), and times three interactions with
`Date.now()` around the observable end state. Every run uses a **new browser
context**, so the HTTP cache is cold for each sample.

| Measure | Starts | Ends |
| --- | --- | --- |
| cold boot | `page.goto(base + '/')` at `waitUntil: commit` | `waitForLaunch`: a non-empty `[data-testid="screen-body"]`, no boot splash, no "Loading Memora" |
| route transition | a press on the dock's **Learn** tab from `/home` | `/learn` in the URL **and** a non-empty screen body |
| lesson start | a press on **Start lesson** at `/lesson/l-a1-01` | `/session` in the URL **and** a non-empty screen body |

Five runs per measure. Min, median and maximum are reported; no mean is used
because five samples do not justify one.

## Environment

| Item | Value |
| --- | --- |
| Machine | the owner's Mac (darwin, arm64), no CPU throttling |
| Build | `npm run build:web` — production export, service worker stamped `memora-v4-shell-979021da81a5`, 19 precached paths |
| Server | `node scripts/serve-dist.mjs --port=8123 --root=dist`, loopback |
| Browser | Playwright Chromium 1.64.1, viewport 390×844, dark |
| Date | 2026-12-08 |

## Results — production export, 5 runs each

```
cold boot      min 1627  median 1641  max 1716 ms
route change   min   97  median  101  max  105 ms
lesson start   min   77  median   93  max   96 ms
```

Raw JSON:

```json
{
  "label": "production-export",
  "base": "http://127.0.0.1:8123",
  "runs": 5,
  "coldBootMs": { "runs": 5, "min": 1627, "median": 1641, "max": 1716 },
  "routeTransitionMs": { "runs": 5, "min": 97, "median": 101, "max": 105 },
  "lessonStartMs": { "runs": 5, "min": 77, "median": 93, "max": 96 }
}
```

## How to read these numbers

- **Cold boot** is dominated by downloading and parsing the JS bundle on a
  loopback server. It is a lower bound for a real network and says nothing about
  a phone's CPU; `tests/boot/mount.spec.ts` is the 4×-CPU-throttled check, and it
  asserts that a tab mounts, not how fast.
- **Route transition** is an in-app press on one already-loaded document. Under
  110 ms at 390 px, it is below the ~100 ms threshold where a press starts to
  feel delayed.
- **Lesson start** includes building the session and mounting the first card.
  Under 100 ms median.

## What was not measured

- Dev-server numbers (`expo start --web`). They mix Metro's on-demand transform
  into the result and would not describe the deployed app.
- Memory, long tasks, or layout shift.
- Any real device. Every number above is desktop Chromium on this laptop.
- The seeded library triggers the engine's "cannot be rebuilt" notice (12 of 40
  words have no stored history), which is the fixture's shape, not a performance
  property.

## Reproducing

```bash
npm run build:web
node scripts/serve-dist.mjs --port=8123 --root=dist &
npm run perf:stage-c -- --base=http://127.0.0.1:8123 --label=production-export
```
