import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { Animated, Platform, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { Edge } from 'react-native-safe-area-context';
import type {
  NativeScrollEvent,
  NativeSyntheticEvent,
  ScrollViewInstance,
} from 'react-native';
import { useIsFocused } from 'expo-router';
import { useResponsive } from '../hooks/useResponsive';
import { useViewportInsets } from '../hooks/useViewportInsets';
import { isTypingField, readViewportMetrics, resolveKeyboardBox } from '../services/viewport';
import { StorageNotice, useStorageNoticeCount } from './StorageNotice';
import { usePageDrawsNotice } from './noticePlacement';
import { heights, motion, spacing, tabBar } from '../theme/tokens';
import { v3 } from '../theme/v3';
import { HeaderGlass } from './v3/HeaderGlass';
import { useReveal } from '../motion';
import { useLaunchReveal } from '../motion/LaunchReveal';

type ScreenProps = {
  children: ReactNode;
  /** Safe-area edges to inset. Defaults to the top only; the tab bar handles the bottom. */
  edges?: readonly Edge[];
  className?: string;
  /** The floating app bar; its measured height is reserved at the top of the body. */
  header?: React.ReactNode;
  /** A fixed footer (primary action, rating row) rendered below the body. */
  footer?: React.ReactNode;
  /** Put the children in a scrolling body with the standard gutters. */
  scroll?: boolean;
  /** Apply the 20px content gutter (only meaningful with `scroll`). */
  gutter?: boolean;
  /** Reserve room for the floating tab capsule. */
  tabClearance?: boolean;
  /**
   * A route's own minimum for the room under its last row.
   *
   * The shell's figure comes from the dock token; a page that measures the dock
   * it actually gets — Practice does — passes a larger number on a phone, where
   * the home indicator lifts the bar. It can only add room, never take it away.
   */
  bottomClearance?: number;
  /** Let a single scroll child fill the viewport instead of packing at the top. */
  fill?: boolean;
  contentClassName?: string;
  /**
   * Cap the scrolling body and centre it. Defaults to the one large-layout
   * column; only a deliberately narrower surface (the composer) passes a value.
   */
  contentMaxWidth?: number;
  /**
   * Fade/rise the body every time the screen takes focus. On by default: every
   * route then enters with the same motion, including a tab you come back to.
   * Turn it off for a screen that owns its own entrance (a live session).
   */
  animate?: boolean;
  /**
   * Reveal the fixed app bar once the launch layer has left. Home opts in; other
   * routes keep the bar welded in place while their body handles the entrance.
   */
  animateHeader?: boolean;
  /**
   * Start the body at the top of the screen, under the floating bar, so the
   * body's own scroll view passes beneath the glass. The body then carries the
   * bar's height as its own top padding.
   */
  headerOverlap?: boolean;
  /**
   * A route-owned dialog covers this screen. On web the shell becomes inert so
   * neither the keyboard nor assistive technology can reach the covered content.
   */
  backgroundInert?: boolean;
  /**
   * Lift the shell above the on-screen keyboard while a text field has focus
   * (A2). The layout viewport does not shrink when a phone keyboard opens, so a
   * fixed footer stays under the keys; this sizes the shell from
   * `visualViewport` for the duration of the typing, and only then.
   */
  keyboardAware?: boolean;
  /** The body's scroll view; screens can coordinate a drag with its offset. */
  scrollRef?: React.Ref<ScrollViewInstance>;
  /** Called as the body scrolls; pair with `scrollRef` for drag auto-scroll. */
  onScroll?: (event: NativeSyntheticEvent<NativeScrollEvent>) => void;
  /**
   * A layer that floats over the page, for a receipt such as a toast. It sits
   * outside the scrolling body, so it stays where it is while the list moves and
   * it never takes a row's space. It ignores taps that miss its own children.
   */
  overlay?: React.ReactNode;
};

/**
 * Screen — the standard route shell: flat ink canvas, safe area, a floating app
 * bar and an optional fixed footer around one scrolling body.
 *
 * The bar is painted above the body and its measured height pads the body, so
 * the content starts below it and scrolls up beneath its glass on the way back.
 * The glass is real: `HeaderGlass` lays the dock's own refraction under the bar
 * at the bar's measured height, so the page is frosted where it passes beneath
 * the chrome instead of being cut off at the band's edge. It is absolute and it
 * is not the header's child, so it reserves no space, moves no content, and
 * cannot paint over the mark and the actions.
 *
 * The canvas is one opaque colour and nothing else: no colour fields, no glow,
 * no animated layer behind the content. Panes still read as glass because they
 * are translucent ink over that canvas; the depth comes from their fills and
 * shadows, so the page costs one paint and then nothing at all.
 *
 * It owns the three numbers every screen used to re-declare inline: the top
 * gap, the side gutter and the bottom clearance (the dock's band under the tab
 * capsule, the safe-area inset plus one gutter step otherwise). It also owns the
 * page entrance, so navigation motion is a property of the shell rather than a
 * line each screen has to remember.
 */
export function Screen({
  children,
  edges = ['top', 'left', 'right'],
  className = '',
  header,
  footer,
  scroll = false,
  gutter = false,
  tabClearance = false,
  bottomClearance = 0,
  fill = false,
  contentClassName = '',
  contentMaxWidth = v3.layout.contentMaxWidth,
  animate = true,
  animateHeader = false,
  headerOverlap = false,
  backgroundInert = false,
  keyboardAware = false,
  scrollRef,
  onScroll,
  overlay,
}: ScreenProps) {
  const focused = useIsFocused();
  // A pass counter, not the boolean: returning to a tab must replay the entrance.
  const [pass, setPass] = useState(0);
  // Seed with the standard PageHeader height so the first paint is already
  // below the bar; a custom header corrects this on its first layout.
  const [headerHeight, setHeaderHeight] = useState(header ? heights.pageHeader : 0);
  const seenFocus = useRef(false);

  useEffect(() => {
    if (!focused) return;
    // The first focus is the mount itself, whose reveal already runs.
    if (!seenFocus.current) {
      seenFocus.current = true;
      return;
    }
    setPass((value) => value + 1);
  }, [focused]);

  const reveal = useReveal(pass, { distance: 8, duration: motion.base });
  const launched = useLaunchReveal();
  const headerReveal = useReveal(launched ? 'screen-header-ready' : 'screen-header-pending', {
    distance: 4,
    duration: motion.base,
    enabled: animateHeader && launched,
    // Slide only. Any opacity below 1 on this wrapper creates a backdrop root,
    // and the bar's backdrop blur then has nothing to sample — a permanent
    // flat strip whenever the reveal is paused (a hidden tab, a stalled frame).
    opacityFloor: 1,
  });
  const screenRef = useRef<React.ComponentRef<typeof SafeAreaView>>(null);
  // The top and side insets stay with the SafeAreaView below: it applies the
  // platform's own numbers, and the top edge cannot be paid twice because the
  // shell never pads it a second time. The bottom is different — the platform
  // can take that band out of the layout viewport as well as report it — so it
  // is resolved once, in the viewport model, and every bottom anchor uses it.
  const viewport = useViewportInsets();
  // The keyboard's band, while a field is focused. Zero everywhere else: a
  // pinch-zoom also shrinks `visualViewport`, and the dock must not follow it.
  const [keyboardInset, setKeyboardInset] = useState(0);
  // A field was focused when the keyboard opened. The lift must outlive that
  // focus: pressing the dock's action blurs the field on the way down, and a
  // shell that snapped back at that moment would move the action out from under
  // the finger. The band stays until the keyboard itself closes.
  const typing = useRef(false);

  useEffect(() => {
    if (!keyboardAware || Platform.OS !== 'web' || typeof document === 'undefined') return;
    const measure = () => {
      const box = resolveKeyboardBox(readViewportMetrics());
      if (!box.open) typing.current = false;
      else if (isTypingField(document.activeElement)) typing.current = true;
      setKeyboardInset(box.open && typing.current ? box.inset : 0);
    };
    measure();
    const visual = window.visualViewport;
    visual?.addEventListener('resize', measure);
    visual?.addEventListener('scroll', measure);
    document.addEventListener('focusin', measure);
    document.addEventListener('focusout', measure);
    return () => {
      visual?.removeEventListener('resize', measure);
      visual?.removeEventListener('scroll', measure);
      document.removeEventListener('focusin', measure);
      document.removeEventListener('focusout', measure);
    };
  }, [keyboardAware]);
  // A phone draws the storage rows inside this body (see StorageNotice): as the
  // first row of the scroll content they take their own space, so a long
  // "cannot be rebuilt" message can never sit on top of the page it is about.
  // The wide layout keeps the floating row the shell mounts above the dock.
  const { mobile } = useResponsive();
  const noticeCount = useStorageNoticeCount();
  // Only the route on screen draws the row: a stack keeps the page you came
  // from mounted, and two bodies would both add it.
  // A scrolling page draws the row; a live session keeps the shell's floating
  // row, because its fixed stage over the dock has no room to give.
  const pageNotice = mobile && focused && noticeCount > 0 && scroll;
  usePageDrawsNotice(pageNotice);
  // The floating dock is `tabBar.height` tall and sits max(inset, floatGap) off
  // the bottom edge (LiquidTabBar), so the body has to clear the bar, its offset
  // and the home indicator before the last row can scroll out from under it.
  // A constant could not follow the inset: 112px was tuned on a browser tab and
  // left the last row only ~10px above the dock on a phone.
  // Never less than the pad a browser tab already had, so the approved desktop
  // layout is untouched; on a phone the formula wins by the home-indicator inset.
  const dockClearance = Math.max(
    spacing.tabClearance,
    tabBar.height + Math.max(viewport.bottom, v3.appBar.floatGap) + spacing.screen
  );

  // The attribute, not just aria-hidden, is what removes the shell from the web
  // tab order. Cleanup restores it when the dialog closes or the route changes.
  useEffect(() => {
    if (!backgroundInert || Platform.OS !== 'web') return;
    const node = screenRef.current as unknown as {
      setAttribute: (name: string, value: string) => void;
      removeAttribute: (name: string) => void;
    } | null;
    if (!node) return;
    node.setAttribute('inert', '');
    return () => node.removeAttribute('inert');
  }, [backgroundInert]);

  return (
    // The main landmark lives in the root layout, around the navigator: the
    // floating tab capsule is rendered by the router outside any screen, so a
    // per-screen <main> left it as content outside a landmark.
    // The outer box gives the keyboard its band: the shell then ends where the
    // keys begin, so the dock (input action, verdict) stays inside the visible
    // area instead of sitting underneath it.
    <View style={{ flex: 1, ...(keyboardInset > 0 ? { paddingBottom: keyboardInset } : null) }}>
      <SafeAreaView
      ref={screenRef}
      className={`flex-1 bg-background ${className}`}
      edges={edges}
      aria-hidden={backgroundInert || undefined}
      accessibilityElementsHidden={backgroundInert || undefined}
      importantForAccessibility={backgroundInert ? 'no-hide-descendants' : undefined}
    >
      {/* Absolute children ignore the SafeAreaView's padding; this inner box is
          the safe-area content, so the floating bar starts below the status bar
          on native and at y=0 on web. */}
      <View style={{ flex: 1 }}>
        {header ? (
          <Animated.View
            pointerEvents="box-none"
            onLayout={(event) => {
              const next = Math.round(event.nativeEvent.layout.height);
              setHeaderHeight((current) => (Math.abs(current - next) > 1 ? next : current));
            }}
            style={[
              { position: 'absolute', top: 0, left: 0, right: 0, zIndex: 20 },
              animateHeader ? headerReveal.style : null,
            ]}
          >
            {header}
          </Animated.View>
        ) : null}
        <Animated.View
          testID="screen-body"
          style={{
            flex: 1,
            ...(animate ? reveal.style : null),
            ...(header && !scroll && !headerOverlap ? { paddingTop: headerHeight } : null),
          }}
        >
          {scroll ? (
            <ScrollView
              testID="screen-scroll"
              ref={scrollRef}
              onScroll={onScroll}
              className={`flex-1 ${contentClassName}`}
              // `focusable`: the screen's own scroll region must be reachable and
              // scrollable from the keyboard, otherwise content that overflows a
              // short viewport (e.g. Statistics at 320×700) is touch-only
              // (axe: "scrollable-region-focusable").
              focusable
              contentContainerStyle={{
                paddingTop: headerHeight + spacing.screen,
                // A route with the floating dock still reserves the bar, its
                // offset and the indicator. A route without it — Settings and
                // its children — ends after its last card plus the indicator
                // and one gutter step. That step is the page's own breathing
                // space, not a band: without it the last card sat glued to the
                // edge in 5.0.4, and the fixed 40px pad it replaced was empty
                // space nobody could use.
                paddingBottom: tabClearance
                  ? Math.max(dockClearance, bottomClearance)
                  : viewport.bottom + spacing.screen,
                ...(gutter ? { paddingHorizontal: spacing.screen } : {}),
                ...(fill ? { flexGrow: 1 } : null),
                width: '100%',
                maxWidth: contentMaxWidth,
                alignSelf: 'center',
              }}
              showsVerticalScrollIndicator={false}
              decelerationRate="normal"
              scrollEventThrottle={16}
            >
              {pageNotice ? <StorageNotice variant="page" /> : null}
              {children}
            </ScrollView>
          ) : (
            children
          )}
        </Animated.View>
        {/* The band's frosting: one level below the header's 20 and above the
            body's content, at the bar's measured height with the bar's bottom
            curve. Absolute, so the body's padding — and every measurement the
            boot specs take — is unchanged. Rendered after the body so the
            filter samples settled content rather than a first frame. */}
        {header ? <HeaderGlass height={headerHeight} /> : null}
        {overlay ? (
          <View
            pointerEvents="box-none"
            style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }}
          >
            {overlay}
          </View>
        ) : null}
        {/* A fixed footer carries the home-indicator inset itself: the screen's
            safe-area edges cover the notch and the side cuts, while a route with
            no floating tab bar still keeps its last control above the indicator. */}
        {footer ? <View style={{ paddingBottom: viewport.bottom }}>{footer}</View> : null}
      </View>
      </SafeAreaView>
    </View>
  );
}
