/**
 * Memora palette — the only file in the app holding raw visual values.
 *
 * `theme/tokens.ts` (TypeScript, programmatic styles) and `tailwind.config.js`
 * (utility classes) both derive from here, so a colour can never drift between
 * the two. Nothing outside `theme/` may write a hex or rgba literal; the
 * `check:design` script enforces that.
 *
 * The language: one ink canvas, one accent, surfaces separated by fill rather
 * than strokes. Blur is reserved for the scene, header, tab bar and undo bar.
 */

const colors = {
  background: '#07090E',
  surface: '#0C1017',
  surfaceDim: '#090C12',
  surfaceBright: '#1A2230',
  surfaceContainerLowest: '#05070B',
  surfaceContainerLow: '#0A0E15',
  surfaceContainer: '#11161F',
  surfaceContainerHighest: '#202A38',
  onSurface: '#DCE2EB',
  onSurfaceVariant: '#BAC4D2',
  inverseSurface: '#E8EDF4',
  inverseOnSurface: '#141A22',
  /**
   * Tertiary text and quiet glyphs. Raised from #77839A: at 11px a caption sat
   * at ~5.0:1 on the canvas but fell under 4.5:1 once it landed on a frosted
   * pane, which axe reported as a serious contrast failure. The current step is
   * 10.70:1 on canvas, 9.38:1 on pane, 8.19:1 on card, 7.26:1 on inset,
   * 6.28:1 on control and 5.24:1 on the selected surface.
   */
  outline: '#B3BFD0',
  /** Unlit stars and other deliberately quiet glyphs. */
  outlineSoft: '#3A4453',
  outlineVariant: 'rgba(146, 176, 214, 0.16)',
  primary: '#7CBBFF',
  onPrimary: '#04121F',
  primaryContainer: '#2F86E0',
  onPrimaryContainer: '#03121F',
  inversePrimary: '#0B5FA8',
  secondary: '#C9D3E0',
  onSecondary: '#1A2230',
  secondaryContainer: '#222C3A',
  onSecondaryContainer: '#C4CEDB',
  tertiary: '#C9D3E0',
  onTertiary: '#1A2230',
  tertiaryContainer: '#94A0B2',
  error: '#F08C8C',
  onError: '#2A0505',
  errorContainer: '#5C1A1A',
  onErrorContainer: '#FFD9D9',
  success: '#5FD39A',
  warning: '#F1C75B',
  /** State washes: one value for every success, warning and error fill. */
  successSoft: 'rgba(95, 211, 154, 0.12)',
  warningSoft: 'rgba(241, 199, 91, 0.12)',
  errorSoft: 'rgba(240, 140, 140, 0.12)',
  /** Informational accent for data and storage states. */
  info: '#6FD6E5',
  surfaceVariant: '#202A38',
  surfaceControl: '#2E3948',
  /** Inset grouping fills: folder body wells and grouped content. */
  surfaceInset: '#252F3D',
  /** The selected pill behind the active tab. */
  selectionSurface: '#35455B',
  /** The shelf rule: #92B0D6 at 20%. */
  hairlineRule: 'rgba(146, 176, 214, 0.20)',
  /**
   * The only line colours left in the system, for the four cases that still
   * draw one: a focus ring, a dashed empty frame, the radio dot and a thin
   * decorative rule. Nothing else in the app is outlined.
   */
  hairlineStrong: 'rgba(146, 176, 214, 0.28)',
  /** Shimmer sweep and quiet fills — a wash, never a line. */
  hairlineGhost: 'rgba(146, 176, 214, 0.07)',
  /** Accent washes: faint = avatars/hero glyphs, soft = chips, active = selection. */
  accentFaint: 'rgba(124, 187, 255, 0.10)',
  accentSoft: 'rgba(124, 187, 255, 0.12)',
  accentLine: 'rgba(124, 187, 255, 0.34)',
  accentActive: 'rgba(124, 187, 255, 0.14)',
  /**
   * The icon pack's second tone: Phosphor's duotone back layer.
   *
   * Every duotone glyph paints its secondary shape with this value unless its
   * caller passes a quieter one, so the second tone is one palette decision and
   * never a literal in a screen. Low enough to stay quiet under text, strong
   * enough to read as a colour rather than a grey, and one step below
   * `accentLine` so an inactive dock glyph can take `outlineVariant` while the
   * selected one takes the fuller accent.
   */
  iconSecondary: 'rgba(124, 187, 255, 0.26)',
};

/**
 * Neutral white layers. Five roles only — every translucent fill in the app is
 * one of these, so a tile never reads darker on one screen than another.
 *
 * Since the app separates surfaces by fill (not by outline), these steps carry
 * the whole depth scale: each is one perceptible step lighter than its parent.
 */
const fills = {
  /** Dashed empty frames, the quietest surface. */
  subtle: 'rgba(255, 255, 255, 0.03)',
  /** Content nested inside another pane. */
  inset: 'rgba(255, 255, 255, 0.05)',
  /** Icon tiles, chips and press feedback. */
  tile: 'rgba(255, 255, 255, 0.06)',
  /** Inputs, icon buttons, segmented rails. */
  control: 'rgba(255, 255, 255, 0.075)',
  /** Progress rails and meters. */
  track: 'rgba(255, 255, 255, 0.09)',
};

/** The single lit 1px rim a pane may carry at its top edge. */
const rims = {
  soft: 'rgba(255, 255, 255, 0.08)',
  /** The same light, at tile scale (rating keys). */
  tile: 'rgba(255, 255, 255, 0.12)',
};

/** Press veils animate opacity over this. */
const veil = '#000000';

const glass = {
  // Opaque pane and sheet fills. Blur is used only where a scene, header, tab
  // bar or undo bar explicitly asks for it; the fills stay opaque so text never
  // depends on what happens to be behind the surface.
  fill: '#141a24',
  strong: '#0a0e14',
  /**
   * The top app bar. One fifth of the pane ink, so the page scrolls visibly
   * underneath it instead of disappearing behind a solid strip.
   */
  appBar: 'rgba(10, 14, 20, 0.20)',
  /** The blue tint of a hero/accent pane — one value for every selected pane. */
  accent: '#1c3450',
  /** The flashcard face reads a step brighter than a normal pane. */
  cardFace: '#1D2633',
  /**
   * The sheet face. Nearly opaque on purpose: a sheet carries text over a live
   * page, and 0.82 let a large heading behind it read through the rows.
   */
  sheet: '#090d13',
  /** The two panes peeking out under the flashcard. */
  stackNear: '#0d121a',
  stackFar: '#090d13',
  blur: 0,
  blurStrong: 0,
  /**
   * The frosted Today scene; stronger than the bar so the glass reads against
   * the flat canvas rather than disappearing into it.
   */
  blurScene: 80,
  /** The floating app bar and the tab dock: one refraction for both surfaces. */
  blurHeader: 40,
  /** The selection lens: a denser blur than the rail around it. */
  blurLens: 40,
  /**
   * The lens wash. It is the lens's opacity: an accent tint laid over the blur,
   * not a white highlight, so the active tile reads solid without a sheen.
   */
  lensWash: 'rgba(124, 187, 255, 0.20)',
  saturate: 100,
  saturateStrong: 100,
};

/** Radii by role: controls 14, menus 16, panes 24, sheets 28, pills full. */
const radii = {
  /** The inner track of a 14px control. */
  micro: 10,
  /** A 2-4px progress bar / rail. */
  bar: 3,
  sm: 6,
  control: 14,
  /** A floating menu sits between a control and a pane. */
  menu: 16,
  pane: 24,
  sheet: 28,
  pill: 9999,
};

/**
 * Part-of-speech colours — one tone per grammatical role.
 *
 * These are a *reading* language, not a verdict language: a highlighted verb is
 * never "correct" and a highlighted noun is never "wrong". They are kept
 * separate from `success`/`warning`/`error` on purpose, so a coloured word in an
 * example can never be mistaken for answer feedback. Every value here is a
 * light tint that clears 4.5:1 against the ink canvas and the scene face.
 */
const grammar = {
  verb: '#7CBBFF',
  noun: '#C4A7FF',
  adjective: '#F1C75B',
  adverb: '#5FD39A',
  preposition: '#6FD6E5',
  conjunction: '#F5A97F',
  pronoun: '#A9BBD2',
  determiner: '#8FA3BC',
  interjection: '#E9A8D8',
  /** A multi-word expression or phrasal verb: the role is the whole phrase. */
  phrase: '#C9D3E0',
  /** A headword whose role the data cannot establish: drawn, never guessed. */
  other: '#BAC4D2',
};

/** Control and row heights. Nothing measures itself with a magic number. */
const heights = {
  appbar: 56,
  /** The v3 app bar and every stack-page header. */
  pageHeader: 64,
  rowCompact: 56,
  row: 60,
  rowTall: 68,
  field: 44,
  fieldTall: 48,
  buttonSm: 48,
  button: 52,
  /** Minimum interactive area for any control, however small it draws. */
  hit: 44,
  iconSm: 32,
  icon: 38,
  iconLg: 44,
  /** Quiz answer option and the study screen's rating tiles. */
  quizAnswer: 64,
  ratingTile: 68,
  tile: 38,
  tileLg: 44,
  avatar: 56,
  avatarLg: 64,
  /** Minimum height of a My decks tree row. */
  deckSlab: 96,
  toggle: 26,
  toggleWidth: 46,
  studyFooter: 108,
  /**
   * The session's reserved bottom action area. It is a fixed frame, not a
   * measurement of its contents: 8 + 40 (the one-line caption/verdict slot) +
   * 6 + 56 (the action row, which is also the rating row's height) + 6 + 20
   * (the session's standing promise) + 8.
   * The dock reserves it from the question's first frame, so the Continue
   * button, the answer tiles and the question card never move when feedback
   * appears. Growing it is a design change, not a content change.
   */
  sessionDock: 144,
  /** One line of feedback, or two at 200% text. The dock grows with this. */
  sessionNote: 40,
  /** The action slot: one primary button, or the four rating tiles. */
  sessionAction: 56,
  /** The session-kind promise, kept where it has always been: under the action. */
  sessionPromise: 20,
  sheetList: 360,
  sheetTall: 500,
  sheetCompact: 320,
};

/** Six icon steps. Icon sizes come from here, never a raw number. */
const iconSize = {
  xs: 13,
  sm: 16,
  md: 18,
  lg: 20,
  xl: 22,
  /** The bottom dock's glyphs: one step up from xl, sized for the taller pill. */
  nav: 26,
  display: 28,
};

/** size / line-height / tracking. Weight lives in the Inter family class. */
const typography = {
  display: { fontSize: 34, lineHeight: 40, letterSpacing: -1 },
  /**
   * The 5.0 long-prompt step (`display-s`). It carries today's statistics
   * figure and settings hero pairing, so adopting it is a rename.
   */
  displayS: { fontSize: 28, lineHeight: 30, letterSpacing: -0.6 },
  /** A measured score or due count, not a heading step. */
  metric: { fontSize: 56, lineHeight: 58, letterSpacing: -2 },
  title: { fontSize: 26, lineHeight: 32, letterSpacing: -0.5 },
  headline: { fontSize: 20, lineHeight: 27, letterSpacing: -0.2 },
  bodyLg: { fontSize: 17, lineHeight: 25, letterSpacing: 0 },
  body: { fontSize: 15, lineHeight: 22, letterSpacing: 0 },
  bodySm: { fontSize: 13, lineHeight: 20, letterSpacing: 0 },
  label: { fontSize: 12, lineHeight: 16, letterSpacing: 0.6 },
  // 12px is the floor for any text that carries meaning. The old 11px caption
  // was below the legibility floor on every screen that used it for meta.
  caption: { fontSize: 12, lineHeight: 17, letterSpacing: 0.3 },
};

const weights = {
  display: '700',
  metric: '700',
  displayS: '700',
  title: '700',
  headline: '600',
  bodyLg: '400',
  body: '400',
  bodySm: '400',
  label: '600',
  caption: '500',
};

/** Depth by role: a card sits, an action lifts, chrome and the flashcard float. */
const shadows = {
  // Separation still starts with fill: a shadow is the quiet contact shade
  // under an object, never a glow and never an outline. On the ink canvas a
  // black shade only grounds the lower edge, so each step is judged by how
  // close the object sits to the surface, not by how dark its halo looks.
  //
  // A card resting on the page (deck/folder cards on the shelf).
  pane: '0 2px 8px rgba(0, 0, 0, 0.30), 0 1px 2px rgba(0, 0, 0, 0.22)',
  // A primary action: enough lift to read as pressable beside its fill.
  action: '0 6px 16px rgba(0, 0, 0, 0.34), 0 2px 6px rgba(0, 0, 0, 0.26)',
  // Chrome that floats over scrolling content: sheets and menus.
  floating: '0 16px 40px rgba(0, 0, 0, 0.46), 0 4px 12px rgba(0, 0, 0, 0.30)',
  // The flashcard and its stack: the one object that owns the screen.
  card: '0 18px 44px rgba(0, 0, 0, 0.50), 0 6px 16px rgba(0, 0, 0, 0.32)',
};

/**
 * One meaning, one colour. The deck rail, the card ledger, the statistics donut
 * and every legend read from this map — a state never changes hue per screen.
 */
const stateColors = {
  // Opaque so the New rail segment reads against surfaceControl (#2E3948).
  New: '#92B0D6',
  Learning: colors.warning,
  Relearning: colors.warning,
  Review: colors.success,
};

const spacing = {
  screen: 20,
  gutter: 16,
  row: 16,
  /** Inner rhythm of one pane: its title, its figures and its rows. */
  tight: 12,
  section: 28,
  /** Legend text aligns under its dot (10px dot + 8px gap). */
  legendIndent: 18,
  /** Inner padding of the flashcard, one step wider than a pane's 20. */
  cardPad: 24,
  /** Clears the floating tab capsule (64 + 16 inset + 32 gap). */
  tabClearance: 112,
  /** Air between two chips in one filter row. */
  chip: 6,
  /** Bottom padding of a screen that has no tab bar. */
  screenBottom: 40,
};

/**
 * Page geometry that used to be a raw number per screen: one content column,
 * one card proportion, one chart size. Wide screens cap themselves with these.
 */
const layout = {
  /** The reading column on wide screens; phones are narrower than this. */
  contentMaxWidth: 620,
  /** The quiz result panel: a short column, not a page. */
  resultMaxWidth: 420,
  /** The flashcard's prompt and its narrower answer measure. */
  cardMeasure: 520,
  answerMeasure: 480,
  /** Deck gallery card proportions. */
  cardRatio: 0.8,
  cardMinHeight: 300,
  cardMaxHeight: 460,
  /** Statistics donut. */
  donut: 124,
  /** Achievement badge column. */
  badgeColumn: 72,
  /** Splash mark and its loading rail. */
  splashMark: 76,
  splashRail: 132,
};

/**
 * Bottom-sheet geometry and scrim.
 *
 * A sheet lifts over a blurred canvas instead of a flat dim: the scrim is a
 * frosted layer, so the page behind reads as depth rather than as competing
 * content. The panel itself can be pulled down to `minHeightRatio` of the
 * viewport, and a release past that floor dismisses it.
 */
const sheet = {
  /** No blur behind a sheet; the scrim is a flat ink wash. */
  scrimBlur: 0,
  /** Ink wash behind a sheet: deep enough that the page reads as background. */
  scrimDim: 0.78,
  /** Share of the viewport a sheet may grow to. */
  maxHeightRatio: 0.94,
  /** Share of the viewport a short sheet still occupies: sheets read tall. */
  minHeightRatio: 0.46,
  /** How far past the floor a release must travel to close instead of snap. */
  closeOverscroll: 40,
  /** A sheet always keeps at least this much travel to shrink, in px. */
  minShrink: 72,
  /** No floor may go below this, so the grab handle and title stay usable. */
  minDragHeight: 120,
  /**
   * The body keeps at least one row of room. The floor is derived from the
   * panel's own chrome, so a short sheet stops while its content is readable.
   */
  minBody: 56,
  /**
   * A height to measure against when the browser reports none (a PWA restored
   * in the background, an embedded webview before its first layout). Roughly a
   * small phone, so a sheet still opens at a usable size.
   */
  fallbackViewport: 640,
  /** The grab handle: quiet at rest, wider while held. */
  handleWidth: 44,
  handleActiveWidth: 58,
  handleHeight: 4,
};

const motion = {
  fast: 160,
  base: 260,
  slow: 420,
  spring: { speed: 45, bounciness: 0 },
  /** The bouncy settle the liquid-glass tab lens uses (the HTML spring). */
  liquidSpring: { speed: 20, bounciness: 9 },
};

/**
 * Floating tab capsule geometry.
 *
 * Deliberately narrow and tall: a compact dock that is 68px high, so the
 * glyphs sit in a 56px pill instead of being squeezed by a wide, shallow bar.
 * Phones widen it fluidly up to 360px; tablet and desktop keep the original
 * 300px dock so the frozen wide layout does not move.
 */
/**
 * Menu geometry — one set of measurements for every dropdown, popover and
 * action menu, so a menu never guesses its own width, gutter or offset.
 *
 * The anchored panel is deliberately narrow: a menu is a list of short choices,
 * not a second page. Long lists scroll inside `maxHeight` instead of growing
 * past the viewport, and the sheet fallback keeps the same item rhythm.
 */
const menu = {
  /** The comfortable width for a short action list. */
  width: 288,
  minWidth: 220,
  maxWidth: 340,
  /** The scroll ceiling for a long option list (voices, decks, folders). */
  maxHeight: 420,
  /** Panel padding around the item column. */
  padding: 6,
  /** Between two neighbouring items. */
  itemGap: 2,
  /** The gap between a trigger and its anchored panel. */
  anchorOffset: 8,
  /** The minimum breathing room between a panel and the viewport edge. */
  viewportMargin: 12,
  /** A submenu opens beside its parent item at this width. */
  submenuWidth: 264,
  /** The overlap that keeps a submenu connected to its parent panel. */
  submenuOffset: 6,
  /** Icon-to-label gap inside an item. */
  iconGap: 10,
};

const tabBar = {
  /**
   * The dock is sized by its content, not by the viewport: one fixed cell per
   * destination plus the dock's padding. A percentage width made the same dock
   * look narrow on phones and stretched on tablets, and it forced the selection
   * tile to float inside a slot wider than itself.
   */
  // Four destinations share the dock (Today, Learn, Practice, You). The cell is
  // sized so all four captions fit at 320px while the whole cell stays a
  // comfortable target; at 200% text the bar falls back to icon-only and the
  // labels move to accessible names.
  cell: 64,
  height: 68,
  /**
   * The phone dock's ceiling. It is fluid up to this width on phones only: at
   * 390px the captions get the full width instead of a fixed 300px, and at
   * 320px the dock still keeps a 28px gutter. Tablet keeps the fixed four-cell
   * dock; desktop uses the rail. A 200% text reader gets the icon-only fallback
   * at every phone width.
   */
  maxWidth: 380,
  padding: 6,
  /** The tappable tile that holds one glyph and its caption; height − 2 padding. */
  pill: 56,
};

module.exports = {
  colors,
  fills,
  rims,
  veil,
  glass,
  radii,
  heights,
  iconSize,
  typography,
  weights,
  shadows,
  stateColors,
  grammar,
  spacing,
  layout,
  sheet,
  motion,
  menu,
  tabBar,
};
