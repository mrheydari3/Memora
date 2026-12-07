/**
 * AnimateIcons — the five destinations, vendored.
 *
 * Source: `@animateicons/react@0.13.0`, `lucide` set, by Avijit Dey
 * (https://github.com/Avijit07x/animateicons, https://animateicons.in).
 * MIT licensed — the upstream licence and this attribution are reproduced in
 * `docs/interaction-engine/07-licences.md`.
 *
 * Why vendored rather than imported, with the reasoning in full:
 *
 *   - The upstream package is built on `motion/react`, which needs a DOM. This
 *     app also builds for native iOS and Android, where `motion/react` cannot
 *     run at all. An adapter that renders nothing on native is not an adapter.
 *   - The official React entry point ships `motion` bundled: upstream measures
 *     five tree-shaken icons at ~29 kB gzip, which is ~70% of this project's
 *     whole 5% entry-bundle allowance (41 kB), for five 24px glyphs.
 *   - This repository's motion layer is React Native's `Animated`. Adding a
 *     second animation runtime to draw five icons would be a cold-start cost for
 *     no visual gain, and cold start is a release gate.
 *
 * What is authentic: the SVG geometry below is copied from the upstream source
 * byte for byte, and the keyframe values, normalised times and durations are
 * upstream's. What is adapted: the animation is driven by `Animated` instead of
 * `motion`, and each animated part is a positioned `Animated.View` around its own
 * `<Svg>` so every transform runs on the native driver and behaves identically on
 * react-native-web. One consequence is stated plainly: the house door fades and
 * rises instead of drawing itself with a stroke-dashoffset, because dash offsets
 * need JavaScript-driven SVG attribute updates, which are the one thing that does
 * not behave the same on both renderers. The geometry is unchanged.
 *
 * Reduced motion, `Animated icons: off`, and every static render are the same
 * artwork at progress 1 — a settled state, never a different drawing.
 */
import {
  createContext,
  forwardRef,
  useCallback,
  useContext,
  useEffect,
  useImperativeHandle,
  useRef,
} from 'react';
import { Animated, StyleSheet, View } from 'react-native';
import type { ViewStyle } from 'react-native';
import Svg, { Circle, Path, Rect } from 'react-native-svg';
import { playOneShot, type OneShotHandle } from '../../motion';

export type DestinationIconName = 'home' | 'learn' | 'review' | 'practice' | 'profile';

export type DestinationIconHandle = {
  /** Play from the start, once. Safe to call while already playing. */
  startAnimation: () => void;
  /** Jump to the settled drawing, stopping anything in flight. */
  stopAnimation: () => void;
};

export type VendoredIconProps = {
  /** Rendered box in px; the geometry is a 24-unit grid. */
  size?: number;
  /** The caller's tint token, applied to the strokes. */
  color: string;
  /** When false the icon is drawn at its settled state and never animates. */
  isAnimated?: boolean;
  ref?: React.Ref<DestinationIconHandle>;
};

/** Upstream's stroke contract, shared by every icon in the set. */
const STROKE = { fill: 'none', strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round' } as const;

/**
 * Motion permission for the whole subtree.
 *
 * Defaults to `false` so an icon rendered outside the app shell — a test, a
 * placeholder, a lab fixture — is inert unless something deliberately enables
 * it. `DestinationIcon` sets it from the policy.
 */
const IconMotionContext = createContext(false);

export function IconMotionProvider({ enabled, children }: { enabled: boolean; children: React.ReactNode }) {
  return <IconMotionContext.Provider value={enabled}>{children}</IconMotionContext.Provider>;
}

/**
 * One playback controller per icon.
 *
 * A single monotonic `progress` from 0 to 1 drives every part, so a part with its
 * own window is just an interpolation over a sub-range. This is what makes
 * cancel, replay and "stable final state" cheap: stopping means `setValue(1)`,
 * and there is never a second animation writing the same value.
 */
function usePlayback(durationMs: number, enabled: boolean) {
  const progress = useRef(new Animated.Value(1)).current;
  const animation = useRef<OneShotHandle | null>(null);

  const settle = useCallback(() => {
    animation.current?.stop();
    animation.current = null;
    // Settling is explicit, not a side effect of stopping: an icon left on screen
    // must always be at its stable drawing.
    progress.setValue(1);
  }, [progress]);

  const start = useCallback(() => {
    // Rapid-interaction protection: a second press replaces the one-shot rather
    // than stacking a second timing on the same value.
    animation.current?.stop();
    animation.current = playOneShot(progress, { duration: durationMs, enabled });
  }, [durationMs, enabled, progress]);

  // Route cleanup: leaving a screen must not leave a timing writing a value.
  useEffect(
    () => () => {
      animation.current?.stop();
      animation.current = null;
    },
    []
  );

  return { progress, start, settle };
}

/** A part of an icon: its own SVG, absolutely filling the shared box. */
function Part({ size, color, children }: { size: number; color: string; children: React.ReactNode }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" stroke={color} {...STROKE}>
      {children}
    </Svg>
  );
}

function box(size: number): ViewStyle {
  return { width: size, height: size };
}

function layer(): ViewStyle {
  return StyleSheet.absoluteFill as ViewStyle;
}

/* ------------------------------------------------------------------------- */
/* Home — a pitched roof. Group scale [1, .8, 1.06, 1] at 700ms.              */
/* ------------------------------------------------------------------------- */

export const HouseIcon = forwardRef<DestinationIconHandle, VendoredIconProps>(function HouseIcon(
  { size = 24, color, isAnimated = true },
  ref
) {
  const enabled = isAnimated && useContext(IconMotionContext);
  const { progress, start, settle } = usePlayback(700, enabled);
  useImperativeHandle(ref, () => ({ startAnimation: start, stopAnimation: settle }), [start, settle]);

  const squash = progress.interpolate({ inputRange: [0, 0.35, 0.75, 1], outputRange: [1, 0.8, 1.06, 1] });
  const door = progress.interpolate({ inputRange: [0.5, 0.8, 1], outputRange: [0, 0, 1] });
  const doorRise = progress.interpolate({ inputRange: [0.5, 1], outputRange: [2, 0] });

  return (
    <View style={box(size)}>
      <Animated.View style={[layer(), { transform: [{ scale: squash }] }]}>
        <Part size={size} color={color}>
          {/* Upstream HouseIcon, body path, unchanged. */}
          <Path d="M3 10a2 2 0 0 1 .709-1.528l7-6a2 2 0 0 1 2.582 0l7 6A2 2 0 0 1 21 10v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />
        </Part>
      </Animated.View>
      <Animated.View style={[layer(), { opacity: door, transform: [{ translateY: doorRise }] }]}>
        <Part size={size} color={color}>
          {/* Upstream door path, unchanged. */}
          <Path d="M15 21v-8a1 1 0 0 0-1-1h-4a1 1 0 0 0-1 1v8" />
        </Part>
      </Animated.View>
    </View>
  );
});

/* ------------------------------------------------------------------------- */
/* Learn — an open book. Body scaleX [1, .8, 1.05, 1] at 800ms.               */
/* ------------------------------------------------------------------------- */

export const BookOpenIcon = forwardRef<DestinationIconHandle, VendoredIconProps>(function BookOpenIcon(
  { size = 24, color, isAnimated = true },
  ref
) {
  const enabled = isAnimated && useContext(IconMotionContext);
  const { progress, start, settle } = usePlayback(800, enabled);
  useImperativeHandle(ref, () => ({ startAnimation: start, stopAnimation: settle }), [start, settle]);

  const open = progress.interpolate({ inputRange: [0, 0.3, 0.72, 1], outputRange: [1, 0.8, 1.05, 1] });

  return (
    <View style={box(size)}>
      <Animated.View style={[layer(), { transform: [{ scaleX: open }] }]}>
        <Part size={size} color={color}>
          <Path d="M20.001 19A2 2 0 0022 17V5a2 2 0 00-1.999-2L16 3.002A5 5 0 0012 5a5 5 0 00-4-2H4a2 2 0 00-2 2v12a2 2 0 001.999 2H8a5 5 0 014 2 5 5 0 014-2z" />
        </Part>
      </Animated.View>
      <Animated.View style={layer()}>
        <Part size={size} color={color}>
          <Path d="M12 5v16" />
        </Part>
      </Animated.View>
    </View>
  );
});

/* ------------------------------------------------------------------------- */
/* Review — two offset cards. Front spins and lifts, back follows. 900ms.     */
/* ------------------------------------------------------------------------- */

export const CopyIcon = forwardRef<DestinationIconHandle, VendoredIconProps>(function CopyIcon(
  { size = 24, color, isAnimated = true },
  ref
) {
  const enabled = isAnimated && useContext(IconMotionContext);
  const { progress, start, settle } = usePlayback(900, enabled);
  useImperativeHandle(ref, () => ({ startAnimation: start, stopAnimation: settle }), [start, settle]);

  const lift = progress.interpolate({ inputRange: [0, 0.5, 1], outputRange: [0, -3, 0] });
  const spin = progress.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '360deg'] });
  const follow = progress.interpolate({ inputRange: [0, 0.5, 1], outputRange: [0, 3, 0] });

  return (
    <View style={box(size)}>
      <Animated.View style={[layer(), { transform: [{ translateX: follow }, { translateY: follow }] }]}>
        <Part size={size} color={color}>
          <Path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2" />
        </Part>
      </Animated.View>
      <Animated.View
        style={[layer(), { transform: [{ translateX: lift }, { translateY: lift }, { rotate: spin }] }]}
      >
        <Part size={size} color={color}>
          <Rect width="14" height="14" x="8" y="8" rx="2" ry="2" />
        </Part>
      </Animated.View>
    </View>
  );
});

/* ------------------------------------------------------------------------- */
/* Practice — three rings pulsing outwards. 500ms each, 100ms apart.          */
/* ------------------------------------------------------------------------- */

export const TargetIcon = forwardRef<DestinationIconHandle, VendoredIconProps>(function TargetIcon(
  { size = 24, color, isAnimated = true },
  ref
) {
  const enabled = isAnimated && useContext(IconMotionContext);
  // Upstream: 0.5s per ring, 0.1s delay between rings → 0.7s in total.
  const { progress, start, settle } = usePlayback(700, enabled);
  useImperativeHandle(ref, () => ({ startAnimation: start, stopAnimation: settle }), [start, settle]);

  // Outer ring leads: upstream applies scale 1.7 to r=10, 1.22 to r=6, 1.08 to r=2.
  const rings = [
    { r: 10, target: 1.7, start: 0, end: 500 / 700 },
    { r: 6, target: 1.22, start: 100 / 700, end: 600 / 700 },
    { r: 2, target: 1.08, start: 200 / 700, end: 1 },
  ];

  return (
    <View style={box(size)}>
      {rings.map((ring) => {
        const mid = (ring.start + ring.end) / 2;
        const scale = progress.interpolate({
          inputRange: [ring.start, mid, ring.end],
          outputRange: [1, ring.target, 1],
        });
        return (
          <Animated.View key={ring.r} style={[layer(), { transform: [{ scale }] }]}>
            <Part size={size} color={color}>
              <Circle cx="12" cy="12" r={ring.r} />
            </Part>
          </Animated.View>
        );
      })}
    </View>
  );
});

/* ------------------------------------------------------------------------- */
/* Profile — head lifts, shoulders settle. 600ms.                             */
/* ------------------------------------------------------------------------- */

export const UserRoundIcon = forwardRef<DestinationIconHandle, VendoredIconProps>(function UserRoundIcon(
  { size = 24, color, isAnimated = true },
  ref
) {
  const enabled = isAnimated && useContext(IconMotionContext);
  const { progress, start, settle } = usePlayback(600, enabled);
  useImperativeHandle(ref, () => ({ startAnimation: start, stopAnimation: settle }), [start, settle]);

  const lift = progress.interpolate({ inputRange: [0, 0.35, 0.7, 1], outputRange: [0, -1.5, 0.5, 0] });
  const breathe = progress.interpolate({ inputRange: [0, 0.35, 0.7, 1], outputRange: [1, 0.88, 1.04, 1] });

  return (
    <View style={box(size)}>
      <Animated.View style={[layer(), { transform: [{ translateY: lift }] }]}>
        <Part size={size} color={color}>
          <Circle cx="12" cy="8" r="5" />
        </Part>
      </Animated.View>
      <Animated.View style={[layer(), { transform: [{ scaleY: breathe }] }]}>
        <Part size={size} color={color}>
          <Path d="M20 21a8 8 0 0 0-16 0" />
        </Part>
      </Animated.View>
    </View>
  );
});

/** The five, in destination order. The registry is the only consumer. */
export const ANIMATEICONS = {
  home: HouseIcon,
  learn: BookOpenIcon,
  review: CopyIcon,
  practice: TargetIcon,
  profile: UserRoundIcon,
} as const;
