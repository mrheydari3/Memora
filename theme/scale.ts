/**
 * Memora 5.0 token layer — the names the redesign plan uses.
 *
 * `theme/palette.js` stays the only file with a raw visual value. This module
 * gives those values the 5.0 names (`docs/ui-redesign-5.0.md` §5.2–§5.7) so a
 * screen can say `typeScale.title` or `roles.accent` instead of a role that
 * only its author understands. It is a rename of what the app already shows:
 * every size, step and colour here resolves to the value the 4.5.1 build paints
 * today, so adopting it cannot move a pixel at 100 % text.
 *
 * Type sizes are `rem` on web, so a browser text zoom of 200 % really doubles
 * them (WCAG 1.4.4); native keeps logical pixels. Touch geometry stays in px.
 */

// `palette.js` directly, not `tokens.ts`: this module is also read by the unit
// tests in plain Node, where react-native's flow entry cannot be parsed.
import paletteModule from './palette.js';
const palette = paletteModule as {
  colors: Record<string, string>;
  typography: Record<string, { fontSize: number; lineHeight: number; letterSpacing: number }>;
  spacing: Record<string, number>;
  motion: {
    fast: number;
    base: number;
    slow: number;
    spring: { speed: number; bounciness: number };
    liquidSpring: { speed: number; bounciness: number };
  };
};

const typography = palette.typography;
const spacingValues = palette.spacing;
const motionValues = palette.motion;
const colors = palette.colors;

/** px → rem, the one conversion both Tailwind and this layer use. */
export const rem = (px: number): string => `${Number((px / 16).toFixed(4))}rem`;

export type TypeStep = {
  /** Design reference at a 16 px root. */
  px: number;
  /** The web value: what the browser's text size grows. */
  rem: string;
  linePx: number;
  lineRem: string;
  /** Tracking stays px: it does not grow with the text, by design. */
  tracking: string;
};

const step = (px: number, linePx: number, tracking: number): TypeStep => ({
  px,
  rem: rem(px),
  linePx,
  lineRem: rem(linePx),
  tracking: `${tracking}px`,
});

/**
 * The six named type steps of §5.3. `display-s` is the long-prompt step the
 * plan introduces; it carries today's 28/30 pairing (the statistics figure and
 * the settings hero) so adopting it is a rename. The plan's 34 px line box
 * arrives with the Phase 2 hero, not here.
 */
export const typeScale = {
  display: step(typography.display.fontSize, typography.display.lineHeight, typography.display.letterSpacing),
  displayS: step(
    typography.displayS.fontSize,
    typography.displayS.lineHeight,
    typography.displayS.letterSpacing
  ),
  metric: step(typography.metric.fontSize, typography.metric.lineHeight, typography.metric.letterSpacing),
  title: step(typography.title.fontSize, typography.title.lineHeight, typography.title.letterSpacing),
  body: step(typography.body.fontSize, typography.body.lineHeight, typography.body.letterSpacing),
  caption: step(typography.caption.fontSize, typography.caption.lineHeight, typography.caption.letterSpacing),
} as const;

export type TypeStepName = keyof typeof typeScale;

/** The fixed reference pair, for a place that must not grow with text size. */
export function typePx(name: TypeStepName) {
  const value = typeScale[name];
  return {
    fontSize: value.px,
    lineHeight: value.linePx,
    letterSpacing: Number.parseFloat(value.tracking),
  };
}

/** The style a web view needs; native gets the px pair instead of the rem one. */
export function typeStyle(name: TypeStepName) {
  const value = typeScale[name];
  // No react-native import: a browser document is the web signal this needs.
  const web = typeof document !== 'undefined';
  return {
    fontSize: (web ? value.rem : value.px) as unknown as number,
    lineHeight: (web ? value.lineRem : value.linePx) as unknown as number,
    letterSpacing: Number.parseFloat(value.tracking),
  };
}

/**
 * The 4 px spacing scale of §5.5. The 5.0 names map onto today's values:
 * `sm` = tight (12), `md` = row/gutter (16), `lg` = screen (20),
 * `xl` = cardPad (24), `2xl` = section (28).
 */
export const space = {
  '2xs': 4,
  xs: 8,
  sm: spacingValues.tight,
  md: spacingValues.row,
  lg: spacingValues.screen,
  xl: spacingValues.cardPad,
  '2xl': spacingValues.section,
  '3xl': 32,
  '4xl': spacingValues.screenBottom,
  '5xl': 48,
  '6xl': 64,
} as const;

export type SpaceStep = keyof typeof space;

/**
 * Motion of §5.7. The durations are the app's own (`theme/palette.js` motion):
 * fast 160, base 260, slow 420. `instant` and `exit` are named so a reduced
 * motion branch and a closing sheet stop inventing numbers.
 */
export const motion = {
  duration: {
    instant: 0,
    fast: motionValues.fast,
    base: motionValues.base,
    slow: motionValues.slow,
    exit: motionValues.fast,
  },
  ease: {
    standard: 'cubic-bezier(0.2, 0, 0, 1)',
    enter: 'cubic-bezier(0, 0, 0, 1)',
    exit: 'cubic-bezier(0.3, 0, 1, 1)',
  },
  spring: {
    press: motionValues.spring,
    lens: motionValues.liquidSpring,
  },
} as const;

/**
 * The semantic colour roles of §5.2. Each one points at the palette value that
 * already paints that role, so a screen names the job and never the hue.
 */
export const roles = {
  surface: colors.surface,
  surfaceRaised: colors.surfaceContainer,
  surfaceInset: colors.surfaceInset,
  control: colors.surfaceControl,
  text: colors.onSurface,
  textDim: colors.onSurfaceVariant,
  textQuiet: colors.outline,
  accent: colors.primary,
  onAccent: colors.onPrimary,
  success: colors.success,
  warning: colors.warning,
  danger: colors.error,
  line: colors.hairlineRule,
  focusRing: colors.primary,
} as const;

export type ColourRole = keyof typeof roles;
