/**
 * DestinationIcon — one destination's icon, wired to the motion channel.
 *
 * It owns three things and no others:
 *
 *   1. **Registration.** It registers a controller under its own target
 *      (`tab:home`) and removes it on unmount. A `nav.goto` for Review cannot
 *      reach the Home icon, because the channel looks up the target and nothing
 *      else — there is no document-wide listener and no global subscription.
 *   2. **Playback.** One-shot, replayable, cancellable, settling to a stable
 *      drawing. Visibility changes settle instead of leaving a timing running
 *      behind a hidden page.
 *   3. **Permission.** The policy decides whether motion may happen; when it may
 *      not, the same artwork is drawn at its settled state, so reduced motion
 *      changes the movement and never the silhouette.
 *
 * Accessibility: this renders `aria-hidden` decoration. The tab's own accessible
 * name comes from the pressable that contains it, and the icon adds no focusable
 * node, no role and no announcement.
 */
import { useEffect, useMemo, useRef } from 'react';
import { Platform } from 'react-native';
import { useSettingsStore } from '../../store/useSettingsStore';
import { prefersReducedMotion } from '../../motion';
import { motionChannel } from '../../services/interaction-runtime';
import { DESTINATION_ICONS, destinationTarget, type DestinationIconName } from './registry';
import { IconMotionProvider, type DestinationIconHandle } from './animateicons';

/**
 * True when animated icons may play right now.
 *
 * Both switches are read here rather than inside each icon so that one decision
 * covers the five, and so the OS preference is always the outer bound.
 */
export function useIconMotionEnabled(): boolean {
  const stored = useSettingsStore((state) => state.settings.animatedIconsEnabled !== false);
  const motionPreference = useSettingsStore(
    (state) => (state.settings.motionPreference === 'reduced' ? 'reduced' : 'system')
  );
  // The OS value is read synchronously; a change to it re-renders on the next
  // navigation, and the policy re-reads it per interaction regardless.
  const reduced = prefersReducedMotion();
  return stored && motionPreference !== 'reduced' && !reduced;
}

export function DestinationIcon({
  name,
  color,
  size = 24,
  enabled,
}: {
  name: DestinationIconName;
  /** The caller's tint token; it reaches the strokes, which own no colour. */
  color: string;
  size?: number;
  /** Override the permission decision (the lab uses this to compare states). */
  enabled?: boolean;
}) {
  const allowed = useIconMotionEnabled();
  const animate = enabled ?? allowed;
  const handle = useRef<DestinationIconHandle | null>(null);

  const definition = DESTINATION_ICONS[name];
  const target = destinationTarget(name);

  // The controller identity is stable for the life of this icon, so a re-render
  // never re-registers and never loses an in-flight animation.
  const controller = useMemo(
    () => ({
      play: () => handle.current?.startAnimation(),
      settle: () => handle.current?.stopAnimation(),
      cancel: () => handle.current?.stopAnimation(),
    }),
    []
  );

  useEffect(() => {
    const dispose = motionChannel.register(target, controller);
    return () => {
      // Settle before disposing: a route change should leave the artwork at its
      // resting drawing, not frozen mid-squash behind the next screen.
      controller.settle();
      dispose();
    };
  }, [controller, target]);

  // A hidden page must not animate. Settling is enough: the next play restarts
  // cleanly because playback always rewinds to 0 first.
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof document === 'undefined') return;
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') handle.current?.stopAnimation();
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, []);

  const Icon = definition.component;

  return (
    <IconMotionProvider enabled={animate}>
      <Icon ref={handle} size={size} color={color} isAnimated={animate} />
    </IconMotionProvider>
  );
}

export { DESTINATION_ICONS, destinationTarget };
export type { DestinationIconName };
