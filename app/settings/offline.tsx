import { Platform, Pressable, View } from 'react-native';
import { useRouter } from 'expo-router';
import { goBackOr } from '../../services/navigation';
import { MaterialIcons } from '../../components/Icon';
import { useSettingsStore } from '../../store/useSettingsStore';
import { useInstallStore } from '../../store/useInstallStore';
import { useOfflineStore } from '../../store/useOfflineStore';
import { dismissIosInstallHint } from '../../services/install';
import { cacheStatusLabel, installModeFor } from '../../services/offline-core';
import { RevealItem, Screen, ToggleSwitch } from '../../components';
import {
  PageHeader,
  SettingsChapter,
  SettingsFootnote,
  SettingsHero,
  SettingsLine,
} from '../../components/v3';
import { colors, iconSize } from '../../theme/tokens';

const installedMark = (
  <MaterialIcons name="check-circle" size={iconSize.md} color={colors.success} />
);

const CACHE_DESCRIPTION =
  'Your course and review history already live on this device. The offline cache keeps the app shell and recent pages available when the network is gone.';

/**
 * Offline & install — what stays on the device when the network is gone.
 *
 * The switch only saves a preference. The lifecycle in `services/offline.ts`
 * owns registration, activation and cleanup, and this screen reports what the
 * worker and its cache actually prove. A saved "on" is never drawn as Cached
 * until a shell cache exists.
 */
export default function OfflineScreen() {
  const router = useRouter();
  const { settings, update } = useSettingsStore();
  const { installed, promptInstall, deferredPrompt, iosSafari, hintDismissed } =
    useInstallStore();
  const offline = useOfflineStore();

  const canPrompt = deferredPrompt !== null && !installed;
  const mode = installModeFor({
    web: Platform.OS === 'web',
    installed,
    canPrompt,
    iosSafari,
    hintDismissed,
  });

  const enabled = settings.offlineCacheEnabled;
  const checking = offline.phase === 'checking' || (enabled && offline.phase === 'idle');
  const ready = offline.phase === 'ready';
  const failed = offline.phase === 'failed';
  const preview = offline.phase === 'preview' || offline.phase === 'unsupported';

  const lockSwitch = preview || offline.phase === 'unsupported';
  const cacheValue = checking ? 'Checking' : cacheStatusLabel(offline.phase);

  const hero = failed
    ? {
        status: { label: 'Failed', tone: 'muted' as const },
        title: 'Offline cache unavailable',
        description:
          offline.detail ??
          'The cache could not be prepared. Memora still stores your course on this device.',
      }
    : preview
      ? {
          status: { label: 'Unavailable', tone: 'muted' as const },
          title: 'Only online in this preview',
          description:
            offline.detail ?? 'Offline caching is enabled in the production app.',
        }
      : checking
        ? {
            status: { label: 'Checking', tone: 'accent' as const },
            title: 'Preparing the offline cache',
            description:
              'Memora is checking the service worker and its app-shell cache on this device.',
          }
        : ready
          ? {
              status: { label: 'Cached', tone: 'success' as const },
              title: 'Cached on this device',
              description: CACHE_DESCRIPTION,
            }
          : {
              status: { label: 'Cache off', tone: 'muted' as const },
              title: 'Only online for now',
              description: CACHE_DESCRIPTION,
            };

  const ledger = [
    { label: 'Cache', value: cacheValue },
    {
      label: 'Install',
      value:
        mode === 'installed'
          ? 'Installed'
          : mode === 'prompt'
            ? 'Available'
            : mode === 'native'
              ? 'On device'
              : 'Browser tab',
    },
    { label: 'Storage', value: 'On this device' },
  ];

  const handleOfflineToggle = async (value: boolean) => {
    // The single lifecycle owner observes this preference. Registering here as
    // well caused the duplicate work recorded in BUG-14.
    await update({ offlineCacheEnabled: value });
  };

  const handleInstall = async () => {
    const accepted = await promptInstall();
    if (accepted && Platform.OS === 'web') {
      await update({ pwaInstalled: true });
    }
  };

  const dismissHint = (
    <Pressable
      onPress={dismissIosInstallHint}
      accessibilityRole="button"
      accessibilityLabel="Dismiss Add to Home Screen guidance"
      style={({ pressed }) => ({
        width: 44,
        height: 44,
        alignItems: 'center',
        justifyContent: 'center',
        opacity: pressed ? 0.65 : 1,
      })}
    >
      <MaterialIcons name="close" size={iconSize.md} color={colors.onSurfaceVariant} />
    </Pressable>
  );

  const installSection = (
    <SettingsChapter label="Install app">
      {mode === 'native' ? (
        <SettingsLine
          icon="check-circle"
          tone={colors.success}
          title="On this device"
          subtitle="Everything is stored locally."
          trailing={installedMark}
          last
        />
      ) : mode === 'installed' ? (
        <SettingsLine
          icon="download-done"
          tone={colors.success}
          title="Installed"
          subtitle="Memora opens from your home screen. Cached pages stay available offline."
          trailing={installedMark}
          last
        />
      ) : mode === 'prompt' ? (
        <SettingsLine
          icon="download"
          tone={colors.info}
          title="Install Memora"
          subtitle="Open from your home screen. Cached pages stay available offline."
          value="Install"
          onPress={handleInstall}
          last
        />
      ) : mode === 'ios-hint' ? (
        <SettingsLine
          icon="ios-share"
          tone={colors.info}
          title="Add to Home Screen"
          subtitle="In Safari, tap Share, then choose “Add to Home Screen”."
          trailing={dismissHint}
          last
        />
      ) : mode === 'ios-browser' ? (
        <SettingsLine
          icon="open-in-browser"
          tone={colors.info}
          title="Safari tab"
          subtitle="Memora is open in a browser tab, not from your Home Screen."
          last
        />
      ) : (
        <SettingsLine
          icon="open-in-browser"
          tone={colors.info}
          title="Browser tab"
          subtitle="Memora is open in a tab. This browser has not offered an install prompt."
          last
        />
      )}
    </SettingsChapter>
  );

  return (
    <Screen
      scroll
      gutter
      header={
        <PageHeader title="Offline" back onBack={() => goBackOr(router, '/settings')} />
      }
    >
      <View style={{ paddingBottom: 24 }}>
        <View style={{ gap: 28 }}>
          <RevealItem index={0}>
            <SettingsHero
              testID="offline-hero"
              eyebrow="Storage"
              status={hero.status}
              title={hero.title}
              description={hero.description}
              ledger={ledger}
            />
          </RevealItem>

          <RevealItem index={1}>
            <SettingsChapter label="Cache">
              <SettingsLine
                icon="cloud-off"
                tone={colors.info}
                title="Offline cache"
                subtitle="Keep the app shell and recent pages on this device."
                trailing={
                  <ToggleSwitch
                    value={settings.offlineCacheEnabled}
                    onToggle={handleOfflineToggle}
                    disabled={lockSwitch}
                    accessibilityLabel="Offline cache"
                  />
                }
                last
              />
            </SettingsChapter>
            {failed && offline.detail ? (
              <View style={{ marginTop: 10, paddingHorizontal: 4 }}>
                <SettingsFootnote icon="error-outline">{offline.detail}</SettingsFootnote>
              </View>
            ) : null}
            {offline.updateWaiting ? (
              <View style={{ marginTop: 10, paddingHorizontal: 4 }}>
                <SettingsFootnote icon="update">
                  A newer offline version is ready. Reopen Memora to apply it.
                </SettingsFootnote>
              </View>
            ) : null}
          </RevealItem>

          <RevealItem index={2}>
            <SettingsChapter label="How it works">
              <SettingsLine
                icon="touch-app"
                tone={colors.info}
                title="Open a page first"
                subtitle="A page needs one connection before it can be cached."
              />
              <SettingsLine
                icon="download-done"
                tone={colors.info}
                title="Recent pages are cached"
                subtitle="The app shell and the pages you open are stored."
              />
              <SettingsLine
                icon="cloud-off"
                tone={colors.info}
                title="Reopen offline"
                subtitle="Cached pages open without a connection; older entries may ask for one."
                last
              />
            </SettingsChapter>
          </RevealItem>

          <RevealItem index={3}>{installSection}</RevealItem>

          <SettingsFootnote icon="info-outline">
            Offline caching covers the app shell and recent pages. Older pages can age out of the
            bounded cache, and fonts or pronunciation audio are stored only after a page uses them.
            Your course and review history stay on this device; Memora sends no telemetry.
          </SettingsFootnote>
        </View>
      </View>
    </Screen>
  );
}
