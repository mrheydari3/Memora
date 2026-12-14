# Memora

[English](README.md) · [Deutsch](README.de.md) · [فارسی](README.fa.md)

![Version 5.1.0](https://img.shields.io/badge/version-5.1.0-blue)
![Memory 7 engine 7.0.0](https://img.shields.io/badge/engine-7.0.0-blue)
![Licence MIT](https://img.shields.io/badge/licence-MIT-green)

Memora is an offline-first English-to-Persian vocabulary app for Iranian learners
of English. It runs as a web app that installs on the phone, and it works with no
account and no network. Your learning state lives in the browser on that device.

There is no server behind it. The whole course, the scheduler and your progress
are files and code on the device.

| Part | Version | What it does |
| --- | --- | --- |
| App | **5.1.0** | The four screens: Today, Learn, Practice, You |
| Memory 7 engine | **7.0.0** | Schedules each card with FSRS-7 |
| Interaction Engine | **1.1.0** | Motion, colour and the touch feedback rules |

## Verification — 5.1.0

Eleven checks run on this branch, and all eleven pass:

| Check | Result |
| --- | --- |
| `tsc --noEmit` | 0 errors |
| `npm test` | 809 unit tests |
| `npm run test:engine` | 163 engine tests |
| `npm run test:surfaces` | 16 |
| `npm run test:fixtures` | 13 |
| `npm run check:design` | clean |
| `npm run build:web` | exit 0 |
| `npm run test:boot` | 37 |
| `stage-c-sweep` | 25 |
| `npm run test:e2e` | 346 |
| cross-browser, Chromium and WebKit | 658 (329 each, 0 failed) |

Two budgets are measured on the whole shipped pack (5,746 words, 11,492
ledger rows):

| Measure | Value |
| --- | --- |
| bytes per ledger row | 124.9 B |
| bytes per answer | 114 B |
| free space at the 5 MiB floor | 211,638 B |
| answers of headroom at 80 a day | 1,925 (24.1 days) |

One budget is missed: `overview` takes 304 ms on a new state, against a
budget of 25 ms. The budget is not raised; the gap is open work.

## What the app does

Today recommends one action: review what is ready, continue the next lesson,
resume a session, or practise. Learn holds the A1–C1 path and an offline
dictionary. Words to review runs the queue, one press from Today. Practice has
nine unscored modes. You holds progress, statistics, achievements, saved and
difficult words, and Settings.

The interface is **Nocturne Focus**: an ink canvas, one blue accent, and surfaces
separated by tone rather than borders. The type is English; the cards are Persian
and read right to left.

## 5.0.0 — Mobile-first redesign

5.0.0 ships the plan in `docs/ui-redesign-5.0.md` in six phases. The Memory 7
engine, the storage keys, the v4 root, the curriculum, the logo and Nocturne Focus
are unchanged; what changes is what the four screens show and how a phone uses
them.

- **Today holds one decision.** The hero carries the review figure and one
  primary action. On a review day the bar carries one pill beside it, and nothing
  below the hero competes with either.
- **The session is one card, one dock.** Answering moves nothing. The exit names
  its outcome before it acts, and the keyboard lifts the shell so the field,
  **Check answer** and the verdict stay visible.
- **Four ratings, 2 × 2 at large text.** Each rating echoes the interval it
  writes, and **Undo** restores the card and the schedule.
- **The review is reachable.** The pill in the bar, the Today action and Learn's
  next lesson all start the same queue.
- **Dictionary, saved and difficult** are one shelf: a query survives a refresh
  through the URL, paging goes past 60, and a save shows one toast with one
  **Undo**.
- **Settings changes behaviour and manages the library.** Export names its file,
  a restore leaves a receipt, an engine switch runs a four-step rail, and a
  refused write says so in its own row with **Try again**.
- **Trust surfaces.** One install row on Today after the third session, one
  update bar above the dock with no reload during a session, a 404 that says
  "We can't find that page" with **Go to Today** and **Search words**, and a
  skeleton on `/` and `/library` while they redirect.

Phase 7 measured the release across 320, 390 and 430 px in Chromium and WebKit at
100 % and 200 % text, plus landscape and an offline cold start. The numbers, and
the four checks that need a real phone, are in `docs/release/5.0.0/README.md`.

## 4.5.0 — Stabilisation

4.5.0 fixes the four P0 defects of the 5.0 UI audit. Fixes only: the logo,
Nocturne Focus, the four destinations, the dock, the storage keys, the v4 root,
the scheduler and the curriculum are exactly as 4.4.4 left them, and nothing
migrates.

- **The exit names its outcome.** `/session`'s X is **End practice** (the run is
discarded, and the sheet says the result is not saved), **Pause review** or
**Pause lesson** (the work is kept, and Today then reads "Unfinished session · n
of m"). The sheet states the outcome before the tap that causes it; **Keep
going** returns to the same card.
- **The keyboard no longer covers the action.** On spelling and cloze steps the
shell is lifted by the keyboard's band from `visualViewport` while a field is in
use, so the field, **Check answer** and the verdict are all inside the visible
area.
- **A restore leaves a receipt.** Settings reloads onto
`/settings?restored=backup` and the reloaded page prints the word count, the
review count and the backup's date. **Dismiss** clears the receipt and the
marker. A failed restore names its reason and changes nothing.
- **Today scales with the reader's text.** The hero's review figure is a rem step
with a `clamp()` ceiling, so it grows at 200 % text instead of staying at 44 px;
at 320 × 700 with 200 % text the **Words to review** entry is on the first
screen, clear of the dock. At 100 % the page is unchanged.

## 4.4.4 — Stabilisation

4.4.4 closes the last open defect of the phase: **D-4.4, the undebounced
cross-tab adoption**. Nothing visible changed — the logo, Nocturne Focus, every
colour, type style and icon, the four destinations, the dock and every layout
are exactly as 4.4.3 left them — and no engine, scheduler, storage key,
curriculum or session rule moved.

- **One storage change now leads to one adoption per tab.** A commit announces
  itself twice: a `storage` event from the root write, and a channel message
  from the IndexedDB path. A burst of saves arrives as a burst of both, and
  every announcement used to run its own full read and hydration. Measured on
  the 4.4.3 subscription: **20 events caused 20 reads**. The subscription now
  gathers a burst for 50 ms and runs one read.
- **The read looks at the token first.** The stored root carries `revision` and
  `writerId`; when that pair is the one this tab already holds, the read stops
  before any chunk is hydrated. A root this tab has adopted is never adopted
  again.
- **A read in flight collects the next burst into one more read**, so no
  revision is missed and no burst piles up.
- The 4.4.3 storage commit path is untouched: a save still reuses the root it
  just wrote.

## 4.4.3 — Stabilisation

4.4.3 fixes the pipeline and the test harness. Nothing visible changed: the
logo, Nocturne Focus, every colour, type style, icon, the four destinations,
the dock and every desktop and phone layout are exactly as 4.4.2 left them, and
no engine, scheduler, storage key, curriculum or session rule moved.

- **The CI flake on `playwright install --with-deps` is gone.** Run 48420057506
  failed on `ubuntu-26.04` because six font packages in Playwright's dependency
  list have no candidate there. Every Playwright job now runs on `ubuntu-24.04`,
  refreshes the apt lists, retries the install step only, and keys the browser
  cache on the pinned Playwright version (1.64.1).
- **npm advisories: 6 moderate → 0.** Two `overrides` move the leaves instead of
  a breaking downgrade: minimatch 11.0.12 and css-what 8.1.0.
- **The eight recorded e2e reds are closed, none by a skipped or weakened
  test.** Five WebKit dock-gesture specs were driving touch through a
  Chromium-only protocol; they now use a native pointer and pass on both
  engines. Three specs assert development-only behaviour and now run only in the
  dev-server suite, with every assertion kept.
- **D-4.2 is fixed.** An answer no longer re-parses the root it just committed;
  it reuses it until a different root is stored. D-4.3 was already fixed in
  batch 7 and re-measures at 1.8 ms.

## 4.4.2 — Mobile Visual Harmony

4.4.2 is a refinement release for the phone: a screenshot-driven audit of every
mobile screen, and the sixteen defects it found. Nothing was redesigned. The
logo, Nocturne Focus, the Phosphor Duotone pack, the four destinations, the
floating dock and every desktop layout are exactly as 4.4.1 left them. No engine,
scheduler, storage key, curriculum or session rule changed, and no dependency,
colour, radius or type token was added.

- Settings lost its last v3 geometry and its clipped ledger labels.
- Three figures share one row on You, and the Statistics forecast reads 4 + 3.
- The four answer tiles fill the column between the prompt and the dock.
- One `h1` per screen, owned by the app bar.
- The duplicate sentences on Learn, Practice, Lesson, Word and Results are gone.
- One 28px rhythm between sections on the phone.

The wide layout was compared against 4.4.1 on all thirty routes at 1280×900: 0%
changed in Chromium and WebKit. The entry chunk is 2,008,675 bytes against
2,005,520, and startup, first paint and the session step are unchanged within
noise. The audit, the limits and the numbers are in
`docs/audit/mobile-visual-harmony.md`.

## 4.4.1 — Clear Path polish

4.4.1 is a small pass on top of 4.4.0, from the first hands-on use of it. Wording
and spacing only: no engine, no storage, no scoring and no schedule change, and
no new colour, radius or type token.

- The Review card lost both helper lines, under the card and under the rating
  buttons. The four buttons keep their intervals and their order.
- In a typed exercise the letter hint is semibold, so it reads as a hint and not
  as part of the Persian prompt.
- Quick Recall lost its "Answer recorded." line and gained a small timer beside
  the header title: the time on the current card, restarted per card.
- Settings lost the footer line about the version and JSON backups.
- The four rating buttons carry one quiet tint each — Again red, Hard amber,
  Good green, Easy violet — at the wash the palette already uses for a state
  fill. Labels, icons, intervals and the 56 px tile are unchanged.

## 4.4.0 — Clear Path

4.4.0 is a usability release. Same app, same identity: the logo, Nocturne Focus,
the dark palette, the accent, the type, the Liquid Glass surfaces and the Phosphor
duotone icons are untouched. No engine, content, storage key, schedule or
session rule changed.

- **Four places, not five.** Today, Learn, Practice, You. Review was never a
  place: Today's hero already showed the count and started the same review, so
  the tab is gone and `/review` is the "Words to review" page, one press from
  Today.
- **One action per screen.** Today is the day's action, then the goal, then one
  quiet row. The second "Continue your path" block, the repeated goal number,
  the due list that `/review` owns and the search field that the app bar opens
  are gone.
- **A Start button starts.** The level and unit lesson buttons opened the lesson
  page, which asked "Start lesson" again. They now start the session: three
  presses to today's lesson became two, and four to a named lesson became three.
- **Plainer words.** Coverage, scope, introduced, scheduled-by-FSRS, weakness and
  lapses are replaced with short concrete wording. The Persian glosses are
  untouched.

## 4.3.0 — Quiet Focus

4.3.0 is a presentation release. It changes how the screens look, not what the
app does: no engine, no content, no storage key and no schedule changed.

The same brand, palette, type and Liquid Glass chrome stay. What left is the
furniture around the learning: **Home** is one recommendation with one action
instead of a dashboard of nine panes; **Review** states the number once and keeps
its record on the Statistics page; **Practice** drops the decorative arrow on
every mode card; **Learn** draws a level as one row with one coverage figure;
**Profile** keeps personal progress and leaves the analysis to Statistics; a word
row no longer wears a state badge in a list that is already about that state; and
the session card carries one quiet state line instead of three pills.

Everything the owner asked to keep still works: 5,746 cards, frozen ids, FSRS-7,
offline start, launch timing, keyboard ratings, undo, session restoration, TTS,
fill-in-the-blank and typing, and every destination.

## The Memory 7 engine (7.0.0)

Memory 7 is the part that decides when you see a word again. It is a separate
piece of software from the app, with its own version, and it is the only thing
that writes a due date.

**It schedules with FSRS-7 through `ts-fsrs` 6.0.1.** FSRS is a free
spaced-repetition scheduler: it models a memory for each item and predicts when
that memory will need refreshing. Memora uses the seventh generation of that
model, unmodified, from the published library. An older library, `ts-fsrs`
5.4.1, is still installed under an alias for one purpose only: cards whose
stored answers could not be replayed keep their old record, are labelled as such,
and are never converted into FSRS-7 state.

**Each card carries its own memory state.** A card is not a counter. It stores
the word id, when it was introduced, when it was last rated, when it is due, its
review and lapse counts, and the model's own state: stability, difficulty,
whether it is learning, reviewing or relearning, the scheduled interval in days
and the current learning step. The record is deliberately narrower than the
library's card type, keeps every timestamp as an exact ISO string, and does not
import the library, so storage, screens and tests can read it without loading the
scheduler.

**Every review row records the model version.** A stored review event carries the
model identity that produced it: which engine, which model, which library build,
which weight checksum and which policy. A later model or a changed parameter set
therefore cannot silently rewrite a card that was already learned; the history
says what made each decision, and the ledger is the evidence while the memory
state, mastery and statistics are projections of it.

**The scheduler is deterministic, and a clock that jumps backwards cannot damage
a card.** Two tests (`tests/memory-engin/clock-skew.test.ts`) prove the case: when
the device clock steps back, the engine still previews and rates the card, and it
runs at the last review instant, never before it, so the record's own last review
never moves backwards and no card is reset. A due card stays ratable.

**Practice never reschedules a card.** Practice records that a word was seen,
whether the answer was right, and which mistakes were made. It never calls the
scheduler and never changes a due date, a stability or a state.

The policy is one fixed set of values in `services/memory/policy.ts`:

| Parameter | Value |
| --- | ---: |
| Desired retention | 90% |
| Maximum interval | 36,500 days |
| Learning steps | 1m, 10m |
| Relearning step | 10m |
| Graduating interval | 1 day |
| Short-term scheduling | on |
| Fuzz | on |
| Model overriding the steps | off |

Ratings are **Again** (1), **Hard** (2), **Good** (3) and **Easy** (4). A rating
is accepted only after the answer is revealed. A lesson answer maps correct to
Good and incorrect to Again; a scheduled review takes the learner's own rating.

A word is shown as **mastered** only when it is in the review state, its
stability is at least 21 days, and it has at least three successful reviews. That
is a recall signal, not a CEFR certificate.

### What is stable, and what is planned

Stable and covered by tests: the FSRS-7 adapter and its policy, the move of an
existing library to FSRS-7 (all words or none, replayed through the official
scheduler, due dates preserved, with a stored way back to the previous
scheduler), the per-record model stamp, the review ledger, the clock-skew clamp,
and the rule that practice never schedules.

Planned and **not started**: phases 11–16 in
[the memory plan](docs/memory/plan-phases-1-16.md) — the planner, the
adaptation and analysis layers, and the longer-term retention work. Nothing in
that list is described here as working, and no part of Memory 7 is claimed as
production-ready: it has tests and a research record, not a body of users.

The engine's ten test fixtures are fixed states (a fresh learner, a full
curriculum, a long history, a quota failure, a cross-tab conflict and others).
Each declares its record counts and a SHA-256 digest of its stored bytes, so a
silent change fails a test instead of surprising someone later.

Read more: [Memory Engin 7.0](docs/memory/README.md),
[why the engine has its own version](docs/memory/adr/0001-engine-versioning-independence.md),
[why FSRS-7](docs/memory/adr/0002-fsrs-7-adoption.md),
[how a library moves](docs/memory/adr/0003-replay-migration.md),
[the learning engine](docs/learning-engine.md).

## The Adaptive Cache Engine (4.2.0)

The Adaptive Cache Engine is the reason the app starts fast. It was the work of
4.2.0, and it changed how the content is delivered, not what it contains.

The vocabulary used to sit in the main JavaScript file, so every launch parsed
all 5,746 cards before it could paint. Now each CEFR level is its own file,
fetched by one boot step, and the app bundle holds no card text at all.

| Measure | 4.0.0 | 4.2.0 |
| --- | ---: | ---: |
| App bundle (entry chunk), gzip | 916,867 B | **543,671 B** |
| Cards inside the app bundle | 5,746 | **0** |
| Level files, gzip | — | 48,733 · 52,433 · 53,255 · 104,163 · 115,083 B |
| All JavaScript, gzip | 961,782 B | 969,312 B |
| Cards held on the device | 100 | **100** |
| Warm start, work | — | **309 ms** |
| Learning state after the seed | 1,785,113 B | **1,785,113 B** |

All JavaScript together is 7.5 KB gzip heavier than before, because five level
files each name their own word ids. The entry chunk — the file every launch must
parse first — is 373 KB gzip smaller.

The device keeps **at most 100 cards** in a local card store: the cards the open
lesson is teaching from. It is a working set, not a copy of the course.

**On the launch numbers, plainly.** 309 ms is the work: reading the cached
files, evaluating them, building the vocabulary and the curriculum, loading both
stores, and putting real text on the route. The screen then holds a paint grace
of 416 ms and runs a 449 ms dissolve before it hands over, so the app is fully
visible at 1,168–1,192 ms. That hold is the launch design, kept on purpose so a
late reflow cannot be exposed; it is not work, and it was not shortened to make a
number look better. The learning state after the seed is byte-identical to 4.0.0,
so nothing was lost or rewired to get here.

The one part of the trim that was **not** done: computing the word spans at load
instead of shipping them. It would take the entry chunk to about 517,000 B gzip,
below the 540 KB floor the size budget sets, and the spans already ship in the
card files. The measurement and the decision are in
[Phase 10b — the trim](docs/ace/10b-trim.md).

## The vocabulary

**5,746 cards across CEFR A1 to C1**, in 481 lessons inside 122 units:

| Level | Cards | Lessons | Units |
| --- | ---: | ---: | ---: |
| A1 | 929 | 78 | 20 |
| A2 | 884 | 74 | 19 |
| B1 | 856 | 72 | 18 |
| B2 | 1,536 | 128 | 32 |
| C1 | 1,541 | 129 | 33 |
| **Total** | **5,746** | **481** | **122** |

Every card holds a Persian gloss and **two English example sentences**. Each
example must contain a valid form of its headword, open with a capital and end
with a terminal mark; a build-time check re-derives every word span from the
sentence it belongs to and fails on drift.

**British English is the standard.** The rule is the European Commission's house
style (*English Style Guide*, August 2025, §3): *-ise*, *-our*, *-re*, *-yse*,
doubled *l* in *travelling* and *cancelled*, *licence* the noun and *practise*
the verb, and so on. The American form is **recorded as a variant on the entry
and never shown**, and one card never mixes the two forms: a card whose headword
is *colour* has no sentence that says *color*. The pass touched 159 cards and
changed 70 headwords; see [the spelling pass](docs/vocab/03-spelling.md).

**The ids never change.** A card id such as `en-a1-0001` stays with its card for
ever: never renumbered, never reused, never moved to another level label.
`data/englishVocab/freeze.test.ts` pins an id fingerprint, the per-level counts,
481 lessons, 122 units and a SHA-256 hash of the shipped content, so a change to
any card fails the build. This is what keeps a saved card, its memory state, its
review history and a bookmark pointing at the same word.

**The documented sources** are listed in
[the research record](docs/vocab/00-research.md):

- **b-amooz** (`lang.b-amooz.com` word lists, `dic.b-amooz.com` Persian senses
  and English examples) — where the words and the Persian meanings come from. It
  is the source of the content, but it is not a citable level authority.
- **The Oxford 3000 and Oxford 5000** (Oxford University Press) — the CEFR level
  of each headword. 2,966 rows match the Oxford 3000 and 1,993 the Oxford 5000.
- **The English Vocabulary Profile** (English Profile programme, Cambridge
  University Press) — levels a sense or a phrase. The site has no export, so a
  phrase whose entry could not be verified is marked as a gap, never guessed.
- **The CEFR Companion Volume** and **IATE** (the EU terminology base) — used for
  the level and the institutional check of the theme list.
- **Not used:** BNC2014 and SUBTLEX-UK frequency lists, because there is no
  licence for them here.

The Persian glosses and the example sentences are provisional. They come from the
bundled source and have not been through an editorial pass by native speakers.

## What Memora is not

- No backend, no accounts, no sign-in.
- No cloud sync. Progress does not leave the device.
- No analytics, no telemetry, no third-party scripts.
- No external AI or model APIs. The scheduler runs locally, from a fixed library.
- No paid infrastructure. It runs on a free tier.

It is also **research stage**. There are no users yet. Local data is dropped and
rebuilt when a storage format changes, rather than migrated: a format change can
cost a device its progress, and that is a known and accepted cost at this stage,
not a bug to report. Two of the same lane: the practice layout spec can fail when
a long gloss is drawn into the answer tiles, and one preview-cleanup spec is
contended on a busy local dev server. Both are written down, with evidence, in
[e2e specs that are red or flaky](docs/e2e-known-red.md).

## How to run it

You need **Node.js 24 or newer** and npm with the committed lockfile. Chromium is
needed for the browser tests. The app is Expo SDK 58 (`expo ~58.0.22`) with React
Native 0.88.1, React 19.3.0 and expo-router 58.

```bash
npm ci
npm run web          # http://localhost:8081
```

Build the production export and serve it:

```bash
npm run build:web    # writes dist/
npm run serve:dist   # http://127.0.0.1:3107
```

### Checks

| Gate | Command | Covers |
| --- | --- | --- |
| Types | `npx tsc --noEmit` | strict TypeScript over the whole tree |
| Unit | `npm test` | domain, storage, settings and content contracts |
| Engine | `npm run test:engine` | Memory 7: adapter, migration, ledger, clock, fixtures |
| Surfaces and fixtures | `npm run test:surfaces` and `npm run test:fixtures` | every route mapped; the seeded browser fixture |
| Design tokens | `npm run check:design` | one palette source, no stray colours |
| Production build | `npm run build:web` | the export and the content files |
| Boot and offline | `npm run test:boot` | the exported app cold and warm, worker and offline page |
| Browser, export | `BASE_URL=… npm run test:e2e` | Chromium against `dist/` |
| Cross-browser | `npx playwright test --config playwright.cross-browser.config.ts` | Chromium and WebKit; Firefox is out of scope |

Last measured on the 4.5.1 tree: unit **839 + 5 passing**, engine **169**,
surfaces **11**, fixtures **13**, design **clean (81 files)**, boot **37**, dev-server
suite **279 passed / 0 failed**, export subset **130 passed**, Chromium + WebKit
together **556 passed / 0 failed / 20 skipped**. CI runs the same set on every pull
request, with the production build, the boot job and the cross-browser audit
included.

## Documentation

All of it lives under [`docs/`](docs/).

- [Architecture](docs/architecture.md)
- [Curriculum](docs/curriculum.md)
- [Learning engine](docs/learning-engine.md)
- [Memory Engin 7.0](docs/memory/README.md)
- [The vocabulary research](docs/vocab/00-research.md)
- [The British spelling pass](docs/vocab/03-spelling.md)
- [Phase 10b — the trim](docs/ace/10b-trim.md)
- [The offline section in Settings](docs/ace/09-offline-settings.md)
- [Testing](docs/testing.md)
- [Deployment](docs/deployment.md)
- [Release gate](docs/release-gate.md)
- [Design system — Nocturne Focus](docs/design-system.md)
- [Storage and v4 migration](docs/storage-v4-migration.md)
- [Navigation](docs/navigation-v4.md)
- [Interaction Engine](docs/interaction-engine/05-architecture.md)
- [iOS PWA button haptics](docs/ios-pwa-button-haptics.md)
- [e2e specs that are red or flaky](docs/e2e-known-red.md)
- [The 4.0 audit and repair](docs/audit/final-report.md)

## Screenshots

Taken from the production export at 390×844 and 1440×900, with the repository's
seeded browser fixture. The progress in them is sample data.

<p align="center">
  <img src="docs/readme/home-390.png" alt="Home at 390 by 844, showing four words due for review" width="32%" />
  <img src="docs/readme/practice-390.png" alt="Practice centre at 390 by 844" width="32%" />
  <img src="docs/readme/review-390.png" alt="Review at 390 by 844, showing a revealed Persian card" width="32%" />
</p>

<details>
<summary>Desktop, 1440×900</summary>

<br />

<p align="center">
  <img src="docs/readme/home-1440.png" alt="Home at 1440 by 900" width="100%" />
  <img src="docs/readme/practice-1440.png" alt="Practice centre at 1440 by 900" width="100%" />
  <img src="docs/readme/review-1440.png" alt="Review at 1440 by 900" width="100%" />
</p>

</details>

## Licence and content status

The code is [MIT licensed](LICENSE). The current Persian glosses and example
sentences come from the bundled b-amooz pack and are provisional; the course
content is being rewritten and edited. The rules for what may ship are in the
[release gate](docs/release-gate.md).
