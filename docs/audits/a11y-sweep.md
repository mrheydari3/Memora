# Accessibility sweep

`scripts/a11y-sweep.mjs` visits the live app and reports five mechanical
accessibility problems. It changes nothing on the site.

## Running it

```bash
node scripts/a11y-sweep.mjs                                  # the deployed app
node scripts/a11y-sweep.mjs http://127.0.0.1:8080             # a local export
```

It needs the repository's own Playwright (`@playwright/test`, already a development
dependency) and a Chromium build: `npx playwright install chromium`. Nothing is
added to `package.json`, and no other package is used. The run takes about two and
a half minutes.

Exit codes: `0` clean, `1` problems found, `2` the browser did not start. Problems
go to stdout, one table per page load, then a summary that counts each check.

## What it checks

Every route in §2.3 of `docs/ui-redesign-5.0.md` — 24 route patterns, one plain
URL each, listed at the top of the script — is opened twice: at 390 × 844 and at
320 × 700, in Chromium only. Each page load gets a fresh browser context.

| Check | What it reports |
| --- | --- |
| `tap` | a control smaller than 44 × 44: any `button`, link, input or element with a button, link, tab or checkbox role |
| `contrast` | text under 4.5:1 against the colour painted behind it, composited through translucent layers, including the fill a selected chip draws beside its label |
| `overflow` | a document wider than the viewport, with the elements that cross its right edge |
| `persian` | any run of Persian letters whose computed `direction` is not `rtl` |
| `focus` | a focusable control whose computed style, and its parent's, does not change when it takes focus |

Reaching a state-dependent route is allowed to fail: `/session` and `/results`
often replace themselves with Today, and the two labs redirect in production. A
page that will not open, answers with an error status or paints no text is listed
under `ROUTES THAT DID NOT OPEN` with the reason, and the run carries on.

## What it found

Against `https://memora-hazel-nine.vercel.app` on 11 December 2026: 48 page loads,
0 routes failed, 0 problems.

| Check | Problems |
| --- | ---: |
| tap | 0 |
| contrast | 0 |
| overflow | 0 |
| persian | 0 |
| focus | 0 |
| total | 0 |

Exit code `0`. A probe of the same build counted 227 text runs on `/learn`, 133 on
`/dictionary` and 60 Persian runs on `/dictionary`, all passing the direction
check, so a clean result means the checks ran over real content.

## How the checks were proved

A clean run is only worth reading if each check can fail. On a loaded page, with
faults planted in the browser only, the sweep reported a 20 × 20 button (`tap`), a
heading recoloured to its background (`contrast`), a 1200 px box (`overflow`) and a
Persian run forced to `direction: ltr` (`persian`). A control with every focus
style removed had no change on focus, which is what the `focus` check reports.

## What it does not do

It is not a WCAG audit. It checks five things and says nothing about names,
roles, heading order, error messages, motion or reading order. Its limits:

- Text over a gradient or an image is skipped, because the painted colour cannot be
  read without pixels. The same build reported no skips; another build may.
- Large text is held to 4.5:1, stricter than WCAG's 3:1 allowance for it.
- The focus check looks at the control and its parent for a painted change, so a
  ring drawn further up the tree would be missed.
- Nothing is clicked, typed or submitted, so states behind an interaction are not
  reached; a page is measured as it arrives.
- Pages run with reduced motion, so animated states are not measured.
- A clean run means these five checks found nothing on that build, not that the app
  is accessible.
