<h1 align="center">Memora 4.2.0</h1>

<p align="center">
  <strong>A local-first flashcard and spaced-repetition app for learning Persian.</strong><br />
  English UI, Persian RTL cards, a 5,746-card CEFR curriculum and FSRS-7 review.
</p>

<p align="center">
  <a href="https://memora-hazel-nine.vercel.app"><strong>Live app</strong></a>
  &nbsp;·&nbsp; <a href="#getting-started">Getting started</a>
  &nbsp;·&nbsp; <a href="#screenshots">Screenshots</a>
  &nbsp;·&nbsp; <a href="#documentation">Documentation</a>
</p>

Memora 4.2.0 is a web/PWA vocabulary course for English speakers learning
Persian. It runs entirely in the browser: there is no account, no server and no
cloud database. Your learning state lives in browser storage; clearing site data
removes it. The scheduler is **Memory Engin 7.0.0** (FSRS-7); the app and the
engine have separate versions.

4.2.0 is a stabilisation release. It has no new screens, no new modes and no
design changes. It makes the app smaller and the launch cheaper, and it writes
down what it measured.

## What is in the app

| Area | What it does |
| --- | --- |
| **Home** | Recommends the next useful action: review due words, continue a lesson, resume a session or practise. |
| **Learn** | The A1–C1 path: 5 levels → 122 units → 481 lessons → 5,746 cards, plus an offline dictionary. |
| **Review** | A scheduled FSRS-7 queue with reveal, Again/Hard/Good/Easy ratings and Results. |
| **Practice** | Nine unscored exercise modes. Practice never changes a review date. |
| **Profile** | Level progress, streak, statistics, achievements, saved words, difficult words and Settings. |

## Curriculum

The course is **English → Persian**. The shipped pack has **5,746 cards** across
**A1–C1**, arranged in **481 lessons** inside **122 units**:

| Level | Cards | Lessons | Units | Word ids |
| --- | ---: | ---: | ---: | --- |
| A1 | 929 | 78 | 20 | `en-a1-0001` … `en-a1-0929` |
| A2 | 884 | 74 | 19 | `en-a2-0001` … `en-a2-0884` |
| B1 | 856 | 72 | 18 | `en-b1-0001` … `en-b1-0856` |
| B2 | 1,536 | 128 | 32 | `en-b2-0001` … `en-b2-1536` |
| C1 | 1,541 | 129 | 33 | `en-c1-0001` … `en-c1-1541` |
| **Total** | **5,746** | **481** | **122** |  |

Lessons are sequential; a final lesson or unit may be shorter than 12 cards or
four lessons. See [Curriculum](docs/curriculum.md) for the id scheme, card shape
and search normalisation.

### The ids never change

A card id stays with its card for ever: never renumbered, never reused, never
moved to another level label. `en-a1-0001` is the same word today as it was at
the 4.0 content cut, so a saved card, its FSRS state, its review log and a
bookmark keep pointing at the same word after any upgrade. A retired number is
never given to another card; a gap in the range is allowed, a collision is not.

Three tests make that a fact and not a promise:

- `data/englishVocab/freeze.test.ts` pins the id fingerprint
  (`7b64c35e…`), the per-level counts above, 481 lessons and 122 units;
- the same test pins the **pack hash** (`c46a69e2…`), the SHA-256 the resource
  build writes into `/content/v2/manifest.json`, so the cards the app composes
  are byte-for-byte the cards it ships;
- `data/englishVocab/grammar.test.ts` re-derives every example sentence and
  every word span from the card's own text, so a card that drifts from its
  content fails the build.

A failing freeze or grammar test means the change is wrong. The constants are
updated only with a deliberate content release.

### The content format is lossless

The shipped vocabulary is packed, and unpacking gives back exactly what was
packed:

| Layer | Form | Where |
| --- | --- | --- |
| Card data | one module per CEFR level, assembled from that level's own base, example and gloss slices | `data/englishVocab/levels/` |
| Stored word spans | one string per level, cards in curriculum order, each card `<role letter><start>,<end>` per example (`n46,49 v0,3`) | `data/englishVocab/grammar.ts` |
| Stored row in memory | `{ spans }` and nothing else; the badge reads `spans[0]`, so there is no second copy to disagree with | `data/englishVocab/grammarPack.ts` |
| Delivered card | `/content/v2/<level>/<range>.json`, the exact JSON the pack hash covers | `scripts/ace-content.mjs` |

`grammarPack.ts` is the only place that knows the role letters, and it throws on
a letter or a range it does not accept instead of falling back to a colour.
`grammarPack.test.ts` proves that every role survives pack → unpack → pack, and
that all 5,746 shipped entries round-trip; `grammar.test.ts` proves the unpacked
spans still match each sentence. Nothing is lost, and no id, gloss or example
changes when the format does.

## Scheduling

Memora schedules with **FSRS-7** through **`ts-fsrs` 6.0.1** (Memory Engin
**7.0.0**). FSRS-7 is the default on a new install: an empty library needs no
marker to be on it, the scheduler loads when the first session starts, and the
marker is written with the first saved answer. Settings reads **New scheduler —
On** from day one, without a tap. FSRS-6 (`ts-fsrs` 5.4.1, installed under the
npm alias `ts-fsrs-v5`) remains for the records the one-time migration could not
replay; no new code schedules through it.
See [Memory Engin 7.0](docs/memory-engin/README.md).

An existing library is moved once, at launch, by replaying each word's stored
answers through the official scheduler:

- **every word or none.** A library with even one word that cannot be rebuilt
  from its answers is left exactly as it was, and the notice says why;
- due dates, counters, review rows, lessons and bookmarks are preserved; only
  the model state of each word is re-derived;
- an FSRS-6 stability is never converted into FSRS-7 state. A word whose
  answers cannot be replayed keeps its FSRS-6 record and is labelled as such.

Settings → Memory engine → **Return to the previous scheduler** restores the
copy saved before the switch and says how many answers given since are not in
it. That choice is stored with the library and honoured at launch: Memora does
not migrate the library back on the next reload. Switching to the new scheduler
again clears it.

- Desired retention: **0.90**
- Maximum interval: **36,500 days**
- Learning steps: **1m, 10m**; relearning: **10m**; graduating interval **1 day**
- Short-term scheduling and fuzz: **on**; the model overriding the steps: **off**
- Ratings: **Again / Hard / Good / Easy**

Practice records exposure and mistakes but never calls the scheduler. See
[Learning engine](docs/learning-engine.md).

## Practice modes

The nine modes are **Quick Recall**, **Reverse Recall**, **Spelling**,
**Listening**, **Word Matching**, **Fill in the Blank**, **Speed Challenge**,
**Difficult Words** and **Mixed Practice**. They are defined in
`app/(tabs)/practice.tsx` and exercised through the real runner in
`tests/e2e/practice.spec.ts`.

## Storage

Memora is local-first.

- One versioned root: **`memory:v4:root`**.
- Large learning state is written in **100-record memory/review chunks** with an
  atomic temp-root swap.
- Migration writes a **verified v3 backup** before creating the v4 root. Under
  quota pressure the save path **prunes that backup and retries once**; if
  storage is still unavailable, the session continues in memory behind a quiet
  notice.
- The engine marker and an explicit return to the previous scheduler are fields
  on the same root, so both survive a reload with the library they describe.
- No account, network API or application server is required to learn.

See [Storage and v4 migration](docs/storage-v4-migration.md).

## Offline content, and what the device holds

The app shell is one export. The cards are separate files:
`/content/v2/manifest.json` names the current pack, and each level is a set of
`/content/v2/<level>/<range>.json` ranges.

- The device keeps **100 cards** in its IndexedDB card store — the cards the
  open lesson is teaching from, filled from the idle queue when the app is
  online. The store is a working set, not a copy of the course.
- Turning the offline cache on precaches the app shell **and** the five level
  chunks, because a level chunk is a boot script: a cold offline start needs it
  before a card can show.
- The manifest, the shell and the runtime cache are separate, and the learning
  state is never in any of them.

### The Offline & install chapter in Settings

Settings → **Data → Offline & install** is one chapter inside the existing page.
It has no new screen and no new route.

| Row | What it says |
| --- | --- |
| Words ready offline | the card store's own count — `100` · "27 KB in the card store on this device" |
| Space used | measured bytes, and the room left — `5.6 MB` · "Room left: 10 GB" |
| Persistent storage | `On`, `Off` or `Unknown`, asked once per page life, never retried in the background |
| Reclaimed | one quiet line, only when something was reclaimed — "Reclaimed 339 KB so far: 1 sweep, 98 words and 1 content pack removed." |
| Free space now | the one control |

**Free space now** asks once before it acts, then removes only what it can
download again: the runtime cache, content generations no current manifest
names, and card records the open session is not teaching from. It never removes
the app shell, the manifest cache, the current content generation, a card the
open session uses, or any learning record. A partial failure reports what it did
free and never claims more. The full state table and the wording are in
[Phase 9 — the offline section in Settings](docs/ace/09-offline-settings.md).

## Platform and offline

**Web / PWA only.** Android is out of scope.

The production build is a static Expo web export. The live build is on
**Vercel**: `vercel.json` rewrites extensionless navigations to `index.html`, so
a deep link or a refresh resolves. `worker.mjs` is the equivalent contract for
self-hosting. Neither runs application code.

Offline support is an opt-in switch: Settings → Offline & install → **Offline
cache** (off by default). When it is on, the service worker precaches the app
shell and keeps the **80** most recently used runtime responses. With no
network:

- `/home`, `/review`, `/settings` and every other in-app URL reload from the
  cached shell; the SPA resolves the route itself, whether the page was opened
  as a document before or reached with an in-app tap;
- a URL that is not an app route (for example a file path) shows the honest
  offline page instead of a blank screen;
- the cache and the learning data are separate: turning the cache off removes
  only Memora-owned caches, never progress stored in browser storage.

The same screen installs the PWA. On iPhone, Safari's Share → **Add to Home
Screen** opens the standalone app, and the installed window honours the
safe-area insets. Clearing site data removes the progress.

## Performance

Measured on the production export with `scripts/perf-baseline.mjs`, Chromium,
warm start (service worker on, one run to warm), two runs:

| Metric | 4.0.0 (`main` before the trim) | **4.2.0** |
| --- | ---: | ---: |
| Entry chunk, gzip | 916,867 B | **543,671 B** |
| Entry chunk, raw | 3,412,545 B | **2,014,822 B** |
| **Cards in the entry chunk** | 5,746 | **0** |
| All JS, gzip | 961,782 B | **969,312 B** |
| Level chunks, gzip | — | a1 48,733 · a2 52,433 · b1 53,255 · b2 104,163 · c1 115,083 |
| Warm requests, network | 0 of 13 | **0 of 17–18** |
| Shell cache | 20 / 5,035,128 B | **25 / 5,037,906 B** |
| Learning state after the seed | 1,785,113 B | **1,785,113 B** (byte-identical) |

The entry chunk carried every card, so each launch parsed the whole vocabulary
before it could paint. It now carries none: each CEFR level is its own chunk,
loaded by one boot step, and all JS together is 7.5 KB gzip heavier than before
because five files repeat some ids.

**The launch, split honestly.** The whole content path — five cache reads, five
chunk evaluations, the vocabulary, the curriculum, both stores, and the route's
first real text — is **309 ms** of work. The screen shows the app at 1,168–1,192
ms, because the launch layer then holds **416 ms** of paint grace and runs a
**449 ms** dissolve before it hands over. That hold is the launch design from
4.0, not work: the grace exists so a late reflow cannot be exposed. Warm start
does not follow bundle size (743 KB gzip measured 1.08 s, 940 KB measured 1.09
s), so 4.2.0 reports the split instead of claiming a single number. The
measurement and the phase-by-phase marks are in
[Phase 10b — the trim](docs/ace/10b-trim.md).

The one part of the trim that was **not** done is computing the word spans at
load: it would take the entry to about 517,000 B gzip, under the 540 KB floor the
size band sets, and the spans already ship in the card JSON the pack hash covers.
The reason is recorded with the numbers.

## Screenshots

Captured from the production export at **390×844** and **1440×900**, using the
repository's seeded v4 fixture. The data shown is sample progress, not a
personal account.

<p align="center">
  <img src="docs/readme/home-390.png" alt="Memora Home at 390 by 844, showing four words due for review" width="32%" />
  <img src="docs/readme/practice-390.png" alt="Memora Practice centre at 390 by 844, showing the practice mode picker" width="32%" />
  <img src="docs/readme/review-390.png" alt="Memora Review at 390 by 844, showing a revealed Persian card and FSRS ratings" width="32%" />
</p>

<details>
<summary><strong>Desktop screenshots · 1440×900</strong></summary>

<br />

<p align="center">
  <img src="docs/readme/home-1440.png" alt="Memora Home at 1440 by 900" width="100%" />
</p>
<p align="center">
  <img src="docs/readme/practice-1440.png" alt="Memora Practice centre at 1440 by 900" width="100%" />
</p>
<p align="center">
  <img src="docs/readme/review-1440.png" alt="Memora Review at 1440 by 900" width="100%" />
</p>

</details>

## Verification

Current checks on this tree. Each row was produced by the command beside it;
there is no separate expected table.

| Check | Command | Result |
| --- | --- | --- |
| Types | `npx tsc --noEmit` | clean |
| Unit / domain | `npm test` | **824 / 824 passing** (+ 5 / 5 service-worker build) |
| Surfaces | `npm run test:surfaces` | **11 / 11 passing** |
| Fixtures | `npm run test:fixtures` | **13 / 13 passing** |
| Engine suite | `npm run test:engine` | **169 / 169 passing** |
| Design tokens | `npm run check:design` | **clean (79 files checked)** |
| Production boot | `npm run test:boot` | **37 / 37 passing** against the production export |
| Browser (export) | `npm run test:e2e` with `BASE_URL` on `dist/` | **256 passed, 0 failed, 10 skipped** (the haptic lab is production-only) |
| Cross-browser smoke | `playwright test --config playwright.cross-browser.config.ts` | Chromium + WebKit |
| Content freeze | `npm test` (`freeze.test.ts`) | id fingerprint `7b64c35e…` and pack hash `c46a69e2…` unchanged |

CI runs the same set on every pull request: typecheck, unit, engine integrity,
memory engine, storage and concurrency, design tokens, surfaces and fixtures,
production build, the browser suite on the dev server and on the export, boot and
offline, and a cross-browser smoke — 12 required checks.

**Known red, recorded honestly.** Three items are written down in
[`docs/e2e-known-red.md`](docs/e2e-known-red.md) and none of them is hidden by a
skip or a weaker assertion:

- the **practice choice layout spec** (`practice.spec.ts:446`) can fail when a
  long gloss is drawn into the four answer tiles: the tiles must be equal height,
  and a gloss that wraps while the others do not breaks that law by
  construction. It passed 5/5 alone on the R5 content and in three full export
  runs, and the entry stays because the cause is a draw, not a fixed case;
- the **four scheduler-activation specs** (`phase9-activation.spec.ts`) were red
  on `main` when they were recorded; the export suite is now 256/0 with them in
  it, and the entry is kept until the surface that broke them has its own test;
- a **`/session` asset 404** appears as one console error per engine in the
  cross-browser run. `pageErrors` and `failedRequests` are empty and axe passes,
  so it is a missing asset reference, not a broken page.

No native device, real screen-reader or throttled-network run is claimed:
physical iPhone 15 Pro / iOS Safari / installed-PWA checks are pending, and they
are tracked in `docs/stability/`.

## Getting started

Requires **Node.js >= 24.0.0** and npm with the committed lockfile. The version
is forced by the pinned `ts-fsrs` 6.0.1, whose `engines` field declares
`node >= 24.0.0`; the legacy 5.4.1 alias runs on it unchanged. Chromium is
needed for the Playwright suites.

The app runs **Expo SDK 58** (`expo ~58.0.22`) with **React Native 0.88.1**,
**React 19.3.0** and **expo-router ~58.0.29**.

```bash
npm ci
npm run web
```

Open <http://localhost:8081>. Expo chooses the next free port if 8081 is busy.

Build and inspect the production export:

```bash
npm run build:web
npm run serve:dist
```

`build:web` writes `dist/`; `serve:dist` serves it at
<http://127.0.0.1:3107> with SPA fallback.

Run the checks:

```bash
npx tsc --noEmit
npm test
npm run test:surfaces
npm run test:fixtures
npm run test:engine
npm run check:design
npm run build:web
npm run test:boot
npm run test:e2e
```

The boot and export suites start their own servers, so the ports they use
(3111, 3113 and 3107) must be free. A run that answers with a stale `dist` shows
a content pack hash you did not build: check the hash before you read a red
result as a defect.

Measure the launch:

```bash
node --import ./scripts/ts-resolve.mjs scripts/perf-baseline.mjs
```

Prepare the upload bundle:

```bash
npm run deploy:prepare
```

## Documentation

- [Architecture](docs/architecture.md)
- [Curriculum](docs/curriculum.md)
- [Learning engine](docs/learning-engine.md)
- [Memory Engin 7.0](docs/memory-engin/README.md)
- [Testing](docs/testing.md)
- [Deployment](docs/deployment.md)
- [Release gate](docs/release-gate.md)
- [Design system — Nocturne Focus](docs/design-system.md)
- [Storage and v4 migration](docs/storage-v4-migration.md)
- [Navigation](docs/navigation-v4.md)
- [iOS PWA button haptics](docs/ios-pwa-button-haptics.md)
- [Phase 10b — the trim](docs/ace/10b-trim.md)
- [e2e specs that are red or flaky](docs/e2e-known-red.md)

### Audit and repair

The 4.0 audit and repair ran on `repair/v4-audit` and is merged into `main`.
The register closed at 34 fixed, 1 intentional, 1 not reproducible and 0
conditional-open:

- [Repository audit](docs/audit/repository-audit.md)
- [Bug register](docs/audit/bug-register.md)
- [Repair plan](docs/audit/repair-plan.md)
- [Regression report](docs/audit/regression-report.md)
- [Performance report](docs/audit/performance-report.md)
- [Final report](docs/audit/final-report.md)
- [Release readiness](docs/audit/release-readiness.md)

## Design

**Nocturne Focus** is the visual language: an ink canvas, one blue accent,
surfaces separated by fill and depth rather than decorative borders, and a
single palette source. The centred, full-height choice layout is part of the
session design. The launch layer — the paint grace and the dissolve — is part of
that design too, and 4.2.0 did not change it. See
[Design system](docs/design-system.md).

## License and content

See [LICENSE](LICENSE). The current Persian glosses and example sentences come
from the bundled b-amooz pack and are provisional; the curriculum content will be
rewritten and edited. See [Release gate](docs/release-gate.md).
