import type { ReactElement } from 'react';
import type { TextStyle } from 'react-native';
import Svg, { Circle, Path, Rect } from 'react-native-svg';

export type TabIconName = 'home' | 'learn' | 'review' | 'practice' | 'profile';

type TabIconProps = {
  name: TabIconName;
  /** The caller's tint token; it reaches the strokes through `currentColor`. */
  color: string;
  /** Rendered box in px. The geometry is a 24-unit grid, so 24 keeps 1.75 exact. */
  size?: number;
};

/**
 * The five destinations as drawn line icons, not icon-font glyphs.
 *
 * Why drawn: an icon font is text in a private-use code point, so its weight and
 * optical size are decided by the face and its shapes read as generic Material
 * glyphs. These are stroked paths on a 24-unit grid at 1.75 units, so one
 * optical weight holds at the dock's 24px, and the tint arrives as
 * `currentColor` — the dock's active/inactive colours, the selection lens and
 * the focus ring keep working without this file knowing about any of them.
 *
 * The silhouettes are deliberately distinct at 24px on the ink surface: a pitched
 * roof, an open book, two offset cards, a three-ring target and a single figure.
 * Nothing here is a trace of the glyphs that were replaced.
 */
export function TabIcon({ name, color, size = 24 }: TabIconProps) {
  // A `TextStyle` carries `color`, which is what `currentColor` resolves
  // against. `ViewStyle` has no colour, so the cast is to the text style type
  // rather than to `any`; the same prop is valid on the SVG host on web.
  const tint: TextStyle = { color };

  return (
    <Svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
      style={tint}
    >
      {SHAPES[name]}
    </Svg>
  );
}

/** Home: a pitched roof over walls, with a door cut into the base. */
const HomeIcon = (
  <>
    <Path d="M3.9 10.3 12 3.7l8.1 6.6" />
    <Path d="M5.8 9.35V20.3h12.4V9.35" />
    <Path d="M9.95 20.3v-5.55h4.1v5.55" />
  </>
);

/** Learn: an open book, two pages meeting at the spine. */
const LearnIcon = (
  <>
    <Path d="M12 6.9c-1.5-1.15-3.4-1.8-5.4-1.8H4.9v11.8h1.7c2 0 3.9.65 5.4 1.8" />
    <Path d="M12 6.9c1.5-1.15 3.4-1.8 5.4-1.8h1.7v11.8h-1.7c-2 0-3.9.65-5.4 1.8" />
    <Path d="M12 6.9v11.8" />
  </>
);

/** Review: two cards, the front one offset so the stack reads at a glance. */
const ReviewIcon = (
  <>
    <Path d="M7.4 13.05V6.6a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v6.45" />
    <Rect x="3.6" y="9.7" width="12.9" height="10.4" rx="2.1" />
  </>
);

/** Practice: a target, three rings and a filled-looking centre. */
const PracticeIcon = (
  <>
    <Circle cx="12" cy="12" r="8.2" />
    <Circle cx="12" cy="12" r="4.4" />
    <Circle cx="12" cy="12" r="1.1" />
  </>
);

/** Profile: one figure, a head above open shoulders. */
const ProfileIcon = (
  <>
    <Circle cx="12" cy="7.95" r="3.7" />
    <Path d="M4.9 20.25c0-3.55 3.18-5.6 7.1-5.6s7.1 2.05 7.1 5.6" />
  </>
);

const SHAPES: Record<TabIconName, ReactElement> = {
  home: HomeIcon,
  learn: LearnIcon,
  review: ReviewIcon,
  practice: PracticeIcon,
  profile: ProfileIcon,
};
