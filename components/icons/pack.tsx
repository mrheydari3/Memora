/**
 * The icon pack — every glyph the app draws, defined exactly once.
 *
 * ## One pack, one source
 *
 * `registry.ts` owns the names; this file owns the drawings; `components/Icon.tsx`
 * re-exports them as the app's single icon component. A screen, a header action,
 * a row, an empty state, a rating tile and the dock all resolve through
 * `ICON_NAMES`, so a glyph cannot drift between two surfaces and there is no
 * second library, no icon font and no inline `<Svg>` in a component.
 *
 * ## The style: minimal line, quiet two-tone
 *
 * Every glyph is a 24×24 line drawing at stroke 2 with round joins, staying
 * inside a 20×20 optical box (3.5…20.5) so it sits the same in a 16px header
 * button and a 26px dock pill. Geometric and undecorated — the Nocturne Focus
 * language, which separates surfaces by fill, not by ornament.
 *
 * Colour is the part that makes the set feel lit rather than grey:
 *
 *   - the **stroke** takes the caller's tint — the accent of a header, the
 *     warning of a notice, the muted outline of a row;
 *   - one **accent shape** sits behind it, filled in a soft accent wash at low
 *     opacity (`colors.iconAccent`), so the glyph reads as two tones rather than
 *     one flat line.
 *
 * The dock is the same glyph at the same size in both states: the selected
 * destination takes the accent stroke with `colors.accentLine` behind it, an
 * inactive one the muted stroke with `colors.outlineVariant`. Tone changes, size
 * does not.
 *
 * The five destinations' primary geometry is `@animateicons/react@0.13.0`
 * (`lucide` set) by Avijit Dey — https://github.com/Avijit07x/animateicons,
 * https://animateicons.in — MIT, kept character for character so the dock does
 * not move. The rest of the set is drawn for this pack in the same language, and
 * the accent shapes are all drawn here.
 *
 * ## Stillness
 *
 * Nothing here animates, holds a value or subscribes to anything: no `Animated`,
 * no hooks, no timers, no context. An icon is a function of its props.
 *
 * ## Accessibility
 *
 * A glyph is decoration. It is `aria-hidden`, cannot take focus, and carries no
 * label of its own: the control around it (or the words beside it) supplies the
 * name, so a screen reader says "Practice, tab" and never a shape.
 */
import type { ComponentProps, ReactNode } from 'react';
import Svg, { Circle, G, Path, Rect } from 'react-native-svg';
import { colors } from '../../theme/tokens';
import type { IconName } from './registry';

/**
 * One drawing: the stroked line work, and the soft shape behind it.
 *
 * `accent` is optional on purpose. A chevron, a cross or a warning mark is
 * already unambiguous, and a second tone inside it would be noise; the glyphs
 * that carry the product's identity get one.
 */
type Glyph = { primary: ReactNode; accent?: ReactNode };

/** A soft disc accent, sized for a 24-unit grid. */
const disc = (cx: number, cy: number, r: number) => <Circle cx={cx} cy={cy} r={r} />;

/** Home: the pitched roof and door the dock has always drawn (animateicons). */
const HOME: Glyph = {
  primary: (
    <>
      <Path d="M3 10a2 2 0 0 1 .709-1.528l7-6a2 2 0 0 1 2.582 0l7 6A2 2 0 0 1 21 10v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />
      <Path d="M15 21v-8a1 1 0 0 0-1-1h-4a1 1 0 0 0-1 1v8" />
    </>
  ),
  // A lit window in the left room, clear of the door.
  accent: disc(8.6, 14.4, 1.9),
};

/** Learn: an open book, cover and spine (animateicons). */
const BOOK: Glyph = {
  primary: (
    <>
      <Path d="M20.001 19A2 2 0 0022 17V5a2 2 0 00-1.999-2L16 3.002A5 5 0 0012 5a5 5 0 00-4-2H4a2 2 0 00-2 2v12a2 2 0 001.999 2H8a5 5 0 014 2 5 5 0 014-2z" />
      <Path d="M12 5v16" />
    </>
  ),
  accent: disc(7.6, 12.6, 1.8),
};

/** Review: two offset cards (animateicons). */
const CARDS: Glyph = {
  primary: (
    <>
      <Path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2" />
      <Rect width="14" height="14" x="8" y="8" rx="2" ry="2" />
    </>
  ),
  accent: disc(15, 15, 2.2),
};

/** Practice: three rings around a centre (animateicons). */
const RINGS: Glyph = {
  primary: (
    <>
      <Circle cx="12" cy="12" r="10" />
      <Circle cx="12" cy="12" r="6" />
      <Circle cx="12" cy="12" r="2" />
    </>
  ),
  // Behind the rings, so the centre of the target carries the tint.
  accent: disc(12, 12, 4.2),
};

/** Profile: one figure, a head above open shoulders (animateicons). */
const FIGURE: Glyph = {
  primary: (
    <>
      <Circle cx="12" cy="8" r="5" />
      <Path d="M20 21a8 8 0 0 0-16 0" />
    </>
  ),
  accent: disc(12, 8, 2.4),
};

const CHECK: Glyph = { primary: <Path d="M4.8 12.6l4.7 4.7L19.4 6.6" /> };

const CHECK_CIRCLE: Glyph = {
  primary: (
    <>
      <Circle cx="12" cy="12" r="8.6" />
      <Path d="M7.8 12.4l3 3 5.4-6.2" />
    </>
  ),
};

const CLOSE: Glyph = {
  primary: (
    <>
      <Path d="M6 6l12 12" />
      <Path d="M18 6L6 18" />
    </>
  ),
};

const CLEAR: Glyph = {
  primary: (
    <>
      <Circle cx="12" cy="12" r="8.4" />
      <Path d="M9 9l6 6" />
      <Path d="M15 9l-6 6" />
    </>
  ),
};

const ADD: Glyph = {
  primary: (
    <>
      <Path d="M12 4.8v14.4" />
      <Path d="M4.8 12h14.4" />
    </>
  ),
};

const CHEVRON_RIGHT: Glyph = { primary: <Path d="M9.6 5.4l6.6 6.6-6.6 6.6" /> };

const ARROW_BACK: Glyph = {
  primary: (
    <>
      <Path d="M20 12H4.6" />
      <Path d="M10.6 5.6L4.2 12l6.4 6.4" />
    </>
  ),
};

const ARROW_FORWARD: Glyph = {
  primary: (
    <>
      <Path d="M4 12h15.4" />
      <Path d="M13.4 5.6L19.8 12l-6.4 6.4" />
    </>
  ),
};

const MORE_VERT: Glyph = {
  primary: (
    <>
      <Circle cx="12" cy="5.4" r="1.1" />
      <Circle cx="12" cy="12" r="1.1" />
      <Circle cx="12" cy="18.6" r="1.1" />
    </>
  ),
};

const EXPAND_MORE: Glyph = { primary: <Path d="M5.8 9.4L12 15.6l6.2-6.2" /> };

const UNDO: Glyph = {
  primary: (
    <>
      <Path d="M8.6 6.2L3.8 11l4.8 4.8" />
      <Path d="M3.8 11h9.4a5.2 5.2 0 0 1 0 10.4H9.4" />
    </>
  ),
};

/** Refresh / update / sync: the clockwise round arrow. */
const REFRESH: Glyph = {
  primary: (
    <>
      <Path d="M19.6 12a7.6 7.6 0 1 1-2.23-5.37" />
      <Path d="M19.6 4.4v4.6h-4.6" />
    </>
  ),
};

/** Replay: the counter-clockwise round arrow, for "do that again". */
const REPLAY: Glyph = {
  primary: (
    <>
      <Path d="M4.4 12a7.6 7.6 0 1 0 2.23-5.37" />
      <Path d="M4.4 4.4v4.6h4.6" />
    </>
  ),
};

const HISTORY: Glyph = {
  primary: (
    <>
      <Path d="M12 3.8a8.2 8.2 0 1 1-8.06 9.7" />
      <Path d="M3.6 4.4v4.4H8" />
      <Path d="M12 7.8V12l3.2 1.9" />
    </>
  ),
};

const SCHEDULE: Glyph = {
  primary: (
    <>
      <Circle cx="12" cy="12" r="8.4" />
      <Path d="M12 7.2V12l3.4 2" />
    </>
  ),
  accent: disc(12, 12, 2),
};

const SEARCH: Glyph = {
  primary: (
    <>
      <Circle cx="10.8" cy="10.8" r="6.4" />
      <Path d="M15.6 15.6l5.2 5.2" />
    </>
  ),
  accent: disc(10.8, 10.8, 2.6),
};

const SEARCH_OFF: Glyph = {
  primary: (
    <>
      <Circle cx="10.4" cy="10.4" r="6.2" />
      <Path d="M14.8 14.8l5.8 5.8" />
      <Path d="M3.4 3.4l15.2 15.2" />
    </>
  ),
};

const MAP: Glyph = {
  primary: (
    <>
      <Path d="M9 4.2L3.4 6.4v13.4L9 17.6l6 2.4 5.6-2.2V4.4L15 6.6z" />
      <Path d="M9 4.2v13.4" />
      <Path d="M15 6.6v13.4" />
    </>
  ),
  accent: disc(12, 11.4, 1.7),
};

const OPEN_IN_BROWSER: Glyph = {
  primary: (
    <>
      <Rect x="3.4" y="5.4" width="17.2" height="13.2" rx="2" />
      <Path d="M3.4 9.6h17.2" />
    </>
  ),
  accent: disc(6.6, 7.5, 1),
};

const IOS_SHARE: Glyph = {
  primary: (
    <>
      <Path d="M12 3.6v11" />
      <Path d="M8.4 6.8L12 3.2l3.6 3.6" />
      <Path d="M7.4 10.4H5.4v9.4h13.2v-9.4h-2" />
    </>
  ),
};

const DOWNLOAD: Glyph = {
  primary: (
    <>
      <Path d="M12 4v11" />
      <Path d="M7.4 10.4L12 15l4.6-4.6" />
      <Path d="M4.6 20h14.8" />
    </>
  ),
};

const DOWNLOAD_DONE: Glyph = {
  primary: (
    <>
      <Path d="M12 4v11" />
      <Path d="M7.4 10.4L12 15l4.6-4.6" />
      <Path d="M4.6 20h14.8" />
      <Path d="M16.4 13.2l1.6 1.6 2.6-2.8" />
    </>
  ),
};

const UPLOAD: Glyph = {
  primary: (
    <>
      <Path d="M12 20V8.2" />
      <Path d="M7.4 12.8L12 8.2l4.6 4.6" />
      <Path d="M4.6 4.2h14.8" />
    </>
  ),
};

const ERROR_OUTLINE: Glyph = {
  primary: (
    <>
      <Circle cx="12" cy="12" r="8.6" />
      <Path d="M12 7.4v5.6" />
      <Path d="M12 16.4h.01" />
    </>
  ),
};

const WARNING: Glyph = {
  primary: (
    <>
      <Path d="M12 4.2L21 19.8H3z" />
      <Path d="M12 9.6v4.4" />
      <Path d="M12 17.4h.01" />
    </>
  ),
};

const INFO_OUTLINE: Glyph = {
  primary: (
    <>
      <Circle cx="12" cy="12" r="8.6" />
      <Path d="M12 11v6" />
      <Path d="M12 7.4h.01" />
    </>
  ),
};

const CLOUD_OFF: Glyph = {
  primary: (
    <>
      <Path d="M6.6 17.4a4 4 0 0 1 .5-8 5.6 5.6 0 0 1 9.7-1.2 4.4 4.4 0 0 1 3.6 4.3c0 .6-.1 1.1-.3 1.6" />
      <Path d="M4.2 4.2L19.8 19.8" />
    </>
  ),
};

const WIFI_OFF: Glyph = {
  primary: (
    <>
      <Path d="M3.6 4.6L20.4 21.4" />
      <Path d="M6.4 10.4a11 11 0 0 1 4-2.2" />
      <Path d="M2.6 7.4a15 15 0 0 1 4.2-2.4" />
      <Path d="M14.6 8.6a11 11 0 0 1 3 1.8" />
      <Path d="M9.6 14.2a6 6 0 0 1 4.8 0" />
      <Path d="M12 18.4h.01" />
    </>
  ),
};

const LOCK: Glyph = {
  primary: (
    <>
      <Rect x="5.4" y="10.4" width="13.2" height="9.2" rx="2" />
      <Path d="M8.6 10.4V8a3.4 3.4 0 0 1 6.8 0v2.4" />
    </>
  ),
  accent: disc(12, 15, 1.4),
};

const VISIBILITY: Glyph = {
  primary: (
    <>
      <Path d="M2.6 12S6.2 6.4 12 6.4 21.4 12 21.4 12 17.8 17.6 12 17.6 2.6 12 2.6 12z" />
      <Circle cx="12" cy="12" r="2.8" />
    </>
  ),
  accent: disc(12, 12, 2),
};

const STAR: Glyph = {
  primary: (
    <Path d="M12 3.4l2.7 5.5 6 .9-4.35 4.2 1.03 6-5.38-2.83L6.62 20l1.03-6L3.3 9.8l6-.9z" />
  ),
  accent: disc(12, 10.6, 1.7),
};

const BOOKMARK: Glyph = {
  primary: <Path d="M6.4 4.6h11.2v15.8L12 16.2l-5.6 4.2z" />,
  accent: <Rect x="8.6" y="6.8" width="6.8" height="5.6" rx="0.8" />,
};

const FIRE: Glyph = {
  primary: (
    <>
      <Path d="M12 3.2c2.3 3.1 5.6 4.8 5.6 8.9a5.6 5.6 0 0 1-11.2 0c0-4.1 3.3-5.8 5.6-8.9z" />
      <Path d="M12 12.9c.9 1 2.2 1.7 2.2 3.4a2.2 2.2 0 0 1-4.4 0c0-1.7 1.3-2.4 2.2-3.4z" />
    </>
  ),
  accent: disc(12, 16.2, 1.5),
};

const TROPHY: Glyph = {
  primary: (
    <>
      <Path d="M8 4.4h8v4.2a4 4 0 0 1-8 0z" />
      <Path d="M8 6H5.2v1.4a3 3 0 0 0 3 3" />
      <Path d="M16 6h2.8v1.4a3 3 0 0 1-3 3" />
      <Path d="M12 12.6v4" />
      <Path d="M8.6 20.2h6.8" />
    </>
  ),
  accent: disc(12, 6.8, 1.5),
};

const SPARKLE: Glyph = {
  primary: (
    <>
      <Path d="M11 3.4l1.7 4.9 4.9 1.7-4.9 1.7L11 16.6l-1.7-4.9L4.4 10l4.9-1.7z" />
      <Path d="M17.6 15.2l.8 2 2 .8-2 .8-.8 2-.8-2-2-.8 2-.8z" />
    </>
  ),
  accent: disc(11, 10, 1.6),
};

const INSIGHTS: Glyph = {
  primary: (
    <>
      <Path d="M4.8 19.6v-6.8" />
      <Path d="M12 19.6V5.4" />
      <Path d="M19.2 19.6v-7.4" />
    </>
  ),
  accent: disc(12, 8.6, 1.6),
};

const QUERY_STATS: Glyph = {
  primary: (
    <>
      <Circle cx="11" cy="11" r="6" />
      <Path d="M15.2 15.2l5.4 5.4" />
      <Path d="M8.8 13v-2.2" />
      <Path d="M11 13V8.8" />
      <Path d="M13.2 13v-3.4" />
    </>
  ),
};

const PLAY: Glyph = {
  primary: <Path d="M7.8 5.2L19.4 12 7.8 18.8z" />,
  accent: <Path d="M10.6 9.4L15.6 12l-5 2.6z" />,
};

const PLAY_CIRCLE: Glyph = {
  primary: (
    <>
      <Circle cx="12" cy="12" r="8.6" />
      <Path d="M10.2 8.4L15.6 12l-5.4 3.6z" />
    </>
  ),
  accent: <Path d="M11.4 10.2L14 12l-2.6 1.8z" />,
};

const TASK_ALT: Glyph = {
  primary: (
    <>
      <Path d="M4.4 7.4l2.2 2.2 3.6-4" />
      <Path d="M4.4 16.4l2.2 2.2 3.6-4" />
      <Path d="M13.4 8.6h6.2" />
      <Path d="M13.4 17.6h6.2" />
    </>
  ),
};

const ASSIGNMENT: Glyph = {
  primary: (
    <>
      <Rect x="5.4" y="4.4" width="13.2" height="16.2" rx="2" />
      <Path d="M9.4 4.4V2.9h5.2v1.5" />
      <Path d="M9 11h6" />
      <Path d="M9 15h4" />
    </>
  ),
  accent: disc(12, 5.4, 1.1),
};

const TRANSLATE: Glyph = {
  primary: (
    <>
      <Path d="M4.6 7.2h7.4" />
      <Path d="M8.3 4.6v2.6c0 3.2-1.8 6.3-4.2 7.8" />
      <Path d="M5.2 11.4c1 2 3 3.6 5.2 4.4" />
      <Path d="M12.8 19.4L16.4 9l3.6 10.4" />
      <Path d="M14 16.2h4.8" />
    </>
  ),
};

const HEARING: Glyph = {
  primary: (
    <>
      <Path d="M8.6 9.4a3.4 3.4 0 1 1 6.8 0c0 2.2-2 2.9-2.8 4.4-.6 1.1-.4 2.6-1.7 3.4a2.8 2.8 0 0 1-4.1-2.2" />
      <Path d="M5.6 14.6a7.4 7.4 0 0 1-.6-2.2" />
    </>
  ),
};

const VOLUME_UP: Glyph = {
  primary: (
    <>
      <Path d="M4.4 9.8h3.2L12 5.8v12.4l-4.4-4H4.4z" />
      <Path d="M15.4 9.6a3.6 3.6 0 0 1 0 4.8" />
      <Path d="M17.8 7.2a7 7 0 0 1 0 9.6" />
    </>
  ),
};

const VOLUME_OFF: Glyph = {
  primary: (
    <>
      <Path d="M4.4 9.8h3.2L12 5.8v12.4l-4.4-4H4.4z" />
      <Path d="M15.4 9.8l4.4 4.4" />
      <Path d="M19.8 9.8l-4.4 4.4" />
    </>
  ),
};

const MIC: Glyph = {
  primary: (
    <>
      <Rect x="9" y="3.4" width="6" height="11" rx="3" />
      <Path d="M6.2 11.4a5.8 5.8 0 0 0 11.6 0" />
      <Path d="M12 17.2v3.4" />
    </>
  ),
  accent: disc(12, 7.4, 1.4),
};

const TOUCH_APP: Glyph = {
  primary: (
    <>
      <Circle cx="12" cy="9" r="2.6" />
      <Path d="M5.2 13.2a8 8 0 0 0 13.6 0" />
      <Path d="M12 16.2v4" />
    </>
  ),
  accent: disc(12, 9, 4.6),
};

const ACCESSIBILITY: Glyph = {
  primary: (
    <>
      <Circle cx="12" cy="5" r="1.9" />
      <Path d="M6.4 9.6c3.7 1 7.5 1 11.2 0" />
      <Path d="M12 8.4v5.2" />
      <Path d="M8.4 20.2L12 13.6l3.6 6.6" />
    </>
  ),
};

const VIBRATION: Glyph = {
  primary: (
    <>
      <Rect x="8.6" y="5.2" width="6.8" height="13.6" rx="1.8" />
      <Path d="M5.4 9v6" />
      <Path d="M18.6 9v6" />
      <Path d="M2.8 10.6v2.8" />
      <Path d="M21.2 10.6v2.8" />
    </>
  ),
};

const SPEED: Glyph = {
  primary: (
    <>
      <Path d="M4.2 17.4a9 9 0 1 1 15.6 0" />
      <Path d="M12 13.6l3.6-4.4" />
      <Path d="M12 17.6h.01" />
    </>
  ),
  accent: disc(12, 13.6, 1.6),
};

const BOLT: Glyph = {
  primary: <Path d="M13.4 3.4L6.6 13.4h4.6l-.6 7.2 6.8-10h-4.4z" />,
};

const SWAP_HORIZ: Glyph = {
  primary: (
    <>
      <Path d="M4 8.4h13.4" />
      <Path d="M14.4 5.2l3.2 3.2-3.2 3.2" />
      <Path d="M20 15.6H6.6" />
      <Path d="M9.6 12.4l-3.2 3.2 3.2 3.2" />
    </>
  ),
};

const KEYBOARD: Glyph = {
  primary: (
    <>
      <Rect x="2.8" y="6.4" width="18.4" height="11.2" rx="2" />
      <Path d="M7 10.2h.01" />
      <Path d="M10.4 10.2h.01" />
      <Path d="M13.8 10.2h.01" />
      <Path d="M17.2 10.2h.01" />
      <Path d="M9 14.2h6" />
    </>
  ),
};

const GRID_VIEW: Glyph = {
  primary: (
    <>
      <Rect x="3.8" y="3.8" width="6.8" height="6.8" rx="1.6" />
      <Rect x="13.4" y="3.8" width="6.8" height="6.8" rx="1.6" />
      <Rect x="3.8" y="13.4" width="6.8" height="6.8" rx="1.6" />
      <Rect x="13.4" y="13.4" width="6.8" height="6.8" rx="1.6" />
    </>
  ),
  accent: <Rect x="15.4" y="15.4" width="2.8" height="2.8" rx="0.8" />,
};

const FORMAT_QUOTE: Glyph = {
  primary: (
    <>
      <Path d="M9.4 6.6H5.6v5.2h3.8v5.6H5.6" />
      <Path d="M18.4 6.6h-3.8v5.2h3.8v5.6h-3.8" />
    </>
  ),
};

const TRENDING_FLAT: Glyph = {
  primary: (
    <>
      <Path d="M4 12h13.4" />
      <Path d="M14.4 8.8L17.6 12l-3.2 3.2" />
      <Path d="M4 17.4h16" />
    </>
  ),
};

const LAYERS: Glyph = {
  primary: (
    <>
      <Path d="M12 3.4l8.4 4.6-8.4 4.6L3.6 8z" />
      <Path d="M20.4 12.4L12 17l-8.4-4.6" />
      <Path d="M20.4 16.4L12 21l-8.4-4.6" />
    </>
  ),
};

const TRACK_CHANGES: Glyph = {
  primary: (
    <>
      <Circle cx="12" cy="12" r="8.4" />
      <Circle cx="12" cy="12" r="3.4" />
      <Path d="M12 1.8v2.4" />
      <Path d="M12 19.8v2.4" />
      <Path d="M1.8 12h2.4" />
      <Path d="M19.8 12h2.4" />
    </>
  ),
  accent: disc(12, 12, 1.6),
};

const SETTINGS: Glyph = {
  primary: (
    <>
      <Circle cx="12" cy="12" r="3.2" />
      <Path d="M12 3.6v2.6" />
      <Path d="M12 17.8v2.6" />
      <Path d="M3.6 12h2.6" />
      <Path d="M17.8 12h2.6" />
      <Path d="M6.1 6.1l1.9 1.9" />
      <Path d="M16 16l1.9 1.9" />
      <Path d="M17.9 6.1L16 8" />
      <Path d="M8 16l-1.9 1.9" />
    </>
  ),
};

const MEMORY: Glyph = {
  primary: (
    <>
      <Rect x="7" y="7" width="10" height="10" rx="1.8" />
      <Path d="M10 3.4V7" />
      <Path d="M14 3.4V7" />
      <Path d="M10 17v3.6" />
      <Path d="M14 17v3.6" />
      <Path d="M3.4 10H7" />
      <Path d="M3.4 14H7" />
      <Path d="M17 10h3.6" />
      <Path d="M17 14h3.6" />
    </>
  ),
  accent: <Rect x="10" y="10" width="4" height="4" rx="1" />,
};

const STORAGE: Glyph = {
  primary: (
    <>
      <Path d="M4 6.4c0-1.4 3.6-2.6 8-2.6s8 1.2 8 2.6-3.6 2.6-8 2.6-8-1.2-8-2.6z" />
      <Path d="M4 6.4v11.2c0 1.4 3.6 2.6 8 2.6s8-1.2 8-2.6V6.4" />
      <Path d="M4 12c0 1.4 3.6 2.6 8 2.6s8-1.2 8-2.6" />
    </>
  ),
  accent: disc(12, 6.4, 2),
};

const AUTO_DELETE: Glyph = {
  primary: (
    <>
      <Path d="M4.6 7.2h14.8" />
      <Path d="M9.4 7.2V4.8h5.2v2.4" />
      <Path d="M6.6 7.2l.9 12.2h9l.9-12.2" />
      <Path d="M10.4 11v4.6" />
      <Path d="M13.6 11v4.6" />
    </>
  ),
};

const HEALING: Glyph = {
  primary: (
    <>
      <Rect x="2.6" y="9.2" width="18.8" height="5.6" rx="2.8" transform="rotate(-45 12 12)" />
      <Path d="M9.4 9.4l5.2 5.2" />
    </>
  ),
  accent: disc(12, 12, 1.5),
};

/**
 * The drawings, keyed by the registry's names.
 *
 * `Record<IconName, Glyph>` is the contract: a name in `ICON_NAMES` without a
 * drawing, or a drawing without a name, fails to compile.
 */
const GLYPHS: Record<IconName, Glyph> = {
  home: HOME,
  learn: BOOK,
  review: CARDS,
  practice: RINGS,
  profile: FIGURE,
  'menu-book': BOOK,

  check: CHECK,
  'check-circle': CHECK_CIRCLE,
  close: CLOSE,
  clear: CLEAR,
  add: ADD,
  'chevron-right': CHEVRON_RIGHT,
  'more-vert': MORE_VERT,
  'arrow-back': ARROW_BACK,
  'arrow-forward': ARROW_FORWARD,
  'expand-more': EXPAND_MORE,
  undo: UNDO,
  refresh: REFRESH,
  update: REFRESH,
  sync: REFRESH,
  replay: REPLAY,
  history: HISTORY,
  schedule: SCHEDULE,

  search: SEARCH,
  'search-off': SEARCH_OFF,
  map: MAP,
  'open-in-browser': OPEN_IN_BROWSER,
  'ios-share': IOS_SHARE,
  download: DOWNLOAD,
  'download-done': DOWNLOAD_DONE,
  upload: UPLOAD,

  'error-outline': ERROR_OUTLINE,
  warning: WARNING,
  'info-outline': INFO_OUTLINE,
  'cloud-off': CLOUD_OFF,
  'wifi-off': WIFI_OFF,
  'lock-outline': LOCK,
  visibility: VISIBILITY,

  star: STAR,
  bookmark: BOOKMARK,
  'bookmark-border': BOOKMARK,
  'local-fire-department': FIRE,
  'emoji-events': TROPHY,
  'auto-awesome': SPARKLE,
  insights: INSIGHTS,
  'query-stats': QUERY_STATS,
  'play-arrow': PLAY,
  'play-circle-outline': PLAY_CIRCLE,
  'task-alt': TASK_ALT,
  assignment: ASSIGNMENT,
  translate: TRANSLATE,
  hearing: HEARING,
  'volume-up': VOLUME_UP,
  'volume-off': VOLUME_OFF,
  'record-voice-over': MIC,
  'touch-app': TOUCH_APP,
  accessibility: ACCESSIBILITY,
  vibration: VIBRATION,
  speed: SPEED,
  bolt: BOLT,
  'swap-horiz': SWAP_HORIZ,
  keyboard: KEYBOARD,
  'grid-view': GRID_VIEW,
  'format-quote': FORMAT_QUOTE,
  'trending-flat': TRENDING_FLAT,
  layers: LAYERS,
  'track-changes': TRACK_CHANGES,

  settings: SETTINGS,
  memory: MEMORY,
  storage: STORAGE,
  'auto-delete': AUTO_DELETE,
  healing: HEALING,
};

export type IconProps = {
  /** One of the registry's names. A typo is a compile error, not an empty box. */
  name: IconName;
  /** A token size (`iconSize.*`); the glyph is drawn on a 24-unit grid. */
  size?: number;
  /** The context's tint: accent, foreground, warning, muted outline… */
  color?: string;
  /**
   * The soft shape behind the line work. Defaults to the pack's accent wash;
   * a muted context (an inactive dock destination) passes its own quiet wash.
   */
  accent?: string;
  style?: ComponentProps<typeof Svg>['style'];
};

/**
 * One icon, from the one pack.
 *
 * Decoration only: `aria-hidden` keeps it out of the accessible name, and
 * `focusable={false}` keeps it out of the tab order on the web. `fill="none"`
 * is the line style's contract, and the shell test asserts it on every dock
 * glyph.
 */
export function Icon({ name, size = 24, color = colors.onSurface, accent, style }: IconProps) {
  const glyph = GLYPHS[name];

  return (
    <Svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke={color}
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
      focusable={false}
      style={style}
    >
      {/* The soft tone sits behind the line work, so a stroke never breaks. */}
      {glyph.accent ? (
        <G fill={accent ?? colors.iconAccent} stroke="none">
          {glyph.accent}
        </G>
      ) : null}
      {glyph.primary}
    </Svg>
  );
}
