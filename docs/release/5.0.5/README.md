# 5.0.5 — the last card gets its air back

Hadi tested 5.0.4 on his iPhone. The blank block under the About card is gone,
but the last card now sits glued to the bottom edge of the page. This adds one
small gap under the last card and changes nothing else. No stored data changes,
the docked tabs do not move, and the logo is untouched.

## Shipped

- Branch `release/5.0.5`; PR **#76**, CI **13 of 13 green** on `e5ec19f`.
- Merge **`3a5b5d8`** on `main`; deployment **`dpl_GJEDb4Spmips5RXhQpm439Kn5rnX`**
  READY and promoted.
- Live: `/` **200**, `/session` **200**, `/settings` **200**.
- Live Settings in WebKit at 393 × 852 reads **5.0.5**, and the scroll content
  ends **20 px** after its last card (safe-area inset 0, padding-bottom 20 px).
- tsc 0, design 0, unit 867 passed, surfaces 16, fixtures 13, engine 169,
  build:web 0, boot 37 passed, verify-5.0 288 runs 0 findings, cross-browser
  spec 8 of 8, dev e2e 381 passed.

## The cause

5.0.4 took the page from 136 px of empty space to exactly none:

- `components/Screen.tsx` ended a scrolling route without the dock on
  `viewport.bottom` — the safe-area inset alone. That fixed the empty block.
- In a browser tab the inset is 0, and on a phone it is the home indicator's
  height (34 px). The page therefore ended on the card's last pixel, with no
  space between the card and the edge of the page.

The inset is a device fact, not a design gap. A page needs both.

## The fix

`components/Screen.tsx`: a scrolling route without the dock now ends on
`viewport.bottom + spacing.screen`.

- `spacing.screen` is **20 px** — the value already on the app's scale, used for
  the page's own side gutter and the gap above its first block. The page between
  its chapters uses 28 px (`spacing.section`), which is too much for a tail: it
  reads as the start of another section. 20 px is the page's breathing space.
- The safe-area inset is still paid once and only once: 0 in a browser tab, the
  home indicator's height on a phone. At 393 × 852 the tail is 20 px in a
  browser and 54 px on the phone.
- The 112 px dock band and the 24 px wrapper do not come back. A route with the
  dock still reserves `max(112, 68 + max(inset, 16) + 20)`.
- `app/settings/offline.tsx` and `app/settings/tts.tsx` dropped their own
  `paddingBottom: 24` wrapper. They are no-dock routes too, and a page that adds
  its own tail would end 44 px under its last card instead of 20.
- `/level/[code]` already had no tail of its own and takes the new rule as is.

## Evidence

`tests/e2e/settings-rows.spec.ts` keeps its 5.0.2 and 5.0.3 checks and now
measures the tail as the safe-area inset **plus 20 px**, within 2 px:

- `/settings` at 320 and 393 px, in Chromium and WebKit — inside the test that
  already covered the page's end.
- `/settings/offline`, `/settings/tts` and `/level/A1` at both widths in both
  engines, in a second test. The same equality covers them, so a page that adds
  a pad of its own shows up as a bigger gap.
- The guard still fires: with the shell patched back to a 136 px tail, all 8
  runs fail with "the page ends 136px after its last card; the safe-area inset
  (0px) plus one 20px gap is 20px".

Measured on the production export at 393 × 852: gap 20 px, safe-area inset 0,
scroll padding-bottom 20 px, live version reads 5.0.5.

WebKit, 393 × 852, production export, scrolled to the end — the Version card is
the last thing on the page, with air under it:

![The end of Settings with one 20px gap](verify/settings-page-end-393-webkit.png)
