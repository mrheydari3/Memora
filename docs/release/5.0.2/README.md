# 5.0.2 — a Settings description is never cut

Fixes only. On an iPhone 15 Pro (393 × 852 CSS px) in the installed PWA on the
live 5.0.1 site, three Settings descriptions were cut at the right edge and the
"About" heading lost its top. Nothing stored changes, no screen is redesigned,
and no test is weakened.

## Shipped

- PR **#73**, CI **13 of 13 green** on `d0e225f`.
- Merge **`2e4129d`** on `main`; deployment **`dpl_9faJG3YihiiEHB1KCknr1iVA1A8H`** READY and promoted.
- Live: `/` **200**, `/session` **200**, `/settings` **200**.
- Live Settings in WebKit and Chromium at 393 × 852 reads **5.0.2**, with every
  row description whole and unclamped.
- tsc 0, design 0, unit 867 passed, surfaces 0, fixtures 0, engine 0,
  build:web 0, boot 37 passed, dev e2e 378 passed / 1 failed (`haptics-lab`
  `color-contrast`, the known load-dependent flake, test unchanged).

## What Hadi saw

On `https://memora-hazel-nine.vercel.app/settings`, scrolled to Offline storage
and About:

1. **Persistent storage** — "The browser keeps these files until you remove…",
   cut with the rest gone.
2. **Free space now** — "Removes cached pages and words that can be…", cut.
3. **Version** — "Stored on this device, with no account and no telemetry…",
   cut.
4. **About** — the heading's top was covered by the card above it.

Measured in Chromium at 393 × 852, each description drew as one 20 px line
inside a 321 px column, so the text never needed a second line. WebKit measures
the same string a little wider: the line ran past the column and the clip showed
no ellipsis.

## The cause

Two defects in one component, `components/v3/SettingsPane.tsx`, both from the
5.0.1 fix:

1. **A line clamp on prose.** The description carried
   `numberOfLines={3}` (`-webkit-line-clamp: 3`, `overflow: clip`). A clamp is
   the wrong tool for a sentence a reader may need whole: once the engine
   measures it wider than the column, the surplus is cut, and WebKit's clip
   shows no ellipsis.
2. **A row that wrapped.** 5.0.1 added `flexWrap: 'wrap'` to the row to stop a
   45 px title at 320 px with 200 % text. With the title column at
   `flexBasis: 'auto'`, the row's first line could hold only the 34 px tile, so
   the tile climbed above the title, the state dropped under the description,
   and the row grew to 159 px. A card taller than its measured box then ran over
   the next section's heading — the cut "About" is that overflow.

So the description was not merely short of space: the row had stacked its
parts, and the clamped text box ended mid-line.

## The fix

- The title and the description carry no clamp. They wrap to as many lines as
  they need and the row grows; the 56 px minimum and the section look stay.
- The row does not wrap. The text column is `flex: 1, minWidth: 0`, so the tile
  and the state never take the label's line.
- At large text the state moves under the label, inside the text column. That
  keeps the 5.0.1 320 px / 200 % case solved without a wrapping row: the label
  gets the full column instead of 45 px.
- `settings-row-description` is a stable handle on the description for the
  regression check.

## Evidence

`tests/e2e/settings-rows.spec.ts` asserts, for every Settings row description,
that `scrollWidth` does not exceed `clientWidth`, that `scrollHeight` does not
exceed `clientHeight`, that there is no line clamp and no ellipsis, and that the
row keeps its 56 px minimum; and that the "About" heading keeps its height with
a non-negative gap under the card above it. It runs at 320 px and 393 px, in
Chromium and in WebKit (the cross-browser gate).

- On the 5.0.1 code the spec **fails 4 of 4** (both engines, both widths).
- On the 5.0.2 code it **passes 4 of 4** in `playwright.cross-browser.config.ts`
  against the production export.

`scripts/verify-5.0.mjs` against the 5.0.2 export: **288 route runs, 0 with a
finding**, landscape 0 failing, at 320 / 390 / 430 px, 100 % and 200 % text, in
Chromium and WebKit.

WebKit, 393 × 852, production export, real persistent-storage state:

![The three descriptions wrap whole and About is clear](verify/settings-rows-393-webkit.png)

WebKit, 320 px with 200 % text — the same rows, no cut:

![The same rows at 320 px with 200 % text](verify/settings-rows-320-200-webkit.png)
