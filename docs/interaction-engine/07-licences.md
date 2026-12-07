# Licences and attribution

## AnimateIcons

| Field | Value |
| --- | --- |
| Project | AnimateIcons — https://animateicons.in |
| Source | https://github.com/Avijit07x/animateicons |
| Package | `@animateicons/react` |
| Version pinned | **0.13.0** |
| Licence | **MIT** |
| Author | Avijit Dey |
| Copyright | © AnimateIcons contributors, reproduced under the MIT licence |

MIT requires the copyright notice and permission notice to be included in
distributed copies. The vendored file carries the author, the licence, the pinned
version and the repository URL in its header, and a unit test fails if any of those
lines disappear (`tests/ui/icons.test.ts`).

### What is vendored

Five icons, no others:

| Destination | Upstream component | Upstream file |
| --- | --- | --- |
| Home | `HouseIcon` | `dist/icons/lucide/house-icon.js` |
| Learn | `BookOpenIcon` | `dist/icons/lucide/book-open-icon.js` |
| Review | `CopyIcon` | `dist/icons/lucide/copy-icon.js` |
| Practice | `TargetIcon` | `dist/icons/lucide/target-icon.js` |
| Profile | `UserRoundIcon` | `dist/icons/lucide/user-round-icon.js` |

### What was copied exactly

- Every SVG path, circle and rect, character for character, including the
  `viewBox="0 0 24 24"`, `strokeWidth="2"`, `strokeLinecap="round"` and
  `strokeLinejoin="round"` contract.
- The keyframe values: house scale `[1, .8, 1.06, 1]`, book `scaleX [1, .8, 1.05,
  1]`, copy `x/y [0, -3, 0]` + `rotate [0, 360]` and the back path's `[0, 3, 0]`,
  target ring scales `1.7 / 1.22 / 1.08`, profile `y [0, -1.5, .5, 0]` and
  `scaleY [1, .88, 1.04, 1]`.
- The normalised times (`[0, .35, .75, 1]`, `[0, .3, .72, 1]`, `[0, .35, .7, 1]`),
  the durations (700 / 800 / 900 / 700 / 600 ms) and the 100 ms stagger between the
  three target rings.

### What was adapted, and why

- The driver is React Native `Animated`, not `motion`. Upstream targets the DOM;
  this app builds for native too, and its motion layer is `Animated` (ADR-06).
- **One `<svg>` per destination**, with the animation as a View transform on the
  glyph. This is a contract, not a preference: `tests/e2e/shell.spec.ts` requires
  each destination to draw exactly one stroked 24-unit icon, and it counted two
  when the animated parts were separate SVGs (which is how the first revision was
  written, and how it was caught). A single glyph transform runs on the native
  driver and behaves identically on react-native-svg and react-native-web.
- **The visual consequences, stated plainly:**
  1. the house door does not draw or rise separately — the whole glyph squashes;
  2. the target's three rings pulse together, where upstream pulses them 100 ms
     apart; the reach of the pulse is the outer ring's own upstream factor (1.7);
  3. the profile's head and shoulders move as one.
  Every other motion — the book's `scaleX`, the copy's lift and single turn, the
  house's squash — is upstream's own whole-glyph motion with upstream's values,
  times and duration. All geometry is unchanged.
- Playback is a single monotonic 0→1 progress with `easeInOut`, rather than Motion's
  per-variant transitions. Interpolation within a value's own window is linear.

No icon was retraced, redrawn or renamed. `RATING`-style custom artwork from this
project (`components/TabIcon.tsx`) is untouched and no longer imported.

## This project

Memora's own licence is unchanged. No dependency was added to `package.json`: the
vendored code is source in this repository, not a runtime package. `motion`,
`react-dom` and the rest of the AnimateIcons catalogue are **not** in the bundle —
a test asserts that no file under `components/icons/` imports the package, requires
it, or names a CDN.
