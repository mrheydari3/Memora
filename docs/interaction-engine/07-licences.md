# Licences and attribution

## Phosphor Icons

| Field | Value |
| --- | --- |
| Project | Phosphor Icons — https://phosphoricons.com |
| Source | https://github.com/phosphor-icons/core |
| Package | `@phosphor-icons/core` (a dev-time source of artwork, not a runtime) |
| Version pinned | **2.1.1** |
| Licence | **MIT** |
| Authors | Helena Zhang and Tobias Fried |
| Copyright | © 2023 Phosphor Icons, reproduced under the MIT licence |

MIT requires the copyright notice and permission notice to be included in
distributed copies. The full text ships beside the artwork in
`components/icons/LICENSE-phosphor.md`, the generated file names the project, the
release and the licence in its header, and a unit test fails if any of those
lines disappear (`tests/ui/icons.test.ts`, `tests/ui/icon-pack.test.ts`).

### What is vendored

Only the glyphs the app draws — 69 of them, named in
`components/icons/registry.ts`. For each name the generator takes three official
files: `assets/duotone/<name>-duotone.svg`, `assets/regular/<name>.svg` and
`assets/fill/<name>-fill.svg`. Nothing else from the catalogue is reachable from
this build.

### What was copied exactly

Every `<path>` `d` attribute, character for character, including Phosphor's
`viewBox="0 0 256 256"` coordinates. The duotone file's two layers are kept
separately: the back layer (the shape upstream marks `opacity="0.2"`) and the
front layer, which is that weight's own inset drawing rather than the Regular
path. A test re-derives all four layers from the installed package and compares a
fingerprint against the committed file, so a hand-edited path fails CI.

### What was adapted, and why

- **The grid.** Phosphor draws on 256 units; the app's icon box is 24, and
  `tests/e2e/shell.spec.ts` requires each dock tab to draw one 24-unit `<svg>`.
  `components/icons/pack.tsx` therefore renders the artwork inside a single
  `scale(24 ÷ 256)` group. That is a coordinate transform, not a redraw: the
  stored paths keep their official coordinates and stroke-free geometry.
- **The duotone second tone.** Upstream paints the back layer at 20% of the glyph
  colour. The app paints it with `colors.iconSecondary` (or a context's own
  token), so the second tone is one palette decision and never a literal in a
  screen.
- **Nothing moves.** Glyphs render at rest on every surface — dock, rail,
  session, lab. No keyframe, timer or animation runtime is involved, and no icon
  triggers haptics; the control around it owns feedback.

No icon was retraced, redrawn or renamed. The Material icon font and the
hand-drawn pack it replaced are gone: `@expo/vector-icons`, the `material` web
font face and `public/fonts/MaterialIcons.ttf` were removed with the last call
site.

## This project

Memora's own licence is unchanged. No runtime icon dependency was added: the
artwork is generated source in this repository. `@phosphor-icons/core` is a
`devDependencies` entry used by `npm run build:icons`, and a test asserts it is
not a runtime dependency, that no file under `components/icons/` imports an icon
package, requires one, or names a CDN.
