/**
 * useLongPress — the held second action on a control.
 *
 * A control that carries one extra action (a word row that can speak itself)
 * gets it here. Nothing about the ordinary tap changes: the row still navigates
 * on release, and a long press is invisible to a quick tap.
 *
 * The rules this hook enforces, in order of how easily they go wrong:
 *
 *   - 500 ms, measured from the press frame, not from a render.
 *   - A finger that travels more than 8 px, or a page that starts scrolling, is
 *     scrolling, not holding: the hold is abandoned and the release must not
 *     become a tap on the control the person was trying to scroll past.
 *   - A hold that fired must never also run the control's ordinary press. The
 *     trailing click is swallowed by `consume()`.
 *   - Reduce motion silences the hold's own cue. The action still runs on the
 *     same threshold, so the gesture works with the preference on.
 *
 * The visual cue is a 1.5% settle while the hold builds, on the same damped
 * spring the press feedback uses. It says "something is happening" without
 * pulsing, looping or drawing anything new.
 */
import { useCallback, useEffect, useMemo, useRef } from 'react';
import { Animated, Platform } from 'react-native';
import type { GestureResponderEvent, ViewStyle } from 'react-native';
import { timingTo, springTo, prefersReducedMotion } from '../../motion';

/** The activation threshold the brief asks for, in milliseconds. */
export const LONG_PRESS_DELAY = 500;

/** Movement past this many pixels means the finger is scrolling, not holding. */
export const LONG_PRESS_MOVE_TOLERANCE = 8;

/** How far the control settles while the hold builds. Deliberately tiny. */
const HOLD_SCALE = 0.985;

type LongPressOptions = {
  /** The second action. Called once, on the threshold. */
  onLongPress: () => void;
  /** Overrides the 500 ms threshold. */
  delay?: number;
  /** False disables the gesture without changing the hook order. */
  enabled?: boolean;
};

export type LongPressController = {
  /** Compose into the control's own press-in handler. */
  onPressIn: (event?: GestureResponderEvent) => void;
  /** Compose into the control's own press-out handler. */
  onPressOut: (event?: GestureResponderEvent) => void;
  /** The hold's settle, spread on the pressed node. */
  style: Animated.WithAnimatedValue<ViewStyle>;
  /**
   * True once when a long press fired or was abandoned by a gesture. The press
   * handler calls this first and returns when it is true, which is what keeps a
   * held control from also behaving like a tapped one.
   */
  consume: () => boolean;
};

type WebWindow = {
  addEventListener: (type: string, listener: (event: never) => void, capture?: boolean) => void;
  removeEventListener: (type: string, listener: (event: never) => void, capture?: boolean) => void;
};

/** The press point, in page coordinates, from whichever event shape arrived. */
function pressPoint(event?: GestureResponderEvent): { x: number; y: number } | null {
  const native = event?.nativeEvent as { pageX?: number; pageY?: number } | undefined;
  if (typeof native?.pageX !== 'number' || typeof native?.pageY !== 'number') return null;
  return { x: native.pageX, y: native.pageY };
}

export function useLongPress({
  onLongPress,
  delay = LONG_PRESS_DELAY,
  enabled = true,
}: LongPressOptions): LongPressController {
  const hold = useRef(new Animated.Value(0)).current;
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  /** The trailing press must not run: the hold fired, or a gesture took over. */
  const suppressed = useRef(false);
  const holding = useRef(false);
  const origin = useRef<{ x: number; y: number } | null>(null);
  const detach = useRef<(() => void) | null>(null);

  // The handler outlives a render; a ref keeps the latest closure without
  // re-arming the timer on every parent render.
  const action = useRef(onLongPress);
  action.current = onLongPress;

  const disarm = useCallback(() => {
    if (timer.current !== null) {
      clearTimeout(timer.current);
      timer.current = null;
    }
    holding.current = false;
    origin.current = null;
    detach.current?.();
    detach.current = null;
  }, []);

  /** A gesture claimed the press (a scroll or a drag): cancel everything. */
  const abandon = useCallback(() => {
    if (!holding.current && timer.current === null) return;
    disarm();
    suppressed.current = true;
    springTo(hold, 0);
  }, [disarm, hold]);

  /** Scroll and drag listeners exist only while one hold is in progress. */
  const listen = useCallback(
    (start: { x: number; y: number } | null) => {
      if (Platform.OS !== 'web' || typeof window === 'undefined') return;
      const target = window as unknown as WebWindow;

      const onPointerMove = (event: unknown) => {
        const point = event as { clientX?: number; clientY?: number };
        if (start === null) return;
        if (typeof point.clientX !== 'number' || typeof point.clientY !== 'number') return;
        if (
          Math.abs(point.clientX - start.x) > LONG_PRESS_MOVE_TOLERANCE ||
          Math.abs(point.clientY - start.y) > LONG_PRESS_MOVE_TOLERANCE
        ) {
          abandon();
        }
      };
      // Scroll does not bubble out of the screen's own scroll box, so the
      // listener is on the capture phase: a page that moves under a finger
      // cancels the hold before the release can turn it into a tap.
      const onScroll = () => abandon();
      const onPointerCancel = () => abandon();

      target.addEventListener('pointermove', onPointerMove as (event: never) => void, true);
      target.addEventListener('pointercancel', onPointerCancel as (event: never) => void, true);
      target.addEventListener('scroll', onScroll as (event: never) => void, true);
      detach.current = () => {
        target.removeEventListener('pointermove', onPointerMove as (event: never) => void, true);
        target.removeEventListener('pointercancel', onPointerCancel as (event: never) => void, true);
        target.removeEventListener('scroll', onScroll as (event: never) => void, true);
      };
    },
    [abandon]
  );

  const onPressIn = useCallback(
    (event?: GestureResponderEvent) => {
      // A fresh press always starts clean: a flag left by a long press whose
      // click never arrived cannot swallow this tap.
      suppressed.current = false;
      if (!enabled) return;

      holding.current = true;
      origin.current = pressPoint(event);
      listen(origin.current);

      if (!prefersReducedMotion()) {
        // The settle charges over the threshold, so a hold that is cancelled
        // early has visibly not reached the end state.
        void timingTo(hold, 1, { duration: delay });
      }

      timer.current = setTimeout(() => {
        timer.current = null;
        if (!holding.current) return;
        holding.current = false;
        suppressed.current = true;
        detach.current?.();
        detach.current = null;
        // The control lets go of the hold cue before its second action draws
        // over the page.
        springTo(hold, 0);
        action.current();
      }, delay);
    },
    [delay, enabled, hold, listen]
  );

  const onPressOut = useCallback(() => {
    // A release before the threshold is an ordinary tap: it cancels the hold
    // and leaves the press handler to run normally.
    if (holding.current) {
      disarm();
      if (!suppressed.current) springTo(hold, 0);
      return;
    }
    disarm();
    springTo(hold, 0);
  }, [disarm, hold]);

  const consume = useCallback(() => {
    const claimed = suppressed.current;
    suppressed.current = false;
    return claimed;
  }, []);

  useEffect(() => () => disarm(), [disarm]);

  const style = useMemo(
    () =>
      ({
        transform: [
          { scale: hold.interpolate({ inputRange: [0, 1], outputRange: [1, HOLD_SCALE] }) },
        ],
      }) as Animated.WithAnimatedValue<ViewStyle>,
    [hold]
  );

  // A stable object: the boundary composes these three handlers into callbacks
  // that must not be rebuilt on every render of the control.
  return useMemo(
    () => ({ onPressIn, onPressOut, style, consume }),
    [consume, onPressIn, onPressOut, style]
  );
}
