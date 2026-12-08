/**
 * Memora motion layer — the one place that starts animations.
 *
 * The system is restrained on purpose: short durations, one decelerating curve,
 * and springs only where a physical object is implied (press feedback, the tab
 * lens, a card settling). Nothing overshoots and nothing loops for its own sake,
 * so the UI feels responsive rather than decorated.
 *
 * Every helper reads the OS "reduce motion" preference at the moment it starts,
 * so a user who asked for less motion gets the end state immediately.
 *
 * Tokens live in `theme/palette.js` (`motion.fast|base|slow|spring|liquidSpring`).
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, Easing, Platform } from 'react-native';
import type { ViewStyle } from 'react-native';
import { motion } from '../theme/tokens';

export const IS_WEB = Platform.OS === 'web';
/** Layout properties (width, height) can never run on the native driver. */
export const USE_NATIVE_DRIVER = !IS_WEB;

/** The three curves the app uses. `standard` decelerates into place, no bounce. */
export const EASE = {
  standard: Easing.bezier(0.22, 0.61, 0.36, 1),
  press: Easing.out(Easing.quad),
} as const;

/** The tab lens settles quickly but without the old bouncy overshoot. */
const LENS_SPRING = { speed: 28, bounciness: 0 } as const;

const REDUCE_QUERY = '(prefers-reduced-motion: reduce)';

/** Native preference, read synchronously by the animation helpers. */
let nativeReduced = false;
/**
 * The learner's own Reduce motion setting (Settings → Interaction).
 *
 * It is not a second source of truth about the device: it is the app's answer to
 * a person who cannot change the OS setting, and it always wins. RootLayout
 * writes it whenever Settings changes; the helpers below read it synchronously.
 * The OS value the device reports is unaffected and is still read on its own.
 */
let storedReduced = false;
let nativeListening = false;
const preferenceListeners = new Set<() => void>();

function notifyPreference() {
  for (const listener of preferenceListeners) listener();
}

function listenToNativePreference() {
  if (IS_WEB || nativeListening) return;
  nativeListening = true;
  AccessibilityInfo.isReduceMotionEnabled()
    .then((enabled) => {
      nativeReduced = enabled;
      notifyPreference();
    })
    .catch(() => {
      // A platform without the API simply keeps the default (motion allowed).
    });
  AccessibilityInfo.addEventListener('reduceMotionChanged', (enabled) => {
    nativeReduced = enabled;
    notifyPreference();
  });
}

/**
 * Apply the stored Reduce motion preference. RootLayout is the only caller.
 *
 * Listeners are notified so reactive readers (skeletons) stop their sweep on the
 * next render instead of at the next navigation.
 */
export function setReducedMotionPreference(reduced: boolean): void {
  if (storedReduced === reduced) return;
  storedReduced = reduced;
  notifyPreference();
}

/**
 * Synchronous check. The helpers call this as they start, so a change in either
 * the OS setting or the app setting applies to the very next transition without
 * a re-render.
 */
export function prefersReducedMotion(): boolean {
  if (storedReduced) return true;
  if (IS_WEB) {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
    return window.matchMedia(REDUCE_QUERY).matches;
  }
  listenToNativePreference();
  return nativeReduced;
}

/** Reactive mirror, for components that must skip rendering a transform entirely. */
export function useReducedMotion(): boolean {
  const [reduced, setReduced] = useState(prefersReducedMotion);

  useEffect(() => {
    // Both sources are live on both platforms: the OS query (where it exists)
    // and the app's own setting, which notifies this set.
    let query: MediaQueryList | null = null;
    const update = () => setReduced(prefersReducedMotion());
    if (IS_WEB) {
      if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
        query = window.matchMedia(REDUCE_QUERY);
        query.addEventListener('change', update);
      }
    } else {
      listenToNativePreference();
    }
    preferenceListeners.add(update);
    update();
    return () => {
      query?.removeEventListener('change', update);
      preferenceListeners.delete(update);
    };
  }, []);

  return reduced;
}

type TimingOptions = {
  duration: number;
  delay?: number;
  easing?: (value: number) => number;
  /** Jump straight to the end value instead of animating. */
  reduced?: boolean;
  /** Defaults to the platform driver; pass false for layout properties. */
  nativeDriver?: boolean;
};

/**
 * Ease one value to `toValue`. Resolves when the step finishes (or immediately
 * when the preference is reduce-motion), which is what sequencing relies on.
 */
export function timingTo(
  value: Animated.Value,
  toValue: number,
  options: TimingOptions
): Promise<void> {
  if (options.reduced ?? prefersReducedMotion()) {
    value.setValue(toValue);
    return Promise.resolve();
  }

  return new Promise((resolve) => {
    Animated.timing(value, {
      toValue,
      duration: options.duration,
      delay: options.delay ?? 0,
      easing: options.easing ?? EASE.standard,
      useNativeDriver: options.nativeDriver ?? USE_NATIVE_DRIVER,
    }).start(() => resolve());
  });
}

/** Spring one value to `toValue` — used for press feedback, never for entrances. */
export function springTo(
  value: Animated.Value,
  toValue: number,
  options: { reduced?: boolean } = {}
): void {
  if (options.reduced ?? prefersReducedMotion()) {
    value.setValue(toValue);
    return;
  }
  Animated.spring(value, {
    toValue,
    ...motion.spring,
    useNativeDriver: USE_NATIVE_DRIVER,
  }).start();
}

/** The tab bar's travelling lens: a quick, damped settle. */
export function springLiquidTo(
  value: Animated.Value,
  toValue: number,
  options: { reduced?: boolean } = {}
): void {
  if (options.reduced ?? prefersReducedMotion()) {
    value.setValue(toValue);
    return;
  }
  Animated.spring(value, {
    toValue,
    ...LENS_SPRING,
    useNativeDriver: USE_NATIVE_DRIVER,
  }).start();
}

/** The lens's width uses the HTML spring and cannot run on the native driver. */
export function springLiquidLayoutTo(
  value: Animated.Value,
  toValue: number,
  options: { reduced?: boolean } = {}
): void {
  if (options.reduced ?? prefersReducedMotion()) {
    value.setValue(toValue);
    return;
  }
  Animated.spring(value, {
    toValue,
    ...motion.liquidSpring,
    useNativeDriver: false,
  }).start();
}

/**
 * Spring one value to `toValue` and resolve when it settles. Card paging uses
 * this so the swap waits for the physical motion instead of a clock, and
 * reduce-motion resolves on the same tick with the end state applied.
 */
export function springToAsync(
  value: Animated.Value,
  toValue: number,
  options: { reduced?: boolean } = {}
): Promise<void> {
  if (options.reduced ?? prefersReducedMotion()) {
    value.setValue(toValue);
    return Promise.resolve();
  }
  return new Promise((resolve) => {
    Animated.spring(value, {
      toValue,
      ...motion.spring,
      useNativeDriver: USE_NATIVE_DRIVER,
    }).start(() => resolve());
  });
}

type RevealOptions = {
  /** Delay in ms, for staggering siblings. */
  delay?: number;
  /** Defaults to motion.base: a screen is readable within a quarter second. */
  duration?: number;
  /** Vertical rise in px; 0 fades in place (used for list re-reveals). */
  distance?: number;
  /** Starting scale, when the block should settle rather than slide. */
  scale?: number;
  /**
   * Hold the block at its end state until true. Used by the launch hand-off so
   * the hero does not finish its entrance behind the splash.
   */
  enabled?: boolean;
  /**
   * Skip the mount run and animate only when `key` changes. Lists use this so
   * scrolling a row back into the virtualized window does not replay its entry.
   */
  animateMount?: boolean;
  /** Starting opacity; defaults to the screen-body floor. */
  opacityFloor?: number;
};

/**
 * The opacity a reveal starts from.
 *
 * Not 0: a reveal wraps a whole screen's body, and a 0 start means the first
 * frames after a navigation paint nothing below the app bar — the "blank
 * screen" people read as a broken page. Starting near-opaque keeps a soft fade
 * while guaranteeing the content is legible from the first frame.
 */
export const REVEAL_OPACITY_FLOOR = 0.92;

/**
 * A restrained reveal: a short fade from `REVEAL_OPACITY_FLOOR` plus an 8px
 * rise, replayed whenever `key` changes (mount included). The returned style is
 * ready to spread on an Animated.View.
 */
export function useReveal(key: unknown, options: RevealOptions = {}) {
  const {
    delay = 0,
    duration = motion.base,
    distance = 8,
    scale,
    enabled = true,
    animateMount = true,
    opacityFloor = REVEAL_OPACITY_FLOOR,
  } = options;
  const value = useRef(new Animated.Value(1)).current;
  const reduced = useReducedMotion();
  const mounted = useRef(false);

  useEffect(() => {
    const firstRun = !mounted.current;
    mounted.current = true;
    if (!enabled || prefersReducedMotion() || (firstRun && !animateMount)) {
      value.setValue(1);
      return;
    }
    value.setValue(0);
    // Keep the composite so a key change or unmount stops the previous run.
    // Without this, a fast tab re-entry could leave two timings writing the
    // same value, and a late callback could replay an entrance on a screen the
    // learner has already left.
    const animation = Animated.timing(value, {
      toValue: 1,
      duration,
      delay,
      easing: EASE.standard,
      useNativeDriver: USE_NATIVE_DRIVER,
    });
    animation.start();
    return () => animation.stop();
  }, [key, delay, duration, enabled, animateMount, value]);

  // `reduced` is returned for callers that need to skip a transform entirely;
  // the value itself already snaps to its end state in the effect above.

  const style = useMemo(() => {
    const transform: ({ translateY: Animated.AnimatedInterpolation<number> } | { scale: Animated.AnimatedInterpolation<number> })[] =
      [];
    if (distance !== 0) {
      transform.push({
        translateY: value.interpolate({ inputRange: [0, 1], outputRange: [distance, 0] }),
      });
    }
    if (scale !== undefined) {
      transform.push({
        scale: value.interpolate({ inputRange: [0, 1], outputRange: [scale, 1] }),
      });
    }
    return {
      opacity: value.interpolate({
        inputRange: [0, 1],
        outputRange: [opacityFloor, 1],
      }),
      transform,
    } as Animated.WithAnimatedValue<ViewStyle>;
  }, [value, distance, scale, opacityFloor]);

  return { value, style, reduced };
}

type PressOptions = {
  /** Scale reached while pressed. Keep it above ~0.96 for full-width rows. */
  scale?: number;
};

/**
 * Press feedback: a damped spring from 1 to `scale` on press-in, back on
 * release. The raw value is returned too, so a row can drive a press veil.
 */
export function usePressFeedback(options: PressOptions = {}) {
  const { scale = 0.985 } = options;
  const value = useRef(new Animated.Value(0)).current;

  const onPressIn = () => springTo(value, 1);
  const onPressOut = () => springTo(value, 0);

  const style = useMemo(
    () =>
      ({
        transform: [
          { scale: value.interpolate({ inputRange: [0, 1], outputRange: [1, scale] }) },
        ],
      }) as Animated.WithAnimatedValue<ViewStyle>,
    [value, scale]
  );

  /** Drop-in overlay style: a row can paint a press tint with this. */
  const veilStyle = useMemo(
    () => ({ opacity: value }) as Animated.WithAnimatedValue<ViewStyle>,
    [value]
  );

  return { value, style, veilStyle, onPressIn, onPressOut };
}

/**
 * Stagger — the delay for the nth member of an entrance group.
 *
 * The pre-engine cadence: 40ms between siblings, capped at eight steps. This is
 * the rhythm the app shipped with before 1.1.0 shortened it, restored here
 * because the shorter cascade did not read as the same entrance.
 */
export function staggerDelay(index: number, step = 40, cap = 8): number {
  return Math.min(Math.max(0, index), cap) * step;
}

/**
 * One shimmer clock for every skeleton on screen.
 *
 * Skeletons mount in groups (a list, a hero, a grid), and one loop per block
 * would put a dozen timers on the JS thread for no visual gain — they all sweep
 * in phase anyway. The loop runs only while at least one skeleton is mounted, so
 * a settled screen costs nothing.
 */
let shimmerValue: Animated.Value | null = null;
let shimmerUsers = 0;
let shimmerLoop: Animated.CompositeAnimation | null = null;

export function useSharedShimmer(): Animated.Value {
  const value = useMemo(() => {
    if (!shimmerValue) shimmerValue = new Animated.Value(0);
    return shimmerValue;
  }, []);

  useEffect(() => {
    shimmerUsers += 1;
    if (!shimmerLoop && !prefersReducedMotion()) {
      value.setValue(0);
      shimmerLoop = Animated.loop(
        Animated.timing(value, {
          toValue: 1,
          duration: 1600,
          easing: Easing.inOut(Easing.quad),
          useNativeDriver: USE_NATIVE_DRIVER,
        })
      );
      shimmerLoop.start();
    }

    return () => {
      shimmerUsers -= 1;
      if (shimmerUsers > 0) return;
      shimmerLoop?.stop();
      shimmerLoop = null;
      shimmerUsers = 0;
      value.setValue(0);
    };
  }, [value]);

  return value;
}

type PresenceOptions = {
  /** Enter duration; the exit is capped at motion.fast so closing feels quick. */
  duration?: number;
  delay?: number;
};

/**
 * Mount/unmount choreography for overlays (sheets, transient panels).
 *
 * A native `Modal animationType` cannot be interrupted, hides the exit entirely
 * and always slides the same way; keeping the node mounted long enough to animate
 * out means a sheet leaves on the same curve it arrived on.
 */
export function usePresence(visible: boolean, options: PresenceOptions = {}) {
  const { duration = motion.base, delay = 0 } = options;
  const value = useRef(new Animated.Value(visible ? 1 : 0)).current;
  const [mounted, setMounted] = useState(visible);

  useEffect(() => {
    let active = true;
    if (prefersReducedMotion()) {
      value.setValue(visible ? 1 : 0);
      setMounted(visible);
      return () => {
        active = false;
      };
    }

    if (visible) {
      setMounted(true);
      value.setValue(0);
      const animation = Animated.timing(value, {
        toValue: 1,
        duration,
        delay,
        easing: EASE.standard,
        useNativeDriver: USE_NATIVE_DRIVER,
      });
      animation.start();
      return () => {
        active = false;
        animation.stop();
      };
    }

    const animation = Animated.timing(value, {
      toValue: 0,
      duration: Math.min(duration, motion.fast),
      easing: EASE.press,
      useNativeDriver: USE_NATIVE_DRIVER,
    });
    animation.start(({ finished }) => {
      if (active && finished) setMounted(false);
    });
    return () => {
      active = false;
      animation.stop();
    };
  }, [visible, duration, delay, value]);

  return { mounted, value };
}
