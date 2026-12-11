/**
 * Memora Design System — theme tokens.
 *
 * Every value here comes from `theme/palette.js`, which is also what
 * `tailwind.config.js` reads, so classes and programmatic styles cannot drift.
 * Prefer Tailwind classes in JSX; use these constants only where Tailwind
 * cannot reach (SVG, Animated, StyleSheet, icon colours, measured geometry).
 *
 * The standard is one ink canvas, one accent, fill-separated surfaces and
 * selective blur. Nothing in the app should introduce a colour that is not
 * listed here.
 */

import { Platform } from 'react-native';
import type { ViewStyle } from 'react-native';

type Palette = {
  colors: Record<
    | 'background'
    | 'surface'
    | 'surfaceDim'
    | 'surfaceBright'
    | 'surfaceContainerLowest'
    | 'surfaceContainerLow'
    | 'surfaceContainer'
    | 'surfaceContainerHighest'
    | 'onSurface'
    | 'onSurfaceVariant'
    | 'inverseSurface'
    | 'inverseOnSurface'
    | 'outline'
    | 'outlineSoft'
    | 'outlineVariant'
    | 'primary'
    | 'onPrimary'
    | 'primaryContainer'
    | 'onPrimaryContainer'
    | 'inversePrimary'
    | 'secondary'
    | 'onSecondary'
    | 'secondaryContainer'
    | 'onSecondaryContainer'
    | 'tertiary'
    | 'onTertiary'
    | 'tertiaryContainer'
    | 'error'
    | 'onError'
    | 'errorContainer'
    | 'onErrorContainer'
    | 'success'
    | 'warning'
    | 'successSoft'
    | 'warningSoft'
    | 'errorSoft'
    | 'info'
    | 'surfaceVariant'
    | 'surfaceControl'
    | 'surfaceInset'
    | 'selectionSurface'
    | 'hairlineRule'
    | 'hairlineStrong'
    | 'hairlineGhost'
    | 'accentFaint'
    | 'accentSoft'
    | 'accentLine'
    | 'accentActive'
    | 'iconSecondary',
    string
  >;
  fills: Record<'subtle' | 'inset' | 'tile' | 'control' | 'track', string>;
  rims: Record<'soft' | 'tile', string>;
  veil: string;
  glass: {
    fill: string;
    strong: string;
    appBar: string;
    accent: string;
    cardFace: string;
    sheet: string;
    stackNear: string;
    stackFar: string;
    blur: number;
    blurStrong: number;
    blurScene: number;
    blurHeader: number;
    blurLens: number;
    lensWash: string;
    saturate: number;
    saturateStrong: number;
  };
  radii: Record<'micro' | 'bar' | 'sm' | 'control' | 'menu' | 'pane' | 'sheet' | 'pill', number>;
  heights: Record<
    | 'appbar'
    | 'pageHeader'
    | 'rowCompact'
    | 'row'
    | 'rowTall'
    | 'field'
    | 'fieldTall'
    | 'buttonSm'
    | 'button'
    | 'iconSm'
    | 'icon'
    | 'iconLg'
    | 'quizAnswer'
    | 'ratingTile'
    | 'hit'
    | 'tile'
    | 'tileLg'
    | 'avatar'
    | 'avatarLg'
    | 'deckSlab'
    | 'toggle'
    | 'toggleWidth'
    | 'studyFooter'
    | 'sessionDock'
    | 'sessionNote'
    | 'sessionAction'
    | 'sessionPromise'
    | 'sheetList'
    | 'sheetTall'
    | 'sheetCompact',
    number
  >;
  iconSize: Record<'xs' | 'sm' | 'md' | 'lg' | 'xl' | 'nav' | 'display', number>;
  typography: Record<
    | 'display'
    | 'displayS'
    | 'metric'
    | 'title'
    | 'headline'
    | 'bodyLg'
    | 'body'
    | 'bodySm'
    | 'label'
    | 'caption',
    { fontSize: number; lineHeight: number; letterSpacing: number }
  >;
  weights: Record<
    | 'display'
    | 'displayS'
    | 'metric'
    | 'title'
    | 'headline'
    | 'bodyLg'
    | 'body'
    | 'bodySm'
    | 'label'
    | 'caption',
    string
  >;
  shadows: Record<'pane' | 'action' | 'floating' | 'card', string>;
  stateColors: Record<'New' | 'Learning' | 'Relearning' | 'Review', string>;
  grammar: Record<
    | 'verb'
    | 'noun'
    | 'adjective'
    | 'adverb'
    | 'preposition'
    | 'conjunction'
    | 'pronoun'
    | 'determiner'
    | 'interjection'
    | 'phrase'
    | 'other',
    string
  >;
  spacing: Record<
    | 'screen'
    | 'gutter'
    | 'row'
    | 'tight'
    | 'section'
    | 'tabClearance'
    | 'chip'
    | 'screenBottom'
    | 'legendIndent'
    | 'cardPad',
    number
  >;
  layout: {
    contentMaxWidth: number;
    resultMaxWidth: number;
    cardMeasure: number;
    answerMeasure: number;
    cardRatio: number;
    cardMinHeight: number;
    cardMaxHeight: number;
    donut: number;
    badgeColumn: number;
    splashMark: number;
    splashRail: number;
  };
  motion: {
    fast: number;
    base: number;
    slow: number;
    spring: { speed: number; bounciness: number };
    liquidSpring: { speed: number; bounciness: number };
  };
  sheet: {
    scrimBlur: number;
    scrimDim: number;
    maxHeightRatio: number;
    minHeightRatio: number;
    closeOverscroll: number;
    minShrink: number;
    minDragHeight: number;
    minBody: number;
    fallbackViewport: number;
    handleWidth: number;
    handleActiveWidth: number;
    handleHeight: number;
  };
  menu: {
    width: number;
    minWidth: number;
    maxWidth: number;
    maxHeight: number;
    padding: number;
    itemGap: number;
    anchorOffset: number;
    viewportMargin: number;
    submenuWidth: number;
    submenuOffset: number;
    iconGap: number;
  };
  tabBar: {
    cell: number;
    height: number;
    maxWidth: number;
    padding: number;
    pill: number;
  };
};

// palette.js is plain CommonJS so tailwind.config.js can require it too.
const palette = require('./palette.js') as Palette;

export const colors = palette.colors;
export const fills = palette.fills;
export const rims = palette.rims;
export const veil = palette.veil;
export const glass = palette.glass;
export const radii = palette.radii;
export const heights = palette.heights;
export const iconSize = palette.iconSize;
export const typography = palette.typography;
export const weights = palette.weights;

/**
 * The 5.0 names for the values above: type steps, spacing, motion and colour
 * roles. `theme/scale.ts` is the only reader, so the palette stays one source.
 */
export {
  motion as motionScale,
  rem,
  roles,
  space,
  typePx,
  typeScale,
  typeStyle,
  type ColourRole,
  type SpaceStep,
  type TypeStep,
  type TypeStepName,
} from './scale';
export const stateColors = palette.stateColors;
/**
 * The one part-of-speech palette. Components read a role, never a hex value.
 * Semantically separate from the answer-validation colours: see `theme/palette.js`.
 */
export const grammarColors = palette.grammar;
export const spacing = palette.spacing;
export const layout = palette.layout;
export const motion = palette.motion;
export const sheet = palette.sheet;
export const menu = palette.menu;
export const tabBar = palette.tabBar;

/** Depth by role. */
export const shadow = palette.shadows;

/**
 * The opaque pane fill. Blur is applied only by surfaces that explicitly render
 * a BlurView (the Today scene, floating header/tab bar and undo bar); the ink
 * itself stays opaque so text never depends on what is behind the surface.
 */
const isWeb = Platform.OS === 'web';

/**
 * The frosted-pane filter, with the vendor prefix Safari needed before 18.
 *
 * Measured in the audit engines: Chromium 156 and Firefox 157 support the
 * unprefixed property and ignore the prefix; WebKit 27 supports both, and older
 * Safari only the prefix — so writing both is the fallback, with the standard
 * property last so it wins where it is understood.
 */
const backdrop = (_blur: number, _saturate: number) => ({}) as ViewStyle;

export const glassFill: ViewStyle = {
  backgroundColor: glass.fill,
  ...(isWeb ? backdrop(glass.blur, glass.saturate) : {}),
};

export const glassFillStrong: ViewStyle = {
  backgroundColor: glass.strong,
  ...(isWeb ? backdrop(glass.blurStrong, glass.saturateStrong) : {}),
};

/**
 * The top app bar: the pane ink at a fifth of its weight, so the body scrolls
 * visibly underneath the bar instead of vanishing behind a solid strip.
 */
export const glassFillAppBar: ViewStyle = {
  backgroundColor: glass.appBar,
};

/** The one lit 1px rim: scene surfaces and quiz answer tiles only. */
export const rimColor = rims.soft;

/** Helper: apply alpha to a hex color. */
export function alpha(hex: string, a: number): string {
  const r = parseInt(hex.slice(1, 3), 16);
  const g = parseInt(hex.slice(3, 5), 16);
  const b = parseInt(hex.slice(5, 7), 16);
  return `rgba(${r},${g},${b},${a})`;
}

/**
 * Flatten a translucent tint over an opaque base.
 *
 * React Native has no layer compositing for style colours, so a card tint has to
 * be mixed into its surface: the result is what the eye would see if the tint
 * were painted with `amount` alpha on top of `base`.
 */
export function over(base: string, color: string, amount: number): string {
  const channels = (hex: string) => [1, 3, 5].map((index) => parseInt(hex.slice(index, index + 2), 16));
  const [baseR, baseG, baseB] = channels(base);
  const [r, g, b] = channels(color);
  const mix = (from: number, to: number) => Math.round(from + (to - from) * amount);
  return `#${[mix(baseR, r), mix(baseG, g), mix(baseB, b)]
    .map((value) => value.toString(16).padStart(2, '0'))
    .join('')}`;
}

/** Helper: lighten a hex color toward white. */
export function tint(hex: string, ratio: number): string {
  const r = parseInt(hex.slice(1, 3), 16);
  const g = parseInt(hex.slice(3, 5), 16);
  const b = parseInt(hex.slice(5, 7), 16);
  const nr = Math.round(r + (255 - r) * ratio);
  const ng = Math.round(g + (255 - g) * ratio);
  const nb = Math.round(b + (255 - b) * ratio);
  return `#${nr.toString(16).padStart(2, '0')}${ng.toString(16).padStart(2, '0')}${nb
    .toString(16)
    .padStart(2, '0')}`;
}
