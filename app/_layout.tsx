// Root layout: global CSS, dark background, splash hand-off, store initialization
import '../global.css';

import { useCallback, useEffect, useState } from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import { Stack, usePathname } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useFonts, Inter_400Regular, Inter_500Medium, Inter_600SemiBold, Inter_700Bold } from '@expo-google-fonts/inter';
import { useSettingsStore } from '../store/useSettingsStore';
import { initInstallPromptListener } from '../services/install';
import { ensureWebFonts } from '../services/webFonts';
import { noteActivePath } from '../services/navigation';
import { colors, motion } from '../theme/tokens';
import { AppSplash } from '../components/AppSplash';
import { StorageNotice } from '../components/StorageNotice';
import { AppText, PrimaryButton } from '../components';
import { LaunchRevealContext } from '../motion/LaunchReveal';

const styles = StyleSheet.create({
  // `overflow: hidden` clips the tab capsule's negative insets: at 320px they
  // pushed the document 3px wide (a horizontal scrollbar on a page that has
  // nothing to scroll). Nothing here is content.
  shell: { flex: 1, overflow: 'hidden' },
  stackShell: { flex: 1 },
  // The route is laid out behind the splash but not painted until AppSplash
  // sees real body text; revealing it is a paint, not a geometry change.
  hiddenContent: { opacity: 0 },
  loadError: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 32,
  },
});

const NATIVE_FONTS = {
  Inter_400Regular,
  Inter_500Medium,
  Inter_600SemiBold,
  Inter_700Bold,
};

// Web fonts are registered by services/webFonts.ts from static /fonts files,
// with font-display: swap. Loading the asset modules here as well leaves Chrome
// with faces in its error state until the static replacement arrives, and those
// faces render text at zero height.
const WEB_FONTS: Record<string, never> = {};

export default function RootLayout() {
  const [fontsLoaded, fontError] = useFonts(Platform.OS === 'web' ? WEB_FONTS : NATIVE_FONTS);

  // A push is only collapsed while its destination is still the active route,
  // so returning to a screen you just left is never swallowed.
  const pathname = usePathname();
  useEffect(() => {
    noteActivePath(pathname);
  }, [pathname]);

  const settingsLoaded = useSettingsStore((s) => s.loaded);
  const settingsError = useSettingsStore((s) => s.loadError);

  // Initialize stores and PWA install listener on boot
  useEffect(() => {
    // The web build re-registers the two Inter weights expo-font drops; see
    // services/webFonts.ts. It is a no-op on native.
    ensureWebFonts();
    useSettingsStore.getState().load();

    if (Platform.OS === 'web') {
      initInstallPromptListener();
    }
  }, []);

  const fontsReady = fontsLoaded || !!fontError;
  const storesReady = settingsLoaded;
  // The app may only mount once every store has hydrated. A timeout must never
  // hand over an empty store: the first write would replace real data.
  const shellReady = storesReady;
  // On web the splash hands off to real body text, not to the shell: the route
  // chunk starts loading as soon as the stores are ready and is laid out behind
  // the splash (see the opacity wrapper below). The splash stays until that body
  // has painted text, so no blank frame opens between its exit and the route.
  // Native keeps waiting for its bundled fonts.
  const splashReady = storesReady && (Platform.OS === 'web' || fontsReady);

  const [splashDone, setSplashDone] = useState(false);
  // The route body is laid out, but hidden until this flips. Revealing it under
  // the still-opaque splash keeps the skeleton-to-page change out of the frame
  // after the hand-off.
  const [contentReady, setContentReady] = useState(Platform.OS !== 'web');

  const loadFailed = Boolean(settingsError);
  useEffect(() => {
    if (loadFailed) setSplashDone(true);
  }, [loadFailed]);

  // Stable identities: the splash watcher keys its timers off these callbacks,
  // so a new function per render would restart its countdown on every update.
  const handleContentReady = useCallback(() => setContentReady(true), []);
  const handleSplashDone = useCallback(() => setSplashDone(true), []);

  const retryLoad = () => {
    setSplashDone(false);
    if (settingsError) void useSettingsStore.getState().load();
  };

  return (
    <LaunchRevealContext.Provider value={splashDone}>
      <StatusBar style="light" />
      {/*
        One main landmark for the whole app. It wraps the navigator rather than
        each screen, because the router renders the floating tab capsule outside
        the screen tree — inside a per-screen <main> that bar counted as content
        outside a landmark on every route (axe `region`).
      */}
      <View style={styles.shell} role="main">
        {shellReady && (
          <View
            style={[
              styles.stackShell,
              Platform.OS === 'web' && !contentReady && !loadFailed ? styles.hiddenContent : null,
            ]}
          >
          <Stack
            screenOptions={{
              headerShown: false,
              contentStyle: { backgroundColor: colors.background },
              animation: 'slide_from_right',
              animationDuration: motion.base,
              gestureEnabled: true,
            }}
          >
          </Stack>
          </View>
        )}
        {!loadFailed && <StorageNotice />}
        {loadFailed && (
          <View style={styles.loadError}>
            <AppText variant="title" headingLevel={1} align="center">
              Couldn’t open your library
            </AppText>
            <AppText variant="body" tone="muted" align="center" className="mt-2">
              Your saved decks are still on this device. Nothing was overwritten.
            </AppText>
            <View style={{ marginTop: 20, width: 200 }}>
              <PrimaryButton label="Try again" icon="refresh" onPress={retryLoad} />
            </View>
          </View>
        )}
      </View>
      {!splashDone && !loadFailed && (
        <AppSplash
          ready={splashReady}
          pathname={pathname}
          onContentReady={handleContentReady}
          onDone={handleSplashDone}
        />
      )}
    </LaunchRevealContext.Provider>
  );
}
