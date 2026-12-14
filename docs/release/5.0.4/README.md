# 5.0.4 — Settings ends after its last card

Hadi sent a second screenshot of the live Settings page with "remove" over the
blank block under the About card. This takes the block away and changes nothing
else. No stored data changes, no other page moves, and the logo is untouched.

## Shipped

- Branch `fix/5.0.4-settings-bottom-gap`; PR **#75**, CI **13 of 13 green** on `6b790dd`.
- Merge **`7045641`** on `main`; deployment **`dpl_DSbUm2SMxk8xubrEvT8ZR2Ekzgop`** READY and promoted.
- Live: `/` **200**, `/session` **200**, `/settings` **200**.
- Live Settings in WebKit and Chromium at 393 × 852 reads **5.0.4**, and the gap
  from the last block to the end of the scroll content is **0 px** in both.
- tsc 0, design 0, unit 867 passed, surfaces 0, fixtures 0, engine 0, build:web
  0, boot 37 passed, verify-5.0 288 runs 0 findings, dev e2e green in CI.

## The cause

Two numbers added up to 136 px of empty page, and neither was needed on this
route:

1. **`app/settings/index.tsx` asked for the dock's band.** The page rendered
   `<Screen scroll gutter tabClearance …>`. `tabClearance` makes the shared shell
   pad its scroll body for the floating tab capsule:
   `max(spacing.tabClearance, tabBar.height + max(inset, floatGap) + spacing.screen)`
   — 112 px at 393 × 852. Settings is not one of the tab routes, so no dock
   floats over it: that band was empty page, not clearance.
2. **The page added its own tail.** The content sat in a
   `<View style={{ paddingBottom: 24 }}>`, 24 px more of nothing.

112 + 24 = 136 px, measured in WebKit and Chromium at 393 × 852.

## The fix

- Settings no longer passes `tabClearance`, and its 24 px wrapper is gone.
- `components/Screen.tsx`: a scrolling route without the dock ends with
  `viewport.bottom` — the safe-area inset alone — instead of the fixed 40 px
  `spacing.screenBottom`. On a browser tab the page now ends exactly at its last
  card; on a phone it ends at the home indicator.
- The docked routes are unchanged. Today, Learn, Practice and You still reserve
  the bar, its offset and the indicator, so no row scrolls under the dock.
  Measured after the change: `/home` and `/learn` keep the 112 px band and the
  dock at y=770; `/settings`, `/settings/offline`, `/settings/tts` and
  `/level/[code]` end at their last card.

## Evidence

`tests/e2e/settings-rows.spec.ts` now scrolls to the end and asserts that the
distance from the last block of the content to the end of the scroll content is
the safe-area inset, within 2 px, and that the last card is not under the tab bar
or past the viewport — at 320 px and 393 px, in Chromium and WebKit.

- On the 5.0.3 code it fails at both widths in both engines: "the page ends
  136px after its last card".
- On the 5.0.4 code it passes.

`scripts/verify-5.0.mjs`: 288 route runs, 0 findings, landscape 0 failing.

WebKit, 393 × 852, production export, scrolled to the end — the Version card is
the last thing on the page:

![The end of Settings with no blank block](verify/settings-page-end-393-webkit.png)
