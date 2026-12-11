# Memora design system — Nocturne Focus

Nocturne Focus is the single visual language for Memora 4.0. It is a dark,
quiet interface built from ink surfaces, one blue accent and a small type scale.
The design separates surfaces with **fill and depth**, not with decorative
borders. If this document and the code disagree, the code changes or this
document is corrected — they must not tell two stories.

## 1. Source of truth

```text
theme/palette.js
   ├── tailwind.config.js   → utility classes
   └── theme/tokens.ts      → colors, type, spacing, heights, radii, icons
theme/v3.ts                  → the small surviving v3 geometry
```

- `theme/palette.js` is the only file allowed to contain raw hex or rgba values.
- `npm run check:design` enforces the token boundary and rejects raw colours
  outside `theme/`, raw icon sizes and reintroduced border patterns.
- Tailwind colour names are derived from the palette; `onSurfaceVariant` becomes
  `text-on-surface-variant`.

### Core palette

| Role | Value | Use |
| --- | --- | --- |
| Canvas | `#07090E` | Every page background. |
| Pane | `#141A24` | The main content surface. |
| Scene | `#1C3450` | Home/Results/session hero and other accent scenes. |
| Accent | `#7CBBFF` | Primary action, selected state, focus ring. |
| Success | `#5FD39A` | Correct, mastered, completed. |
| Warning | `#F1C75B` | Due/learning attention. |
| Error | `#F08C8C` | Missed/incorrect. |
| Primary text | `#DCE2EB` | Body and headings. |
| Muted text | `#B3BFD0` | Captions and secondary metadata. |

The text colours are not decorative: `outline` is at least 5.24:1 on every
surface it is used on.

**Status washes.** `successSoft`, `warningSoft` and `errorSoft` are the only
soft status fills (all 0.12 alpha). They carry feedback and state tags; they do
not introduce another hue or a second status palette. The text on them remains
`success`, `warning` or `error`.

### Fill ladder

Depth is one perceptible step at a time:

```text
subtle 0.03 → inset 0.05 → tile 0.06 → control 0.075 → track 0.09
```

A pane has no shadow by default. Objects above the page may use one shadow role:
`pane` for a resting card, `action` for a primary control, `floating` for
sheets/menus and `card` for a focused learning card.

### Geometry

- Page measure: **760px** (`PAGE_MAX`); Home may use a wider canvas.
- Page gutter: **20px**; section gap: **28px** on the four destinations;
  stack pages (`level`, `unit`, `lesson`, `word`, `results`, `achievements`,
  `statistics`) use the same 28px between their one hero and the groups below.
  Row gap: **16px**.
- List rows are **56px** minimum everywhere, with a **34px** icon tile at the
  10px micro radius. Settings uses the same row geometry as the dictionary: its
  64px rows and 40px tiles were the last visible v3 drift and were removed in
  4.4.2.
- Section headings are the `SectionTitle` headline (20/27, sentence case).
  Uppercase 12px chapter labels belong to the eyebrow role, not to a section.
- Controls: **44px** minimum hit area, even when the drawn glyph is smaller.
- Radii: micro **10**, control **14**, menu **16**, pane **24**, sheet **28**,
  pill **9999**.
- Type: display 34/40, metric 56/58 (score and due-count figures), title 26/32,
  headline 20/27, body 17/25, body 15/22, caption 12/17. Web sizes are
  rem-based so browser text zoom changes them.
- Icons: 13/16/18/20/22/26/28 from `iconSize`; no raw icon numbers in screens.
- Icons are **Phosphor**, Duotone by default, drawn by `components/Icon.tsx` from
  one registry. See §5 for the weight and colour rules.

**The wide layout did not move in 4.4.2.** Every geometry, gap, fill and copy
change in this release is gated on `mobile` (<768px) or `phone` (≤430px). Where a
phone rule had leaked past the breakpoint — the Learn level rows, the Unit lesson
cards, the Results corner chip, the Word saved tag and action weight, the You
section gap — the 4.4.1 rendering is restored above it. All thirty routes were
compared at 1280×900 in Chromium and WebKit; 48 of 60 shots are pixel-identical
and the other 12 differ only inside clock-driven text, by at most 0.2% of their
pixels (`docs/audit/mobile-visual-harmony.md` §7).

The surviving v3 values in `theme/v3.ts` are only the app-bar geometry, spacing,
radii, two type steps, the hero/deck rail and the 760px/420px measures still used
by the shell, Settings and launch skeleton. The v3 deck/folder/study tokens were
removed with those screens.

## 2. Surface grammar

| Level | Component / token | Use |
| --- | --- | --- |
| Canvas | `Screen` / `bg-background` | The page. |
| Scene | `Pane tone="scene"` | Home recommendation, Results hero, session context. |
| Pane | `Pane tone="pane"` | Cards, grouped rows, settings panels. |
| Inset | `Pane tone="inset"` | Nested explanation or a secondary group. |
| Control | `Pane tone="control"` | Inputs, icon tiles, quiet controls. |
| Rail | `fills.track` | Progress and meters. |

Borders are the exception: a focus ring, a radio dot, a dashed empty frame and
one lit pane rim. A card, row or settings group must not invent an outline to
compensate for weak spacing. Route cards, answer options, inputs, notices and
the navigation rail separate by fill; current/selected state comes from the
fill and the visible label, never a new edge.

### Chrome surfaces

The app bar and the tab dock are one material, and it is the only place the app
blurs a backdrop:

| Ingredient | Value | Where |
| --- | --- | --- |
| Refraction | `glass.blurHeader` (40), `tint="dark"` | `HeaderGlass` under the bar; the dock's clip layer |
| Wash | `glass.appBar` (20% ink) | The bar's own background; the dock's clip layer |
| Edge | 1px `rims.soft` — bottom only on the bar, all round on the dock | Both |
| Curve | `v3.appBar.radius` (20) below the bar, `tabBar.height / 2` for the dock | Both |

The filter is never a child of `page-header-bar`: on iOS WebKit a promoted
`backdrop-filter` layer inside the bar painted the band over its own content
(`docs/audit/phase11/batch-10-device-defects.md`). `HeaderGlass` is a sibling of
the header — level 19 under the header's 20 — so the mark, the title and the
actions always paint above it. Where `backdrop-filter` is unsupported both
surfaces keep their wash and lose only the refraction.

## 3. Primitives

### v4 — the shipping UI

`components/v4/index.tsx` is the primary vocabulary:

- **`V4Screen`** — page frame, max width, floating app bar, optional back action,
  actions, footer and tab clearance.
- **`Pane`** — the four surface tones above.
- **`AppText`** — one type scale; `headingLevel` emits a real heading.
- **`Button`** — primary, secondary, text and outline; minimum height and
  `maxWidth: 100%` so labels can wrap at 200%.
- **`Row`** — titled, optionally pressable row with an icon, subtitle and right
  slot. A pressable row is named by its visible content.
- **`SectionTitle`**, **`Eyebrow`**, **`Tag`**, **`LevelBadge`** — hierarchy and
  state without a second colour system.
- **`Meter`**, **`ProgressRail`**, **`StatStrip`** — measured progress, never
  decorative invented values.
- **`EmptyPanel`**, **`HeaderIcon`**, **`SearchEntry`**, **`AudioButton`**,
  **`WordRow`** — the shared empty/search/word experiences.
- **`QuietLinks`** — one wrapped row of 44px text links, the only place a screen
  puts its secondary doors. Added in 4.4 so Today can offer "Words to review",
  "Practice" and "Difficult words" without a second row of buttons.
- **`SkeletonBlock`**, **`SkeletonGroup`**, **`SkeletonText`** — loading grammar
  described below.

`components/Chip.tsx` remains the one filter/selection pill. Chips draw at a
44px minimum height and labelled chips keep a 72px minimum width. The
Dictionary filter chips additionally use `minWidth: 44` so a one-character level
chip cannot collapse below the target.

### v3 survivors

Only components that still render are kept:

- `PageHeader` and `FloatingHeader` — the app bar shell.
- `HeaderIcon` — icon action with a 44px hit box.
- `Surface` — legacy Settings surface.
- `ActionButton` — Settings action.
- `SettingsPane` (`SettingsHero`, `SettingsLine`, `SettingsChapter`,
  `SettingsFootnote`) — Settings index/content.
- `ListDivider` — list separation.

They consume `theme/v3.ts`; they are not a second design system and should not be
used for new screens. New UI uses `components/v4`.

## 4. Typography and content

- One h1 per page, and the app bar owns it: the route name on a stack page and
  the `Memora` brand on a destination. A hero, a unit, a lesson, a word and a
  session prompt are `headingLevel={2}`, never a second h1.
- `AppText headingLevel` is the only way to emit headings.
- Body text is at least 12px; the previous 11px caption floor is gone.
- Copy states what is measured. If a number has no source, the UI says so rather
  than filling it with an estimate.
- Persian text is rendered with the Persian font and correct direction; English
  labels remain left-to-right.
- Truncation is not a responsive strategy. Titles and explanatory copy wrap.
  Single-line clamps are allowed only where the full value is available in the
  same view or the row’s accessible name (for example a compact chip).

### Session choice layout

A multiple-choice step fills the body between the fixed progress area and the
footer. Its prompt block is centered, and the four answer rows share the
remaining height equally. Each row stretches to the full content column; the
number badge is inset on the row's left and a balancing spacer keeps the answer
text centered in the row.
Each answer row also takes its share of any height the column has left, so the
four tiles end where the dock begins instead of leaving an empty band under the
last choice. Growth is extra space only: a long Persian meaning never shrinks a
tile below its content, and a short screen scrolls.

The same layout serves Quick, Reverse, Listening, Speed, Difficult and the
choice steps in Mixed. Typing (Spelling) and cloze keep their input and sentence
left-aligned because centering them makes the answer harder to read. Matching
keeps its two-column pair grid.

### Statistics strip

`StatStrip` gives every figure the same column. Three figures are one row at
phone width (equal thirds, 56px minimum), so a page never leaves the third
figure stranded under two; four figures are two rows of two, or four across from
700px up. A label wraps instead of truncating.

### Settings

Settings is the v4 language: a `scene` hero, `SectionTitle` chapters, one `pane`
per group and 56px rows with a 34px tile. Rows separate by spacing, not by a
divider. The hero's three-figure ledger wraps its labels; a single-line clamp
printed "Words s…" and "Ready t…" at 320px.

## 5. Interaction and accessibility

- Every interactive element has a visible `:focus-visible` ring: **2px solid
  `#7CBBFF`**, drawn inside the box.
- **One icon family: Phosphor.** `components/icons/phosphor.ts` holds the
  official `@phosphor-icons/core@2.1.1` paths for every glyph the app draws —
  duotone back and front layers, Regular and Fill — copied character for
  character on Phosphor's 256-unit grid. `components/icons/pack.tsx` is the only
  place that draws them: one `<svg>` on the app's **24-unit** viewBox, with a
  single `scale(24 ÷ 256)` group, `fill="none"` on the root and the colour on the
  paths. No glyph is redrawn, and nothing is fetched at runtime.
- **Weights.** Duotone is the default. Regular is for the compact utilities that
  are read as punctuation at 16px — chevrons, close, add, the small arrows, the
  overflow dots, the search lens (`UTILITY_ICONS` in the registry, which sets
  their default so no call site has to). Fill exists for one job: an explicit
  selected, saved or completed state, and it is owned by the component that owns
  that state (the saved bookmark, the selected menu row) — never picked by a
  screen.
- **Colour.** The front layer takes the caller's token tint; the duotone second
  tone is `colors.iconSecondary` (a soft accent wash) unless a context passes its
  own. Inactive dock destinations use the muted tint over `outlineVariant`, the
  selected one the accent over `accentLine`: tone changes by state, size never
  does. Success, warning and error glyphs take their semantic tokens, so nothing
  in the set is rainbow, gradient or glowing.
- **The dock** draws at `iconSize.nav`, the ≥900 rail at `iconSize.lg`, and both
  render the same five glyphs through `DestinationIcon` so the surfaces cannot
  drift. The artwork, its MIT licence and its attribution live together in
  `components/icons/`.
- A glyph is **decoration**: it is `aria-hidden`, cannot take focus, and carries
  no label of its own — the control around it, or the words beside it, name it.
  Haptics belong to that control; an icon never fires feedback.
- Every target lays out at least **44×44 CSS px**. `hitSlop` is not a substitute
  on web.
- A control’s accessible name must contain the visible label. Compound cards and
  rows are named by their visible content; do not paste an `aria-label` over
  text that says something else.
- Toggles expose `aria-checked`; selected chips/tabs expose `aria-pressed` or
  `aria-selected`.
- Keyboard paths are complete. Tab reaches every action, Enter/Space activates,
  and rating screens accept 1–4 where offered.
- Reduced motion removes the shimmer and entrance movement without removing
  content.
- At 200% text, text wraps and the page grows vertically; controls must not
  overlap, leave the column or clip.

## 6. Skeleton rules

The skeleton is the layout, not a spinner.

1. **Reserve the loaded box.** A skeleton must occupy the same height, width,
   radius and alignment as the content it replaces, so the page does not jump
   when data lands.
2. **Use the shared clock.** All blocks animate through `useSharedShimmer`; the
   only animated properties are `translateX` and `opacity`, so a screen of
   skeletons stays on the native driver.
3. **No fake content.** Draw bars and tiles, never placeholder words that can be
   mistaken for data.
4. **Reduce motion = flat.** The shape remains; the sweep disappears.
5. **One grammar per page.** Compose `SkeletonGroup` → `SkeletonBlock` /
   `SkeletonText`; do not create a local loading animation.
6. **Match the route.** The launch skeleton chooses a Home, Statistics, Profile,
   Settings or generic variant from the URL before the router mounts, using the
   same header, measure and dock as the page that follows.
7. **No skeleton for a non-loading state.** Errors and empty data get
   `EmptyPanel`, not an endless shimmer.

## 7. Responsive rules

- Below **900px**, the five destinations use the floating dock; at 900px and
  above they use the leading rail.
- Home, Learn, Dictionary, Profile and Results were audited at **320, 390, 768,
  1024 and 1440**. The session was audited at 390 with 200% text.
- Content must not overflow horizontally at any width.
- The floating dock overlays scrolling content by design; pages reserve
  `tabClearance` at the bottom so the last action remains reachable.
- At 200% text, metadata wraps below its heading rather than pushing it off the
  column.

## 8. Design QA

Run:

```bash
npm run check:design
npm run test:e2e -- --grep "44x44|200%|responsive|focus"
```

`check:design` guards tokens and the surface vocabulary. Playwright guards the
44px targets, axe rules, keyboard ring, text scaling and responsive layout.

The guard is clean: **0 violations across 62 files**. It has no route-level
exception list; the only allowlist entries are the documented §10 shared
primitives (focus field, selected radio, dashed empty frame, scene rim, sheet,
navigation chrome), and they were not expanded for this pass.
