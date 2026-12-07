# Licences and attribution

## AnimateIcons geometry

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

Five glyphs, no others, as static drawings:

| Destination | Upstream component | Upstream file |
| --- | --- | --- |
| Home | `HouseIcon` | `dist/icons/lucide/house-icon.js` |
| Learn | `BookOpenIcon` | `dist/icons/lucide/book-open-icon.js` |
| Review | `CopyIcon` | `dist/icons/lucide/copy-icon.js` |
| Practice | `TargetIcon` | `dist/icons/lucide/target-icon.js` |
| Profile | `UserRoundIcon` | `dist/icons/lucide/user-round-icon.js` |

### What was copied exactly

Every SVG path, circle and rect, character for character, including the
`viewBox="0 0 24 24"` and the `strokeWidth="2"`, `strokeLinecap="round"`,
`strokeLinejoin="round"` contract. That is all of it: 1.1.0 removed the animation,
so no keyframe value, normalised time or duration is reproduced here any more.

### What was adapted, and why

- **One `<svg>` per destination.** `tests/e2e/shell.spec.ts` requires each tab to
  draw exactly one stroked 24-unit icon, so the whole glyph is one drawing rather
  than one element per animated part.
- **Nothing moves.** The drawings render at their settled state on every surface —
  dock, rail, session, lab. The motion the upstream project adds is not used, so the
  MIT notice covers geometry only.

No icon was retraced, redrawn or renamed. The removed `components/TabIcon.tsx`
silhouette set is not used and no longer exists.

## This project

Memora's own licence is unchanged. No dependency was added to `package.json`: the
vendored code is source in this repository, not a runtime package. `motion`,
`react-dom` and the rest of the AnimateIcons catalogue are **not** in the bundle — a
test asserts that no file under `components/icons/` imports the package, requires
it, or names a CDN.
