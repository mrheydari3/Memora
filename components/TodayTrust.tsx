/**
 * The two trust rows Today owns (plan §3.9.6, C8).
 *
 * - The install row appears once, after the third completed session, and never
 *   while a session exists. It says what the learner keeps by installing, and it
 *   offers Install and Not now at a 44 px target each.
 * - The update bar appears when a service worker is waiting. It is one bar,
 *   above the dock, in the same place as the storage row, and it never covers a
 *   primary action. Nothing reloads until the learner presses Reload, so a
 *   session can never lose a card to a background update.
 */
import { useEffect, useState } from 'react';
import { Pressable, View } from 'react-native';
import { AppText } from './AppText';
import { Button } from './Button';
import { Icon } from './Icon';
import { NoticeLine } from './NoticeLine';
import { useViewportInsets } from '../hooks/useViewportInsets';
import { useInstallStore } from '../store/useInstallStore';
import { useOfflineStore } from '../store/useOfflineStore';
import {
  dismissTodayInstallRow,
  readTodayInstallRowDismissed,
} from '../services/install';
import { colors, iconSize, radii, space, tabBar } from '../theme/tokens';

/** The row is asked after the third completed session, not the first. */
export const INSTALL_ROW_AFTER_SESSIONS = 3;

export function TodayInstallRow({
  sessions,
  inSession,
}: {
  /** Completed sessions on this device, from the study log. */
  sessions: number;
  /** An active or paused session exists: the row waits for it to end. */
  inSession: boolean;
}) {
  const { installed, deferredPrompt, promptInstall } = useInstallStore();
  const [dismissed, setDismissed] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setDismissed(readTodayInstallRowDismissed());
  }, []);

  if (inSession || installed || dismissed || !deferredPrompt) return null;
  if (sessions < INSTALL_ROW_AFTER_SESSIONS) return null;

  const answer = () => {
    dismissTodayInstallRow();
    setDismissed(true);
  };

  const install = async () => {
    if (busy) return;
    setBusy(true);
    try {
      await promptInstall();
    } finally {
      // The browser's answer settles the question either way: accepting hides
      // the row through `installed`, and declining is the same "not now".
      answer();
      setBusy(false);
    }
  };

  return (
    <View
      testID="today-install-row"
      style={{ gap: space.md, paddingVertical: space.md }}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
        <View
          aria-hidden
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
          style={{
            width: 34,
            height: 34,
            borderRadius: radii.micro,
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: colors.surfaceContainerHighest,
          }}
        >
          <Icon name="hand-tap" size={iconSize.lg} color={colors.onSurfaceVariant} />
        </View>
        <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
          <AppText variant="body" weight="semibold">
            Keep Memora on this phone
          </AppText>
          <AppText variant="caption" tone="tertiary">
            Opens full screen and works offline, like an app from the store.
          </AppText>
        </View>
      </View>
      <View style={{ flexDirection: 'row', gap: space.sm }}>
        <View style={{ flex: 1 }}>
          <Button label="Install" onPress={() => void install()} disabled={busy} />
        </View>
        <View style={{ flex: 1 }}>
          <Button label="Not now" variant="secondary" onPress={answer} />
        </View>
      </View>
    </View>
  );
}

export function TodayUpdateBar() {
  const updateWaiting = useOfflineStore((store) => store.updateWaiting);
  const viewport = useViewportInsets();
  const [hidden, setHidden] = useState(false);

  if (!updateWaiting || hidden) return null;

  return (
    <View
      pointerEvents="box-none"
      style={{
        position: 'absolute',
        // The same anchor as the storage row: above the floating dock, so the
        // bar can never cover the dock or the page's primary action.
        bottom: viewport.bottom + tabBar.height + space.md,
        left: space.lg,
        right: space.lg,
        alignItems: 'center',
        zIndex: 90,
      }}
    >
      <View
        testID="update-bar"
        role="status"
        aria-live="polite"
        accessibilityLiveRegion="polite"
        style={{
          width: '100%',
          maxWidth: 720,
          flexDirection: 'row',
          alignItems: 'center',
          gap: space.sm,
          paddingHorizontal: space.md,
          paddingVertical: space.sm,
          borderRadius: radii.menu,
          backgroundColor: colors.surfaceContainerHighest,
        }}
      >
        <Icon name="arrows-clockwise" size={iconSize.md} color={colors.info} />
        <AppText variant="caption" style={{ flex: 1 }}>
          A new version is ready.
        </AppText>
        <Pressable
          testID="update-bar-reload"
          accessibilityRole="button"
          onPress={() => {
            if (typeof window !== 'undefined') window.location.reload();
          }}
          style={({ pressed }) => ({
            minHeight: 44,
            minWidth: 44,
            justifyContent: 'center',
            alignItems: 'center',
            paddingHorizontal: 6,
            opacity: pressed ? 0.8 : 1,
          })}
        >
          <AppText variant="caption" weight="semibold" tone="accent">
            Reload
          </AppText>
        </Pressable>
        <Pressable
          testID="update-bar-later"
          accessibilityRole="button"
          onPress={() => setHidden(true)}
          style={({ pressed }) => ({
            minHeight: 44,
            minWidth: 44,
            justifyContent: 'center',
            alignItems: 'center',
            paddingHorizontal: 6,
            opacity: pressed ? 0.8 : 1,
          })}
        >
          <AppText variant="caption" weight="semibold" tone="muted">
            Later
          </AppText>
        </Pressable>
      </View>
    </View>
  );
}

/** Re-exported so a page can say the offline line in one place. */
export { NoticeLine };
