/**
 * One authority for the box the app draws in.
 *
 * Three numbers describe the same screen and, in an installed iOS window, they
 * disagree:
 *
 * - `window.innerHeight` is the layout viewport: the box the page is actually
 *   laid out in. It is the only number this module sizes from.
 * - `window.screen.height` is the physical screen. Its distance from the layout
 *   viewport is the vertical band the platform keeps out of the page.
 * - `env(safe-area-inset-*)` describes the regions *inside* that box the system
 *   paints over (the status bar, the home indicator). On web the shell reads
 *   them through `react-native-safe-area-context`, which measures the platform
 *   probes.
 *
 * iOS 26/27 breaks the relationship between the last two. Installed from the
 * home screen it reports `env(safe-area-inset-top)` as 0 while still painting an
 * opaque status bar over the page's first band (WebKit 301994), and it lays the
 * page out ~59pt short of the screen's bottom edge, a band no page pixel can
 * reach (WebKit 313800). Two consequences follow, and they are the whole of this
 * module:
 *
 * 1. A page cannot paint the reserved band, and no CSS unit can reclaim it:
 *    `100%` of the initial containing block, `100vh`, `100dvh` and
 *    `-webkit-fill-available` all resolve to the same short box (254868 makes
 *    `dvh`/`fill-available` report the height *minus* the inset, which is worse).
 *    The shell therefore keeps `height: 100%` and measures the band instead of
 *    trying to win it back.
 * 2. When the viewport is already short by the bottom safe area, padding for
 *    that inset again pays the same gap twice. The dock would float its inset
 *    off a bottom edge the platform has already moved up.
 *
 * So the rule is: the platform's insets are honoured, unless the platform has
 * already taken that space out of the page. Native never reaches the question —
 * its viewport is the window, so the insets pass through untouched.
 */

/** The object `react-native-safe-area-context` hands the app. */
export type PlatformInsets = { top: number; bottom: number };

/**
 * The measurements the web shell takes. Only `layoutHeight` and `screenHeight`
 * decide anything; the rest are recorded because the brief asks for them and
 * because a regression report needs them next to the decision they produced.
 */
export type ViewportMetrics = {
  /** `window.innerHeight`: the layout viewport. */
  layoutHeight: number | null;
  /** `window.screen.height`: the physical screen. */
  screenHeight: number | null;
  /** `document.documentElement.clientHeight`: the root box, for the report. */
  rootHeight: number | null;
  /** `window.visualViewport.height`: moves with the keyboard; never sized from. */
  visualHeight: number | null;
  /** `window.visualViewport.offsetTop`: 0 in a fixed app shell; recorded. */
  visualOffsetTop: number | null;
};

export type ViewportInsets = {
  /** Padding the app bar and body take at the top of the shell. */
  top: number;
  /** Offset the floating dock sits above the shell's bottom edge. */
  bottom: number;
  /** The band the platform keeps outside the layout viewport. */
  reserved: number;
};

/** A platform that has not been read yet, or a native build. */
const UNMEASURED: ViewportMetrics = {
  layoutHeight: null,
  screenHeight: null,
  rootHeight: null,
  visualHeight: null,
  visualOffsetTop: null,
};

/**
 * Resolve the platform insets against the box the page really has.
 *
 * `installed` is the display mode, not a guess: an installed window is the one
 * whose viewport can be short of the screen. A browser tab, a desktop window or
 * a native build passes its insets straight through.
 */
export function resolveViewportInsets(
  insets: PlatformInsets,
  metrics: ViewportMetrics,
  installed: boolean
): ViewportInsets {
  const asReported: ViewportInsets = { top: insets.top, bottom: insets.bottom, reserved: 0 };
  if (!installed) return asReported;
  const layout = metrics.layoutHeight;
  const screen = metrics.screenHeight;
  if (!layout || !screen || layout <= 0 || screen <= 0) return asReported;

  const reserved = Math.max(0, Math.round(screen - layout));
  // A viewport that reaches the screen's edge reserves nothing: whatever the
  // insets say is the truth, and the dock must respect it.
  if (reserved < 1) return asReported;

  // The platform already moved the bottom edge up by at least the safe area, so
  // the home indicator is outside the page. Adding the inset again would float
  // the dock a second time off a gap that is no longer ours to pay.
  const bottom = insets.bottom > 0 && reserved >= insets.bottom ? 0 : insets.bottom;
  return { top: insets.top, bottom, reserved };
}

/**
 * Read the numbers the decision is made from.
 *
 * `visualViewport` is read but never sized from: it shrinks with the keyboard
 * and with pinch-zoom, so anchoring the dock to it would make the shell jump
 * whenever a field takes focus. The layout viewport is the dock's floor.
 */
export function readViewportMetrics(): ViewportMetrics {
  if (typeof window === 'undefined') return UNMEASURED;
  const viewport = window.visualViewport;
  return {
    layoutHeight: Number.isFinite(window.innerHeight) ? window.innerHeight : null,
    screenHeight: Number.isFinite(window.screen?.height) ? window.screen.height : null,
    rootHeight: Number.isFinite(document.documentElement?.clientHeight)
      ? document.documentElement.clientHeight
      : null,
    visualHeight: viewport && Number.isFinite(viewport.height) ? viewport.height : null,
    visualOffsetTop: viewport && Number.isFinite(viewport.offsetTop) ? viewport.offsetTop : null,
  };
}

/**
 * Whether this window is the installed app rather than a browser tab.
 *
 * The same three signals `services/install.ts` uses, read directly here so the
 * geometry does not depend on a store having hydrated first: a viewport that is
 * short of the screen is only meaningful for a window that owns the screen.
 */
export function readInstalledWindow(): boolean {
  if (typeof window === 'undefined') return false;
  const navigatorWithStandalone = navigator as Navigator & { standalone?: boolean };
  if (navigatorWithStandalone.standalone === true) return true;
  if (typeof window.matchMedia !== 'function') return false;
  return (
    window.matchMedia('(display-mode: standalone)').matches ||
    window.matchMedia('(display-mode: fullscreen)').matches ||
    window.matchMedia('(display-mode: minimal-ui)').matches
  );
}
