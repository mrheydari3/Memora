// Root layout: global CSS, dark background, splash hand-off, store initialization
import '../global.css';

import { useCallback, useEffect, useState } from 'react';
import { Platform, Pressable, StyleSheet, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { Stack, usePathname } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useFonts, Inter_400Regular, Inter_500Medium, Inter_600SemiBold, Inter_700Bold } from '@expo-google-fonts/inter';
import { useSettingsStore } from '../store/useSettingsStore';
import { useLearningStore } from '../store/useLearningStore';
import { flushLearningWrites } from '../services/storage/learning';
import { initContent } from '../services/content/initContent';
import { initInstallPromptListener } from '../services/install';
import { initOfflineLifecycle } from '../services/offline';
import { useContentBudget } from '../services/content/useContentBudget';
import { installEngineDiagnostics } from '../services/memory/model/diagnostics';
import { ensureWebFonts } from '../services/webFonts';
import { noteActivePath } from '../services/navigation';
import { colors, motion } from '../theme/tokens';
import { AppSplash } from '../components/AppSplash';
import { NativeInteraction } from '../components/NativeInteraction';
import { StorageNotice } from '../components/StorageNotice';
import { useResponsive } from '../hooks/useResponsive';
import { useSpeechUnlock } from '../hooks/useSpeechUnlock';
import { useNoticeDrawnByPage } from '../components/noticePlacement';
import { AppText, PrimaryButton } from '../components';
import { LaunchRevealContext } from '../motion/LaunchReveal';
import { setReducedMotionPreference } from '../motion';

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
 * client-rendered export, so that constant costs more than it protects: every
 * inset the shell read was 0, in a browser tab that reports real ones as much
 * as in an installed window. `react-native-safe-area-context` measures the real
 * `env(safe-area-inset-*)` on web (a fixed probe element, re-read on every
 * resize), so mounting its provider under the router's constant one is enough.
 * Native keeps the router's provider untouched: it already carries the real
 * insets there, and a second native measurement would be redundant.
 *
 * Those insets are only half of the geometry. An installed iOS window can also
 * lay the page out short of the screen while reporting no insets at all (WebKit
 * 301994 and 313800), which is how the app bar ended up behind the status bar
 * and the dock floated above a band no page pixel can reach. `services/viewport`
 * resolves the insets against the box the page really has, and
 * `hooks/useViewportInsets` is the single place the shell reads that decision.
 *
 * The SDK 58 guide points web spacing at CSS `env()` instead. That would mean
 * recomputing the shell in CSS: the top padding, the dock's offset, the
 * clearance under the last row and the fixed footer are all arithmetic on the
 * insets today. Feeding those formulas the right numbers keeps the approved
 * geometry exactly as it is; moving them into CSS would rewrite it, and CSS has
 * no expression for "this inset is already excluded from the box".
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
  // The first real tap opens the speech engine for the rest of the page's life:
  // on iOS a card cannot read itself as it opens until something has spoken
  // inside a touch. One silent utterance, and every later read is allowed.
  useSpeechUnlock();
  // A scrolling phone page draws the storage rows inside its own body. The shell
  // keeps its floating row everywhere else — the wide layout, a live session and
  // the labs — so exactly one copy is on screen at a time.
  const { mobile } = useResponsive();
  const drawnByPage = useNoticeDrawnByPage();

  // A push is only collapsed while its destination is still the active route,
  // so returning to a screen you just left is never swallowed.
  const pathname = usePathname();
  useEffect(() => {
    noteActivePath(pathname);
  }, [pathname]);

  const settingsLoaded = useSettingsStore((s) => s.loaded);
  const settingsError = useSettingsStore((s) => s.loadError);
  const motionPreference = useSettingsStore((s) => s.settings.motionPreference);
  const learningLoaded = useLearningStore((s) => s.loaded);
  const learningError = useLearningStore((s) => s.loadError);

  // The budget manager's two event sources live with the app, not with a screen:
  // the open session's protected cards, and the worker's content write. Both are
  // events, not timers, and neither renders anything.
  useContentBudget();

  // The app's own Reduce motion setting is a real switch over the motion layer,
  // not a label: the helpers read it synchronously at the moment they start, so
  // a screen entered after the change is already still. The OS setting remains
  // the outer bound and is read by the same helpers.
  useEffect(() => {
    setReducedMotionPreference(motionPreference === 'reduced');
  }, [motionPreference]);

  const [startupAttempt, setStartupAttempt] = useState(0);
  const [startupTimedOut, setStartupTimedOut] = useState(false);
  // The web build ships no card text in the entry chunk: the level chunks and
  // the course over them are part of opening the app, not of a screen.
  const [contentLoaded, setContentLoaded] = useState(false);
  const [contentError, setContentError] = useState<string | null>(null);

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
      // Read-only, non-enumerable probe (`window.__memoraEngine`). It proves the
      // FSRS-7 path is in the exported bundle and can execute there; no
      // scheduling path reads it, and it never writes storage.
      installEngineDiagnostics();
    }

    let active = true;
    setContentLoaded(false);
    setContentError(null);
    const timeout = setTimeout(() => {
      if (active) setStartupTimedOut(true);
    }, STARTUP_TIMEOUT_MS);
    // The vocabulary and the course first, then the learning store: a resumed
    // session names word ids, and hydrating it before the pack is in memory
    // would read every step as a missing card and drop the session. Settings do
    // not need the pack, so they load alongside it. Both steps are no-ops on
    // Node and native, where the pack was built at import time.
    const settings = useSettingsStore.getState().load();
    const learning = initContent().then(
      () => {
        if (active) setContentLoaded(true);
        return useLearningStore.getState().load();
      },
      () => {
        if (active) setContentError('Memora could not open its word list.');
      }
    );
    void Promise.all([settings, learning])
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
    contentError ??
    (startupTimedOut ? 'Memora took too long to open its local library.' : null);
  const storesReady = settingsLoaded && learningLoaded;
  // The app may only mount once every store has hydrated and the word list is in
  // memory. A timeout must never hand over an empty store: the first write would
  // replace real data, and a screen must never render a card id it cannot read.
  const shellReady = storesReady && contentLoaded && !startupError;
  // On web the splash hands off to real body text, not to the shell: the route
  // chunk starts loading as soon as the stores are ready and is laid out behind
  // the splash (see the opacity wrapper below). The splash stays until that body
  // has painted text, so no blank frame opens between its exit and the route.
  // Native keeps waiting for its bundled fonts.
  const splashReady = storesReady && contentLoaded && (Platform.OS === 'web' || fontsReady);

  const [splashDone, setSplashDone] = useState(false);
  // The unrecoverable screen's long advice, disclosed on request (plan §3.9.5).
  const [showRecoveryAdvice, setShowRecoveryAdvice] = useState(false);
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
        {/* Web only: no accidental selection, no native menu, no callout or
            drag. It renders nothing and keeps fields fully editable. */}
        <NativeInteraction />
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
          {!loadFailed && !(mobile && drawnByPage) && <StorageNotice />}
          {loadFailed && (
            <View style={styles.loadError}>
              <AppText variant="title" headingLevel={1} align="center">
                Couldn’t open your library
              </AppText>
              <AppText variant="body" tone="muted" align="center" className="mt-2">
                {startupError ?? 'Your saved library is still on this device. Nothing was overwritten.'}
              </AppText>
              {/* The old third paragraph is a disclosure now: the immediate
                  question is "what do I press", and the longer advice is one
                  press away instead of three more lines (plan §3.9.5). */}
              <Pressable
                accessibilityRole="button"
                onPress={() => setShowRecoveryAdvice((open) => !open)}
                style={{ minHeight: 44, justifyContent: 'center', marginTop: 8 }}
              >
                <AppText variant="bodySm" weight="semibold" tone="accent" align="center">
                  {showRecoveryAdvice ? 'Hide what to try' : 'What can I try?'}
                </AppText>
              </Pressable>
              {showRecoveryAdvice ? (
                <AppText variant="bodySm" tone="tertiary" align="center" className="mt-2">
                  Try again without clearing site data. If this keeps happening, reload the page in a
                  normal browser window; your progress has not been replaced.
                </AppText>
              ) : null}
              <View style={{ marginTop: 20, gap: 10, width: 220 }}>
                <PrimaryButton label="Try again" icon="arrow-clockwise" onPress={retryLoad} />
                {/* The second door out: a fresh tab, so a broken worker or cache
                    in this one cannot decide the learner's library is gone. */}
                <PrimaryButton
                  label="Reload in a new tab"
                  variant="quiet"
                  onPress={() => {
                    if (typeof window !== 'undefined') window.open(window.location.href, '_blank');
                  }}
                />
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
