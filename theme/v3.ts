/**
 * Memora Design v3 — the surviving Nocturne Focus values.
 *
 * The v3 deck, folder, study and quiz screens are gone. Settings, the session
 * header, the 404 and the launch skeleton still use this small vocabulary, so
 * only the values those surfaces read remain here.
 */

import { Platform } from 'react-native';

/**
 * Type steps inherit the browser's text size.
 *
 * AppText's scale is rem-based through Tailwind, but the v3 inline figures
 * would ignore a 200% browser text zoom in px. On web the step is emitted in
 * rem so the user's preference really doubles it; native keeps logical pixels.
 */
const size = (px: number): number =>
  Platform.OS === 'web' ? ((`${px / 16}rem` as unknown) as number) : px;

export const v3 = {
  type: {
    /** A deck's due count and the Statistics hero figure. */
    stat: { fontSize: size(28), lineHeight: size(30), letterSpacing: -0.6 },
    /** A section-opening line, e.g. the Settings hero's title. */
    headlineMd: { fontSize: size(24), lineHeight: size(30), letterSpacing: -0.5 },
  },

  /** The app-bar geometry shared by PageHeader and the launch skeleton. */
  appBar: {
    floatGap: 12,
    radius: 20,
    contentGap: 8,
    /** The 42px brand mark footprint, with or without a plate. */
    brandTile: 42,
    actionHit: 44,
    actionTile: 36,
    actionRadius: 12,
    actionGap: 4,
  },

  spacing: {
    /** Inner padding of the settings hero and launch panes. */
    panel: 20,
    /** Between a group header and the rows it holds. */
    group: 10,
    /** Between two rows. */
    row: 8,
    /** Between major page regions. */
    page: 28,
  },

  radii: {
    /** A glyph tile. */
    tile: 12,
    /** A button, input, segment or flat row. */
    control: 14,
    /** A card or pane. */
    card: 22,
    /** The hero pane. */
    pane: 24,
    /** A compact quiz HUD tile in the statistics skeleton. */
    quizTile: 16,
  },

  rail: {
    /** The hero's New/Learning/Review rail. */
    hero: 6,
    /** A row's studied share. */
    deck: 4,
    /** The Statistics activity chart's 92px plot, including value and label rows. */
    activityPlot: 92,
  },

  layout: {
    /** The one large-layout column. */
    contentMaxWidth: 760,
    /** The composer is one card wide, not one page wide. */
    composerMaxWidth: 420,
  },
} as const;
