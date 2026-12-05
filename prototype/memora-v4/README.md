# Memora 4.0 — interactive prototype

An isolated, high-fidelity prototype of the Memora 4.0 English → Persian vocabulary platform.
Not the production app: no production route, store, service, scheduler, storage schema or config is
imported, referenced or modified.

```bash
npm install
npm run dev      # http://127.0.0.1:5184
```

First launch runs the five-step onboarding; the app bar's **Prototype tools** button opens eleven
demo scenarios and a reset.

## Commands

| Command | What it does |
| --- | --- |
| `npm run dev` | Vite dev server on `127.0.0.1:5184` |
| `npm run build` | Production build into `dist/` |
| `npm run preview` | Serve the build on `127.0.0.1:5185` |
| `npm run typecheck` | `tsc --noEmit` |
| `npm run fixtures` | Re-extract the 720-word fixture from `data/englishVocab/` |
| `npm run reset` | Print the storage reset snippet and run the isolation scan |
| `npm run verify:responsive` | Measure 9 routes × 9 widths (needs the dev server) |
| `npm run verify:flows` | Drive 32 interaction checks in Chromium (needs the dev server) |
| `npm run verify:a11y` | axe-core audit, 15 surfaces × 2 widths (needs the dev server) |
| `npm run verify:zoom` | 200% text-size overflow pass at four widths (needs the dev server) |
| `npm run verify:visual` | Screenshot every screen at 390/768/1440 into `/tmp/memora-visual` |
| `npm run wireframes` | Regenerate `wireframes/` (18 screens × 3 widths + index) |

Playwright is resolved from the repository root (`../../node_modules/playwright`) because the app
already depends on it; the prototype does not add its own browser download.

## Structure

```
index.html               own entry document (hash routing, no server rewrites)
vite.config.ts           port 5184; generates palette CSS + TS from ../../theme/palette.js
src/lib/                 domain: curriculum, memory (FSRS), exercises, session, stats, scenarios,
                         recommendation, persian, router, store
src/ui/                  primitives: core, word, charts, shell, Icon
src/screens/             one file per destination group
src/styles/app.css       layout and component CSS (tokens come from the generated file)
scripts/                 fixture extraction, wireframes, verification, reset guard
wireframes/              generated SVGs + index.html
```

The Stage One handoff package (19 documents: audit, research, requirements, architecture, IA,
journeys, design system, accessibility, verification, usability, UI review, production architecture,
migration, build plan, limitations, screen inventory, approval checklist, handoff index) lives one
level up in `../docs/`.

## Invariants

1. **No colour literals.** Every value is a generated custom property from `theme/palette.js`;
   translucency uses `color-mix()`.
2. **Practice never schedules.** Only lessons and scheduled reviews call FSRS; practice writes
   mistake events only.
3. **No production keys.** The prototype uses `memora.v4.proto.state.v1` and
   `memora.v4.proto.recent`, and registers no service worker.
4. **Fixed denominators.** A lesson is 12 introductions + 12 recalls, fixed at creation; progress
   advances on Continue.
5. **No invented data.** English headword, Persian gloss, English example and level only; absent
   fields (IPA, part of speech, topics) are labelled absent.

## Data

`src/data/vocabulary.json` holds 720 words — 144 per level — extracted verbatim by
`scripts/extract-vocabulary.mjs`. True totals (A1 586, A2 884, B1 1,452, B2 1,903, C1 1,255 =
6,080) are recorded in the UI and docs.

## Fonts and brand

`public/fonts` (Inter 400/500/600/700, Vazirmatn Regular) and `public/brand` (logo 128/512) are
copied from the production `public/` directory, so the prototype renders with the real assets and
needs no network.

## Browser support

Built and verified in Chromium. Speech synthesis, `color-mix()` and `dvh` units are required;
the UI degrades to labelled states when speech is unavailable.

See `../docs/HANDOFF.md` for the full package and `../docs/known-limitations.md` before drawing
conclusions.
