# Design system — Nocturne Focus, preserved

## 1. Preservation rule

The prototype may not introduce a colour, a radius, a shadow, a type step or a brand asset. It
inherits all of them:

- Colour, semantic roles, surfaces: `theme/palette.js`
- Semantic tokens, glass, radii, heights: `theme/tokens.ts`, `theme/v3.ts`
- Web token layer: `global.css`
- Written rules: `docs/design-language.md`

`vite.config.ts` generates the prototype's CSS custom properties from those files at build time.
There are **zero** hand-written hex values in `src/`. A colour change in `theme/palette.js`
propagates to the prototype on the next build; drift is impossible by construction.

## 2. Colour roles in use

| Role | Token | Value | Use |
| --- | --- | --- | --- |
| Canvas | `background` | `#07090E` | Page ground |
| Card | `surface` | `#0C1017` | Panes |
| Raised scene | `surface-container` | `#11161F` | One scene card per screen |
| Bright edge | `surface-bright` | `#1A2230` | Insets, tiles |
| Text | `on-surface` | `#DCE2EB` | Primary text |
| Secondary text | `on-surface-variant` | `#BAC4D2` | Labels, hints |
| Quiet text | `outline` | `#B3BFD0` | Captions |
| Accent | `primary` | `#7CBBFF` | One action per view, active nav, progress |
| Success | `success` | `#5FD39A` | Correct, mastered, A1 |
| Warning | `warning` | `#F1C75B` | Overdue, lapses, C1 |
| Error | `error` | `#F08C8C` | Wrong answer, destructive |
| Info | `info` | `#6FD6E5` | Neutral facts, A2 |
| Hairline | `outline-soft` | `#3A4453` | Decorative rules only |

Level accents reuse the existing production mapping: A1 success, A2 info, B1 primary, B2 secondary,
C1 warning.

Measured contrast (WCAG 2.1 formula, computed in this session):

| Pair | Ratio | Verdict |
| --- | --- | --- |
| on-surface on background | 15.29:1 | AA/AAA text |
| on-surface on surface | 14.63:1 | AA/AAA text |
| on-surface-variant on surface | 10.81:1 | AA/AAA text |
| outline on background | 10.70:1 | AA text |
| primary on background | 9.87:1 | AA text |
| on-primary on primary | 9.37:1 | AA text |
| success / warning / error / info on background | 10.69 / 12.39 / 8.38 / 11.78:1 | AA text |
| outline-soft on background | 2.02:1 | Decorative only — never text |

## 3. Surfaces

Three levels, no more:

1. **Scene** — one per screen, the card that holds the screen's purpose (recommendation, due hero,
   lesson header). Card face plus a single lit rim.
2. **Pane** — grouping inside a scene: rows, stat blocks, settings groups.
3. **Inset** — content nested inside a pane: chips, mini word cards, feedback bodies.

Depth is a rim plus a shadow token, never a stack of borders. Glass is used for the dock, the app
bar, sheets and the toast only.

## 4. Type

Inter for the interface (self-hosted, copied from `public/fonts`), Vazirmatn for Persian. Steps come
from `theme/v3.ts` and are exposed as `--m-type-<step>-size|-line|-tracking`:

`hero 40/44`, `display 34/40`, `title 26/32`, `headline 20/27`, `body-lg 17/25`, `body 15/22`,
`body-sm 13/20`, `label 12/16`, `caption 12/17`.

Rules: one display or hero per screen; Persian text never inherits Latin letter-spacing; numbers in
stats use tabular figures.

## 5. Space, radius, motion

- Space scale 4/8/12/16/20/24/32/40 (`--m-space-*`).
- Radii: control 12, card 18, sheet 28, pill 999 (`--m-radius-*`).
- Motion: 120ms fast, 200ms base, 320ms slow, one easing curve. Every reveal and entrance is
  disabled under `prefers-reduced-motion` and under the in-app Reduced motion preference.

## 6. Component inventory

| Group | Components | States |
| --- | --- | --- |
| Action | Button (primary/secondary/quiet/danger/small/block), IconButton | rest, hover, focus, active, disabled, loading |
| Choice | OptionButton, Chip, Segmented, level badge, rating key | idle, selected, correct, wrong, dim, disabled |
| Structure | AppBar, Dock, Rail, PageFooter, Scene/Pane/Inset, SectionHeading | scrolled, active-item, due-badge |
| Data | Stat, Meter, ProgressRail, ProgressRing, BarChart, ForecastChart, Donut | empty, partial, complete |
| Input | SearchField, field, textarea, range, Toggle, number field | rest, focus, invalid, disabled |
| Feedback | FeedbackStrip, Toast, Skeleton, EmptyState, Pill | correct, wrong, info, warning, locked |
| Overlay | Sheet (bottom and centred), scrim | open, closing, scrollable body |

All of them appear together in `/gallery` with their states, which is the fastest way to review the
system without walking 28 routes.

## 7. Word presentation

`WordHead` always shows: English headword (LTR), audio, bookmark, level badge. Persian appears in a
`dir="rtl" lang="fa"` element with Vazirmatn. Example sentences are English only, because the
dataset has no Persian translations. Absent data is labelled ("IPA not in dataset"), never filled
with a guess.

## 8. What was intentionally not added

- No new accent, gradient, glow, illustration or mascot.
- No light theme, no theme switch.
- No icon library: 40 inline SVGs, 1.5px strokes, currentColor.
- No cards-on-cards-on-cards; maximum three surface levels.
- No motion that delays an answer.
