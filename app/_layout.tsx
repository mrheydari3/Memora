// Root layout: global CSS, dark background, splash hand-off, store initialization
import '../global.css';

import { useCallback, useEffect, useState } from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { Stack, usePathname } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useFonts, Inter_400Regular, Inter_500Medium, Inter_600SemiBold, Inter_700Bold } from '@expo-google-fonts/inter';
import { useSettingsStore } from '../store/useSettingsStore';
import { useLearningStore } from '../store/useLearningStore';
import { flushLearningWrites } from '../services/storage/learning';
import { initInstallPromptListener } from '../services/install';
import { initOfflineLifecycle } from '../services/offline';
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

/** How long the root waits for both stores before offering recovery. */
const STARTUP_TIMEOUT_MS = 12_000;

/**
 * The platform's own safe-area insets, on web as well as native.
 *
 * `expo-router` swaps `SafeAreaProvider` for a web version that supplies
 * `ZERO_INSETS` to protect streamed content during hydration. This app is a
 * client-rendered export, so that constant costs more than it protects: an
 * installed iOS window runs the page full-screen under the status bar and the
 * home indicator (`apple-mobile-web-app-status-bar-style: black-translucent`
 * plus `viewport-fit=cover`), and every inset the shell read was 0. The app
 * bar's 64px band sat inside the status-bar overlay, so its mark, "Memora",
 * search and sparkles were painted behind the clock, the Dynamic Island and
 * the battery — the band read as an empty strip, or as no bar at all — while
 * the dock floated 12px above the screen edge and diagonal over the home
 * indicator. A Safari tab is unaffected either way, because the browser chrome
 * already keeps the document out of both areas, which is why only the
 * home-screen copy ever showed it.
 *
 * `react-native-safe-area-context` measures the real `env(safe-area-inset-*)`
 * on web (a fixed probe element, re-read on every resize), so mounting its
 * provider under the router's constant one is enough. Native keeps the router's
 * provider untouched: it already carries the real insets there, and a second
 * native measurement would be redundant.
 *
 * The SDK 58 guide points web spacing at CSS `env()` instead. That would mean
 * recomputing the shell in CSS: the top padding, the dock's offset, the
 * clearance under the last row and the fixed footer are all arithmetic on the
 * insets today. Feeding those formulas the right numbers keeps the approved
 * geometry exactly as it is; moving them into CSS would rewrite it.
 */
function PlatformSafeArea({ children }: { children: React.ReactNode }) {
  if (Platform.OS !== 'web') return <>{children}</>;
  return <SafeAreaProvider>{children}</SafeAreaProvider>;
}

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
  const learningLoaded = useLearningStore((s) => s.loaded);
  const learningError = useLearningStore((s) => s.loadError);

  const [startupAttempt, setStartupAttempt] = useState(0);
  const [startupTimedOut, setStartupTimedOut] = useState(false);

  // Best-effort durability for the chunked path when the page is hidden or
  // unloaded. The common monolith answer save is already synchronous.
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined') return;
    const flush = () => {
      void flushLearningWrites();
    };
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') flush();
    };
    window.addEventListener('pagehide', flush);
    window.addEventListener('beforeunload', flush);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.removeEventListener('pagehide', flush);
      window.removeEventListener('beforeunload', flush);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, []);

  // One controller owns both stores and the PWA listener. Routes are mounted
  // only after this reaches Ready, so a failed hydration can never expose a
  // writable empty learning store.
  useEffect(() => {
    // The web build re-registers the two Inter weights expo-font drops; see
    // services/webFonts.ts. It is a no-op on native.
    ensureWebFonts();

    if (Platform.OS === 'web') {
      initInstallPromptListener();
      initOfflineLifecycle();
    }

    let active = true;
    const timeout = setTimeout(() => {
      if (active) setStartupTimedOut(true);
    }, STARTUP_TIMEOUT_MS);
    void Promise.all([
      useSettingsStore.getState().load(),
      useLearningStore.getState().load(),
    ])
      .catch(() => {
        // Both loaders surface their own error state; this only prevents an
        // unhandled rejection if a store implementation throws unexpectedly.
      })
      .finally(() => clearTimeout(timeout));

    return () => {
      active = false;
      clearTimeout(timeout);
    };
  }, [startupAttempt]);

  const fontsReady = fontsLoaded || !!fontError;
  const startupError =
    settingsError ??
    learningError ??
    (startupTimedOut ? 'Memora took too long to open its local library.' : null);
  const storesReady = settingsLoaded && learningLoaded;
  // The app may only mount once every store has hydrated. A timeout must never
  // hand over an empty store: the first write would replace real data.
  const shellReady = storesReady && !startupError;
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

  const loadFailed = Boolean(startupError);
  useEffect(() => {
    if (loadFailed) setSplashDone(true);
  }, [loadFailed]);

  // The static document owns the first paint. It must leave only when this
  // root can take over — after the app's launch layer has handed over, or when
  // it has a real error to show. The boot document polls this attribute; it
  // has no timer sequence or success claim of its own.
  useEffect(() => {
    if (Platform.OS !== 'web') return;
    document.documentElement.dataset.memoraReady = splashDone || loadFailed ? 'true' : 'false';
  }, [splashDone, loadFailed]);

  // Stable identities: the splash watcher keys its timers off these callbacks,
  // so a new function per render would restart its countdown on every update.
  const handleContentReady = useCallback(() => setContentReady(true), []);
  const handleSplashDone = useCallback(() => setSplashDone(true), []);

  const retryLoad = () => {
    setSplashDone(false);
    setContentReady(Platform.OS !== 'web');
    setStartupTimedOut(false);
    setStartupAttempt((attempt) => attempt + 1);
  };

  return (
    <LaunchRevealContext.Provider value={splashDone}>
      <PlatformSafeArea>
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
              ></Stack>
            </View>
          )}
          {!loadFailed && <StorageNotice />}
          {loadFailed && (
            <View style={styles.loadError}>
              <AppText variant="title" headingLevel={1} align="center">
                Couldn’t open your library
              </AppText>
              <AppText variant="body" tone="muted" align="center" className="mt-2">
                {startupError ?? 'Your saved library is still on this device. Nothing was overwritten.'}
              </AppText>
              <AppText variant="bodySm" tone="tertiary" align="center" className="mt-2">
                Try again without clearing site data. If this keeps happening, reload the page in a
                normal browser window; your progress has not been replaced.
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
      </PlatformSafeArea>
    </LaunchRevealContext.Provider>
  );
}
