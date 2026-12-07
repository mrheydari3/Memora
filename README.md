<h1 align="center">Memora 4.0.0</h1>

<p align="center">
  <strong>A local-first flashcard and spaced-repetition app for learning Persian.</strong><br />
  English UI, Persian RTL cards, a 6,080-word CEFR curriculum and FSRS-7 review.
</p>

<p align="center">
  <a href="https://memora-hazel-nine.vercel.app"><strong>Live app</strong></a>
  &nbsp;·&nbsp; <a href="#getting-started">Getting started</a>
  &nbsp;·&nbsp; <a href="#screenshots">Screenshots</a>
  &nbsp;·&nbsp; <a href="#documentation">Documentation</a>
</p>

Memora 4.0.0 is a web/PWA vocabulary course for English speakers learning
Persian. It runs entirely in the browser: there is no account, no server and no
cloud database. Your learning state lives in browser storage; clearing site data
removes it.

## What is in the app

| Area | What it does |
| --- | --- |
| **Home** | Recommends the next useful action: review due words, continue a lesson, resume a session or practise. |
| **Learn** | The A1–C1 path: 5 levels → 130 units → 508 lessons → 6,080 words, plus an offline dictionary. |
| **Review** | A scheduled FSRS-6 queue with reveal, Again/Hard/Good/Easy ratings and Results. |
| **Practice** | Nine unscored exercise modes. Practice never changes a review date. |
| **Profile** | Level progress, streak, statistics, achievements, saved words, difficult words and Settings. |

## Curriculum

The course is **English → Persian**. The bundled curriculum has **6,080 words**
across **A1–C1** and **508 lessons** in **130 units**:

| Level | Words | Lessons | Units |
| --- | ---: | ---: | ---: |
| A1 | 586 | 49 | 13 |
| A2 | 884 | 74 | 19 |
| B1 | 1,452 | 121 | 31 |
| B2 | 1,903 | 159 | 40 |
| C1 | 1,255 | 105 | 27 |
| **Total** | **6,080** | **508** | **130** |

Word ids are stable and level-scoped (`en-a1-0001` … `en-c1-1255`). Lessons are
sequential; a final lesson or unit may be shorter than 12 words or four lessons.
See [Curriculum](docs/curriculum.md) for the id scheme, word shape and search
normalisation.

## Scheduling

The app schedules with **FSRS-7** through **`ts-fsrs` 6.0.1**, behind the single
seam in `services/memory-engin/`. FSRS-6 (`ts-fsrs` 5.4.1, installed under the npm
alias `ts-fsrs-v5`) remains for the records the one-time migration could not
replay; no new code schedules through it.
See [Memory Engin 7.0](docs/memory-engin/README.md).

- Target retention: **0.90**
- Maximum interval: **36,500 days**
- Learning steps: **1m, 10m**; relearning: **10m**
- Ratings: **Again / Hard / Good / Easy**

Practice records exposure and mistakes but never calls FSRS. See
[Learning engine](docs/learning-engine.md) for the memory model, session
invariants, undo and Results.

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
- No account, network API or application server is required to learn.

See [Storage and v4 migration](docs/storage-v4-migration.md).

## Platform

**Web / PWA only.** Android is out of scope.

The production build is a static Expo web export. `worker.mjs` serves the assets
and returns the SPA document for extensionless navigation; it runs no
application code. PWA install and the optional service worker are available from
Settings.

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

Current checks on this tree after the 4.0 audit repair merged into `main`.

| Check | Command | Result |
| --- | --- | --- |
| Unit / domain | `npm test` | **582 / 582 passing** (+ 3 / 3 service-worker build) |
| Surfaces | `npm run test:surfaces` | **56 surfaces / 24/24 routes mapped**; 11/11 assertions |
| Browser | `npm run test:e2e` | **154 / 154** on Chromium |
| Production boot | `npm run test:boot` | **33 / 33** against the production export, production flow included |
| Cross-browser smoke | `playwright test --config playwright.cross-browser.config.ts` | **26 / 26** (Chromium 13 / WebKit 13, shell + statistics) |
| Design tokens | `npm run check:design` | **clean (72 files checked)** |
| Accessibility | axe in the route sweep | **0 violations in the axe route sweep** |

Chromium carries the full browser suite; the Chromium + WebKit smoke covers
navigation and statistics against the export. Firefox is out of scope for this
project. No native device, real screen-reader or throttled-network run is
claimed: physical iPhone 15 Pro / iOS Safari / installed-PWA checks are pending,
and they are tracked in `docs/stability/`.

## Getting started

Requires **Node.js >= 24.0.0** and npm with the committed lockfile. The version
is forced by the pinned `ts-fsrs` 6.0.1, whose `engines` field declares
`node >= 24.0.0`; the legacy 5.4.1 alias runs on it unchanged. Chromium is
needed for the Playwright suites.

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
npm run check:design
npm run test:e2e
npm run test:boot
```

Prepare the upload bundle:

```bash
npm run deploy:prepare
```

## Documentation

- [Architecture](docs/architecture.md)
- [Curriculum](docs/curriculum.md)
- [Learning engine](docs/learning-engine.md)
- [Testing](docs/testing.md)
- [Deployment](docs/deployment.md)
- [Design system — Nocturne Focus](docs/design-system.md)
- [Storage and v4 migration](docs/storage-v4-migration.md)
- [Navigation](docs/navigation-v4.md)
- [Final report](docs/audit/final-report.md)
- [Release gate](docs/release-gate.md)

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
session design. See [Design system](docs/design-system.md).

## License and content

See [LICENSE](LICENSE). The current Persian glosses and example sentences come
from the bundled b-amooz pack and are provisional; the curriculum content will be
rewritten and edited. See [Release gate](docs/release-gate.md).
