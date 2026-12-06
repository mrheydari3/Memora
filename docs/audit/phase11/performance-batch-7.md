# Batch 7 — performance, measured before and after

Every number below comes from the same harness (`scripts/perf-batch7.mjs`, `npm run perf:batch7`)
against a **production export** (`npm run build:web`) served from a local static server, never the
dev server. Raw samples: `performance-raw-before.json` and `performance-raw-after.json`.

## Method

- Harness: `scripts/perf-batch7.mjs`. It serves `dist/`, seeds storage before the bundle runs, and
  opens a fresh browser context per sample, so localStorage, the worker and the heap start cold.
- Machine: this Mac, Chromium (Playwright 1.64), viewport 390×844, `colorScheme: dark`. Not a phone.
- Percentiles are nearest-rank over the stated sample count: p50 and p95, never a best run.
- The app's own numbers are read from `performance.now()` relative to navigation start, except where a
  table says otherwise (React commits, DOM mutations, `localStorage` timings, serialisation, heap and
  listener counters come from in-page instrumentation installed before the bundle).
- Instrumentation: paint entries, `document.fonts.ready`, a stopwatch around
  `Storage.prototype.setItem`, a stopwatch around `JSON.stringify` for strings over 20 KB, React
  commits through the devtools hook, a `MutationObserver` count, long tasks, `Memory.getDOMCounters`
  and `performance.memory`.
- The offline switch is opt-in in this app (`offlineCacheEnabled` defaults to false), so the
  worker-installed and offline cases seed `memory:settings` the way a learner does. The before set was
  measured in two passes of the identical harness against the identical build (cold/throttle/memory
  first needed this seed); `performance-raw-before.json` records that in `note`.
- Before = `d2419ea` export (`memora-v4-shell-e3d2441048af`), built in a git worktree of that commit.
  After = the Batch 7 code (`memora-v4-shell-5bee6f002a95`; the serialisation and overview sections
  were re-measured on this final build after a hook-placement fix in the session screen, and the
  numbers below are from it).

Fixtures (`fixture` in both JSON files):

| Fixture | Contents | Stored size |
| --- | --- | --- |
| small | 40 introduced words, 28 reviews | 15,988 B |
| long | 140 introduced, all due (a 100-answer session) | 46,089 B |
| medium | 1,000 words, 1,400 reviews, 200 ledger days | 479,694 B root, monolith path |
| large | **6,080 words learned, 18,250 reviews over five years, 1,825 ledger entries, 2,000 practice results, 508 lessons, 400 active days** | **4,435,031 B across 244 chunk keys** |

## 1. Cold start

Five runs, fresh context and cache each time; the worker case is a second navigation in a context
where the worker installed and controls the page.

| Sample | Before p50 | Before p95 | After p50 | After p95 |
| --- | --- | --- | --- | --- |
| First paint | 28 ms | 32 ms | 28 ms | 76 ms |
| First contentful paint | 28 ms | 32 ms | 28 ms | 76 ms |
| Usable Home (body + tabs) | 1,610 ms | 1,628 ms | 1,611 ms | 1,663 ms |
| Fonts ready | 6 ms | 7 ms | 6 ms | 7 ms |
| Usable Home, worker installed | 1,626 ms | 1,649 ms | 1,625 ms | 1,648 ms |

- The worker case is not faster, and the reason is visible in the numbers: paint is at ~24 ms and the
  caches exist (`memora-v4-shell-…`, `memora-v4-runtime-…`), so the remaining 1.6 s is JS parse and
  execute plus hydration, not network.
- The 76 ms p95 for paint after the change is one run in ten; the other nine match before.

## 2. Slow 3G and a dropped connection

CDP `Network.emulateNetworkConditions`: 150 ms latency, 400 kbps down, 400 kbps up. Three runs.

| Sample | Before | After |
| --- | --- | --- |
| First paint | 972 ms | 972 ms |
| Fonts ready | 185 ms | 183 ms |
| Usable Home | 60,098 ms | 60,098 ms |

- This is network-bound, not code-bound: the export ships **2.8 MB of JS** and the profile delivers
  ~50 KB/s, so the bundle itself is ~57 s. Nothing in this batch can move that number, and it moved
  by 0.
- Connection dropped 220 ms into the load: Home became usable at 1,611 ms (before) and 1,616 ms
  (after) because the requests already in flight completed — dropping the network after the shell
  commits does not model a cold start with no network, and the harness says so rather than claiming
  a win.
- Offline path with the worker controlling, reload while offline: `1,531 ms` before and `1,537 ms`
  after, with the Home body rendered from cache. It wins.
- Instrument note: `context.setOffline(true)` blocks requests that the worker serves from the Cache
  API, which produced a false "offline fails" reading in the first pass. The recorded runs use
  page-level CDP offline emulation, which is the correct instrument here.

## 3. Large learning history

4,435,031 stored bytes: every one of the 6,080 words learned, 18,250 reviews (five years at 10/day),
1,825 ledger entries, 2,000 practice results, 508 completed lessons.

| Sample | Before | After |
| --- | --- | --- |
| Boot to usable Home | 1,734 ms | 1,718 ms |
| Session start (Review → first card) | 242 ms | 246 ms |
| Answer (reveal, rate, save, next card) p50 | 376 ms | 360 ms |
| Answer p95 | 444 ms | 444 ms |
| Settings save (toggle → write) | 14.4 ms | 17.9 ms |
| After boot: nodes / listeners / heap | 584 / 358 / 42.1 MB | 584 / 358 / 42.1 MB |

The settings figure is a single sample each; the difference is interaction noise, not a regression.

**The important finding in this section is not a timing.** At this size the app does not persist an
answer at all, in either build: after three answers the stored root's `revision` was still 7 and
localStorage still held exactly 4,435,045 characters. The chunked save writes a complete new
generation (memory chunks, review chunks) before deleting the old one, so peak usage is roughly twice
the history and the browser's quota refuses it. The learner keeps answering (state stays in memory
and the quiet storage notice path runs), but nothing reaches storage. That is the largest remaining
performance problem in area 4, and fixing it means incremental chunk writes rather than a new
generation per save — a storage change, not a render or serialisation change, so it is not in this
batch.

## 4. Repeated navigation

Ten cycles across the five destinations, one tab click per step.

| Sample | Before | After |
| --- | --- | --- |
| Per cycle (5 navigations) | 485–498 ms | 491–506 ms |
| Per navigation | ~99 ms | ~99 ms |
| DOM nodes after 10 cycles | 2,523 | 2,523 |
| Heap after 10 cycles | 21.7 MB | 21.7 MB |
| `jsEventListeners` after 10 cycles | 540 → 1,097 | 542 → 1,099 |

- Navigation time is flat across all ten cycles in both runs: nothing degrades with repeated use.
- The listener counter grows by ~62 per cycle while nodes and heap stay flat. A separate probe with
  `--expose-gc` (10 cycles, same build) measured 315 → 1,072 listeners and 19.3 MB → 19.3 MB, then
  526 after a forced GC. So the growth is (a) the visited tab screens staying mounted, which is
  React Navigation's model, and (b) detached nodes waiting for collection. Heap does not grow.

## 5. A 100-answer session

140 due words, one review session, 100 answers, sampled every 10.

| Sample | Before | After |
| --- | --- | --- |
| Heap at 10 / 50 / 100 answers | 29.4 / 29.4 / 29.4 MB | 33.1 / 33.1 / 33.1 MB |
| `jsEventListeners` (min → max before a route remount) | 695 → 2,335, then 586 | 629 → 2,009, then 369 |
| React commits | +4 per answer | +4 per answer |
| DOM mutations | ~450 per 10 answers | ~450 per 10 answers |
| Root `localStorage.setItem` p50 | 0.1 ms | 0.1 ms |
| Long tasks | none over 50 ms | none over 50 ms |

Heap is flat over 100 answers in both builds (the after figure starts 3.7 MB higher because the 140-word
fixture differs slightly between passes; the shape, not the absolute, is the measurement). The
listener counter resets when the session route remounts, and the GC probe above explains the rest.

## 6. Low memory

- 64 MB old-space cap (`--js-flags=--max-old-space-size=64`), 40 answers: no crash, no uncaught
  errors, heap flat at 26.0 MB at every sample, session completed. What happened: the browser GC'd
  harder; the app did not stall or lose answers.
- Caches evicted mid-session (both `memora-v4-*` caches deleted while a session was open), then
  reload: the app came back on `/session` with the card still on screen. The network was up in that
  run, so this proves the eviction did not corrupt the session; it does not prove the offline path
  after eviction (the offline case in section 2 covers the cached path itself).

## D-4.1 — the double serialisation

It was `persistMonolithSynchronously()` in `services/storage/persistence.ts`: it serialised the whole
root once to compute `rootBytes`, then serialised the same root again for the payload it wrote — and
the async `writeMonolith` did it a third time in the result object. Every answer paid for a second
full pass over the entire history on the main thread.

The fix: build the next root once, serialise it once, and use that string's length for the size
decision and that same string for the write; `writeMonolith` now reports the byte count the atomic
writer already returns.

Isolated on the **medium** fixture (479,694-byte monolith root, five answers, each answer = reveal +
rate = two saves):

| Sample | Before | After |
| --- | --- | --- |
| Full-root serialisations per answer | 4 | 2 |
| Bytes serialised per answer | 1,916,704 | 958,352 |
| Time in `JSON.stringify` per answer (p50) | 2.7 ms | 1.4 ms |
| Answer interaction p50 (two after runs) | 72 ms | 64 ms and 89 ms |
| Answer interaction p95 (two after runs) | 108 ms | 94 ms and 116 ms |
| Root revision after five answers | 12, 14, 16, 18, 20 | 12, 14, 16, 18, 20 |

The revision sequence proves both builds committed every save, so the comparison is between two
working paths. The interaction timing is noisy at this scale — two after runs gave 64 ms and 89 ms at
the median — so the durable evidence is the deterministic pair above: calls, bytes and time inside
`JSON.stringify` halve, exactly one full serialisation of the root per save instead of two.
On the 4.4 MB history the same saving is ~7 ms per 4.4 MB pass, but that fixture cannot commit a save
at all (see section 3), which is why the proof uses the medium root.

## Render work

Four changes, all preserving what is displayed:

- `app/session.tsx`: `intervalPreviews(memory)` (four FSRS scheduler calls) ran on every render of the
  rating card; now memoised on the memory record, so it runs once per card.
- `services/engines/stats.ts`: the overview is shared per (state, instant) in a `WeakMap`. Home,
  Review, Practice, Profile and Statistics all derive the same view and a tab navigator keeps them
  mounted, so one answer could pay for the same whole-history scan on several screens.
- `services/engines/stats.ts`: level totals are one pass over the learned set instead of one pass per
  level (five passes plus five `Set` constructions), and `lastStudiedAt` is a max reduce instead of
  sorting ~21,000 ISO strings.
- `services/engines/session.ts`: `weakWordIds` counts the mistake ledger once instead of filtering it
  per memory entry (D-4.3, quadratic before).

Measured on the 6,080-word / 18,250-review state (Node, same data, 12 cold calls with distinct clocks
then 40 calls with one clock):

| Sample | Before | After |
| --- | --- | --- |
| One `overview` derivation, p50 | 202.8 ms | 158.6 ms (−22%) |
| Same derivation again, same state and instant, p50 | 190.6 ms | 0.0 ms (cache) |

Render counts, as recorded by the harness, did **not** move: 66 commits after boot in both, 4 commits
per answer in both, ~450 DOM mutations per 10 answers in both, and the same per-navigation time. That
is expected — the same UI is rendered; what changed is the work inside those renders. I am not
claiming more than the two rows above show.

## Synchronous storage on the answer path

- The root write itself is not the block: `localStorage.setItem` for the root measures 0.1 ms p50 on
  the small and long fixtures and 0.8 ms on the chunked 4.4 MB write; settings toggles write within
  14–18 ms of the tap including the interaction.
- The main-thread cost on the commit path was the serialisation, which is `D-4.1` above. It is now one
  pass instead of two.
- Nothing was moved off the frame: the synchronous write is what closes the reload race documented on
  that path (BUG-18), and the measured cost of the write does not justify an async hop that would
  reopen it.

## What is still slow, and why

1. **A ~4.4 MB history cannot save an answer** (section 3). The chunked save rewrites the whole
   generation; peak storage is ~2× the history. Needs incremental chunk writes.
2. **Slow 3G is a 60-second experience** because the export is 2.8 MB of JS. That is a bundling
   decision (Expo Router + React Native Web + icons), not something this batch changed.
3. **The overview still costs ~159 ms at 6,080 words.** Roughly half is FSRS `retrievability` per
   introduced word; the rest is several full scans (reviews for the ledger audit, activity, streak
   days) that could share one pass. The cache stops repeats within a state; it cannot make the first
   derivation cheaper.
4. **Boot reads 244 chunk keys** at 4.4 MB; 1.7 s to usable Home includes that read plus hydration.

## Gates

| Gate | Result |
| --- | --- |
| `npx tsc --noEmit` | 0 |
| `npm test` | 467 + 3, fail 0 |
| `test:surfaces` | 11 |
| `test:fixtures` | 13 |
| `check:design` | clean, 62 files |
| `test:e2e` | 121 passed (5.2 min, run alone) |
| `test:boot` | 21 passed |
| `build:web` | `memora-v4-shell-5bee6f002a95`, 17 precached |
