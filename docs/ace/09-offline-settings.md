# Phase 9 — the offline section in Settings

**Status:** implemented. One new chapter inside the existing Settings screen shows
what is stored offline, how much room is left, whether the browser keeps it, what
the app reclaimed, and offers one control that frees space it can download again.
**Branch:** `feat/ace-9-offline-settings`, from `origin/main` @ `5702e13`.

No new screen, no new route, no redesign: the chapter uses the same
`SettingsChapter`, `SettingsLine` and `SettingsFootnote` shapes as the rest of the
page, the same 64px rows, the same tiles and the same type.

---

## 1. What the section shows

| Row | Value | Where it comes from |
|---|---|---|
| Words ready offline | the count in the card store | `contentRepository.stats()` (Phase 3) |
| Space used | measured bytes, and the room left | `contentBudget.refresh()` (Phase 7) |
| Persistent storage | On / Off / Unknown | `navigator.storage.persist()`, asked once per page life |
| Reclaimed | one line, only when something was reclaimed | the Phase 7 counters |
| Free space now | the control | `contentBudget.freeSpace()` |

The count is the store's own count, so it is true after a sweep that evicted cards
and after the store is cleared. Nothing on this screen is a declared number.

### The states, and what each one says

| State | Words row | Space row |
|---|---|---|
| loading | `…` · "Measuring this device…" | `…` · "Measuring this device…" |
| measured | `100` · "27 KB in the card store on this device" | `5.6 MB` · "Room left: 10 GB" |
| fallback (no estimate) | the real count | the ceiling · "This browser does not estimate storage. Showing the 512 MB ceiling." |
| zero words | `0` · "No words stored yet. They arrive when the app is idle and online." | as measured |
| store unreadable | `—` · "The card store could not be read. Nothing was changed." | `—` · "This browser did not report storage." |

Persistent storage is one quiet line: `On`, `Off` or `Unknown`. When it is off the
subtitle says "The browser may remove cached files when space is low. Your progress
is stored separately." There is no button that pretends it can be turned back on.

The reclaimed line appears only when a counter is above zero, and reads:

> Reclaimed 339 KB so far: 1 sweep, 98 words and 1 content pack removed.

---

## 2. The control, in its own words

The row is **Free space now** — "Removes cached pages and words that can be
downloaded again".

The first tap opens a confirmation chapter with this sentence:

> Memora will remove the cached pages it can download again, the older content
> packs, and the words this lesson is not using. It keeps the app itself, the
> current content pack, your progress and your review history.

Then two rows: **Remove cached files** ("Nothing is removed until you confirm")
and **Keep everything** ("Nothing is changed"). The second tap is the one that
acts.

After it acts, the result chapter says one of:

| Result | Words |
|---|---|
| freed something | `Freed 339 KB.` |
| nothing to remove | "There is nothing to remove. Everything on this device is in use." |
| failed | "Nothing was removed. The device did not allow it." |

### What it may delete

In this order, and only these:

1. the runtime cache (`memora-v4-runtime-*`);
2. content generation caches no current manifest names;
3. card records the open session is not teaching from, in the store's own order
   (least recently used, then level, then id).

### What it may never delete

- the app shell cache (`memora-v4-shell-*`) — a shell that cannot paint is worse
  than a card that must be fetched again;
- the manifest cache (`memora-v4-manifest`);
- the content generation the current manifest names;
- any card the open session teaches from;
- any learning record: the control has no reader and no writer for
  `memora-storage`.

A blocked store or a cache error changes nothing and says so. Every step is
guarded, so a partial failure reports what it did free and never claims more.

---

## 3. Accessibility

- The three fact rows are labelled groups (`accessibilityRole="text"`), not
  buttons: a row that does nothing must not pretend to be one. The control is a
  real button with a 64px row.
- Each label is one sentence a screen reader reads once, with the number in it:
  "Words ready offline: 100", "Space used: 5.6 MB. Room left: 10 GB.",
  "Persistent storage: Off. …".
- No meaning depends on colour: every state is a word.
- The chapter is inside the page's existing `RevealItem`, so Reduce motion
  applies as it does to every other chapter.
- The section loads when Settings opens, not on a timer: `useFocusEffect` reads
  the values on open and on focus.

---

## 4. Measured numbers

### Fresh install (Chromium, 390×844, empty library)

| Row | Value |
|---|---|
| Words ready offline | `0` — "No words stored yet. They arrive when the app is idle and online." |
| Space used | `144 KB` — "Room left: 10 GB" |
| Persistent storage | `Off` — "The browser may remove cached files when space is low. Your progress is stored separately." |
| Reclaimed | not shown (nothing was reclaimed) |

### After a pressure sweep (the Phase 7 scenario, same device)

| Row | Value |
|---|---|
| Words ready offline | `2` — "546 B in the card store on this device" |
| Space used | the room the platform reports after the sweep |
| Reclaimed | "Reclaimed 339 KB so far: 1 sweep, 98 words and 1 content pack removed." |

The two remaining words are the open lesson's own cards, which the sweep may not
take.

### Bundle

| | Before (`5702e13`) | After | Delta |
|---|---|---|---|
| entry chunk, raw | 3,970,284 B | 3,970,284 B | 0 B |
| entry chunk, gzip | 961,069 B | **961,209 B** | **+140 B** |
| section chunk (lazy) | — | 6,431 B raw | 0 B in the entry path |

The section is a `React.lazy` chunk: it loads when Settings opens. The entry cost
is the `lazy()` call and the `Suspense` boundary only.

### Tests

| Suite | Before | After |
|---|---|---|
| node | 800 | **811** (+11: `offlineSummary.test.ts`) |
| boot | 37 | 37 |
| cross-browser e2e | 14 | **20** (+6: three specs × two engines, five tests in the new file) |
| `tsc` | clean | clean |
| design check | clean | clean (79 files) |

---

## 5. Judgement calls

1. **The screen asks to persist when it opens.** Phase 7 asks after the first
   content read; a learner who opens Settings before any content read would see
   "Unknown" forever. Asking here is a foreground action on the screen that
   reports the answer, once per page life, still never retried.
2. **The manual control stops before the current content generation.** A pressure
   sweep may drop it as a last resort; a person asking for room is not asking to
   lose the pack their open tab is reading.
3. **A partial failure reports what it freed.** If the runtime cache goes and the
   store refuses, the line says `Freed 104 KB.` — the truth — and the counters
   record it. The "Nothing was removed" line is for a sweep that freed nothing.
4. **Fact rows are labelled groups, not buttons.** `SettingsLine` now renders a
   labelled group when it has a label and no press handler; every other row on
   the page is unchanged.
5. **The section is lazy.** In this build the Settings route is part of the entry
   chunk, so a static import would have cost +3.8 KB gzip. `React.lazy` keeps the
   entry delta at +140 B and puts the section in its own 6.4 KB chunk.
