/**
 * DestinationIcon — the five destinations, drawn once and left still.
 *
 * Geometry and licence: `@animateicons/react@0.13.0`, `lucide` set, by Avijit Dey
 * (https://github.com/Avijit07x/animateicons, https://animateicons.in), MIT. The
 * paths below are upstream's, character for character, and the attribution and
 * the licence travel with them (`docs/interaction-engine/07-licences.md`).
 *
 * What changed in Interaction Engine 1.1.0: the animated mode is gone. Every
 * destination used to register a controller, hold two `Animated.Value`s and run a
 * one-shot transform on each navigation. On an iPhone in Safari that read as
 * heavy and laggy, so the glyphs are now drawn at their settled state — same
 * artwork, same 24-unit grid, same stroke weight, same tint. There is no timer,
 * no subscription, no context and no second view to move: one `<Svg>` per
 * destination, exactly as the shell test requires.
 *
 * Accessibility: the drawing is decoration. `aria-hidden` keeps it out of the
 * accessible name (an SVG title would otherwise be announced on top of the tab's
 * own label); the pressable that contains it owns the name and the role.
 */
import Svg, { Circle, Path, Rect } from 'react-native-svg';
import type { DestinationIconName } from './destinations';

/** Upstream's stroke contract, shared by every icon in the set. */
const STROKE = {
  fill: 'none',
  strokeWidth: 2,
  strokeLinecap: 'round',
  strokeLinejoin: 'round',
} as const;

/** Home: a pitched roof over walls, with a door cut into the base. */
const HomeGlyph = (
  <>
    <Path d="M3 10a2 2 0 0 1 .709-1.528l7-6a2 2 0 0 1 2.582 0l7 6A2 2 0 0 1 21 10v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />
    <Path d="M15 21v-8a1 1 0 0 0-1-1h-4a1 1 0 0 0-1 1v8" />
  </>
);

/** Learn: an open book, cover and spine. */
const LearnGlyph = (
  <>
    <Path d="M20.001 19A2 2 0 0022 17V5a2 2 0 00-1.999-2L16 3.002A5 5 0 0012 5a5 5 0 00-4-2H4a2 2 0 00-2 2v12a2 2 0 001.999 2H8a5 5 0 014 2 5 5 0 014-2z" />
    <Path d="M12 5v16" />
  </>
);

/** Review: two offset cards. */
const ReviewGlyph = (
  <>
    <Path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2" />
    <Rect width="14" height="14" x="8" y="8" rx="2" ry="2" />
  </>
);

/** Practice: three rings around a centre. */
const PracticeGlyph = (
  <>
    <Circle cx="12" cy="12" r="10" />
    <Circle cx="12" cy="12" r="6" />
    <Circle cx="12" cy="12" r="2" />
  </>
);

/** Profile: one figure, a head above open shoulders. */
const ProfileGlyph = (
  <>
    <Circle cx="12" cy="8" r="5" />
    <Path d="M20 21a8 8 0 0 0-16 0" />
  </>
);

const GLYPHS: Record<DestinationIconName, React.ReactElement> = {
  home: HomeGlyph,
  learn: LearnGlyph,
  review: ReviewGlyph,
  practice: PracticeGlyph,
  profile: ProfileGlyph,
};

export function DestinationIcon({
  name,
  color,
  size = 24,
}: {
  name: DestinationIconName;
  /** The caller's tint token; it reaches the strokes, which own no colour. */
  color: string;
  size?: number;
}) {
  return (
    <Svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      stroke={color}
      // `accessible` would reach the DOM as an attribute here: react-dom rejects
      // it, and in a development build that warning opens Expo's error overlay.
      // `aria-hidden` plus `focusable={false}` keeps the glyph out of the
      // accessible tree on both platforms without that detour.
      aria-hidden
      focusable={false}
      {...STROKE}
    >
      {GLYPHS[name]}
    </Svg>
  );
}

export type { DestinationIconName };
