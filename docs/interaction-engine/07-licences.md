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
- Each animated part is a positioned `Animated.View` around its own `<Svg>` so every
  transform is a View transform — the one kind that behaves identically on
  react-native-svg and react-native-web.
- **One visual consequence:** the house's door fades and rises into place instead of
  drawing itself with an animated `stroke-dashoffset`. A JS-driven SVG attribute
  update is the one technique that does not behave the same on both renderers, so it
  was replaced with an effect that reads the same at 24px. The door's geometry is
  unchanged; `strokeDasharray` is kept as a static attribute.
- Playback is a single monotonic 0→1 progress with `easeInOut`, rather than Motion's
  per-variant transitions. The values and times are upstream's; the interpolation
  between keyframes is linear within that easing.

No icon was retraced, redrawn or renamed. `RATING`-style custom artwork from this
project (`components/TabIcon.tsx`) is untouched and no longer imported.

## This project

Memora's own licence is unchanged. No dependency was added to `package.json`: the
vendored code is source in this repository, not a runtime package. `motion`,
`react-dom` and the rest of the AnimateIcons catalogue are **not** in the bundle —
a test asserts that no file under `components/icons/` imports the package, requires
it, or names a CDN.
