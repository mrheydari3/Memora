# CHANGELOG

> **Historical record.** Entries below describe the app at their release date.
> Entries before 4.0 describe the v3 deck/folder/library/study/quiz app. Those
> screens no longer ship; 4.0 is the five-tab English → Persian course. Folder
> nesting, subtree counts, deck sessions and the quiz are history, not current
> behaviour.

## 5.1.0 — 14 December 2026

One engine, one order, one set of numbers. 5.1.0 makes FSRS-7 the only
scheduler in the app and removes everything that described a choice.

- **One answer path.** Every answer writes one ledger row through one boundary.
  A refused schedule writes no row.
- **One order.** Lessons, reviews and all nine practice modes draw from
  `rank()`: a due learning step, then an overdue review by forgetting risk, then
  today's review, then the rest. Nothing about which card comes next is drawn
  from chance.
- **One set of statistics.** `services/view/overview.ts` holds the numbers every
  screen reads. An unassessed card shows `—`, never `0%`.
- **Smart offline.** The 100 cards kept for a tunnel are a projection of
  `rank()`, with an interrupted session's words first.
- **Settings shows the engine, not a switch.** Engine, library, weights, policy
  and the word count, in plain words, with no button.
- **Storage.** A ledger row measures 124.9 B and an answer 114 B. At the 5 MiB
  floor there are 211,638 B free: 1,925 answers, 24.1 days at 80 a day.
- **Speed.** The ledger is read once per commit, `overview` builds only the
  groups a screen shows, and one answer takes 0.2 ms on the whole pack.

Verified by eleven gates on this branch, recorded in
`docs/plans/5.1.0-verification.md`.

## 5.0.12 — 13 December 2026

The nine Practice rows are one height, their icons sit on the row, and the last
row clears the tab bar on a phone.

- **One height for nine rows.** A row with a two-line instruction was 76 px and
  a row with a one-line one was 59 px. Every row now reserves two caption lines
  (2 × 17 px) and a longer instruction is clamped at a line boundary, so nothing
  is cut mid-line and no row is taller than the next.
- **The icon follows the row.** The leading icon sits in a fixed box centred on
  the row, not in the text flow beside the first line, so a two-line row holds
  its icon in the middle exactly as a one-line row does.
- **The last row clears the bar.** The page's tail is now the dock's measured
  height plus the safe area plus one gutter step, instead of the dock's token
  height plus a fixed offset. On a phone the bar sits above the home indicator,
  which is why the token was short and the last row finished under the bar. No
  other screen changes: the shell's figure is a floor, and Practice raises it.

## 5.0.11 — 13 December 2026

New words and review cards no longer arrive in alphabet order.

- **The cause.** The word list is filed alphabetically, and the ids were minted
  from the word text, so every lesson was twelve words on one letter. A1 holds
  51 words that begin with "a", which is four lessons: a fresh device met
  "a, about, above…" for days, and its review queue followed the same order.
  The code that picks the next lesson and builds a lesson's steps already
  followed the course; the course itself was alphabetical.
- **Lessons spread the letters.** The course keeps every word, every id and
  every lesson; only the order the lessons are cut in changes. A lesson now
  takes one word per starting letter per turn, so Lesson 1 of A1 is "a, baby,
  cafe, dad, each, face, game, hair, I, jacket, keep, land" instead of twelve
  "a" words. The dictionary still reads alphabetically.
- **A due-date tie follows the course.** Two words can share a due second — a
  lesson introduces twelve of them in a row. The queue then used the stored key
  order, which is the word id, which is the word text. It now falls to the
  course's own order: level, lesson, place inside the lesson.
- **Nothing else moves.** No word is renumbered, no record is rewritten, no due
  date changes and no count changes. An existing device keeps its due dates;
  its queue only changes its order.

## 5.0.10 — 13 December 2026

The Practice screen is back to the layout Hadi had before 5.0. The tile grid and
the hero card above it are gone.

- **Nine rows, one under the other.** The big "Choose an exercise" card is
  removed; the page title and the count are the header again. The one wide
  recommended card and the 2 × 5 tile grid are gone. Quick Recall, Reverse
  Recall, Spelling, Listening, Word Matching, Fill in the Blank, Speed
  Challenge, Difficult Words and Mixed Practice are nine full-width rows, each
  one tap target with its icon on the left, its title, and its one-line
  instruction under the title. The words, icons, colours and the scope chips are
  the same.

## 5.0.9 — 13 December 2026

One row moves house. Nothing else changes.

- **The storage message sits in the dock.** When storage is full, or a save
  fails, Memora says so in a row. In a live session that row floated above the
  dock and covered the bottom of the fourth answer on a four-option card. It now
  takes the line the dock already keeps for a verdict: one line, cut with an
  ellipsis, inside space the card has already given up. The four answers stay
  whole, the card keeps its height, and nothing is drawn over anything. A
  verdict still owns that line while it is up, and the row returns on the next
  step.

## 5.0.8 — 13 December 2026

A bug round on the live app, done by using it rather than by reading it. One
fault is fixed here; the other is a layout decision that goes to Hadi with
screenshots. Nothing moves to a new place, and no word, rating or schedule
changes.

- **A meter says where it is.** The session progress bar, the daily goal bar and
  every level meter gave a screen reader their name and nothing else: on web the
  value was dropped before it reached the page. They now report a value from 0 to
  100, so "Session progress, 1 of 3" can be heard as a position, not just a bar.

## 5.0.7 — 12 December 2026

Two places on the session screen were drawn with the wrong spacing. Hadi marked
both on his iPhone. Nothing moves to a new place, and no word changes.

- **The header row reads as one line.** The kind and scope, the Resumed marker
  and the counter were three boxes of three heights: the marker carried its own
  chip padding, so it stood 10 px taller than the captions and its text sat
  lower than theirs. All three are caption lines now, on one centre line, with
  one gap between them, and the marker is a quiet wash behind its own text. The
  row never wraps: at 320 px the scope shortens with an ellipsis and the counter
  keeps its width.
- **The card reaches the rating bar.** A revealed rating card has nothing to say
  above its ratings, but the dock still reserved a note line there, so a 54 px
  band of empty screen sat between the card and the bar. That slot now collapses
  when a step never shows a note, the card takes the room, and the rating bar
  does not move: the dock is anchored at the bottom, so the gap is the same 12 px
  block gap the screen uses between blocks.
- **Everywhere else keeps its frame.** A step that can still show a verdict or a
  line of guidance keeps the reserved note line, so an answer never moves the
  action under it.

## 5.0.6 — 12 December 2026

A card now reads itself aloud as it opens, on the iPhone, in the installed app.
No stored data changes, no word is scheduled differently, and nothing on the
screen moves.

- **The card speaks when it opens.** The session card had a speaker button and
  no automatic read, so a learner with speech on heard nothing on a new word.
  The card now reads its English word as it appears — once per card, never when
  the answer is revealed, and never twice for one card.
- **The first tap opens the speech engine.** iOS Safari refuses speech that
  does not start inside a touch, and an opening card is not a touch. The first
  tap anywhere in the app — Start, Continue, a rating, a switch — speaks one
  silent utterance that opens the engine for the rest of the session. Every
  card after that tap is read as it opens.
- **Speech stays the learner's choice.** Speech is still off until the switch
  in Settings is turned on; a muted profile reads no card and asks the engine
  for nothing. The first turn-on is itself a tap, so it also opens the engine.
- **One voice at a time.** A new card stops the old one before it speaks, and
  the silent unlock is never cancelled by the word that follows it.

## 5.0.5 — 12 December 2026

The last card of Settings breathes again. 5.0.4 removed the empty block but left
the card touching the bottom edge; a page that draws no floating dock now ends
with the safe-area inset plus one 20 px gap. No stored data changes, the docked
tabs do not move, and the logo is untouched.

- **One gutter step under the last card.** A route without the dock ends with
  `viewport.bottom + spacing.screen` instead of the inset alone, so the page
  still looks finished instead of empty. The safe-area inset is still paid once:
  0 px in a browser tab, the home indicator's height on a phone.
- **The docked routes are unchanged.** Today, Learn, Practice and You still
  reserve the dock, its offset and the indicator. The 112 px band and the 24 px
  wrapper do not come back.
- **Every no-dock route shares the rule.** Settings, `/settings/offline`,
  `/settings/tts` and `/level/[code]` end on the same gap; the two child pages
  no longer add a 24 px tail of their own.

## 5.0.4 — 12 December 2026

The empty block at the end of Settings is gone. No stored data changes and no
other page moves.

- **Settings ends after its last card.** The page asked the shared shell for the
  floating dock's band, but no dock floats over Settings: that request left
  112 px of empty page, and the page added 24 px of its own. Both are gone, and
  the body now ends with the safe-area inset alone — 0 px in a browser, the home
  indicator's height on a phone.
- **Routes without the dock share the rule.** Settings and its children now end
  at their last card plus the inset instead of a fixed 40 px pad. The tab routes
  are unchanged: they still reserve the dock, its offset and the indicator, so
  no row scrolls under the bar.

## 5.0.3 — 12 December 2026

One row removed. Settings no longer offers "Return to the previous scheduler" in
the Memory engine chapter. Nothing stored changes: the copy saved before the
switch, every word and every answer stay on the device, and a library that is
already on the previous scheduler is still recognised as one.

- **The Memory engine chapter reports the scheduler once.** A library on FSRS-7
  shows the "New scheduler" row alone; a library that kept the previous
  scheduler still shows "Switch to the new scheduler". Same rows, same order,
  same look.
- **No migration, no deletion.** The store, its snapshot and the engine default
  code are untouched; only the control that opened the confirmation is gone.

## 5.0.2 — 12 December 2026

Fixes only. On an iPhone at 393 px, three Settings descriptions were cut at the
right edge and the "About" heading lost its top. No redesign, and nothing stored
changes.

- **A Settings row no longer clamps its text.** The description held a
  three-line clamp, and the row could also wrap, so the tile climbed above the
  title, the state dropped under it, and the clamped sentence was cut mid-line
  with no ellipsis. WebKit measures the same sentence a little wider than
  Chromium, which is why the defect only showed on the phone. The title and the
  description now wrap to as many lines as they need and the row grows; the
  56 px minimum and the section look stay as they are.
- **The state moves under the label at large text.** At 320 px with 200 % text
  the tile, the state and the switch left 45 px for the title. The state now
  sits under the label there, so nothing competes with the label for width.
- **A section heading keeps its full height.** The wrapped rows made a card
  taller than its measured box, and the overflow covered the top of the next
  heading. With one row shape the heading sits clear again.

## 5.0.1 — 12 December 2026

Fixes only. Four places clipped or under-sized their text at 320 px with 200 %
browser text, and each is fixed at its cause. No redesign, no new feature, and
nothing stored changes.

- **The wordmark no longer clips.** On a tab page the bar hides the visible
  "Memora" wordmark once the text scale is large, and leaves the mark plus the
  hidden h1. The scale is now read from three witnesses, not one: a mutation of
  the root element, a resize of the body, and a one-second read of the root font
  size, because Safari reports neither of the first two for a text-only zoom. A
  single word cannot wrap at a space, so on the web it may also break inside the
  word while the bar is still measuring.
- **A Settings row wraps instead of squeezing its title.** At 320 px with 200 %
  text the fixed parts left 45 px for the label, and "Reduce motion" clipped.
  The row wraps, so the value and the switch move to a second line there. At
  100 % nothing moves.
- **A lesson row keeps a 44 px hit area.** On `/level/[code]` the Start button
  left the row's link 37 px wide. The link holds a 44 px minimum, and the button
  drops to a second line in the tight case.

## 5.0.0 — 12 December 2026

Memora 5.0.0 is the mobile-first redesign in `docs/ui-redesign-5.0.md`. It ships
in six phases, and it changes no stored data: same keys, same chunking, same v4
root, same backup object, no migration. The scheduler, the lesson composition,
the nine practice modes and the review limit are untouched. Phases 2 to 6 are
also recorded in this file as 4.5.2 through 4.5.5 on their own branches; 5.0.0 is
their sum.

### Today and the shell

The Today hero carries one figure and one action, with the review pill in the bar
on a review day. Learn shows the path, the level, the unit and the lesson. The
dock holds four destinations at 44 px, becomes the rail at 1440, and every stack
screen keeps its own back control.

### The session and the review

One card, one dock. Answering moves nothing, the four ratings sit 2 × 2 at large
text, each echoes its interval, and Undo restores the card and the schedule. The
exit names its outcome, and the keyboard keeps **Check answer** in the visual
viewport.

### Words

The dictionary keeps its query through a refresh, pages past 60, and saves with
one toast and one **Undo**. `/saved` names the run it starts.

### Settings and trust

Export names its file; restore leaves a receipt in the URL and names a failure
without changing anything; a refused write has **Try again**; the storage levels
have their own surfaces. One install row appears after the third session, one
update bar sits above the dock, the 404 says "We can't find that page", `/` and
`/library` hold a skeleton, and the labs carry a **Developer build** tag.

### Verification

Every gate in the plan's order passes. The environment sweep, the screenshot set
and the four checks that need a real phone are in `docs/release/5.0.0/README.md`.

## 4.5.1 — 11 December 2026

Version only: the "Choose the Persian meaning" label was already removed in 4.4.4 (`998b615`), and the app has no code change in 4.5.1.

## 4.5.0 — 11 December 2026

Memora 4.5.0 is a **stabilisation release** that fixes the four P0 defects of the
5.0 UI audit (`docs/ui-redesign-5.0.md`, rows A1–A4). Fixes only: no redesign, no
new visual identity, no logo change, no new screen, no Firefox work, no
long-press, and no user-data migration — the storage keys, the v4 root, the
curriculum and the scheduler are exactly as 4.4.4 left them. Haptics and
long-press were not touched, and no test was weakened or skipped.

### A1 — the exit control now names its outcome

`/session` showed one X labelled **Close session** for all three kinds, although
it does three different things. The header now names the outcome, and the press
opens a sheet that states it in full before anything happens:

- **Practice** — header **End practice**, sheet *"End this practice?" / "This run
  ends and its result is not saved. Your review schedule does not change."*,
  action **End run** (destructive). The run is discarded: no stored session, no
  result.
- **Review** — header **Pause review**, sheet *"Pause this review?" / "n answers
  are saved. Their next dates are already set. Today will offer Resume."*
- **Lesson** — header **Pause lesson**, sheet *"Pause this lesson?" / "Your
  answers are saved. Today will offer Resume."*

Both pause kinds keep their work and stay resumable; Today's hero then reads
"Unfinished session · n of m". **Keep going** closes the sheet and returns to the
same card. The work itself is unchanged — only the words and the confirmation
are new — and Back still leaves as it did.

### A2 — the keyboard no longer covers the only action

A phone keyboard does not shrink the layout viewport, so the dock ("Check
answer", then the verdict) stayed under the keys. `components/Screen.tsx` now
lifts the shell by the keyboard's band — `layoutHeight − visualHeight` from
`visualViewport`, through `services/viewport.ts` — and **only** while a text
field is in use, so pinch-zoom and a keyboard-less page keep the old geometry.
The lift outlives the blur that pressing the dock causes; it ends when the
keyboard itself closes. The field, the action and the verdict are then all
inside the visible area.

### A3 — a restore leaves a receipt

Settings used to set "Backup restored" in React state and reload in the same
tick, destroying the only proof. The restore now reloads onto
`/settings?restored=backup` with the backup's word count, review count and
`exportedAt` beside the marker, and the reloaded page prints them as a receipt
card ("Backup restored", "3,102 words · 4,880 reviews", "Backup made 2 Dec
2026, 18:40"). **Dismiss** clears the receipt and removes the marker from the
URL with `history.replaceState`. It is UI state only: no storage key, no format
change. A failed restore still names its reason and changes nothing.

### A4 — Today's hero at 320 px and 200 % text

The hero's review figure was the one number in raw px, so it ignored the
reader's text size. It is now a rem step with a `clamp()` ceiling (44 px at
100 %, capped at 56 px), with a unitless line height so the glyphs keep their
line box at every size; the hero's title follows the same rule. At 200 % on a
320 px phone the hero also stacks its figure, drops the eyebrow, the "words
ready" caption, the memory rail and the reason sentence, and tightens its gaps,
so the **Words to review** row sits whole and unoccluded on the first screen. At
100 % the page is the 4.4.4 page.

### Gates

TypeScript, unit, engine, surfaces, fixtures, design tokens, the web build
(named 4.5.0), the production boot suite, the dev-server e2e suite, Chromium and
WebKit against the export, and the export subset all pass; nothing is skipped.
The phone visual comparison at 320 and 390 is recorded with its identical count
in the release notes.

## 4.4.4 — 11 December 2026

Memora 4.4.4 is a **stabilisation release** that closes the last open defect of
the phase: **D-4.4, the undebounced cross-tab adoption**. No screen, layout,
colour, type, icon, logo or token changed; no feature was added, removed or
moved. The four destinations, the dock, Nocturne Focus, the Phosphor Duotone
pack, engine 7 / FSRS-7, the storage keys and schemas, the curriculum and the
session rules are exactly as 4.4.3 left them. Haptics and long-press were not
touched.

### D-4.4 — where it was

`services/storage/learning.ts`, `subscribeToLearningRoot()`. It registered two
sources and gave each one its own full read:

```ts
const listener = (event: StorageEvent) => {
  if (event.key !== null && event.key !== V4_ROOT_KEY) return;
  void readLatestLearningState()          // root + every chunk, then hydrate
    .then((snapshot) => { if (snapshot) onChange(snapshot); })
};
window.addEventListener('storage', listener);
const unsubscribe = subscribeRootCommitted(() => {
  void readLatestLearningState()          // the same work, again
    .then((snapshot) => { if (snapshot) onChange(snapshot); })
});
```

A commit announces itself on **both** sources: the root write fires a `storage`
event, and `saveLearningState` posts `memora:learning-root` for the IndexedDB
path. So one commit in tab A cost tab B two full hydrations, and twenty saves in
a burst cost forty. The token check in `store/useLearningStore.ts` `adopt()`
ran only *after* the hydration, so it prevented a wrong state from landing but
not the work that read it.

Measured against the 4.4.3 subscription with the channel switched off (the
`storage` path alone): **20 events → 20 reads**. With the channel live it is
up to 40.

### The fix — one window, one read, one adoption

- **Coalesced, not per event.** A signal now only opens a 50 ms quiet window. The
  window's single timer runs the read, so a burst of twenty saves costs one read
  rather than forty. The window starts at the first signal and is not pushed back
  by later ones, so a steady stream cannot starve adoption.
- **A read in flight gathers the next burst.** If signals arrive while the read
  is running, exactly one more read follows when it finishes. No revision is
  missed, and no burst can pile up behind the first.
- **The token is checked before hydrating.** `readLatestLearningState(storage,
  { skipToken })` reads the root descriptor, compares `revision` + `writerId`,
  and returns `null` before touching a chunk when this tab already holds that
  root. The subscription records what it delivered, so an already-adopted root is
  never adopted twice, and a duplicate announcement costs one small read instead
  of a full one.
- **Stop is clean.** Unsubscribing clears the pending timer, releases the
  listener and closes the channel; a late signal cannot adopt.
- **Nothing else moved.** The save path, the revision/writer protocol, the
  conflict merge and the 4.4.3 committed-root reuse are untouched. No stored
  format changed, so there is no migration and no local data to drop.

### Test — red before, green after

`services/storage/learning-adoption.test.ts` drives the real subscription through
a fake `window`, which is the same code path the browser calls:

| Test | 4.4.3 | 4.4.4 |
| --- | --- | --- |
| 20 events for one commit | 20 reads, and the handler shown above ignores any coalescing option → fails | **1 read, 1 adoption** |
| 30 events while a read is in flight | a read per event → fails | **1 more read**, no further adoption of the same root |
| stop() then an event | — | **no read, listener released** |
| token pre-check | no such option → fails | same token → `null`; another writer → read |

No test was skipped, removed or weakened, and no assertion was loosened.

### Gates on the final head

| Gate | Result |
| --- | --- |
| `tsc --noEmit` | 0 errors |
| `npm test` | 833 + 5 passed, 0 failed |
| `npm run test:engine` | 169 passed, 0 failed |
| `npm run test:surfaces` | 11 passed, 0 failed |
| `npm run test:fixtures` | 13 passed, 0 failed |
| `npm run check:design` | clean, no violations |
| `npm run build:web` | exported; entry chunk names `4.4.4` |
| `npm run test:boot` | 37 passed, 0 failed |
| `npm run test:e2e` (dev server) | 272 passed, 0 failed, 0 skipped |
| Chromium + WebKit, whole suite, run alone | 542 passed, 20 skipped, 0 failed |
| `a11y` + `phase8` + `phase13` + `practice` + `mobile-visual-harmony` | 130 passed, 0 failed |
| Phone screenshots, 320 and 390, Chromium + WebKit | 124 shots against the 4.4.2 sets that 4.4.3 matched pixel for pixel: **100 identical**, and the 24 that differ change only clock-driven text — the greeting line ("Good morning" vs "Still up?") and the relative day counts — at most 0.5% of pixels. Every distinct diff was opened and checked; no layout, colour, type, spacing or icon moved |

Version 4.4.4 in `package.json`, `package-lock.json` and `app.json`.

## 4.4.3 — 11 December 2026

Memora 4.4.3 is a **stabilisation release**. It fixes CI, closes the open npm
advisories, clears the eight recorded e2e reds and closes one perf defect. No
screen, layout, colour, type, icon, logo or token changed; no feature was added,
removed or moved. The four destinations, the dock, Nocturne Focus, the Phosphor
Duotone pack, engine 7 / FSRS-7, the storage keys and schemas, the curriculum,
the 5,746 cards and the session rules are exactly as 4.4.2 left them.

### CI — the flake on `playwright install --with-deps`

**Cause, from the log.** Run
[48420057506](https://github.com/mrheydari3/Memora/actions/runs/48420057506),
job `e2e (production export)`, failed in the install step and never reached a
spec. The runner was `ubuntu-26.04`:

```
E: Unable to locate package fonts-unifont
E: Unable to locate package xfonts-cyrillic
E: Unable to locate package xfonts-scalable
E: Unable to locate package fonts-ipafont-gothic
E: Unable to locate package fonts-wqy-zenhei
E: Unable to locate package fonts-tlwg-loma-otf
E: Package 'fonts-freefont-ttf' has no installation candidate
Failed to install browsers
Error: Installation process exited with code: 100
```

`--with-deps` installs Playwright's dependency list but does not refresh the
apt lists it reads, and `ubuntu-latest` had moved to 26.04, whose archive no
longer carries those font packages. Which image a run gets is not fixed, so the
same commit passed or died depending on the runner — the flake.

**Fixed, in four parts.**

- Every Playwright job (`e2e`, `e2e (production export)`, `boot and offline`,
  `cross-browser`, and the perf workflow) runs on **ubuntu-24.04**, the image the
  cross-browser gate already pinned for this same reason.
- The install runs through `.github/scripts/playwright-install.sh`: it refreshes
  the apt lists, then retries **the install step only** (3 attempts, 10 s apart).
  Nothing else is retried and no test is relaxed.
- `@playwright/test` is pinned to **1.64.1** (it already resolved there), and the
  browser cache key carries that version plus the lockfile hash, so a cached
  browser build cannot be restored by a different Playwright.
- No spec, job or assertion was removed, skipped or weakened.

### npm advisories — 6 moderate to 0

Three advisories were open (six packages reported them):

| Advisory | Reached through | Installed | Patched |
| --- | --- | --- | --- |
| minimatch, `GHSA-g3hv-75wg-m249` and `GHSA-c859-jr93-m5j4` | `expo` → `@expo/fingerprint` | 10.2.6 | 11.0.8 |
| css-what, `GHSA-4x64-245j-54h4`, `GHSA-2xp8-p559-r942`, `GHSA-9j36-46c5-8qff` | `react-native-svg` → `css-select` | 6.2.2 | 8.1.0 |

`npm audit fix --force` offers only a breaking change — expo 52 and
react-native-svg 10 — so the two leaves move instead, with `overrides`:
**minimatch 11.0.12** and **css-what 8.1.0**. `@expo/fingerprint` calls
`new Minimatch()` and `css-select` calls `parse()`; both APIs are unchanged in
those majors, and the web build, `tsc` and the unit suite pass with them
installed. `npm audit` now reports **0 vulnerabilities**. No dependency was
downgraded.

### The eight recorded e2e reds — each one decided from evidence

| Spec | Verdict | Evidence, and what changed |
| --- | --- | --- |
| `tab-bar-gestures.spec.ts:70, 90, 111, 129, 160` (WebKit, 5) | **The test was wrong.** | `browserContext.newCDPSession: CDP session is only available in Chromium`. The spec drove its touch points through the DevTools protocol, so in WebKit it threw before a pointer was sent and the app was never exercised. A synthetic `TouchEvent` is not a substitute: WebKit has no `Touch` constructor and its `TouchEvent` init dict rejects plain objects. The drag now uses Playwright's mouse, which is native in both engines and reaches the same `PanResponder` through React Native Web's responder system; the cancel path dispatches the same `touchcancel` the browser sends. Assertions unchanged: **10/10 pass in Chromium and WebKit**. |
| `startup.spec.ts:27` | **The test was wrong for its environment.** | Both hydration specs hold the launch open with `memora:test:hydrate-delay`, and `store/useLearningStore.ts` reads that seam only when `NODE_ENV !== 'production'`. Against the export the route body is already mounted (`toHaveCount(0)` received `1`), so the spec cannot observe what it asserts. |
| `phase7.spec.ts:11` | **The app was wrong, and the run was wrong too.** | Against an export it asserts preview behaviour that cannot exist (an export owns its worker on purpose), so it now runs only on the dev server. There it also caught a real defect: the preview cleanup could leave `memora-v4-runtime-__MEMORA_BUILD__` behind, because ownership was proven only by a shell cache the unstamped worker never finishes, and a single sweep could be outrun by a cache write the worker was still finishing. `services/offline.ts` now owns the unstamped build's caches, waits for the page to be idle and sweeps until it settles. **12/12 runs at 4 workers pass.** |

The three environment-bound specs keep every assertion and keep running in the
dev-server suite (`npm run test:e2e` with no `BASE_URL`). The export run and the
cross-browser gate ignore them by config (`testIgnore` in both Playwright
configs), which is the mechanism the repo already used for the four export-only
specs — not a skip inside a spec, not a deleted case, not a weaker assertion.
`docs/e2e-known-red.md` no longer lists any of the eight.

### Performance — D-4.2 and D-4.3

- **D-4.2 (open) — real on this head, now closed.** Every answer read the root
  and ran `JSON.parse` on it before planning the next write, even when the bytes
  on disk were the ones this tab had just written. `persistMonolithSynchronously`
  and `persistChunkedSynchronously` now keep the root they committed with the
  exact string they wrote, and reuse it only while storage still holds that
  string; a foreign commit, restore, migration or cleared key changes the bytes
  and the next save parses once. Guarded by `persistence.test.ts` — the second
  answer parses the root **0** times, and a foreign commit is parsed once and
  refused as a conflict.
- **D-4.3 — not present on this head.** `weakWordIds` has built its mistake
  count in one grouped pass since batch 7. Re-measured on 5,746 words and 18,250
  recorded mistakes: **1.8 ms** median over five runs. Nothing to fix.
- **D-4.4 stays open.** The undebounced cross-tab adoption is not in this
  release and is unchanged.

`scripts/phase9-perf.mjs`, 3 runs, Chromium, production export, seeded fixture:

| Measure (median) | 4.4.2 `3f91ea6` | 4.4.3 |
| --- | ---: | ---: |
| Answer (Show answer → Good → next prompt), 40 words / 28 reviews | 36.2 ms | **35.0 ms** |
| Answer, 1,000 words / 2,000 reviews | 73.2 ms | **74.7 ms** |
| Session start (`/review` → first prompt) | 63.6 ms | **65.6 ms** |
| Startup, splash gone | 1,775.5 ms | **1,779.9 ms** |
| First contentful paint | 28 ms | **32 ms** |

The answer path parses one fewer root per save, but the root a save reads is
18 KB for a small install and a 12 KB descriptor for the chunked one, so the
saving is below the noise of this harness (the large-fixture answer moved
+1.5 ms, which is noise in the other direction). The deterministic evidence is
the parse count in the unit test, not a claimed speedup.

### One build fix, so the bundle names its own version

The version the app reports comes from `APP_MANIFEST`, inlined by
`babel-preset-expo`. Metro caches that transform, and `app.json` is not part of
the cache key, so a build over a warm cache embedded **4.0.0** even on the 4.4.2
tree. `npm run build:web` now exports with `--clear`, so a release build always
names the version in `app.json`; the served 4.4.3 entry chunk carries
`"version":"4.4.3"`. Nothing visual changed with it.

### Gates on the final head

| Gate | Result |
| --- | --- |
| `npx tsc --noEmit` | 0 errors |
| `npm test` | 829 + 5 passed, 0 failed |
| `npm run test:engine` | 169 passed, 0 failed |
| `npm run test:surfaces` | 11 passed, 0 failed |
| `npm run test:fixtures` | 13 passed, 0 failed |
| `npm run check:design` | clean, 81 files, 0 violations |
| `npm run build:web` | exported; entry chunk names `4.4.3` |
| `npm run test:boot` | 37 passed, 0 failed |
| `npm run test:e2e` (dev server) | 272 passed, 0 failed, 0 skipped |
| Chromium + WebKit, whole suite, run alone | 542 passed, 20 skipped, 0 failed |
| `a11y` + `phase8` + `phase13` + `practice` + `mobile-visual-harmony` | 130 passed, 0 failed |
| Desktop screenshots, 1280×900, Chromium + WebKit | 62 shots: 50 pixel-identical to the 4.4.2 sets, 12 differ by at most 0.1% — the time-of-day greeting line (“Good morning” vs “Still up?”), nothing else |
| Phone screenshots, 320 and 390, Chromium + WebKit | 124 shots, **0 pixels changed** against the 4.4.2 sets |

Version 4.4.3 in `package.json`, `package-lock.json` and `app.json`.

## 4.4.2 — 10 December 2026

Memora 4.4.2, **“Mobile Visual Harmony”**, is a refinement release: a
screenshot-driven audit of the whole mobile experience, and the fixes it found.
Nothing was redesigned. The logo, Nocturne Focus, the Phosphor Duotone pack, the
four destinations, the floating dock and every desktop layout are as 4.4.1 left
them. Engine 7 / FSRS-7, the scheduler, the review intervals, the offline cache,
the storage keys and schemas, the curriculum and session scoring are untouched.
No dependency was added, and no colour, radius or type token was invented.

### Audit

The 4.4.1 deployment was captured at 320×568, 375×667, 390×844, 393×852 and
430×932 in Chromium and WebKit, with deterministic fixtures, across 30 screen
states — every reachable mobile route plus a seeded session in seven exercise
states. 300 shots per run. The 4.4.2 export was captured the same way, and the
two runs are archived with side-by-side sheets and pixel diffs in
`artifacts/mobile-visual-harmony/`. The method, the defect list and the limits
are in `docs/audit/mobile-visual-harmony.md`.

### Fixed

| Where | What changed |
| --- | --- |
| Settings | The hero ledger no longer clips its labels (it printed “Words s…”, “Lessons…”, “Ready t…” at 320). |
| Settings | The last visible v3 drift is gone: a 24px pane, a 34px icon tile at the 10px micro radius, a 56px row, a 20px sentence-case chapter title and no row dividers. Every setting and its behaviour is unchanged. |
| You | Three figures share one row at phone width; the third is no longer stranded under the other two. |
| Statistics | The seven-day forecast reads four cells a row on a phone (4 + 3) instead of 3 + 3 + one. |
| Session (choice) | The four answer tiles take an equal share of the column between the prompt and the dock, so the dead band under the last answer is gone. Growth is spare space only: a long Persian meaning still wraps at 15px, and a short screen still scrolls. |
| Every page | One `h1`, owned by the app bar. Learn, Review, Results, Word, Unit, Lesson and the session prompt were marking their hero as a second `h1`. |
| Learn | On a phone the level is named once and the Levels meta reads “5 levels”; the internal note about topic metadata is deleted. The wide layout keeps the badge and the “Open any level” line it shipped with. |
| Practice | The footer paragraph repeated the hero’s sentence; it is gone. |
| Lesson | The internal note about the dataset is replaced by the lesson’s own word count. |
| Word | On a phone the saved state is stated once (the filled bookmark), and “Practise difficult words” is a secondary action. |
| Results | On a phone the score is stated once; the corner chip that repeated the accuracy is gone. |
| Unit | On a phone, one pane of lesson rows, the same row as Learn and the level page, instead of one card per lesson. The row is the control: pill, name, one-line count, chevron, 56px minimum, and the press still starts the lesson. Its accessible name says what the press does. |
| Every page | On a phone a scrolling page draws the storage notice as its first row, not as a floating row above the dock, so a long message can never cover the page it is about. A live session and the wide layout keep the floating row. |
| Dictionary | On a phone the two filter groups each hold one line at 320, with a trimmed pill and a 2px gap, instead of four stacked rows. All ten filters stay on screen, with the same 44px targets and pressed state. |
| Today | The offline notice no longer carries an inert 44px button. |
| Learn, Practice, Review | Level rows, lesson rows, unit headers, mode cards and the Statistics link settle on the shared press spring instead of a hand-written opacity. |
| All stack pages | One 28px section gap, matching the four destinations, skeletons included. |

### Not changed, on purpose

- The four rating controls: Again red, Hard amber, Good green, Easy violet, with
  the same behaviour, labels, icons, order and intervals.
- The rating row’s verdict placement in an answer tile, which the session-chrome
  tests pin to the badge’s trailing edge.
- Desktop and tablet layouts. Every change is gated on the phone breakpoint, and
  the wide rendering was restored route by route where a phone rule had leaked:
  at 1280×900 in Chromium and WebKit, 44 of the 60 shots are pixel-identical to
  4.4.1 and the other 16 differ by at most 0.24% of their pixels, every one of
  them inside a line of clock-driven text (see `docs/audit/mobile-visual-harmony.md` §7).
- The Phosphor pack, its registry, its licence and its attribution.
- Icon, navigation, storage and curriculum architectures; all 5,746 cards, 481
  lessons and 122 units remain.

### Resolved

All seventeen entries in the table above are fixed and guarded. The nine new guards
live in `tests/e2e/mobile-visual-harmony.spec.ts`: the settings ledger at 320, the
settings chapter heading, three figures on one row, the answer tiles filling their
column, one `h1` per route, a unit lesson row that keeps its count on one line at
320, the same row's written name, the storage notice inside the page body, and the
dictionary's two filter rows.

### Unresolved, and why

- **A physical iPhone or Android phone.** Not available to this run. The audit
  emulates the viewports; it cannot measure a real device's paint timing, its
  keyboard or its safe areas.
- **The on-screen keyboard.** Playwright cannot open a native keyboard, so
  “actions reachable with the keyboard open” is verified only as the layout being
  scrollable and not taller than the viewport.
- **The installed PWA's own viewport.** `display-mode: standalone` cannot be
  emulated faithfully in Chromium or WebKit, so no viewport metadata and no
  safe-area handling was changed, on purpose.
- **Landscape.** The manifest is portrait-locked; landscape was not audited.
- **The five WebKit dock-gesture specs.** They fail on unmodified `main` too and
  are recorded in `docs/e2e-known-red.md`; the dock gesture layer was not touched
  by this release.

### Icon preservation

The Phosphor Duotone pack, its registry and its licence are byte-identical to
4.4.1:

```bash
git diff --stat f6be218..HEAD -- components/icons components/haptics theme assets data
# (no output: 0 files, 0 lines)
```

No icon was replaced, redrawn, regenerated or migrated. No icon package was
installed. The only icon work in this release is spacing and press feedback on
rows that already drew a registered icon.

### Design-system consistency

- One palette (`theme/palette.js`) and one token file (`theme/tokens.ts`); no
  colour, radius or type value was added. `npm run check:design` reports clean on
  81 files.
- One mobile rhythm: a 28px section gap (`useSectionGap`) on eight stack pages and
  the four destinations, with the wide value unchanged. One row height (56px,
  34px tile, 10px micro radius); one answer-tile geometry; one `h1` per page, owned
  by the app bar.
- The v3 leftovers in Settings now read as v4 on a phone and keep their shipped
  geometry above it, so there is no third language anywhere.
- Removed local exceptions: the settings divider, three hand-written press
  opacities, the clipped ledger clamp, the per-page gap literals (18/20/28 were
  three rhythms; now one on a phone, the shipped one on the wide layout).

### Changed files

31 files, +1593 / −266 against `f6be218` before the follow-up passes, which add the
Unit row and its guard; the two follow-up
commits add the desktop restorations and the perf harness. By area:

| Area | Files |
| --- | --- |
| Screens | `app/(tabs)/home.tsx`, `learn.tsx`, `practice.tsx`, `profile.tsx`, `achievements.tsx`, `results.tsx`, `review.tsx`, `session.tsx`, `statistics.tsx`, `unit/[id].tsx`, `lesson/[id].tsx`, `level/[code].tsx`, `word/[id].tsx` |
| Components | `components/v4/index.tsx`, `components/v3/SettingsPane.tsx`, `components/session/AnswerTile.tsx` |
| Tests | `tests/e2e/mobile-visual-harmony.spec.ts` (new) |
| Tooling | `scripts/capture-mobile-visual-harmony.mjs` (new), `scripts/compare-mobile-visual-harmony.mjs` (new), `scripts/phase9-perf.mjs` (repaired) |
| Docs | `CHANGELOG.md`, `docs/design-system.md`, `docs/audit/mobile-visual-harmony.md`, `docs/audit/mobile-visual-harmony-report.md`, `docs/e2e-known-red.md`, `README.md`, `README.de.md`, `README.fa.md` |
| Release | `package.json`, `package-lock.json`, `app.json` |

### Tests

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
| `npm run test:e2e` | 272 passed, 0 failed, 0 skipped |
| Chromium + WebKit, whole suite, run alone | 540 passed, 20 skipped, 8 failed — every red in `docs/e2e-known-red.md` |
| `a11y` + `phase8` + `phase13` + `practice` | 121 passed, 0 failed |
| `tests/e2e/mobile-visual-harmony.spec.ts` | 9 passed |

Version 4.4.2 in `package.json`, `package-lock.json` and `app.json`.

## 4.4.1 — 10 December 2026

4.4.1 is a polish release for "Clear Path", from Hadi's first pass on the live
build. Six wording and spacing fixes, no engine, storage, scoring or schedule
change. The logo, Nocturne Focus, the four destinations, the tap counts and every
colour, radius and type token are untouched; no token was added.

| Where | What changed |
| --- | --- |
| Review card | Removed the helper line under the card: "Rate your recall honestly. Reading alone never counts." The card ends with its examples and `Learning · N reviews`. |
| Review card | Removed the helper line under the rating buttons: "Your rating sets when this word comes back. Undo restores it exactly." The four buttons, their intervals and their ordering are unchanged. |
| Mixed Practice, Spelling, Reverse | The letter hint under the Persian prompt is semibold, so it reads as a hint and not as part of the prompt. The hint text itself is unchanged. |
| Quick Recall | Removed "Answer recorded." above Continue. The Correct and Not quite verdict stays in its own row. |
| Quick Recall | A small timer now sits at the right of the header title. It counts the time on the current card, restarts on each card, uses the caption size and the tertiary tone, and is hidden from assistive technology. Its box is 44 px inside the header row, so it adds no separate touch target. |
| Settings | Removed the footer line "Memora 4.4.0 · Backups are plain JSON. Keep a copy somewhere safe." The version is in the app manifest; the backup rows above still describe what a backup is. |
| Review card, rating row | Each of the four rating buttons carries its own quiet tint: Again red, Hard amber, Good green, Easy violet. Each is the palette's own hue at the 0.12 wash step the app already uses for a state fill, and the existing 0.14 step while held. The label, the icon, the interval, the order and the 56 px tile with its 44 px minimum are unchanged, no token was added and no border was drawn. Measured contrast on the tint, worst case over the card face: label 9.10:1, interval 6.24:1 (both above 4.5:1). |

Version 4.4.1 in `package.json`, `package-lock.json` and `app.json`.

## 4.4.0 — 10 December 2026

Memora 4.4, **"Clear Path"**, is an ease-of-use release. It changes the shape of
the app, not what the app does. Same brand: the logo, Nocturne Focus, the dark
palette, the accent, the typography, the Liquid Glass surfaces and the Phosphor
Duotone icons through the one icon registry are untouched. No engine, content,
storage key, scheduler or session rule was changed.

Non-destructive by rule: Engine 7 / FSRS-7, ACE delivery, the 100-card offline
strategy, `public/sw.js`, the vocabulary pack format, the frozen ids, the 5,746
cards and 481 lessons, the storage keys and schemas, hydration, review history,
recommendations, session scheduling, text-to-speech, launch timing and the deploy
architecture are exactly as 4.3.0 left them. No dependency was added.

### The map: four places

| Before | 4.4.0 |
| --- | --- |
| Five destinations: Home, Learn, Review, Practice, Profile | Four: **Today, Learn, Practice, You** |
| Review was a tab that repeated Home's figure and Home's button | `/review` is the **Words to review** page, one press from Today (test id `today-review-link`) and reachable by deep link |
| Settings inside Profile | Settings inside **You**; every route unchanged |

At 1440 the rail carries the same four in the same order. The dock is sized from
the destination count (`dockWidth` = cells × count), so the hard-coded five-cell
width is gone; four cells give each phone target about 63px at 320 and 80px at
390, where five gave about 46px.

### Screen by screen

| Screen | What changed |
| --- | --- |
| Today (was Home) | Hero unchanged in rules: one figure or title, one reason, one action, one rail. The second "Continue your path" block, the repeated goal number ("20 to the goal"), the due-list preview that `/review` owns, the search field the app bar already opens, and the weak-words row are gone. Added: one Next lesson row and one quiet row (Words to review · Practice · Difficult words). |
| Learn | Same path, plainer words: "N of M words started · N of M lessons done", "Your level", "N to review". The hero button now starts the session instead of opening the lesson page. |
| Level, Unit | A button that said Start now starts: `startLesson` + `/session`, with an open session resumed instead of blocked. The lesson page keeps the detail view (words, steps, time). |
| Words to review (was the Review tab) | Same count, same action, same queue, same record line. "Scheduled by FSRS" became "Ready today"; "N of M scheduled reviews done today" became "N of M reviews done today". It is a stack page now, so it has a back control and no dock. |
| Practice | The four-line paragraph and the second promise line became one line. The scope chips stay, labelled "Which words", so changing scope is still one tap; the nine modes move up about 90 screen pixels. |
| You (was Profile) | Heading and tab say You. "Introduced" became "Words started", "Due now" became "Ready to review"; the Statistics subtitle lost "coverage". |
| Statistics | "Scheduled reviews" → "Reviews done", "Review recall" → "Recalled", "Active days" → "Days studied", "Study time" → "Time studied", "Level coverage" → "Your words by level", "Weakness" → "Words to work on". Every figure is unchanged. |
| Word | "Recall reps" → "Reviews", "Recall now" → "Chance you recall", "Lapses" → "Times forgotten", "Due now" → "Ready now". The mastery note is written in plain English. |
| Session | The review promise no longer names the scheduler: "Your rating sets when this word comes back. Undo restores it exactly." Behaviour, steps and ratings are unchanged. |
| Results, not-found | "Back to Home" and "Go to Home" say Today. |
| Settings | The ledger reads "Words started / Lessons done / Ready to review". |
| Dictionary, Saved, Difficult | Copy only, where a term was decoded. Controls unchanged. |

### Tap counts

| Journey from a cold open | 4.3.0 | 4.4.0 |
| --- | --- | --- |
| Answer one card | 1 + 2 = 3 | 1 + 2 = 3 (already minimal) |
| Start the lesson that fits today (Learn) | 3 | 2 |
| Start today's lesson (Today's row) | 3 | 2 |
| Open a named lesson inside a level | 4 | 3 |
| Open the words-to-review list | 1 | 1 |
| Start a practice mode | 2 | 2 |
| Reach Settings / Saved | 2 / 2 | 2 / 2 |

### The shared layer

- `LiquidTabBar`: width derived from the destination count; stale five-cell
  comments and the five-cell fallback corrected. Geometry, lens, drag and
  keyboard behaviour are unchanged.
- `NavRail`: four items, same 248px width.
- `QuietLinks` (new, in `components/v4`): one wrapped row of 44px text links.
  It is the only place a screen puts its secondary doors, and it uses the same
  button role as `Row` so it is a keyboard stop.
- `theme/palette.js`: comments only. No colour, radius, type, height or spacing
  token changed.

### Tests

The navigation change is the only spec change. `shell`, `a11y`,
`tab-bar-gestures`, `home-experience`, `flows`, `startup`, `phase4`, `phase5`,
`phase8`, `phase13`, `quiz-result`, `interaction-navigation`, the two boot specs
and the standalone clearance loop now assert four destinations and the new
heading and copy. No test was deleted, skipped or loosened, and no snapshot was
regenerated.

## 4.3.0 — 10 December 2026

Memora 4.3, **"Quiet Focus"**, is a presentation release. It changes how the
screens read, not what the app does. Same brand, same logo, same dark palette,
same accent, same type, same Liquid Glass chrome, and the same five
destinations. No engine, content, storage key, scheduler or session rule was
touched.

The work was non-destructive by rule: presentation only. The Memory Engine
(FSRS-7), the Adaptive Cache Engine, the 100-card offline strategy, the service
worker, the vocabulary pack format, the frozen ids, the 5,746 cards, the storage
keys and schemas, hydration, review history, the recommendation and scheduling
logic, TTS and the launch timing are all as 4.2.0 left them.

### What got quieter, screen by screen

| Screen | Before | 4.3.0 |
| --- | --- | --- |
| Home | 9 panes for 5 purposes; streak twice; the memory rail's three counts printed again as a legend; curriculum totals a third time; two CTAs to the same queue | 5 panes; one streak line; rail unlabelled but named for assistive tech; totals live in Learn and the rail; one review CTA. The recommendation engine is unchanged and every destination is still reachable. |
| Review | four status chips, a second CTA, a full statistics strip and a forecast | the figure, one sentence, one action; the due queue is a plain list; one record line links to Statistics |
| Practice | a decorative arrow on 8 of 9 cards, the scope printed on every card, three chips in the hero | no arrows, one scope chip row shared with the dictionary, one instruction line per mode, one caption for the hero |
| Learn | five level cards printing coverage three times each (meter, count, percent); every lesson row printing its fraction twice; a second "Open level" link | level rows with one coverage figure; one fraction per lesson; the level row is the door |
| Profile | the same four-figure record as Statistics | three local numbers (introduced, mastered, due) and one door to the measured record |
| Statistics | three chart captions and three chips | one page note, one line of streak and retention; it is now the only owner of the detailed set |
| Dictionary, saved, difficult | a state badge on every row; a private chip component; a footer block repeating the 60-row cap | the shared `Chip`; state shown only where it means something (Due, Saved, New); one count line |
| Session | a chip row over the card, three state pills and a decorative glyph under it, a two-bar hidden-meaning block with a sentence | one level badge over the card, one quiet state line, one bar in the title's line box. "Resumed" stays in the progress row. |
| Word | a second Save action beside the app-bar bookmark | one save control; a single action row |

### The shared layer

- `theme/palette.js` gained two spacing steps that the screens already used by
  hand: `tight` (12, the inner rhythm of one pane) and `chip` (6, one filter
  row). No colour, radius or type step changed.
- `Chip` gained `compact` for a one- or two-character label (a CEFR level), and
  the dictionary's private pill was deleted. One pill now serves every filter
  row.
- `WordRow` gained `showStatus`, so a list that is *about* a state stops
  stamping that state on every row.
- `Pane` geometry, `Button`, `IconButton`, `AppText`, `Screen`, the header, the
dock, the rail, the menus and the sheets keep their measurements. Liquid Glass
is still only on the app bar and the dock.

### Motion and touch

Nothing was added. The existing reveal, the shared springs, `HapticPressable`,
the interaction runtime and the web `NativeInteraction` rules are unchanged. No
long-press returns, no new haptic fires, reduced motion is still honoured.

### Measured

Same machine, same script (`scripts/perf-baseline.mjs`), Chromium and WebKit,
production export:

| Measure | 4.2.0 (`99d26e5`) | 4.3.0 |
| --- | ---: | ---: |
| Entry chunk, gzip | 544,179 B | **542,800 B** |
| Entry chunk, raw | 2,016,833 B | **2,007,856 B** |
| All JS, gzip | 969,823 B | **968,444 B** |
| Cards in the entry chunk | 0 | **0** |
| Warm start, app ready (Chromium) | 1,174 ms | **1,189 ms** |
| Warm start, app ready (WebKit) | 1,110 ms | **1,126 ms** |
| Warm requests from the worker | 17 of 17 | **17 of 17, 0 network** |

The launch split from 4.2.0 is unchanged: the content work is about 309 ms and
the rest is the deliberate paint grace and dissolve. Two runs differing by 15 ms
is noise, not a regression, and no launch number was retuned. The entry chunk is
1,379 B gzip smaller because the cleaner screens ship slightly less markup.

### Verification

| Gate | Result |
| --- | --- |
| `npx tsc --noEmit` | 0 errors |
| `npm run check:design` | clean (80 files) |
| `npm test` | 828 / 828 (+ 5 / 5 service-worker build) |
| `npm run test:surfaces` | 11 / 11 |
| `npm run test:fixtures` | 13 / 13 |
| `npm run test:engine` | 169 / 169 |
| `npm run test:boot` | 37 / 37 |
| Browser suite on the export | 258 passed, 0 failed, 10 skipped |
| Cross-browser gate (Chromium + WebKit) | 20 / 20 |
| `node scripts/cross-browser.mjs` | 48 routes × 2 engines: 0 axe nodes, 0 small targets, no overflow, 0 focus misses, 0 console errors, 200 % zoom, 0 failures |

The three entries in [`docs/e2e-known-red.md`](docs/e2e-known-red.md) are still
there and still not hidden. No test was weakened, skipped or deleted. Two specs
found real losses during the work and the design was corrected instead: the boot
suite uses Home's search row as its "route body mounted" marker, so that row
stays, and the session's "Resumed" marker moved into the progress line rather
than disappearing.

### The English README's test count

The English README said **824** unit tests; the tree measures **828**. The number
is corrected here and in all three front pages.

## 4.2.0 — 10 December 2026

Memora 4.2 is a **stabilisation release**. It has no new screen, no new mode and
no design change. The app got smaller, the launch got cheaper to reach, and the
numbers are written down instead of claimed. The version steps straight from
4.0.0 to 4.2.0; no 4.1.0 was released.

### What got lighter

- **The vocabulary is no longer in the entry chunk.** Every launch used to parse
  all 5,746 cards before it could paint anything. Each CEFR level is now its own
  chunk, loaded by one boot step, and the entry chunk carries **0 cards**.

  | Metric | 4.0.0 | 4.2.0 |
  | --- | ---: | ---: |
  | Entry chunk, gzip | 916,867 B | **543,671 B** |
  | Entry chunk, raw | 3,412,545 B | **2,014,822 B** |
  | Cards in the entry chunk | 5,746 | **0** |
  | All JS, gzip | 961,782 B | **969,312 B** |

  All JS together is **7.5 KB gzip heavier**, not lighter, because five level
  files each name their own ids. That is the honest cost of the split; the entry
  chunk is 373 KB gzip smaller, and it is the one every launch must parse first.
- **The stored word spans are packed.** The grammar table stored one object per
  card; it now stores one string per level, cards in curriculum order. The file
  went from 783,189 B to 77,269 B raw (65,846 → 26,239 B gzip), and about 23 KB
  of that reaches the bundle, because the minifier had already shortened the
  object syntax.
- **A stored row is only its spans.** The duplicate `pos`/`start`/`end` mirror
  is gone, so a reader cannot disagree with a second copy. It is worth 23 B of
  entry gzip and 17,238 fewer allocated properties: a correctness change, not a
  size change.
- **The offline content is warmed by the worker.** The five level chunks join
  the shell precache (25 entries, 5,037,906 B), so a warm start reads them from
  the worker and a cold offline start still teaches. A warm start makes **0
  network requests**.

### What did not change

- **5,746 cards.** A1 929, A2 884, B1 856, B2 1,536, C1 1,541, in 481 lessons
  and 122 units. The content pack hash is still `c46a69e2…`, so every delivered
  card is byte-identical to 4.0.0.
- **The ids never change.** The frozen id fingerprint `7b64c35e…` still passes,
  and a saved card, its FSRS state, its review log and a bookmark still point at
  the same word.
- **The learning state.** After the seed it is **1,785,113 B**, byte-identical,
  with **100 cards** in the device card store. No record is lost and no migration
  is needed.
- **The design, including the launch layer.** The paint grace and the dissolve
  are untouched, and so is every screen.

### The launch, split honestly

Warm start, production export, Chromium, two runs:

| Phase | Cost |
| --- | ---: |
| The whole content path: five cache reads, five chunk evaluations, the vocabulary, the curriculum, both stores, the route's first real text | **309 ms** |
| `PAINT_GRACE_MS` hold after the text has settled | **416 ms** |
| the `motion.slow` dissolve | **449 ms** |
| splash gone (`memoraReady`) | **1,168–1,192 ms** |

The work is **309 ms**. The other 865 ms is the launch design from 4.0, held on
purpose so a late reflow cannot be exposed; 4.2.0 names it rather than retuning
it. Warm start does not follow bundle size: 743 KB gzip measured 1.08 s and 940
KB measured 1.09 s, so a smaller bundle was never going to move this number. The
per-phase marks and the CPU profile are in `docs/ace/10b-trim.md`.

One trim step was **not** taken: computing the word spans at load instead of
shipping them. It would put the entry at about **517,000 B gzip**, under the
540 KB floor the size band sets, and the spans already ship in the card JSON the
pack hash covers. The reason and the measurement are recorded with the decision.

### Known red, recorded

The three items in [`docs/e2e-known-red.md`](docs/e2e-known-red.md) stay red or
flaky, and none of them is hidden by a skip or a weaker assertion:

- **The practice choice layout spec** (`practice.spec.ts:446`) can fail when a
  long gloss is drawn into the four answer tiles: the tiles must be equal height
  and a gloss that wraps while the others do not breaks that law by
  construction. It passed 5/5 alone on this content and in three full export
  runs, and it stays as it is because the cause is a draw, not a fixed case.
- **The four scheduler-activation specs** (`phase9-activation.spec.ts`) were red
  on `main` when they were recorded; the export suite now runs 256/0 with them in
  it, and the entry is kept until that surface has its own coverage.
- **The `/session` asset 404** shows as one console error per engine in the
  cross-browser run. `pageErrors` and `failedRequests` are empty and axe passes,
  so it is a missing asset reference, not a broken page.

**Local dev-server only.** The practice/review/a11y family can time out in a full
parallel run while the Expo dev server is still compiling; the same specs pass in
isolation, and the production export is the gate that counts. Reproduce a
suspected failure at `--workers=1` before reading it as a regression.

### Landed after 4.0.0, and included in this release

These changes are not 4.2.0's own work: they landed on `main` after 4.0.0 without
a version bump, so they ship here. They are listed apart so the stabilisation
record above stays true.

- **The animated icon mode is gone.** Interaction Engine 1.0.0 gave the five
  destinations a one-shot transform on every navigation. On the owner's iPhone in
  Safari it read as heavy and laggy, so the mode was removed whole: the vendored
  animated components, their keyframes and timers, the motion channel that drove
  them, the `animatedIconsEnabled` preference and its Settings row, the motion
  counters and the design token only the lens width used. The five drawings are the
  same silhouette, stroke weight and colour, drawn once and never moved. The
  Interaction Engine is now **1.1.0**; the app stays **4.0.0**.
- **What motion remains is lighter.** A screen enters with one short opacity fade on
  mount instead of a 260 ms full-screen reveal on every focus, list staggering is
  four 24 ms steps at the fast duration, the tab lens travels as a transform instead
  of springing its `width`, and the app's own Reduce motion setting now governs the
  motion layer instead of only the removed icons. Before and after numbers are in
  `docs/stability/motion-cost.md`.
- **Icons are used where a person acts or recognises something.** Session controls
  (reveal, continue, check, undo, close), the four rating tiles, recent practice rows,
  the review action, every empty state, and the storage/import notices each carry one
  glyph from the existing MaterialIcons set. No new library, no emoji, no redrawn
  artwork; every glyph is decoration inside a control whose name is words.

### Fixed

- **Text-to-Speech speaks on an iPhone.** The switch was on and the phone was
  silent because the utterance was created a task after the tap: the request
  first waited for the voice catalogue (and, on the web, for `expo-speech`'s own
  asynchronous voice lookup). iOS only starts the first utterance inside the tap
  that asked for it and drops a later one with no sound and no error. The web
  path now drives `window.speechSynthesis` directly (`services/tts-web.ts`): it
  speaks synchronously from the press, resumes an engine that iOS left paused
  after backgrounding, cancels only when something is queued, and reads the
  voice catalogue on mount so the first tap does not have to wait for it. The
  mute-by-default preference is unchanged.

## 4.0.0 — 5 December 2026

Memora 4.0 is the vocabulary-course release. The deck/folder library, deck
study runner and 60-second quiz are gone; the app now ships one English →
Persian curriculum and five learning destinations.

### What is new

- **One course:** 6,080 English words with Persian meanings across A1–C1,
  arranged as **508 lessons** and **130 units** of four lessons. Each word has a
  stable level-scoped id (`en-a1-0001` … `en-c1-1255`); examples are included
  only where the bundled source provides one.
- **Five destinations:** Home recommends one action; Learn exposes the full CEFR
  path; Review runs scheduled FSRS-6 reviews; Practice offers nine unscored
  modes; Profile owns statistics, achievements, saved/difficult words and
  Settings.
- **One session runner:** lessons, reviews and practice share a fixed
  denominator, resume after reload, keyboard ratings and an undo that restores
  the exact prior schedule. Practice never writes FSRS.
- **Offline dictionary:** search over all 6,080 words in English or Persian,
  with level/state filters, bookmarks, word detail and pronunciation.
- **Evidence-based Profile:** level progress, streak, review/accuracy/activity
  statistics, forecast, achievements and export, all derived from the stored
  learning root.

### What was removed

- The complete v3 deck path: library shelf, folders, deck composer, add-card,
  Discover, mass import, dev seeder, streak calendar, deck study runner and the
  60-second quiz.
- **13 routes**, including `/deck/*`, `/study/*`, `/quiz/*`, `/discover/*`,
  `/add-deck`, `/mass-import`, `/dev`, `/streak`, `/settings/algorithm` and
  `/settings/algorithm-advanced`.
- **49 components** (31 v3 shelf/deck/folder/study/quiz components and 18
  top-level primitives), **four stores** (`useDeckStore`, `useReviewStore`,
  `useGameStore`, `useStreakStore`), the folder-transition hook, discovery and
  import services, and the import parser.
- **17 legacy e2e specs** and their visual baselines. Coverage was rewritten for
  the shipping routes rather than kept against deleted screens.
- `expo-web-browser`, dead shelf/composer CSS and the unused v3 token vocabulary.
- `/library` remains as a redirect, now to Home for one release.

### Migration

- Existing v3 installs are backed up before the v4 root is written: collection
  metadata in `memory:v4:backup:v3` and card bodies in 100-card chunks.
- The migration preserves decks/cards, every FSRS field, review rows (including
  deleted-card history), bookmarks, settings, starter-pack state and in-progress
  v4 sessions. Never-answered cards stay out of review memory.
- Counts are verified after the backup and after the root write. A failed
  verification leaves the v3 data untouched and writes no root.
- Rollback restores the upgrade-time snapshot exactly. It is **not** a merge:
  activity after the upgrade is not written back into v3.
- The full 6,080-card install stays under the 1 MB root / 2 MB per-chunk test
  budget: **61 chunks**, root **4.9 KB** in the recorded web migration.

### Storage reliability on iOS Safari

- The save catch no longer swallows the failure: it logs the real `name`,
  `message`, `code`/`quota`, stage/key, chunk size and complete serialized root
  size, and says plainly when the quota was exceeded.
- Root writes now go through `memory:v4:root:tmp` before the live key, so a
  failed save cannot corrupt the last good root.
- A root over **512,000 bytes**, or one already chunked, writes memory and
  reviews in **100-record generations**. The full 6,080-word state with 6,080
  reviews is **2,577,547 bytes**; the old monolithic path held all of it in one
  localStorage value.
- On quota failure the save prunes the v3 backup and retries once. If storage
  remains unavailable, the in-memory session completes and a quiet notice says
  progress is not being saved; the learner is not interrupted.
- Added six storage tests and one browser regression covering quota detail,
  full-size chunking/hydration, prune-and-retry, failed-chunk cleanup, and a
  session completing with saving impossible.

### Accessibility and layout

- Renamed **23 controls** that had `aria-label`s contradicting their visible
  text on Learn, Practice, Dictionary and Lesson.
- Brought every measured control to at least **44×44 CSS px**, including the
  Dictionary chips (40–43px wide) and Profile’s “See all” link (41×20px).
- Fixed 200% text clipping on Home search, Learn blurbs, Profile rows and
  achievement progress; wrapped section metadata and constrained button boxes.
- Added a keyboard-only Home → review → Results → Home regression with a visible
  focus ring on every stop, 200% checks on six surfaces, and a responsive audit
  at 320/390/768/1024/1440.

### Measured

| Gate | Result |
| --- | --- |
| TypeScript | 0 errors |
| Unit | 319 / 319 |
| Surfaces | 54 surfaces / 22 routes |
| Playwright | 85 / 85 |
| axe | 0 violations across 18 routes |
| Build JS | 2,813,857 B (v3 baseline 3,331,427 B) |
| Build CSS | 12,205 B (baseline 14,091 B) |
| Export | 87 files / 15,512,433 B (baseline 91 files / 16 MB) |

### Release identity and limitations

- `package.json`, `package-lock.json` and `app.json` are **4.0.0**; the PWA cache
  is **`memory-v8`**.
- Chromium is verified; Firefox/WebKit and browser pinch-zoom are not. Memora
  4.0 ships as a web/PWA app; no Android device or native package is required.
  The current b-amooz glosses are provisional and will be rewritten and
  edited.

## v3.2.0 — Phone-first UI

### Phone-first UI — 23 November 2026

- **Phone shell:** the floating dock is fluid up to 360px on phones (`min(360, viewport−24)`) instead of a fixed 300px; tablet/desktop keep 300px. At large text its captions drop and all four tabs become icon-only on 44px targets with accessible names. Home hides the wordmark at large text but keeps a hidden `h1`, and the compact 320 hero uses the 36/40 figure, 16px panel and 12px gaps so the All/Due/sort toolbar clears the dock at scroll 0.
- **Home and lists:** the current sort is visible in the toolbar; a folder with one deck no longer repeats a separate “Review folder” row; achievements share row heights and the fifth badge becomes a full-width spotlight; one `ListDivider` primitive replaces the 34/68/74px dividers and raw hairlines; Add-deck keeps one primary action and a text cancel; the field edge sits at the 3:1 floor (0.48 alpha).
- **Deck:** a 90-character name that the app bar must ellipsize is repeated in full at the top of the phone hero. It is no longer line-clamped, so the full name also survives 200% text at 320 and 390 with 0 overflow and 0 clipped labels.
- **200% text:** data groups reflow to one column rather than clipping, including section headings, settings ledgers, metric grids, recall tiles, memory sub-metrics and achievements. Study’s title caps at two lines on a compact phone, its counter moves into the body, and rating keys reflow to 2×2 with interval and key number on one line. Quiz labels, deck-ledger rows, Discover rows and the session tray wrap without loss.
- **Verification:** `check:design` clean across 108 files; `tsc` 0; `npm test` 265/265; `test:surfaces` 11/11 for **87** surfaces; `test:fixtures` 14/14; the responsive census measured **88 targets at 320/390/430 = 264 measurements, 0 flagged**. The final full Playwright run passed **191/191** (11.0m), including the axe, flow, keyboard, surface and visual suites. Evidence: [docs/test-report-2026-11-23-ui-v3.2-phone.md](docs/test-report-2026-11-23-ui-v3.2-phone.md).
- **Release identity:** `package.json` and `app.json` are **3.2.0**; the PWA cache is **`memory-v7`**. The release is a static Worker/asset export with no data migration. Tablet/desktop design is unchanged.
- **Limitations:** Chromium is the verified browser; Firefox/WebKit, real-device safe areas, and physical notches are not verified.

### Design drift repair — 21 November 2026

- **Guard first:** `npm run check:design` now rejects borders/rims outside the §10 exceptions, raw `Animated.timing`/`spring` outside `motion/`, app `<Pressable>` rows without an accessible name and a 44px target, and new `20px` horizontal gutters that duplicate `spacing.screen`. The repaired tree is clean across 107 files.
- **Surfaces, not strokes:** the stray hero, ledger, card-row, statistics and sheet borders are gone. The few remaining edges are §10 state/focus/rim exceptions and are annotated. Scenes and forms separate with the five-role surface ladder. `SearchBar` is fill-only with no resting outline; `Field`, the off `ToggleSwitch` and `SegmentedControl` carry one edge in the existing outline token. The floating header keeps its single bottom chrome rim and the tab dock its matching 1px rim, so both stay legible over scrolled content.
- **One primitive per job:** Review's custom mode switch is the sliding `SegmentedControl`; local animations use `timingTo`; deck rows use `Chip`, `Button`, `IconButton`, `ListRow` and `ActionButton`.
- **Tokens and contrast:** `surfacePane`/`surfaceCardFace` aliases are deleted, `appBarGlass`/`paneAccent` are gone, fills match the documented opacity scale, and `radii.bar`/`v3.type.answer` replace the stray bar radii and 26px type. `outline` is 5.24:1 or better on every surface; the search box is fill-only, while the other form controls keep one existing-token edge.
- **Live layout:** Deck titles wrap instead of truncating at 320/390, Statistics labels wrap at 320, and Home keeps its Today header and streak chip at 320. The seven audited routes pass at 320/390/768/1280 with no horizontal overflow.
- **Structure:** Statistics' section/pill/card primitives, Deck's status/filter chips and Quiz's timer ring now live in `components/v3/`; their behaviour is unchanged.

### Streak calendar and weekly rest day — 20 November 2026

- **Your Streak:** Below 375px Home’s 44px flame chip moves into the Today hero beside the date, so the app bar keeps the full `Memora` wordmark at 320px; wider layouts keep the chip in the app bar. The screen shows the current study-day streak, a Monday-first six-row month grid, studied/today/protected/missed/future states, and month navigation capped at the current month.
- **One rest day per ISO week:** today (before any review) or a missed yesterday can consume its own ISO week’s single allowance. The record is stored as `memory:streakSkips`; it bridges the run without creating a review, XP, active day or study day. Duplicate, future and malformed records are discarded on read. The weekly action targets only the selected eligible date, while browsing history keeps the current week’s availability visible.
- **Consistent engine:** Home, Profile, Study, Statistics, achievements and the learning-engine profile all pass the saved skip dates into the shared `computeStreakStats` calculation. Counts now agree across screens while activity charts and review totals stay genuine.
- **Persistence and safety:** confirmation is explicit, rapid taps are blocked synchronously, failed writes keep the allowance available, and full backups now include `streakSkips`.

### Home, library, and layout refinements — 18–20 November 2026

- **Home workflow:** a selectable Today plan, more focused creation and folder-management actions, clearer state labels, and refined launch/shelf motion.
- **Deck sorting:** persisted Due, Name, Recent, and Manual options, pinned rows first, and touch reordering without unwanted ScrollView events.
- **Folder sessions:** review active decks in one queue while honoring each card's deck-specific scheduler and daily limits.
- **Undoable removal:** six-second deletion Undo for folders and decks; deleting a folder unfiles its decks.
- **Responsive experience:** better narrow-phone toolbar wrapping, aligned tablet content columns, readable achievements, and complete deck names in wide study summaries.

- **Import data** — Settings now opens a working local importer for CSV, TSV and JSON card lists, a single deck export, or a full Memora backup. Card imports create a new deck; backup replacement is armed and confirmed before it touches the library. The full export now includes folders and game records so a backup is round-trippable.
- **Boot screen** — the static document paints the Memora wordmark while the bundle loads, then React replaces it with the existing route-shaped skeleton. The web splash config and service-worker precache now include the splash icon.
- **Official brand mark** — the official koala-and-tree artwork now drives the app icon, splash, PWA icons, favicon, Android foreground/monochrome assets and README/social artwork. The color/transparent set plus blue and black variants live in `public/logo-*`; the installable icon keeps a light badge so the black outline stays legible at 48px.
- **Launch screen** — a cold load now gets a polished pre-flight wordmark screen for 2.6 seconds, with a deep radial canvas, animated progress and verification rows. `Fast Boot` skips the hold; the e2e path bypasses it so route tests stay fast.

## v3.0.0 — Nocturne Focus on every surface

### Public launch

- The static web build is live at
  [site-4cf1794985694a0fbdbfb3b24dec3e09.freebuff.page](https://site-4cf1794985694a0fbdbfb3b24dec3e09.freebuff.page).
- Production is the same Expo web export, served by `worker.mjs`; there is no
  application server and no change to the local-first data model.
- The installable surface now has a branded icon set, a maskable icon, an
  Apple touch icon, manifest metadata, canonical/Open Graph/Twitter tags and a
  1280×640 social preview.
- `npm run deploy:prepare` writes the 4.69 MiB upload bundle and rejects
  dependency paths, source maps, hidden files and over-budget uploads.

The v3 design language is now the only language. Every one of the 83 audited
surfaces renders the same canvas → scene pane → fill → type grammar; the v2
glass vocabulary is deleted, not kept behind a compatibility export.

### What changed, screen by screen

| Surface | Before | v3.0.0 |
| --- | --- | --- |
| Home | one glass card per deck; a folder holding two decks could read `0 decks` | one `TodayPane`, compact shelf rows, subtree folder counts (`0 direct · 2 nested`) and archived rows |
| Game / Library | v2 hero and segment controls | v3 hero, 44px mode tabs with `aria-selected`, session and streak figures |
| Study | the denominator grew mid-session (`1 / 26` → `2 / 27`); an empty deck said "All done" | fixed `sessionTotal`, v3 stage and rating keys, distinct empty and archived states with a restore action |
| Quiz | 156px timer ring and a glass scoreboard | v3 arena — 6px timer rail, 40/44 score, 64px answer tiles, and a v3 result ledger |
| Statistics | two stacked glass fallbacks; headings repeated per card | one scene hero, ranged metrics and chart panes; every range still recomputes from the review log |
| Profile | a horizontal badge rail that clipped at 320/390 | scene hero, Reviews/XP/Streak ledger, 3-up/4-up badge grid and inset deck lines |
| Settings | mixed v2 plates and rows across the index and sub-pages | one 64px header, hero and chapter/line grammar on the index, Algorithm, TTS, Offline, Advanced, Import and Dev |
| Deck + composer | v2 hero and 56px bar; the example/synonym fields were 22px tall | v3 hero and ledger, 420px composer column, 44px detail fields with the shared focus ring |
| Discover | the rollout was pending and advertised counts did not match the four-card import | v3 catalogue and preview; every visible count is `sampleCards.length` (4) |
| Add deck | a two-step sheet with a nested modal | one v3 sheet: 28px face, sticky footer, live validation, focus trap intact |
| Shell | the 404 and skeletons were still sized to v2 | v3 404, opacity-only splash exit, skeletons matched to the final surfaces, 64px dock with 44px tabs |

### Data-truth and accessibility fixes folded in

P3–P11 from the 2026-11-06 report are closed or made honest:

- **P3** — study progress keeps the denominator it started the session with.
- **P4** — an archived deck cannot start a session; the deck page offers restore instead.
- **P5** — folder headers count the whole subtree and say `0 direct · 2 nested` when both are true; Home's totals reconcile.
- **P6** — Import is no longer a planned-only surface; the working CSV/TSV/JSON importer is described under **Unreleased**.
- **P7** — rating names end in a separated `Again|Hard|Good|Easy` plus interval.
- **P8** — an empty deck says so and offers Add cards, never "All done" or `0 / 0`.
- **P9** — Advanced without `deckId` names the missing parameter instead of suggesting deletion.
- **P10** — the profile badge rail no longer exceeds the viewport.
- **P11** — starter decks advertise the four cards the import actually creates.

The release run also fixed defects the route audit never rendered: statistics
weekday tiles carried labels on role-less `div`s, several rows omitted their
visible subtitle from the accessible name, the library direction tabs lacked
`aria-selected`, the add-card detail fields were 22px tall, and the archived
row's 75% opacity held its 12–13px text at 3.71–4.11:1. The browser suites now
pin each of these.

### Measured

| Metric | Before v3 | v3.0.0 |
| --- | --- | --- |
| Surfaces in one vocabulary | Quiz, 404 and the shell still outside it (planning snapshot) | **83/83** |
| Superseded surface files | 27 files / 2,959 lines to delete | **0** imports of `theme/v2` or `components/v2`; removed in `318d8f2` |
| axe violations | v2.1 closed **22** | **0** across 83 surfaces and 52 route×viewport runs |
| Controls under 44px | v2.1 closed **276** | **0** of 84 measured targets |
| Document overflow | v2.1 fixed a 3px splash overflow | **0** from 320 to 1440; 672 responsive runs, 0 flagged |
| Focus rings / tab states | not measured per surface | **0** missing rings, **0** missing tab states |
| Text zoom | 20 → 40px | **24 → 48px** |
| Reduced motion | 4 routes | **0** node changes; the control observes 40–83 |
| Unit tests | 161 | **164/164** |
| Functional + boot Playwright | — | **104/104** |

Cross-browser: Chromium **18/18** clean (axe, targets, overflow, focus, console).
Firefox and WebKit binaries are unavailable in this workspace; neither is
claimed as passing.

### Verification

`npm ci` (lockfile unchanged) · `npx tsc --noEmit` **0** · `npm test`
**164/164** · `npm run check:design` **clean (82 files)** · `npm run build:web`
exported `dist/`.

Playwright: **104/104** functional and boot tests. The visual suite is the one
failure: **7 passed / 5 failed**, all stale baselines rather than regressions —
`home-390` 0.09, `library-390` 0.04, `settings-390` 0.04, `home-1280` 0.06 and
`study-answer-390` 0.03 against a 0.02 threshold. Home embeds a calendar date
and the visual spec has no fixed clock; the other four predate main's header and
tools changes. No snapshot was regenerated.

Census **83/83**, 84 targets, 1,168 nodes, **0 axe**, **0 small targets**, **0
focus misses**; responsive **672 runs / 0 flagged**; reduced motion **0 changes**;
audit **52 runs / 0 axe, 0 small, 0 overflow, 0 errors**. One expected console
error remains from the corrupt-storage fixture (SH-02).

Limitations are recorded, not waived: Firefox/WebKit unavailable, five stale
visual baselines, and the Review Focus walk covered by automated equivalents
rather than a separate human pass. Full evidence:
`docs/test-report-2026-11-08-ui-v3.md`.

## v2.3 — My decks, rebuilt as one boxed tree

Before: folders were a chip row above a stack of full-width deck cards. With a
few decks the page grew a card per deck, folders and decks looked like the same
kind of object, and nothing showed which decks lived in which folder.

| ID | Sev | Location | Symptom | Root cause | Fix |
| --- | --- | --- | --- | --- | --- |
| R1 | high | `components/DeckLibrary.tsx` (new) | folders and decks were visually indistinguishable, and a folder's contents were only reachable by filtering | the section rendered a flat list plus filter chips, so hierarchy existed in the data but never on screen | one glass box: a folder is a header row, its decks are indented rows nested underneath |
| R2 | high | `app/(tabs)/home.tsx` | the page grew one large card per deck | every deck was its own `GlassCard` | five rows now share one pane, with 58px rows instead of 100px cards |
| R3 | med | `components/DeckLibrary.tsx` | a folder's contents could not be hidden, and an empty folder showed nothing | no expand/collapse state, no empty state | folders are expandable (`aria-expanded`) and keep their decks visible by default; an empty folder says how to fill it |
| R4 | med | `components/DeckLibrary.tsx` | decks with no folder had no home in the new tree | grouping only knew folders | an “Unfiled” group collects them, so no deck is ever hidden |
| R5 | low | `app/(tabs)/home.tsx` | the section was called “Decks” while the sheet was called “Folders” | two names for one concept | both read **My decks** / **Folders** |

Measured after the rebuild: home at 390 and 1280 px renders the tree inside a
single pane, folder headers are **58px** tall, the accessibility tree reads
`button "Folder German A2" [expanded]` → `group "Decks in German A2"` → deck,
and the folder sheet still creates, counts and deletes folders.

Verified: `npx tsc --noEmit` 0 · `npm run check:design` clean (65 files) ·
`npm test` 41/41 · `node scripts/smoke-folders.mjs` **15/15** ·
`npx playwright test` **16 passed** (visual baselines regenerated for the new
layout) · `node scripts/audit.mjs --quick` **0 axe, 0 small targets, 0 overflow,
0 console errors, type 20 → 40 px**.

## v2.2.1 — What a screen reader actually reads on Home

Reported symptom: the accessibility tree of Home read a stray `+` before the
deck name, `--------` runs between rows, three bare words (`Bio`, `Chimi`,
`English`) with no context, no way to tell which filter was on, and `Decks 1`
merged into one anonymous line.

| ID | Sev | Location | Symptom | Root cause | Fix |
| --- | --- | --- | --- | --- | --- |
| S1 | high | every icon call site (34 files) | glyph characters inside accessible names: `"\uE794 Schritt Plus Neu A2/B1 …"`, `"\uE08C Memora"`, `"+ Schritt …"` | an icon font renders its glyph as a text node in a private-use code point, so it joins the surrounding name and breaks WCAG 2.5.3 | `components/Icon.tsx` wraps `MaterialIcons` with `aria-hidden`; all 34 imports point at it |
| S2 | high | `components/Chip.tsx` | `button "Bio"` — no idea it is a folder, and no indication of which chip is active | the chip's own name was the bare label, and react-native-web does not expose `accessibilityState.selected` on a button | `aria-pressed={active}` + an `accessibilityLabel` that contains the visible text (`Folder Bio`, `All decks`) |
| S3 | med | `app/(tabs)/home.tsx` | five unrelated buttons where one filter set belongs | chips were not grouped | `role="group"` + `aria-label="Filter decks by folder"` |
| S4 | med | `components/SectionHeader.tsx` | `text: Decks 1` — the section label and its count collapsed into one anonymous run, with nothing to navigate by | the label was a styled div | `headingLevel={2}`, so it is `heading "Decks"` and the count reads separately |

Verified on a rebuilt bundle: `npx tsc --noEmit` 0 · `npm run check:design` clean
(64 files) · `npm test` 41/41 · Home aria snapshot now reads
`heading "Decks"`, `group "Filter decks by folder"`, `button "Folder Bio"`,
`button "All decks" [pressed]` · axe **none** on Home with folders present.

## v2.2 — Deck folders

A folder groups decks for browsing. It is a *label*, not a container: filing a
deck changes only `Deck.folderId`, so no card, schedule, streak or review is
touched, and deleting a folder only unfiles its decks.

### Added

- `data/folders.ts` — pure helpers (normalise, create, rename, remove, detach,
  group) so the store and the screens agree on what a valid folder is.
- `data/folders.test.ts` — 9 unit tests: whitespace/trimming and the 40-char cap,
  empty names, case-insensitive duplicates, rename clashes vs. no-ops, unfiling
  without touching unrelated decks, archived decks excluded from counts, folder
  order preserved with unfiled decks last, empty folders still visible.
- `data/repository.ts` — `loadFolders` / `saveFolders` (`memory:folders`), so a
  folder survives a reload even while it is empty.
- Store: `folders`, `addFolder`, `renameFolder`, `deleteFolder`, `setDeckFolder`.
- Home: a **Folders** action in the Decks header opens a sheet to create a folder
  (live duplicate/empty validation), see how many decks each holds and delete
  one; a chip row (All + one per folder) filters the list, with an empty-folder
  state that points at the deck’s own sheet.
- Deck screen: **Move to folder** in the options sheet, including “No folder”.
- `scripts/smoke-folders.mjs` — 13 browser checks covering create, duplicate
  rejection, filing, filtering, chip height, folder deletion, deck survival,
  axe on the sheet, 390/320px overflow and console errors.

### Fixed while building it

- `BottomSheetModal`: the dimmed backdrop was a plain `div` carrying
  `aria-label`, so axe reported `aria-prohibited-attr` on every open sheet and
  keyboard users had no way to dismiss one. The backdrop is now decoration and
  the panel header owns a 44px **Close sheet** button.

### Verified

`npx tsc --noEmit` 0 · `npm run check:design` clean (63 files) · `npm test`
**41 pass / 0 fail** · `node scripts/smoke-folders.mjs` **13/13** ·
`npx playwright test` **16 passed** (axe + visual baselines regenerated for the
new chip row) · `node scripts/audit.mjs --quick` **0 axe, 0 small targets, 0
overflow, 0 console errors** across all nine routes.

## v2.1 — Accessibility, rendering and interaction audit

A measured pass over the running app (Playwright + axe-core + PerformanceObserver,
52 page×viewport combinations at 320/375/768/1024/1440 px in light and dark
preference, reduced-motion on/off, 200% text zoom, keyboard tab-through).
The full issue table, root causes and before/after metrics are in
`audit/REPORT.md`; the raw machine output is `audit/report.json`.

### Fixed

- **Toggles announced nothing.** `role="switch"` was rendered without
  `aria-checked` (react-native-web drops `accessibilityState.checked`), which axe
  rated critical on both settings switches. The state is now an explicit
  `aria-checked` attribute as well.
- **276 controls were smaller than 44×44.** `hitSlop` is ignored on the web, so
  icon buttons (38), deck options (32), chips and segments (36), inline links
  (20) and the card speaker (38) were all under the WCAG 2.5.8 minimum. Every
  control now lays out a 44px press box (`heights.hit`) while keeping its drawn
  size.
- **Tertiary captions failed contrast** (axe, 22 nodes; 3.88:1 on a raised tile).
  `outline` was raised to `#8B97A9` (≈6.5:1 on ink) and small text on raised
  tiles uses the `muted` tone.
- **Keyboard focus was invisible.** There was no `:focus-visible` rule and the
  search field removed its outline. Focus now draws a 2px accent ring (colour
  resolved from the palette via Tailwind `theme()`), inside the box so a clipped
  pane cannot hide it.
- **200% text zoom did nothing.** The type scale was in `px`. It is now `rem`
  (`tailwind.config.js`) with NativeWind `inlineRem: 16`, so the web scales and
  native sizes are unchanged.
- **A button inside a button.** `DeckCard` wrapped its save `IconButton`, which
  Chrome reported as invalid HTML and axe as `nested-interactive`. The pane is a
  plain view with an overlay "open" button and the save control as its sibling.
- **Accessible names contradicted the screen.** Hand-written labels that omitted
  the visible subtitle, meta line or badge produced 72
  `label-content-name-mismatch` nodes; controls are now named by their content.
- **No landmark and no headings.** One `role="main"` on the app shell (the tab
  capsule renders outside every screen) removed 316 `region` nodes and the
  missing-main failures; `AppText` gained `headingLevel` for real headings.
- **Horizontal rails were unreachable by keyboard** (profile badges, library
  chips, deck picker): `focusable` added.
- **Unknown routes** rendered Expo Router's raw dev sitemap; `app/+not-found.tsx`
  now serves a branded screen inside the app shell.
- **A 3px horizontal overflow during the splash dissolve**: the exit scaled a
  full-screen layer to `1.02`; the exit is now opacity-only, and the shell clips
  decoration.
- **`color-scheme: dark`** is declared, so UA scrollbars, controls and the
  overscroll area match the ink canvas instead of flashing white.
- **`tsc --noEmit` is clean** (4 pre-existing errors in the tab bar and one
  `ColorValue` narrowing).

### Added

- `scripts/audit.mjs` — reproducible audit harness (axe, overflow, touch targets,
  focus visibility, LCP/CLS/long tasks, text zoom) writing `audit/report.json` and
  per-viewport screenshots.
- `tests/e2e/a11y.spec.ts` — axe (WCAG 2.2 AA) per route, 44px targets, focus
  ring, text zoom, 320px overflow, dark/English/landmark shell.
- `tests/e2e/visual.spec.ts` — committed screenshot baselines at 390px and 1280px.
- Scripts: `npm run audit`, `npm run test:e2e`.

### Cross-browser (Firefox 157, WebKit 27.2, Chromium 156)

- **`-webkit-backdrop-filter` fallback added.** The frosted panes only emitted the
  unprefixed property, so Safari before 18 rendered them flat. `theme/tokens.ts`
  now writes both, standard last. No polyfill.
- New harness `scripts/cross-browser.mjs` runs axe (WCAG 2.2 AA), 320/1440 px
  overflow, the 44px target check, keyboard focus and a 200% zoom pass in all
  three engines: **18 measurements per engine** — 0 axe nodes, 0 small targets,
  0 overflow, 0 focus misses, 0 console errors, type 20 → 40 px on each.
- Measured feature support (via `CSS.supports` in-engine) recorded in
  `audit/REPORT.md`: `:focus-visible`, `color-scheme`, `backdrop-filter`, `rem`,
  `text-size-adjust`; container queries, `:has()`, `oklch()`, `light-dark()`, `dvh`,
  popover/`<dialog>` and view transitions are **not adopted**, and
  `scheduler.yield()` is unused (WebKit lacks it; measured TBT is 23–30 ms).
- The cross-browser pass now measures the **settled** UI (`reducedMotion:
  reduce`), not a frame of the entrance: one run sampled the deck's staggered
  reveal mid-flight and reported phantom contrast/target failures (4 + 2) in
  Chromium at 1440px, which re-measured as 0/0 once the transition finished. No
  style changed; the harness pins the state it evaluates.
- `scripts/reduced-motion.mjs` measures the preference instead of asserting it:
  with `reduce`, 0 nodes change between 80 ms and 1.28 s on all four animated
  routes; the `no-preference` control observes 9/6/16/7 nodes in motion.

### Verified

Cold start (server killed, restarted with `--clear`, bundle warmed):
`npx tsc --noEmit` **0** · `npm run check:design` **clean (62 files)** ·
`npm test` **32 pass / 0 fail** · `npx playwright test` **16 passed / 0 failed** ·
`node scripts/audit.mjs` **52 route×viewport: 0 axe, 0 small targets, 0 overflow,
0 focus misses, 0 console errors, zoom 20 → 40 px** ·
`node scripts/cross-browser.mjs` **Chromium + Firefox + WebKit: 0/0/0/0/0**.

### Not changed

`data/`, `store/` and `services/` logic; the dark-only identity (a light theme is
a design decision, not a defect); Lighthouse was not installed, so the same
signals were measured directly through the browser instead.

## v2 — Proportion + border reduction

Scope: refine the existing design language (no redesign). Two goals: every
element's size comes from a token and reads at the right proportion, and surfaces
are separated by fill and depth instead of outlines.

### Before (measured)

| Metric | Before | After |
| --- | --- | --- |
| Border references in `app/` + `components/` | **160** | **18** (−89%) |
| — `hairline*` colours | 100 | 7 |
| — `border-*` classes | 30 | 1 |
| — `borderWidth` | 14 | 1 |
| — `accentLine` | 6 | 2 |
| — rims | 10 | 7 |
| Arbitrary widths (`max-w-[…]`) | 8 | 0 |
| Raw icon sizes (`size={13/18/30}`) | 4 | 0 |

### Root causes → fixes

1. **Every surface drew its own outline.** `GlassCard` set `border-hairline`, then
   `IconButton`/`Chip`/`Pill`/tiles drew another inside it — border-in-border.
   → Fills now carry the depth scale, one perceptible step per level:
   `subtle .03 → inset .05 → tile .06 → control .075 → track .09`. Panes keep a
   single lit top rim and their shadow.
2. **Two borders per screen chrome.** The app bar had a bottom hairline and the
   study header had a hairline *plus* the progress rail.
   → App bar: fill only. Study: the progress rail is the only line under it.
3. **Page width was a literal in six places.** `max-w-[620px]` ×6 and
   `max-w-[420px]` were re-typed per screen.
   → `layout.contentMaxWidth` (620) and `layout.resultMaxWidth` (420) in
   `theme/palette.js`; every screen uses them, so desktop aligns by token.
4. **The study card stretched to fill the viewport**, leaving a large dead area.
   → `layout.cardMinHeight` / `cardMaxHeight` cap the card and the study screen
   centres it; the content determines the visual weight, not the window.
5. **Decorative numbers were inline.** Skeleton shimmer, chart size, badge column,
   splash mark, rating tile and quiz answer heights were magic numbers.
   → Promoted: `heights.ratingTile`, `heights.quizAnswer`, `heights.hit`,
   `layout.donut`, `layout.badgeColumn`, `layout.splashMark`, `layout.splashRail`,
   `layout.cardMeasure`, `layout.answerMeasure`, `spacing.legendIndent`,
   `spacing.cardPad`.

### Allowed borders that remain (18)

| Case | Where |
| --- | --- |
| Focus ring | `SearchBar` (1 `borderWidth`) |
| Radio dot | `RadioOptionCard` (selected/unselected ring) |
| Dashed frame | "Add learning step" and empty-state frames |
| Lit top rim | `GlassCard`, `Flashcard`, `CardStack`, `RatingButtonRow` (7 total) |
| Non-border lines | 1px decorative rules, the sheet grab handle, a scrollbar colour |

Unused tokens were deleted after the sweep: `colors.hairline`,
`colors.hairlineFaint`, `rims.faint`, `rims.strong`.

### Component changes (primitives first, screens inherit)

- **GlassCard**: no border; accent tone is a fill. Rim stays, default on.
- **Button**: variants are fills + shadow; `outline` = accent wash, no ring.
- **IconButton**: filled circle, 44px guaranteed hit target via `heights.hit`.
- **Chip / Pill / StatPill / AchievementBadge / DeckCard tile**: fills only.
- **SegmentedControl**: control-fill rail, no inner dividers, raised selection.
- **SearchBar / Field / RichTextField**: no resting outline (focus ring kept).
- **TopAppBar / SectionHeader / SettingsPlate ledger / LearningStepRow /
  SettingsNote / ListRow dividers**: rules removed; spacing and fills group.
- **BottomSheetModal**: no top edge line; glass + shadow + handle.
- **Tab capsule**: no ring; `shadow.floating`.
- **Flashcard / CardStack**: card has no border and one rim; the layers behind it
  are pure fills; the answer-state accent ring (a border) is gone.
- **QuizAnswer / RatingButtonRow**: resolution and rating read from tint + glyph,
  with the check/cross kept so colour is never the only signal.
- **Skeletons**: borderless and matched to the real components' dimensions.

### Verification

- `npm run check:design` → clean (60 files).
- `npx tsc --noEmit` → 0 errors.
- `npm test` → 32 passing, 0 failing.
- Re-counted border references: 160 → 18 (all in the allowed table).

### Assumptions

- The task's "KNOWN ISSUES TO FIX FIRST" section was left empty, so the audit's
  own findings (dead area in the study card, border-in-border, six page widths)
  were treated as the priority list.
- Native-only rendering (iOS/Android shadows, blur) was verified through tokens
  and types, not on a device; screenshots are web (react-native-web).
- `expo-audio` haptics/sound behaviour is untouched (out of scope: no
  `data/`, `store/` or `services/` logic was edited).
