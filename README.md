<h1 align="center">Memora 4.0</h1>

<p align="center">
  <strong>English → Persian, learned on purpose.</strong><br />
  A local-first vocabulary course built on a 6,080-word CEFR curriculum,
  FSRS-6 review and one honest record of what you have actually learned.
</p>

<p align="center">
  <a href="#run-locally">Quick start</a>
  &nbsp;·&nbsp; <a href="#product">Product</a>
  &nbsp;·&nbsp; <a href="#architecture">Architecture</a>
  &nbsp;·&nbsp; <a href="docs/audit/final-report.md">4.0 final report</a>
  &nbsp;·&nbsp; <a href="CHANGELOG.md">Changelog</a>
</p>

Memora is a **web-only, local-first** vocabulary app. It ships one course:
English words with Persian meanings. There is no account, no cloud sync and no
application server. Your learning state lives in browser storage and can be
exported as a backup.

Version **4.0.0** replaces the old deck/folder/study/quiz library with five
focused destinations:

| Tab | What it is for |
| --- | --- |
| **Home** | One recommended action for today: review due words, continue a lesson, resume an unfinished session or practise. |
| **Learn** | The A1–C1 path: five levels → 130 units → 508 lessons → 6,080 words, plus the offline dictionary. |
| **Review** | A scheduled FSRS-6 review queue with reveal, Again/Hard/Good/Easy ratings and Results. |
| **Practice** | Nine unscored exercise modes. Practice never changes a review date. |
| **Profile** | Level progress, streak, statistics, achievements, saved and difficult words, and Settings. |

## Run locally

Requires **Node.js 22.13+** and Chromium for browser verification.

```bash
npm ci
npm run web
```

Open <http://localhost:8081>. Expo picks the next free port if 8081 is busy.

Production-style static export:

```bash
npm run build:web
npm run serve:dist
```

`build:web` writes `dist/`; `serve:dist` serves it at
<http://127.0.0.1:3107> with SPA fallback.

### Seeded browser fixture

The Playwright suite installs a deterministic v4 root before the first app read,
so tests never depend on a personal browser. The fixture is
`tests/e2e/v4.ts`; `seedV4()` writes `memory:v4:root` and exposes the entire
learning state.

For manual inspection, print a seeded root and paste it into DevTools:

```bash
node --import ./scripts/ts-resolve.mjs --input-type=module -e \
  "import { buildV4Root } from './tests/e2e/v4.ts'; console.log(buildV4Root({ due: 4, overdue: 4 }))"
```

In the browser console:

```js
localStorage.setItem('memory:v4:root', '<paste the JSON here>');
location.reload();
```

The fixture uses only bundled curriculum ids. It can seed due/overdue words,
review history, an unfinished session, bookmarks, a last Result and an offline
state.

## Commands

```bash
npx tsc --noEmit          # TypeScript
npm test                  # domain/unit tests (node:test)
npm run test:surfaces     # route/surface parity manifest
npm run test:fixtures     # fixture contract
npm run check:design      # token guard
npm run test:e2e          # full Playwright suite, 4 workers
npm run build:web         # static web export
npm run deploy:prepare    # clean dist-deploy upload bundle
```

Against an already-running server:

```bash
BASE_URL=http://127.0.0.1:8082 npm run test:e2e
```

Playwright starts its own Expo server when `BASE_URL` is absent.

## Product

### The course

- **6,080 words**, five CEFR levels: A1, A2, B1, B2, C1.
- **508 lessons** of 12 words, grouped into **130 units** of four lessons.
-   Word ids are stable and level-scoped: `en-a1-0001` … `en-c1-1255`.
- Each word carries English, Persian and, where the source provides one, a real
  example sentence.
- Lessons are sequential because the bundled pack has no verified topic labels.
  A level's final lesson may hold fewer than 12 words.

See [docs/curriculum.md](docs/curriculum.md).

### Learning rules

- Lessons and scheduled reviews use **FSRS-6**. Practice records exposure and
  mistakes but never reschedules a word.
- The session denominator is fixed when the session is built. Reloading resumes
  the same step instead of restarting or growing the total.
- One answer can be credited once. Undo restores the exact prior memory state.
- Reviews are rated **Again / Hard / Good / Easy** only after the answer is
  revealed.
- The review log is the source of truth for streaks, accuracy and statistics.

See [docs/learning-engine.md](docs/learning-engine.md).

### Local-first and migration

- One versioned root: `memory:v4:root`; large learning state is saved in
  100-record progress chunks, with an atomic temp-root swap.
- If Safari storage is full or unavailable, the session keeps running in memory
  and a quiet notice says progress is not being saved.
- A v3 install is backed up first, cards included in 100-card chunks, then
  migrated without deleting the old keys.
- If verification fails, no v4 root is written and the legacy library remains
  untouched.
- Backup-first and rollback are described in
  [docs/storage-v4-migration.md](docs/storage-v4-migration.md).

There is no cloud service. Export a backup before clearing site data.

## Architecture

```mermaid
flowchart LR
  R["Expo Router<br/>app/"] --> V["v4 UI<br/>components/v4"]
  R --> S["Zustand<br/>useLearningStore<br/>useSettingsStore<br/>useInstallStore"]
  S --> E["Pure engines<br/>curriculum · session · memory · stats"]
  S --> ST["Storage adapter<br/>memory:v4:root"]
  M["v3 backup / migration<br/>services/storage"] --> ST
  WEB["Worker<br/>static assets + SPA fallback"] --> R
```

| Layer | Location | Responsibility |
| --- | --- | --- |
| Routes | `app/` | 22 routes: five tabs, level/unit/lesson/word, session/results, dictionary, profile drill-downs and settings. |
| UI | `components/v4/` | `V4Screen`, `Pane`, `AppText`, `Button`, `Row`, `Tag`, `Meter`, progress, skeletons. |
| State | `store/` | Hydration and writes; screens call store actions, not storage. |
| Engines | `services/engines/` | Curriculum, exercises, session state machine, memory/FSRS, Persian search, stats. |
| Storage | `services/storage/` | v4 root load/save; v3 snapshot, backup, migrate and rollback. |
| Design | `theme/` | Palette, tokens, the surviving v3 aliases and Tailwind bridge. |
| Delivery | `worker.mjs` | Serves static assets and the SPA document for extensionless navigations. |

There is no server-side application runtime. `worker.mjs` is an asset host with
SPA fallback only. See [docs/architecture.md](docs/architecture.md).

## Design system

**Nocturne Focus** is the one visual language: an ink canvas, one blue accent,
surfaces separated by fill and depth instead of borders, and a single palette
source. The v4 primitives are the shipping vocabulary; the small surviving v3
set covers Settings and the launch shell. Skeletons reserve the loaded layout
and shimmer on one shared clock.

Start with [docs/design-system.md](docs/design-system.md).

## Verification

The 4.0 gate is documented in [docs/testing.md](docs/testing.md); headline
results are recorded in [docs/audit/final-report.md](docs/audit/final-report.md).

```text
TypeScript          0 errors
Unit                319 / 319
Surfaces            54 surfaces / 22 routes
Playwright          86 / 86
Production export   exit 0
Design tokens       clean (61 files)
```

Chromium is the verified browser. Firefox and WebKit are unverified. Memora 4.0
ships as a web/PWA app; native devices are outside this release.

## Documentation

- [Architecture](docs/architecture.md)
- [Design system](docs/design-system.md)
- [Curriculum](docs/curriculum.md)
- [Learning engine](docs/learning-engine.md)
- [Data migration](docs/storage-v4-migration.md)
- [Testing](docs/testing.md)
- [Deployment](docs/deployment.md)
- [Navigation](docs/navigation-v4.md)
- [Final report](docs/audit/final-report.md)
- [Release gate](docs/release-gate.md)

## License

See [LICENSE](LICENSE). The current Persian glosses come from the bundled
b-amooz pack; the curriculum content is provisional and will be rewritten and
edited. This is a provenance note, not a release condition. See
[docs/release-gate.md](docs/release-gate.md).
