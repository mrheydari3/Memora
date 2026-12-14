/**
 * PWA install detection — web only.
 *
 * There are three different facts and they must not be conflated:
 * - the app is currently running installed (`display-mode`, iOS standalone);
 * - the browser is currently offering an install action (`beforeinstallprompt`);
 * - Safari on iOS needs manual Share-sheet instructions.
 *
 * A persisted "installed once" setting is none of them. The settings field is
 * kept for backup compatibility but is no longer used as proof.
 */

import { Platform } from 'react-native';
import { useInstallStore } from '../store/useInstallStore';
import { isIosSafari, isStandaloneDisplay } from './offline-core';

const IOS_HINT_KEY = 'memora:install:ios-hint-dismissed';
/**
 * The Today row is asked once per learner. Its own key records "Not now", so the
 * row is not a nag and the Offline page keeps the detailed modes.
 */
const TODAY_ROW_KEY = 'memora:install:today-row-dismissed';
let installListenerStarted = false;

function readHintDismissed(): boolean {
  try {
    return window.localStorage.getItem(IOS_HINT_KEY) === '1';
  } catch {
    return false;
  }
}

function displayModes(): Partial<Record<'standalone' | 'fullscreen' | 'minimal-ui', boolean>> {
  return {
    standalone: window.matchMedia('(display-mode: standalone)').matches,
    fullscreen: window.matchMedia('(display-mode: fullscreen)').matches,
    'minimal-ui': window.matchMedia('(display-mode: minimal-ui)').matches,
  };
}

function currentInstallState(): { installed: boolean; iosSafari: boolean } {
  const navigatorWithStandalone = navigator as Navigator & { standalone?: boolean };
  return {
    installed: isStandaloneDisplay({
      displayModes: displayModes(),
      navigatorStandalone: navigatorWithStandalone.standalone,
      referrer: document.referrer,
    }),
    iosSafari: isIosSafari(navigator.userAgent, navigator.maxTouchPoints),
  };
}

function refreshInstallState(): void {
  const state = currentInstallState();
  useInstallStore.getState().setInstalled(state.installed);
  useInstallStore.getState().setIosSafari(state.iosSafari);
  useInstallStore.getState().setHintDismissed(readHintDismissed());
}

/**
 * Initialize the install listener once. Called at app boot on web; repeated
 * root renders or startup retries must not stack duplicate listeners.
 */
export function initInstallPromptListener(): void {
  if (Platform.OS !== 'web' || typeof window === 'undefined') return;
  if (installListenerStarted) return;
  installListenerStarted = true;

  refreshInstallState();

  window.addEventListener('beforeinstallprompt', (event: Event) => {
    if (currentInstallState().installed) return;
    useInstallStore.getState().setDeferredPrompt(event);
  });

  window.addEventListener('appinstalled', () => {
    useInstallStore.getState().setInstalled(true);
  });

  // An installed window can be moved to a tab (and vice versa) without a
  // reload. Re-read the display mode when it becomes visible or changes.
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') refreshInstallState();
  });
  for (const mode of ['standalone', 'fullscreen', 'minimal-ui']) {
    const query = window.matchMedia(`(display-mode: ${mode})`);
    if (typeof query.addEventListener === 'function') {
      query.addEventListener('change', refreshInstallState);
    } else {
      query.addListener(refreshInstallState);
    }
  }
}

export function dismissIosInstallHint(): void {
  if (Platform.OS !== 'web' || typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(IOS_HINT_KEY, '1');
  } catch {
    // A refused localStorage write must not hide the hint only for this frame
    // while pretending the choice will survive.
  }
  useInstallStore.getState().setHintDismissed(true);
}

/** The only browser state in which an in-page prompt button is honest. */

/** Whether the Today install row was already answered with "Not now". */
export function readTodayInstallRowDismissed(): boolean {
  if (Platform.OS !== 'web' || typeof window === 'undefined') return false;
  try {
    return window.localStorage.getItem(TODAY_ROW_KEY) === '1';
  } catch {
    return false;
  }
}

/** Answer the Today install row with "Not now". */
export function dismissTodayInstallRow(): void {
  if (Platform.OS !== 'web' || typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(TODAY_ROW_KEY, '1');
  } catch {
    // A refused write must not hide the row only until the next reload.
  }
}
