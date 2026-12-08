# Phosphor icon migration — Memora 4.0

The app drew its icons with two systems at once. `components/Icon.tsx` still
rendered the Material icon font through a text node, and a hand-drawn 24-unit
pack stood in for it at seventy call sites under a Material vocabulary
(`local-fire-department`, `error-outline`, `expand-more`). This is the record of
replacing both with one family: **Phosphor**, Duotone by default.

## The source of truth

| Field | Value |
| --- | --- |
| Catalogue | https://phosphoricons.com |
| Artwork | https://github.com/phosphor-icons/core |
| Package | `@phosphor-icons/core`, `devDependencies`, pinned **2.1.1** |
| Licence | MIT — `components/icons/LICENSE-phosphor.md` ships beside the artwork |
| Runtime dependency | **none** |

Only the 69 glyphs the app draws are vendored. `scripts/build-icon-pack.mjs`
reads the registry and copies the official `d` attributes character for
character out of `assets/duotone/`, `assets/regular/` and `assets/fill/` into
`components/icons/phosphor.ts`. Nothing is fetched at runtime, so icons work with
no network, and no part of an icon depends on a font load — which is the failure
that used to blank a URL-opened route.

Phosphor's duotone is its own drawing, not the Regular path behind a wash: the
front layer is inset so the second tone reads beside it. All four layers (duotone
back, duotone front, Regular, Fill) are kept, and `tests/ui/icon-pack.test.ts`
re-derives them from the installed package and compares a fingerprint, so an
edited path or a drifted version fails CI instead of shipping.

## The grid

Phosphor draws on 256 units. The app's icon box is 24, and `tests/e2e/shell.spec.ts`
requires one 24-unit `<svg>` per dock tab. `components/icons/pack.tsx` therefore
renders the artwork inside a single `scale(24 ÷ 256)` group: the stored paths keep
their official coordinates, the viewBox stays the app's 24-unit box, and the
glyph at 13px and at 28px is the same drawing.

## Architecture (unchanged in shape)

```
components/Icon.tsx            the one import; re-exports pack + types
components/icons/registry.ts   names, destinations, weight defaults
components/icons/phosphor.ts   GENERATED official artwork (4 layers per name)
components/icons/pack.tsx      the only file that draws (<Svg> + one <G>)
components/icons/DestinationIcon.tsx  dock/rail tone adapter
components/icons/destinations.ts      data re-export for the Node runner
```

One typed registry, one public component, no second family.

## Weights and colour

- **Duotone** — navigation, learning, features, stats, achievements, settings. The
  default.
- **Regular** — compact utilities, set once in `UTILITY_ICONS` so no call site has
  to repeat it: chevrons, close, add, the small arrows, the overflow dots, the
  search lens, undo/refresh/sync, history.
- **Fill** — only an explicit saved or selected state, and only inside the
  component that owns that state: the saved bookmark (`SavedButton`, `WordRow`)
  and the selected menu row's check. No screen picks Fill.

Colour comes from the palette. The front layer takes the caller's token; the
duotone second tone is the new `colors.iconSecondary` (`rgba(124, 187, 255, 0.26)`)
unless a context passes its own. The dock is the one context that does: the
selected destination takes `accentLine` and `colors.primary`, an inactive one
`outlineVariant` and `colors.outline`, so state changes the tone and never the
size. The old `colors.iconAccent` token was renamed, not duplicated.

## Old → new

The five destinations keep their route ids (`/learn` is still `/learn`); one table
maps them to glyphs.

| Destination | Old drawing | Phosphor |
| --- | --- | --- |
| Home | AnimateIcons `HouseIcon` | `house` |
| Learn | AnimateIcons `BookOpenIcon` | `book-open` |
| Review | AnimateIcons `CopyIcon` | `cards` |
| Practice | AnimateIcons `TargetIcon` | `target` |
| Profile | AnimateIcons `UserRoundIcon` | `user-circle` |

Everything else was a Material name in the registry:

| Old name | Phosphor | Where it reads |
| --- | --- | --- |
| `menu-book` | `book-open-text` | lessons, decks |
| `check` | `check` | confirm, correct, done |
| `check-circle` | `check-circle` | complete, installed |
| `error-outline` | `warning-circle` | error notices |
| `close` / `clear` | `x` | dismiss |
| `add` | `plus` | add word / deck |
| `chevron-right` | `caret-right` | row affordance |
| `expand-more` | `caret-down` | select trigger |
| `more-vert` | `dots-three-vertical` | overflow menu |
| `arrow-back` / `arrow-forward` | `arrow-left` / `arrow-right` | back, continue |
| `undo` | `arrow-u-up-left` | undo review, revert scheduler |
| `refresh` | `arrow-clockwise` | retry |
| `update` | `arrows-clockwise` | update available |
| `replay` | `arrow-counter-clockwise` | Again |
| `history` | `clock-counter-clockwise` | recover snapshot |
| `schedule` | `calendar-check` | due, review schedule |
| `search` / `search-off` | `magnifying-glass` | search, empty search |
| `map` | `map-trifold` | not found, lessons map |
| `open-in-browser` | `arrow-square-out` | external tab |
| `ios-share` | `share-network` | share sheet |
| `download` / `download-done` | `download-simple` / `seal-check` | restore, installed |
| `upload` | `upload-simple` | export backup |
| `wifi-off` / `cloud-off` | `wifi-slash` | offline |
| `cloud-off` (notice fallback) | `cloud-slash` | connection error |
| `lock-outline` | `lock-simple` | privacy |
| `visibility` | `eye` | show answer |
| `bookmark` / `bookmark-border` | `bookmark-simple` (Fill / Regular) | saved |
| `local-fire-department` | `flame` | streak |
| `emoji-events` | `trophy` | achievements |
| `auto-awesome` | `sparkle` | smart learning, switch scheduler |
| `insights` | `chart-line-up` / `chart-bar` | progress / statistics |
| `query-stats` | `chart-bar` | statistics |
| `play-arrow` | `play` | start review, preview voice |
| `play-circle-outline` | `play-circle` | automatic playback |
| `task-alt` | `check-circle` | nothing due |
| `assignment` | `clipboard-text` | results |
| `translate` | `translate` | voice language |
| `hearing` | `headphones` | listening, speech note |
| `volume-up` / `volume-off` | `speaker-high` / `speaker-slash` | sound, TTS |
| `record-voice-over` | `user-sound` | TTS row |
| `touch-app` | `hand-tap` | tap guidance |
| `accessibility` | `person-arms-spread` | reduce motion |
| `vibration` | `vibrate` | haptics |
| `speed` | `gauge` / `timer` | performance / speed practice |
| `bolt` | `lightning` | quick practice, difficult words, Hard |
| `swap-horiz` | `arrows-left-right` | reverse practice |
| `keyboard` | `keyboard` | spelling |
| `grid-view` | `squares-four` | matching |
| `format-quote` | `quotes` | cloze |
| `trending-flat` | `lightning` | Hard rating |
| `layers` | `stack` | levels |
| `track-changes` | `crosshair` | accuracy |
| `settings` | `gear-six` | settings |
| `memory` | `brain` | memory engine |
| `storage` | `database` | storage |
| `auto-delete` | `trash` | trimmed store |
| `sync` | `arrows-clockwise` | merge |
| `healing` | `wrench` | repaired |

Two glyphs that the Material set drew twice now read differently on purpose:
`arrow-counter-clockwise` is *Again* (do it again) and `calendar-check` is *the
schedule*, while `clock` is duration and the achievement. Practice modes each
have their own drawing; no two modes share one.

## Files

- New: `components/icons/phosphor.ts` (generated, 69 glyphs × 4 layers),
  `components/icons/LICENSE-phosphor.md`, `scripts/build-icon-pack.mjs`,
  `docs/phosphor-migration.md`.
- Rewritten: `components/icons/registry.ts`, `components/icons/pack.tsx`,
  `components/Icon.tsx`, `components/icons/DestinationIcon.tsx`,
  `tests/ui/icon-pack.test.ts`, `tests/ui/icon-usage.test.ts`,
  `tests/ui/icons.test.ts`.
- Call sites migrated: 26 screens and 20 components (`app/**`, `components/**`),
  including the dock, the rail, headers, menus, sheets, notices, empty states,
  rating tiles, the session footer and both labs.
- Removed: `@expo/vector-icons`, the `material` face in `services/webFonts.ts`,
  `public/fonts/MaterialIcons.ttf`.

## Measurements

Bundle, `npm run build:web`, same machine:

| | Before (`9b098cd`) | After | Δ |
| --- | --- | --- | --- |
| `dist/` on disk | 11,592 KB | 11,084 KB | −508 KB |
| JS, raw | 2,709 KB | 2,778 KB | +69 KB |
| JS, gzip | 705 KB | 719 KB | +14 KB |
| Entry bundle, gzip | 686,982 B | 701,886 B | +14.9 KB |
| `dist/fonts/` | 2,048 KB | 1,468 KB | −580 KB |
| `MaterialIcons.ttf` | 356,840 B | — | −348 KB |

The +14 KB gzip is the artwork: 69 glyphs at three weights (four layers) replacing
a compact hand-drawn set. It buys the official catalogue and removes a 348 KB
font from every first visit.

Render, `npm run perf` medians of **5 runs each**, both trees built and measured
back to back on the same machine:

| Fixture | Metric | Before | After | Δ |
| --- | --- | --- | --- | --- |
| small | startup | 1740.5 ms | 1654.1 ms | −86.4 |
| small | session mount | 61.9 ms | 62.4 ms | +0.5 |
| small | answer | 65.5 ms | 35.3 ms | −30.2 |
| large | startup | 1785.5 ms | 1789.3 ms | +3.8 |
| large | session mount | 86.6 ms | 101.7 ms | +15.1 |
| large | answer | 73.7 ms | 74.6 ms | +0.9 |
| large | statistics | 30.3 ms | 35.4 ms | +5.1 |

Run-to-run variance on this machine is ±20 ms (identical code produced 62 ms and
82 ms for the same metric on consecutive runs), so the two differences that exceed
noise are the small-fixture answer (−30 ms) and a ~15 ms slower session mount on
the 5,000-word fixture. The latter is the cost of drawing two filled layers
instead of one stroked path per glyph; it is recorded rather than hidden, and it
is the number to watch if the session screen ever gains more glyphs.

## Gates

| Gate | Result |
| --- | --- |
| `tsc --noEmit` | clean |
| `npm test` | 629 + 3 passing |
| `npm run check:design` | clean (73 files) |
| `npm run test:surfaces` | 11 passing (24 routes) |
| `npm run test:e2e` | 194 passing, 0 failing |
| `npm run test:flows` | 6 passing |
| `npm run test:boot` | 37 passing |
| `npm run build:web` | exported |
| `scripts/cross-browser.mjs` | Chromium 156 + WebKit 27.2, 24 routes, 0 axe nodes, 0 failures |
| `npm run build:icons` | reproducible; fingerprint test enforces it |

## What only a real device can confirm

- How the duotone second tone reads on iOS at 13–16px on a non-Retina-density
  OLED panel, and whether `rgba(124, 187, 255, 0.26)` is quiet enough in daylight.
- Native `react-native-svg` handling of the `scale(24 ÷ 256)` group on iOS and
  Android: the web build passes, but native transform parsing is a different
  renderer.
- Perceived dock weight at 26px inside the 56px pill on a physical phone.
- VoiceOver's reading of the dock after the glyph swap (the words are unchanged,
  so this should be identical).
