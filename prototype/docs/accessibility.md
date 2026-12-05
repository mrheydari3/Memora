# Accessibility

Target: WCAG 2.2 level AA intent for every screen in the prototype. This document records what was
implemented, what was measured, and what was **not** verified.

## 1. Implemented

### Structure and navigation
- One `<main id="main">` per page, `tabIndex={-1}`, focused on every route change so a keyboard or
  screen-reader user lands on the new content, not at the top of the document (2.4.3, 4.1.3).
- A polite live region announces the destination after navigation.
- A skip link to `#main` is the first focusable element in the document.
- Landmarks: `<nav aria-label="Primary">` for the dock and the rail, one per layout.
- Page titles (`document.title`) include the screen name.

### Keyboard
- Every control is a real `<button>`, `<a>`, `<input>`, `<textarea>` or `<select>`; no clickable divs.
- Choice questions accept keys 1–4; typed answers submit on Enter; sheets close on Escape and trap
  focus while open; rating keys are reachable in order.
- Focus is visible on every interactive element (a 1.5px primary outline with an offset).
- The session is a route, so Back does not silently abandon it — leaving asks first.

### Semantics
- Persian content carries `lang="fa" dir="rtl"`; English content `lang="en" dir="ltr"`.
- Feedback is `role="status"` with `aria-live="polite"`, and correctness is announced in words
  ("Correct" / "Incorrect"), never by colour alone.
- Correct and wrong options also carry an icon and a text label, so colour is never the only signal
  (1.4.1).
- Charts have accessible names and their numbers are repeated in text; no information exists only in
  a graphic.
- Form fields have labels (visible or `.sr-only`); the search field is a labelled input.

### Targets and layout
- WCAG 2.2 SC 2.5.8 (minimum 24×24): measured across nine routes at nine widths — **zero** controls
  below 24px in either dimension.
- Reflow at 320px (1.4.10): measured — **zero horizontal overflow** on any route at 320px.
- Text can be resized to 200% without loss of content (rem-based type; no fixed-height text boxes).

### Motion and preferences
- `prefers-reduced-motion` disables entrance and reveal animations.
- The same behaviour is available as an in-app preference (persisted).
- No autoplaying audio; auto-pronunciation is opt-in and can be turned off in onboarding or Settings.

### Automated audit (axe-core)

`npm run verify:a11y` runs axe-core 4.14.1 in headless Chromium against **15 surfaces at two widths**
(390 and 1440) with the rule tags `wcag2a, wcag2aa, wcag21a, wcag21aa, wcag22aa, best-practice`:

**0 violations, 0 serious or critical.**

The audit drove real fixes rather than being a rubber stamp: the brand link, Home search button,
level cards, practice mode cards and rating keys each had an `aria-label` that differed from their
visible text (WCAG 2.5.3, label in name); those labels were removed so the accessible name is the
visible name. The Sheet now portals to `<body>` and marks `#root` inert while open, so a dialog cannot
leave the page behind it reachable (2.4.3, 4.1.2).

### 200% text size

`npm run verify:zoom` doubles the root font (16px → 32px) and re-measures nine routes at 1440, 1024,
768 and 390: **0px overflow, 0 clipped blocks, 0 elements past the edge at every width** (WCAG 1.4.4).
The pass found real overflow in the screen-reader tables, the definition lists and the statistics
chip row; all three were fixed before the run above.

## 2. Measured contrast

Computed from `theme/palette.js` with the WCAG relative-luminance formula:

| Text role | On | Ratio | Requirement | Result |
| --- | --- | --- | --- | --- |
| on-surface | background | 15.29:1 | 4.5:1 | Pass |
| on-surface | surface | 14.63:1 | 4.5:1 | Pass |
| on-surface-variant | surface | 10.81:1 | 4.5:1 | Pass |
| outline (captions) | background | 10.70:1 | 4.5:1 | Pass |
| primary | background | 9.87:1 | 4.5:1 | Pass |
| on-primary | primary | 9.37:1 | 4.5:1 | Pass |
| success | background | 10.69:1 | 4.5:1 | Pass |
| warning | background | 12.39:1 | 4.5:1 | Pass |
| error | background | 8.38:1 | 4.5:1 | Pass |
| info | background | 11.78:1 | 4.5:1 | Pass |
| outline-soft | background | 2.02:1 | 4.5:1 | Not text — decorative hairlines only |

No text in the prototype uses `outline-soft`. If Stage Two wants it for text, it must be changed.

## 3. Not verified

These are honest gaps, not passes:

1. **No screen-reader session was run** with VoiceOver, NVDA or TalkBack. Markup is written for it and
   axe finds no structural fault, but no transcript of an actual session exists.
2. **Persian screen-reader pronunciation** was not tested with a Persian voice. RTL and `lang` are
   set; actual speech output is unverified.
3. **Focus-visible styling** was implemented and observed during the walkthrough, not audited element
   by element.
4. **Colour vision deficiency** was not simulated. Colour is never the sole signal by design, but
   that claim was reviewed by reading the code, not by testing with a simulator.
5. **The 200% pass is text-size zoom**, not browser page zoom: page zoom also scales px lengths and
   media-query thresholds, and that variant was not measured.
6. **Text spacing (WCAG 1.4.12)** was not tested with the bookmarklet values.

## 4. Known risks

- The dock's small labels (11px) sit at the low end of comfortable; they pass contrast but a real
  usability test may show them as too small on a phone at arm's length.
- The rating keys show three pieces of information (label, interval, key number) in a small target
  area. They measure above 24px, but density may still be a problem for motor-impaired users.
- The prototype's toast auto-dismisses after 2.2s and is not focusable. It is supplementary; no
  action depends on reading it.

## 5. What Stage Two must add

1. A screen-reader pass per destination, recorded.
2. Automated axe checks in CI on the built output (the script used here is dev-only and stays in the
   repository as the starting point).
3. A browser page-zoom pass and a text-spacing (1.4.12) check.
4. Real-device target-size verification (RN hit slop differs from the browser).
5. A reduced-motion visual check on device.
