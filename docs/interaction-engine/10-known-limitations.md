# Known limitations

Written to be read before the diff. Nothing here is a defect discovered after the
fact; each is a decision or a boundary.

## 1. Cannot be proven without a thumb

| Claim | Status |
| --- | --- |
| That an iPhone actually ticks on a press | **not verified by this work.** The switch technique was device-confirmed earlier on `main`; this branch does not re-confirm it, and its ADR-03 change cannot change the tick itself (the overlay's DOM is untouched). The device checklist in `11-rollback-and-pr.md` is the re-confirmation. |
| That iOS gives four distinguishable rating weights | It does not. iOS web has one switch sensation. Four weights reach Android and native iOS through the semantic engine, and a unit test pins that mapping. |
| VoiceOver / TalkBack reading order on the new icons | Not run. The icons are `aria-hidden` decoration with no focusable node, and the existing axe assertions in `haptics-lab.spec.ts` still pass, but a real screen reader was not used. |
| The installed-icon (standalone PWA) path | Not opened from an icon in this work. |

## 2. Two compatibility gaps in the UI

- **`components/v4/index.tsx`** — `Row` and `SearchEntry` are still bare
  `Pressable`s with no canonical event. That file carries the uncommitted
  text-to-speech work in the same file, and merging someone else's hunks into this
  branch's commit was the one thing the brief ruled out. Their migration is a
  six-line change once that work lands.
- **Keyboard rating** — `app/session.tsx`'s `keydown` handler still calls `rate()`
  directly. The rating *tiles* emit `review.rate` with a modality-aware event, and
  the outcome event fires for keyboard answers too, but the keyboard path itself has
  no press event. It is deliberate: a key press is not a thumb, and the only thing a
  haptic there would prove is that the engine can be called from anywhere.

## 3. Deliberate visual deviation from upstream

Each destination draws **one SVG** with one transform on the glyph, because
`tests/e2e/shell.spec.ts` requires exactly one stroked 24-unit icon per tab and
counted two when the animated parts were separate SVGs. Three motions are therefore
combined rather than separate:

- the house door does not rise on its own — the whole glyph squashes;
- the target's three rings pulse together instead of 100 ms apart;
- the profile's head and shoulders move as one.

Geometry is upstream's, character for character, and each destination keeps its own
motion, values, times and duration. Scope and reasoning in `07-licences.md`.

## 3a. One existing test needed a scoped locator

`tests/e2e/phase9-activation.spec.ts` asserted `getByText('On', { exact: true })` to
mean "the scheduler is on". Settings now reports the animated-icons switch state as
`On` too, so Playwright's strict mode resolved two elements. The assertion is now
scoped to the scheduler row; it asserts the same thing, more precisely. This is the
only existing test whose *locator* changed, and no assertion was relaxed, skipped or
removed.

## 4. The overlay still nests a control

The iOS switch sits inside a `role="button"`, which axe reports as
`nested-interactive`. That containment *is* the technique, and the existing lab spec
already documents it and asserts the island is inert (`aria-hidden`, `role="none"`,
`tabindex="-1"`). Unchanged by this work.

## 5. Colour is a name, not a rendered value

The colour channel returns a token *name*. A screen that wants a derived shade must
still go through `theme/tokens` helpers. This is by design (a value at the call site
would be a raw colour), but it means the channel alone cannot describe a gradient or
a computed contrast pair.

## 6. Performance evidence has no baseline

`npm run perf` was not captured before the change (see `04-baseline.md`). The report
gives absolute after-numbers and the bundle delta, and does **not** claim a
cold-start comparison it cannot support. The bundle delta is measured, not
estimated.

## 7. `TabIcon` is now unused

`components/TabIcon.tsx` is no longer imported by either navigation surface. It is
left in the tree rather than deleted in this branch: deleting a file someone else may
be editing is exactly the class of merge pain the TTS overlap already caused. It is
not bundled. Delete it deliberately in review if it is not being used elsewhere.

## 8. Two dev-only routes

`/haptics-lab` and `/interaction-lab` both exist. Both are redirects in a production
export, and both are proven so. They are kept separate because they answer different
questions (hardware technique vs engine architecture).
