# 04 — UI sweep: 320, 390 and 1440 px

## What was swept

All 24 routes in the surface census (`tests/ui/surfaces.ts`), at the three widths
the brief names:

| Width | Represents |
| ---: | --- |
| 320 | the narrowest phone the course supports (iPhone SE, first generation) |
| 390 | the reference phone (iPhone 14/15 class) |
| 1440 | a desktop window |

The route list is the same 24 the surface manifest counts: `/`, `/home`,
`/library`, `/review`, `/practice`, `/learn`, `/level/A1`, `/unit/u-a1-1`,
`/lesson/l-a1-01`, `/word/en-a1-0001`, `/dictionary`, `/session`, `/results`,
`/saved`, `/difficult`, `/achievements`, `/statistics`, `/settings`,
`/settings/tts`, `/settings/offline`, `/profile`, `/haptics-lab`,
`/interaction-lab` and an unknown route.

## What the spec asserts

`tests/e2e/stage-c-sweep.spec.ts`, one test per route, three viewport changes
inside each test — the shape Stage B adopted after a single test performing 25
navigations timed out against the 90 s budget (STAB-037).

For every route at every width:

1. **No horizontal scroll.** `documentElement.scrollWidth - clientWidth <= 1`.
2. **No clipped text.** A heading, paragraph, label or button whose content is
   wider than its own box, when it is not truncating with an ellipsis and not a
   deliberate scroll container. The first five offenders are named in the
   failure, so a regression is readable without a screenshot.
3. **Tap targets.** Every `button`, `[role=button]`, `[role=tab]`,
   `[role=switch]`, `[role=checkbox]` and `a[href]` that is laid out is at least
   44 px tall and 24 px wide. Inline links inside a paragraph are excluded: WCAG
   2.2 measures those as inline targets, not as buttons.

A second test walks the tab order on Home at each width and requires the focused
control to draw an outline or a box shadow. A control that takes focus without a
visible ring fails.

## Contrast and screen-reader structure

Contrast is not measured by the sweep; it is measured by axe on the same 24
routes (`tests/e2e/a11y.spec.ts`), which now runs the full census instead of the
previous 18. Axe's `wcag2a`, `wcag2aa`, `wcag21a`, `wcag21aa` and `wcag22aa`
rules cover contrast, accessible names, landmark structure, heading order and
form labelling.

The axe spec is part of `tests/e2e`, so `playwright.cross-browser.config.ts` runs
it on **Chromium and WebKit**. Firefox is not installed and is not part of any
config.

## Results

The measured results of the sweep are recorded in
`10-release-readiness.md`, together with the gate run that produced them. This
document records the method; it does not claim a pass that was not run.

## Limitations

- WebKit is the closest stand-in for iOS Safari, not iOS Safari. A real iPhone
  is a pending check (`12-release-report.md`).
- A screenshot diff is not part of this sweep. The committed visual snapshots
  cover Statistics at 390 and 1280 only.
- Text zoom at 200% is asserted by the existing a11y suite, not re-run per width
  here.
