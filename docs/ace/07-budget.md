# Phase 7 — the storage budget manager

**Status:** implemented. The app has one authority for how much room it may use on
this device, one fixed order for what leaves under pressure, and it never touches
learning state.
**Branch:** `feat/ace-7-budget`, from `origin/main` @ `e87f855`.

---

## 1. One authority, one measurement

Before this phase two files disagreed about the same device: `prefetch.ts`
declared a 32 MiB floor and called `navigator.storage.estimate()` itself, and the
card store capped itself at 100 records with no idea how much room was left.

Now `services/content/budget.ts` is the only place a quota, a threshold or an
eviction order is written. `prefetch.ts` keeps its two *run* budgets (5 resources,
64 KiB declared) — those are about one prefetch, not about the device — but its
free-room floor is the manager's constant:

```ts
export const PREFETCH_MIN_FREE_BYTES = PRESSURE_FREE_BYTES; // one value, one file
```

and the prefetcher's `freeBytes` dependency is the manager's sample, not a second
`estimate()` call. So the prefetcher refuses to **add** below the line the manager
**subtracts** below, and a burst of writes costs one platform call, not one per
write.

| Constant | Value | Where | Why this number |
|---|---|---|---|
| `FALLBACK_QUOTA_BYTES` | 512 MiB | `budget.ts` | Far above what the app can hold (100 cards ≈ 28 KB, one shell ≈ 5.6 MB, one content generation ≈ 200 KB), low enough that a device with little room still sweeps. |
| `PRESSURE_FREE_BYTES` | 32 MiB | `budget.ts` | The floor Phase 5 already used. One constant, so prefetch and sweep cannot disagree. |
| `SAMPLE_TTL_MS` | 15 s | `budget.ts` | A measured room is reused for 15 s: a prefetch writes five resources, that is one measurement, not five. |
| `CONTENT_CAPACITY` | 100 | `repository.ts` (Phase 3) | Unchanged. The budget never raises or lowers it. |

### Estimate, then measure

`storageRoom(estimate)` turns whatever the platform answered into a room the rest
of the app can trust:

| Platform answer | Result |
|---|---|
| `{ quota: 200 MiB, usage: 50 MiB }` | `source: 'estimate'`, free = 150 MiB |
| missing, `null`, not an object | `source: 'fallback'`, quota 512 MiB |
| no `quota` field, `quota: 0`, `NaN`, `Infinity` | `source: 'fallback'`, quota 512 MiB |
| `usage` above `quota` | `source: 'fallback'`, quota 512 MiB, usage kept |
| negative `usage` | treated as 0, never as credit |
| `estimate()` throws | `source: 'fallback'`, quota 512 MiB |

The fallback keeps the usage the platform reported when it reported a usable one,
so the free number stays honest instead of pretending to be full. A device that
answers nonsense is therefore **not** permanently out of room: it gets the
declared ceiling.

---

## 2. Persistence, asked once

`navigator.storage.persist()` is asked **once per page life**, at the first
successful content read — after the prefetcher wrote a resource, or after the
worker reported a content write. Never on boot, never on a timer, never retried
after a refusal.

The answer is recorded as a plain value:

| Case | `report().persisted` |
|---|---|
| platform said yes | `true` |
| platform said no | `false` |
| platform has no `persist()` | `null` (unknown, not false) |
| `persist()` threw | `false` |

---

## 3. Pressure: one threshold, one order

Room is short when `free < PRESSURE_FREE_BYTES`. **Exactly at the threshold is
fine; one byte under is pressure.** There is no window, no average and no trend.

The order is fixed, and a step only runs if the steps before it did not close the
gap:

| # | Step | Rule |
|---|---|---|
| 1 | runtime cache (`memora-v4-runtime-*`) | Whole cache. Nothing durable depends on it: every body in it is a copy the app can fetch again. |
| 2 | content generations **no current manifest names** | Oldest first. Nothing can read them: a read only looks in the cache its own manifest named. |
| 3 | card records | By the store's own policy: least recently used, then level, then id (Phase 3/4). Never a card the open lesson teaches from, never more than `held − protected`. |
| 4 | the oldest generation a manifest still names | The last resort before the shell. |
| — | shell cache | **Never.** Not a step, not a name the manager may delete: a shell that cannot paint is worse than a card that must be fetched again. |
| — | manifest cache | **Never.** Not a step, not a candidate. |
| — | learning state | Not reachable: the manager has no writer for it, and `memora-storage` is a different database. |

When even step 4 cannot reach the target (a device that is simply full), the plan
ends there, the shell is still there, and the report says the sweep happened and
how much it freed.

---

## 4. One seam, one caller

The manager is **not** a scheduler and has no timer. It runs when content is
actually written, which is exactly two events:

1. **The prefetcher** (`useContentPrefetch`) — after a run that wrote cards, it
   calls `contentBudget.afterContentRead()`: persist once, then check the room it
   wrote into.
2. **The service worker** — `handleContent` stores a 200 for a path the manifest
   names, then posts `{ type: 'MEMORA_CONTENT_WRITTEN', cache }` to every open
   page. `useContentBudget` (mounted once in `app/_layout.tsx`, renders nothing)
   hears it and calls `contentBudget.afterContentWrite()`.

Both reach the same instance and the same check. Two guards keep it cheap:

- `sample()` returns the last room for 15 s and shares one in-flight `estimate()`;
- `check()` shares one in-flight sweep: a write that arrives during a sweep joins
  it and gets no second report.

Cost per content write, measured: **one** `estimate()` per 15 s window, **zero**
cache walks, **zero** store reads when the room is fine.

---

## 5. Report, do not surprise

`contentBudget.report()` is a frozen, read-only value. Phase 9's offline settings
screen will show it; no UI was added here.

```ts
{
  sweeps: 1, cardsEvicted: 98, generationsDropped: 1, bytesReclaimed: 347_015,
  room: { quota, usage, free, source: 'estimate' | 'fallback' },
  persisted: true | false | null,
  lastPlan: SweepStep[]
}
```

`SweepStep` is the plan itself (`runtime` | `stale-generation` | `cards` |
`current-generation`, with the bytes expected), so the screen can say *what* left
and not only that something did.

---

## 6. Learning state is untouched — the proof

The manager receives a card store seam (`stats`, `evict`) and a protected id list.
It receives no learning-state reader and no learning-state writer, and
`repository.evict` deletes from `memora-content` only.

Three tests hold it:

- **`P7-13`** (node): a full sweep — runtime, a stale generation, every evictable
  card, the current generation — runs while a lesson is open. The learning state
  object is encoded to bytes before and after and compared with `deepEqual`. The
  open lesson's card is still in the store and the other cards are gone.
- **`repository: evict never takes a protected card`**: a policy that puts a
  protected card first still leaves it in place.
- **`phase7-budget.spec.ts`** (Chromium + WebKit): the sweep runs with a session on
  screen, then the phone goes offline and the same card still teaches, with the
  learning record count unchanged.

---

## 7. Measured numbers

### The sweep, on a real device path (Chromium, from the e2e spec)

Quota pressed to 100 MiB with 10 KB free; shell cached; store filled from the
CDN; a lesson open; then one content write through the worker.

| | Cache entries | Cache bytes | Cards | Card bytes |
|---|---|---|---|---|
| before | 34 | 5,951,185 B | 100 | 28,005 B |
| after | 22 | 5,631,629 B | 2 | 546 B |
| **freed** | **12** | **319,556 B** | **98** | **27,459 B** |

The 22 remaining entries are the shell (18), the manifest (2) and two runtime
entries the offline reload re-added. The two remaining cards are the review
session's own words — the ones the sweep may not take.

### Bundle

| | Before (`e87f855`) | After | Delta |
|---|---|---|---|
| entry chunk, raw | 3,965,211 B | 3,969,583 B | +4,372 B |
| entry chunk, gzip | 959,758 B | **961,069 B** | **+1,311 B** |
| management code, lazy chunk | — | 4,916 B raw | 0 B in the entry path |

The policy (`budget.ts`) is in the entry because `PREFETCH_MIN_FREE_BYTES` must be
the same constant in both places. The manager and the device wiring
(`budgetManager.ts`, `contentBudget.ts`) load as their own chunk on the first
content write, so an idle cold start never pays for them.

### Tests

| Suite | Before | After |
|---|---|---|
| node | 776 | **800** (+19 budget, +3 repository, +2 worker) |
| service-worker (`node:vm`) | 5 | 5 (`offline-sw.test.ts` 18 → 20) |
| boot | 37 | 37 |
| cross-browser e2e | 12 | **14** (+2: one spec, two engines) |
| `tsc` | clean | clean |
| design check | clean | clean |

---

## 8. Judgement calls

1. **The fallback is a declared ceiling, not a refusal.** A browser that cannot
   answer is treated as a 512 MiB device, so a prefetch still runs and no sweep
   fires on a guess. The alternative — refusing to work when the estimate is
   missing — would break Safari and every web view that hides it.
2. **Cards go before the current generation, and the shell never goes.** That is
   the order Hadi asked for; it also means a full disk costs content re-fetches
   before it costs a missing shell.
3. **`repository.evict` finishes only what the policy names.** The store's own
   "clamp the cap" behaviour is for `put`, where the cap is the invariant. Under
   pressure the policy is the authority, so a policy that names fewer cards leaves
   the rest alone — a sweep never takes a card it did not choose.
4. **The worker tells the page, rather than the page polling.** A timer would have
   been easier and would have been a second scheduler. One message, best effort,
   no retry.
5. **The manager is lazy.** The first version put everything in the entry chunk
   (+2,567 B gzip); the lazy split costs one extra request on the first content
   write and brings the entry delta down to +1,311 B.
6. **`firstSeen` is a plan order, not a clock.** Generations are ordered by
   referenced/unreferenced, then by name, so the plan is identical on every device
   and in every test. The manifest's `pack` decides which one is current.
