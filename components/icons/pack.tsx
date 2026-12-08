/**
 * The icon pack — every glyph the app draws, rendered exactly once.
 *
 * ## One pack, one source, one family
 *
 * `registry.ts` owns the names, `phosphor.ts` holds the official Phosphor
 * artwork for those names, and `components/Icon.tsx` re-exports them as the
 * app's single icon component. A screen, a header action, a row, an empty state,
 * a rating tile and the dock all resolve through `ICON_NAMES`, so a glyph cannot
 * drift between two surfaces and there is no second library, no icon font and no
 * inline `<Svg>` in a component.
 *
 * ## The artwork is Phosphor's, unmodified
 *
 * `@phosphor-icons/core@2.1.1`, MIT — https://phosphoricons.com. The paths in
 * `phosphor.ts` are the upstream `d` strings character for character, on
 * Phosphor's 256-unit grid, and this file is the only place that scales them:
 * one group at `24 ÷ 256` inside the app's 24-unit viewBox. The scale is a
 * coordinate transform, not a redraw, so a glyph at 13px and the same glyph at
 * 28px are the same drawing.
 *
 * ## Weights
 *
 * Duotone is the default, and it is Phosphor's own duotone: a second shape
 * behind the front layer. That shape takes its colour from the theme — never a
 * literal in a screen — so the two tones stay inside the Nocturne Focus palette:
 *
 *   - the **front layer** takes the caller's tint: the accent of a header, the
 *     warning of a notice, the muted outline of a row;
 *   - the **second tone** is `colors.iconSecondary` (a soft accent wash) at rest,
 *     or whatever a caller passes in `accent` (the dock trades it by state).
 *
 * Regular is for compact utilities (see `UTILITY_ICONS`), and Fill exists for
 * one job only: an explicit selected, saved or completed state, where the solid
 * silhouette is the point.
 *
 * ## Stillness
 *
 * Nothing here animates, holds a value or subscribes to anything: no `Animated`,
 * no hooks, no timers, no context. An icon is a function of its props. Haptics
 * belong to the control around it.
 *
 * ## Accessibility
 *
 * A glyph is decoration. It is `aria-hidden`, cannot take focus, and carries no
 * label of its own: the control around it (or the words beside it) supplies the
 * name, so a screen reader says "Practice, tab" and never a shape.
 */
import type { ComponentProps } from 'react';
import Svg, { G, Path } from 'react-native-svg';
import { colors } from '../../theme/tokens';
import { GRID_SCALE, ICON_GRID, PHOSPHOR_DATA } from './phosphor';
import { defaultWeight, type IconName, type IconWeight } from './registry';

export type IconProps = {
  /** One of the registry's names. A typo is a compile error, not an empty box. */
  name: IconName;
  /** A token size (`iconSize.*`); the glyph is drawn on a 24-unit grid. */
  size?: number;
  /** The context's tint: accent, foreground, warning, muted outline… */
  color?: string;
  /**
   * The duotone second tone. Defaults to the pack's accent wash; a muted context
   * (an inactive dock destination) passes its own quiet wash.
   */
  accent?: string;
  /**
   * Duotone, Regular or Fill. Omitted means the glyph's own default: Duotone for
   * content, Regular for the compact utilities in `UTILITY_ICONS`.
   */
  weight?: IconWeight;
  style?: ComponentProps<typeof Svg>['style'];
};

/**
 * One icon, from the one pack.
 *
 * Decoration only: `aria-hidden` keeps it out of the accessible name, and
 * `focusable={false}` keeps it out of the tab order on the web. The shell test
 * asserts one 24-unit `<svg>` with `fill="none"` per dock tab; the colour lives
 * on the paths, so the root stays a transparent box.
 */
export function Icon({ name, size = 24, color = colors.onSurface, accent, weight, style }: IconProps) {
  const artwork = PHOSPHOR_DATA[name];
  const tone = weight ?? defaultWeight(name);
  const front = tone === 'fill' ? artwork.solid : tone === 'regular' ? artwork.regular : artwork.duotone;

  return (
    <Svg
      width={size}
      height={size}
      viewBox={`0 0 ${ICON_GRID} ${ICON_GRID}`}
      fill="none"
      aria-hidden
      focusable={false}
      style={style}
    >
      {/* Phosphor draws on 256 units; the app's grid is 24. Scaling the group
          keeps the official coordinates untouched while the viewBox stays the
          24-unit box every screen and test expects. */}
      <G transform={`scale(${GRID_SCALE})`}>
        {/* The soft tone sits behind the front layer, so a shape never breaks. */}
        {tone === 'duotone'
          ? artwork.secondary.map((d, index) => (
              <Path key={`secondary-${index}`} d={d} fill={accent ?? colors.iconSecondary} />
            ))
          : null}
        {front.map((d, index) => (
          <Path key={`front-${index}`} d={d} fill={color} />
        ))}
      </G>
    </Svg>
  );
}
