import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Animated,
  Keyboard,
  PanResponder,
  Platform,
  Pressable,
  StyleSheet,
  View,
} from 'react-native';
import type { LayoutChangeEvent } from 'react-native';
import { BlurView } from 'expo-blur';
import { AppText } from './AppText';
import { colors, glass, iconSize, motion, rims, tabBar } from '../theme/tokens';
import { v3 } from '../theme/v3';
import { prefersReducedMotion, springLiquidTo, timingTo } from '../motion';
import { useRtl } from '../services/direction';
import { deliverInteraction } from '../services/interaction-runtime';
import { HapticPressable } from './haptics/HapticPressable';
import { useTextScale } from '../hooks/useTextScale';
import { useResponsive } from '../hooks/useResponsive';
import { useViewportInsets } from '../hooks/useViewportInsets';

type TabBarState = {
  index: number;
  routes: Array<{ key: string; name: string }>;
};

type TabBarOptions = {
  title?: string;
  tabBarAccessibilityLabel?: string;
  tabBarIcon?: (props: { focused: boolean; color: string; size: number }) => React.ReactNode;
};

type LiquidTabBarProps = {
  state: TabBarState;
  descriptors: Record<string, { options: TabBarOptions } | undefined>;
  navigateToTab: (routeKey: string) => void;
  insets: { bottom: number };
};

/** A tab's measured box inside the bar's row. */
type Slot = { x: number; width: number };

/** How far the lens sits inside its tab's box, so neighbours keep a gap. */
const LENS_INSET = 3;

/**
 * The phone dock's side inset and ceiling.
 *
 * The dock used to leave a 12px gutter, which read as a bar pinned to the page
 * edges rather than a floating pill. A 28px inset at 390 gives it clear air on
 * both sides, and the 340px ceiling stops it stretching on a wide phone (430)
 * where the viewport alone would keep growing it. Height, padding, the pill
 * radius and the cell layout are untouched, so only the horizontal reading
 * changes.
 */
const PHONE_DOCK_INSET = 28;
const PHONE_DOCK_MAX_WIDTH = 340;

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

/**
 * One tab: a single glyph over its caption, with the selected one settling in
 * at 1.05.
 *
 * The whole pressable is the target and it is as wide as its own label needs
 * (never narrower than a 44px target), so a long label — or a reader at 200% text
 * size — takes slack from its neighbours instead of spilling under them. The
 * icon is hidden from assistive tech and the accessible label supplies the name.
 */
function TabItem({
  focused,
  target,
  label,
  title,
  icon,
  buttonRef,
  onPress,
  onMeasure,
  iconOnly,
}: {
  focused: boolean;
  /** The destination's local id, e.g. `tab:home`. */
  target: string;
  /** Accessible name, read by assistive tech. */
  label: string;
  /** Visible caption under the glyph. */
  title: string;
  icon: React.ReactNode;
  buttonRef: (node: unknown) => void;
  onPress: () => void;
  onMeasure: (slot: Slot) => void;
  /** At large text the caption is dropped; the accessible name still carries it. */
  iconOnly: boolean;
}) {
  // React Native Web honours tabIndex; native ignores it. The cast keeps the
  // DOM-only prop out of the native prop contract.
  const webFocusProps: object = Platform.OS === 'web' ? { tabIndex: 0 } : {};

  return (
    <HapticPressable
      {...webFocusProps}
      ref={buttonRef}
      // Re-pressing the tab you are already on is not a navigation, so it asks
      // for nothing. `none` is the contract's explicit silence: on iOS web it is
      // the difference between mounting a switch overlay and not mounting one,
      // which `haptic={null}` could not express.
      intent={focused ? 'none' : 'nav.goto'}
      target={target}
      onPress={onPress}
      onLayout={(event: LayoutChangeEvent) => {
        const { x, width } = event.nativeEvent.layout;
        onMeasure({ x, width });
      }}
      style={styles.tab}
      role="tab"
      aria-selected={focused}
      accessibilityState={{ selected: focused }}
      accessibilityLabel={label}
      focusable
    >
      {/*
        A glyph over its caption, both in the same column. Nothing paints behind
        the selected tab beyond the travelling lens.
      */}
      <View
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
        style={{
          minWidth: 44,
          // A minimum, like the tab itself: at 200% text size the glyph and its
          // caption need more room, and the four tabs share the dock's 300px
          // ceiling instead of pushing it past the page gutter. The inset is
          // tight so the captions keep that shared row.
          minHeight: tabBar.pill,
          alignItems: 'center',
          justifyContent: 'center',
          paddingHorizontal: 2,
          paddingVertical: 2,
        }}
      >
        {icon}
        {!iconOnly ? (
          <AppText
            variant="caption"
            weight={focused ? 'semibold' : 'medium'}
            tone={focused ? 'accent' : 'muted'}
            numberOfLines={1}
            className="mt-px"
          >
            {title}
          </AppText>
        ) : null}
      </View>
    </HapticPressable>
  );
}

/**
 * LiquidTabBar — the floating tab dock.
 *
 * The dock carries the app bar's material — the same 40px refraction under the
 * 85% ink wash, the same 1px soft rim, the same 12px float — but keeps its own
 * silhouette: a 68px pill, rounded by height ÷ 2, so it reads as the dock and
 * not as a second header. The active tab is a travelling lens at the same
 * pill radius (56 ÷ 2), sitting one padding step inside the bar.
 *
 * The bar draws no shadow and no lower shade; every colour and geometry value
 * comes from the design tokens, so the dock, the lens and the app bar stay in
 * sync.
 *
 * The lens is placed from the tabs' own measured boxes rather than from slot
 * arithmetic: a tab that grows to fit a longer label still gets a lens exactly
 * over it, and in a right-to-left document (where the row mirrors) the lens is
 * still on the selected tab instead of on the opposite side of the bar.
 */
export function LiquidTabBar({ state, descriptors, navigateToTab }: LiquidTabBarProps) {
  // The navigator's own inset is the platform's report; the viewport model is
  // the one that knows whether the layout viewport already excludes that band.
  const viewport = useViewportInsets();
  const count = state.routes.length;
  const rtl = useRtl();
  const { width: viewportWidth, phone } = useResponsive();
  const { largeText } = useTextScale();
  // The dock is sized by the phone, not by a fixed width: it keeps a 28px
  // gutter either side and a 340px ceiling, so it floats instead of reaching
  // the edges and stops growing past a wide phone. Tablet and desktop keep the
  // fixed five-cell dock so their frozen layout does not move. A 200% text
  // reader still gets the icon-only form and its accessible name.
  const dockWidth = phone
    ? Math.min(PHONE_DOCK_MAX_WIDTH, viewportWidth - PHONE_DOCK_INSET * 2)
    : tabBar.cell * count + tabBar.padding * 2;
  const iconOnly = largeText;

  /** Each tab's box, measured from the row. Empty until the first layout pass. */
  const [slots, setSlots] = useState<Slot[]>([]);
  const measured = slots.length === count && slots.every((slot) => slot && slot.width > 0);

  const hide = useRef(new Animated.Value(0)).current;
  /** The selection lens: its left edge and width, both animated. */
  const lensX = useRef(new Animated.Value(0)).current;
  const lensW = useRef(new Animated.Value(0)).current;
  const [lensReady, setLensReady] = useState(false);
  /** True while a gesture owns the lens; layout parking must not fight it. */
  const dragging = useRef(false);

  /** The row that holds the tabs; every tab box is measured against it. */
  const rowRef = useRef<unknown>(null);
  /** Native row offset, so a screen-space touch can be mapped to a slot. */
  const rowPageX = useRef<number | null>(null);

  /**
   * Re-reads every tab box from the DOM. A direction flip or a wider label moves
   * a tab without resizing it, and `onLayout` only reports size changes — the
   * rects are always current, so the lens is re-parked after those shifts.
   */
  const measureSlots = useCallback(() => {
    if (Platform.OS !== 'web') return;
    const row = rowRef.current as HTMLElement | null;
    if (!row || typeof row.getBoundingClientRect !== 'function') return;

    const rowBox = row.getBoundingClientRect();
    const boxes: Slot[] = [];
    for (const node of tabRefs.current.slice(0, countRef.current)) {
      const element = node as HTMLElement | null;
      if (!element || typeof element.getBoundingClientRect !== 'function') return;
      const box = element.getBoundingClientRect();
      if (box.width === 0) return;
      boxes.push({ x: box.left - rowBox.left, width: box.width });
    }

    if (boxes.length !== countRef.current) return;
    setSlots((previous) => {
      const same =
        previous.length === boxes.length &&
        previous.every(
          (slot, index) =>
            Math.abs(slot.x - boxes[index].x) < 0.5 &&
            Math.abs(slot.width - boxes[index].width) < 0.5
        );
      return same ? previous : boxes;
    });
  }, []);

  const measureRowPageX = () => {
    if (Platform.OS === 'web') return;
    const row = rowRef.current as { measureInWindow?: (callback: (x: number) => void) => void } | null;
    row?.measureInWindow?.((x) => {
      rowPageX.current = x;
    });
  };

  useEffect(() => {
    measureSlots();
    if (Platform.OS !== 'web' || typeof window === 'undefined') return;
    window.addEventListener('resize', measureSlots);
    return () => window.removeEventListener('resize', measureSlots);
  }, [measureSlots, rtl, state.index, count]);

  const reportSlot = useCallback((index: number, slot: Slot) => {
    setSlots((previous) => {
      const current = previous[index];
      if (
        current &&
        Math.abs(current.x - slot.x) < 0.5 &&
        Math.abs(current.width - slot.width) < 0.5
      ) {
        return previous;
      }
      const next = previous.slice();
      next[index] = slot;
      return next;
    });
  }, []);

  // Park the lens on the selected tab, and settle it there whenever that tab
  // moves (a resize, or a label that re-measures wider).
  //
  // Only the left edge animates. The width is set outright: a spring on `width`
  // cannot run on the native driver, so every frame of it forced a layout pass on
  // the JS thread — on a phone that is the most expensive thing the dock did. The
  // tab widths are equal in the normal case, so the only thing worth watching
  // move is the lens travelling sideways, which is a transform.
  useEffect(() => {
    if (!measured || dragging.current) return;
    const slot = slots[state.index];
    if (!slot) return;

    const targetX = slot.x + LENS_INSET;
    const targetWidth = Math.max(24, slot.width - LENS_INSET * 2);

    if (!lensReady || prefersReducedMotion()) {
      lensX.setValue(targetX);
      lensW.setValue(targetWidth);
      lensWidthRef.current = targetWidth;
      setLensReady(true);
      return;
    }

    springLiquidTo(lensX, targetX);
    lensW.setValue(targetWidth);
    lensWidthRef.current = targetWidth;
  }, [measured, slots, state.index, lensReady, lensX, lensW]);

  // Host handles stay `unknown`: RN 0.88 no longer exports its host element
  // type from the package root, and only the web keyboard code reads them.
  const barRef = useRef<unknown>(null);
  const tabRefs = useRef<unknown[]>([]);
  const keyboardFocusIndex = useRef<number | null>(null);
  const [dragIndex, setDragIndex] = useState<number | null>(null);

  const dragIndexRef = useRef<number | null>(null);
  const dragStart = useRef(state.index);
  const dragProgress = useRef(state.index);

  // Gesture handlers outlive a render; refs keep the latest layout/nav values.
  const countRef = useRef(count);
  const stateIndexRef = useRef(state.index);
  const routesRef = useRef(state.routes);
  const navigateRef = useRef(navigateToTab);
  const slotsRef = useRef<Slot[]>(slots);
  const rtlRef = useRef(rtl);

  countRef.current = count;
  stateIndexRef.current = state.index;
  routesRef.current = state.routes;
  navigateRef.current = navigateToTab;
  slotsRef.current = slots;
  rtlRef.current = rtl;

  /** Puts the lens between two tabs at fractional index `progress`. */
  const placeLens = useCallback(
    (progress: number) => {
      const boxes = slotsRef.current;
      if (boxes.length === 0) return;

      const last = boxes.length - 1;
      const value = clamp(progress, 0, last);
      const low = Math.floor(value);
      const high = Math.min(last, low + 1);
      const t = value - low;
      const a = boxes[low];
      const b = boxes[high] ?? a;
      if (!a || !b) return;

      const x = a.x + (b.x - a.x) * t;
      const width = a.width + (b.width - a.width) * t;
      lensX.setValue(x + LENS_INSET);
      // The width only changes when two tabs are genuinely different sizes (a
      // longer label, a measured reflow). Writing the same number back is free;
      // writing it every frame of a drag would be a layout pass per frame.
      const nextWidth = Math.max(24, width - LENS_INSET * 2);
      if (Math.abs(nextWidth - lensWidthRef.current) > 0.5) {
        lensWidthRef.current = nextWidth;
        lensW.setValue(nextWidth);
      }
    },
    [lensW, lensX]
  );

  /** The lens width last written, so a drag does not re-lay-out on every frame. */
  const lensWidthRef = useRef(0);

  /** The tab whose slot contains the touch, falling back to the nearest slot. */
  const tabIndexAtPageX = useCallback((pageX: number) => {
    const boxes = slotsRef.current;
    if (boxes.length === 0) return stateIndexRef.current;

    let localX = pageX;
    if (Platform.OS === 'web') {
      const row = rowRef.current as HTMLElement | null;
      if (row && typeof row.getBoundingClientRect === 'function') {
        localX = pageX - row.getBoundingClientRect().left;
      }
    } else {
      if (rowPageX.current === null) return stateIndexRef.current;
      localX = pageX - rowPageX.current;
    }

    let nearest = 0;
    let nearestDistance = Infinity;
    boxes.forEach((slot, index) => {
      const distance = Math.abs(localX - (slot.x + slot.width / 2));
      if (distance < nearestDistance) {
        nearest = index;
        nearestDistance = distance;
      }
    });
    return nearest;
  }, []);

  const endDrag = useCallback(
    (commit: boolean) => {
      if (!dragging.current) return;

      dragging.current = false;
      dragIndexRef.current = null;
      setDragIndex(null);

      const current = stateIndexRef.current;
      const max = Math.max(0, countRef.current - 1);
      const nearest = clamp(Math.round(dragProgress.current), 0, max);

      // Cancellation returns to the selected tab. A release commits the tab
      // the drag settled on, which may be the touched tab itself.
      if (commit && nearest !== current) {
        deliverInteraction({ intent: 'nav.drag.commit', target: 'tab-drag', modality: 'gesture' });
        const route = routesRef.current[nearest];
        if (route) {
          navigateRef.current(route.key);
          return;
        }
      }

      dragProgress.current = current;
      placeLens(current);
    },
    [placeLens]
  );

  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => false,
        // Only claim a deliberate horizontal drag, so taps still reach tabs and
        // vertical swipes still scroll the screen behind the bar.
        onMoveShouldSetPanResponderCapture: (_event, gesture) =>
          slotsRef.current.length > 0 &&
          Math.abs(gesture.dx) > 8 &&
          Math.abs(gesture.dx) > Math.abs(gesture.dy),
        onPanResponderGrant: (_event, gesture) => {
          // A drag is a reversible gesture: this is the `pressed`-equivalent for
          // a control that is never simply tapped, so it may repeat freely.
          deliverInteraction({
            intent: 'nav.drag.start',
            target: 'tab-drag',
            modality: 'gesture',
            dedupe: false,
          });
          dragging.current = true;
          // A drag can begin on any tab, not only the selected one. Anchor its
          // progress to the tab under the finger so the lens and destination
          // cannot jump in from the current selection.
          const origin = tabIndexAtPageX(gesture.x0);
          dragStart.current = origin;
          dragProgress.current = origin;
        },
        onPanResponderMove: (_event, gesture) => {
          const boxes = slotsRef.current;
          if (boxes.length === 0) return;

          const average =
            boxes.reduce((sum, slot) => sum + slot.width, 0) / boxes.length || tabBar.cell;
          const step = (rtlRef.current ? -gesture.dx : gesture.dx) / average;
          const max = Math.max(0, countRef.current - 1);
          const next = clamp(dragStart.current + step, 0, max);
          dragProgress.current = next;
          placeLens(next);

          const nearest = Math.round(next);
          if (nearest !== dragIndexRef.current) {
            dragIndexRef.current = nearest;
            setDragIndex(nearest);
          }
        },
        onPanResponderRelease: () => endDrag(true),
        onPanResponderTerminate: () => endDrag(false),
        onPanResponderTerminationRequest: () => false,
      }),
    [endDrag, placeLens, tabIndexAtPageX]
  );

  // Arrow keys on web move between tabs, matching the ARIA tab pattern. In a
  // right-to-left row the visual direction is mirrored, so the arrow that moves
  // right steps back through the route list.
  useEffect(() => {
    if (Platform.OS !== 'web') return;

    const node = barRef.current as HTMLElement | null;
    if (!node || typeof node.addEventListener !== 'function') return;

    const onKeyDown = (event: KeyboardEvent) => {
      const { key } = event;
      if (key !== 'ArrowLeft' && key !== 'ArrowRight' && key !== 'Home' && key !== 'End') {
        return;
      }

      const last = Math.max(0, routesRef.current.length - 1);
      const current = stateIndexRef.current;
      const forward = key === 'ArrowRight' ? !rtlRef.current : key === 'ArrowLeft' ? rtlRef.current : false;
      const next =
        key === 'Home'
          ? rtlRef.current
            ? last
            : 0
          : key === 'End'
            ? rtlRef.current
              ? 0
              : last
            : forward
              ? (current + 1) % (last + 1)
              : (current - 1 + last + 1) % (last + 1);

      event.preventDefault();

      const route = routesRef.current[next];
      if (!route) return;

      keyboardFocusIndex.current = next;
      // The keyboard path used to call the service directly while tab presses
      // went through the press layer: two owners for one navigation intent. It
      // now states the same intent, with keyboard as its modality.
      deliverInteraction({ intent: 'nav.goto', target: `tab:${route.name}`, modality: 'keyboard' });
      navigateRef.current(route.key);
    };

    node.addEventListener('keydown', onKeyDown);
    return () => node.removeEventListener('keydown', onKeyDown);
  }, []);

  // The route change remounts the row, so focus the destination only after the
  // navigator commits the new selected index; focusing inside the key event
  // targets the outgoing node and the browser drops it.
  useEffect(() => {
    if (Platform.OS !== 'web') return;
    const next = keyboardFocusIndex.current;
    if (next === null || state.index !== next) return;

    let second = 0;
    const first = requestAnimationFrame(() => {
      second = requestAnimationFrame(() => {
        if (keyboardFocusIndex.current !== next) return;
        keyboardFocusIndex.current = null;
        const target = tabRefs.current[next] as HTMLElement | null;
        target?.focus?.();
      });
    });

    return () => {
      cancelAnimationFrame(first);
      if (second) cancelAnimationFrame(second);
    };
  }, [state.index]);

  // Preserve the old bar's "hide on keyboard" behaviour on native.
  useEffect(() => {
    if (Platform.OS === 'web') return;

    const animate = (toValue: number) => {
      void timingTo(hide, toValue, {
        duration: toValue === 1 ? motion.fast : motion.base,
        nativeDriver: true,
      });
    };

    const show = Keyboard.addListener('keyboardDidShow', () => animate(1));
    const hideKeyboard = Keyboard.addListener('keyboardDidHide', () => animate(0));

    return () => {
      show.remove();
      hideKeyboard.remove();
    };
  }, [hide]);

  const dockStyle = {
    opacity: hide.interpolate({ inputRange: [0, 1], outputRange: [1, 0] }),
    transform: [
      { translateY: hide.interpolate({ inputRange: [0, 1], outputRange: [0, 120] }) },
    ],
  };

  const visualIndex = dragIndex ?? state.index;

  return (
    <Animated.View
      pointerEvents="box-none"
      style={[styles.dock, { bottom: Math.max(viewport.bottom, v3.appBar.floatGap) }, dockStyle]}
    >
      <View
        ref={(node) => {
          barRef.current = node;
        }}
        style={[styles.bar, { width: dockWidth }]}
        role="tablist"
        accessibilityLabel="Primary tabs"
        {...panResponder.panHandlers}
      >
        {/* The app bar's material, one continuous surface: a 40px refraction
            under the 85% ink wash, inside the bar's own soft rim. */}
        <View pointerEvents="none" style={styles.clip}>
          <BlurView intensity={glass.blurHeader} tint="dark" style={StyleSheet.absoluteFill} />
          <View style={[StyleSheet.absoluteFill, { backgroundColor: glass.appBar }]} />
        </View>

        <View
          ref={(node) => {
            rowRef.current = node;
          }}
          onLayout={measureRowPageX}
          style={styles.row}
        >
          {/* The active state: the selection surface, parked on the selected
              tab's measured box. Not rendered until every tab has been
              measured: an unmeasured row would flash the lens in the corner. */}
          {measured && (
            <Animated.View
              testID="tab-lens"
              pointerEvents="none"
              style={[
                styles.lens,
                {
                  width: lensW,
                  backgroundColor: colors.selectionSurface,
                  transform: [{ translateX: lensX }],
                },
              ]}
            />
          )}

          {state.routes.map((route, index) => {
            const options = descriptors[route.key]?.options;
            const focused = visualIndex === index;
            const color = focused ? colors.primary : colors.onSurfaceVariant;
            const label = typeof options?.title === 'string' ? options.title : route.name;
            const accessibilityLabel =
              typeof options?.tabBarAccessibilityLabel === 'string'
                ? options.tabBarAccessibilityLabel
                : label;
            const icon = options?.tabBarIcon
              ? options.tabBarIcon({ focused, color, size: iconSize.nav })
              : null;

            return (
              <TabItem
                key={route.key}
                focused={focused}
                target={`tab:${route.name}`}
                label={accessibilityLabel}
                title={label}
                icon={icon}
                buttonRef={(node) => {
                  tabRefs.current[index] = node;
                }}
                onMeasure={(slot) => reportSlot(index, slot)}
                iconOnly={iconOnly}
                // The tick is the tab's own intent, fired once by the shared
                // press layer; the parent only decides whether to navigate.
                onPress={() => {
                  if (dragging.current || index === state.index) return;
                  navigateToTab(route.key);
                }}
              />
            );
          })}
        </View>
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  dock: {
    position: 'absolute',
    left: 0,
    right: 0,
    alignItems: 'center',
    zIndex: 50,
  },
  bar: {
    // Five-cell width: the dock is sized by its tabs, not by the viewport, so
    // it keeps the page gutter at 200% text and the selection lens always sits
    // exactly on a tab.
    alignSelf: 'center',
    width: tabBar.cell * 5 + tabBar.padding * 2,
    maxWidth: tabBar.maxWidth,
    minHeight: tabBar.height,
    padding: tabBar.padding,
    flexDirection: 'row',
    borderRadius: tabBar.height / 2,
    borderCurve: 'continuous',
    // §10: the chrome rim, matching the header's material. The dock keeps the
    // rim instead of a shadow — the law allows one edge or depth, not both.
    borderWidth: 1,
    borderColor: rims.soft,
    overflow: 'hidden',
  },
  clip: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    borderRadius: tabBar.height / 2,
    borderCurve: 'continuous',
    overflow: 'hidden',
  },
  row: {
    flex: 1,
    flexDirection: 'row',
  },
  lens: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    left: 0,
    // The lens is the tab's own tile, so the selection reads as a segment
    // rather than a floating dot: a pill inside the bar's pill.
    borderRadius: tabBar.pill / 2,
    overflow: 'hidden',
  },
  tab: {
    // A 44px target minimum; the fixed four-cell dock gives the tabs their
    // normal 72px cell and lets a longer label take slack at 200% text size.
    minWidth: 44,
    flexGrow: 1,
    flexShrink: 1,
    height: '100%',
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: tabBar.pill / 2,
  },
});
