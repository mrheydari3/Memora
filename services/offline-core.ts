/**
 * Pure offline/install policy.
 *
 * Browser APIs live in `services/offline.ts` and `services/install.ts`; keeping
 * the names and decisions here lets the edge cases (iPad Safari, a stale
 * installed flag, a cache failure) be tested without a browser.
 */

export const OFFLINE_CACHE_ROOT = 'memora-v4';
/**
 * Content lives outside the build's shell/runtime pair: one cache per content
 * generation (the manifest's `pack`), plus one slot for the manifest answer.
 * They are Memora's caches, so turning offline off must remove them too.
 */
export const CONTENT_CACHE_PREFIX = `${OFFLINE_CACHE_ROOT}-content-`;
export const MANIFEST_CACHE_NAME = `${OFFLINE_CACHE_ROOT}-manifest`;
export const SERVICE_WORKER_URL = '/sw.js';
export const SERVICE_WORKER_SCOPE = '/';
export const RUNTIME_CACHE_LIMIT = 80;

export type OfflinePhase =
  | 'idle'
  | 'preview'
  | 'unsupported'
  | 'disabled'
  | 'checking'
  | 'ready'
  | 'failed';

export type OfflineAvailability = 'available' | 'preview' | 'unsupported';

export type InstallMode =
  | 'installed'
  | 'prompt'
  | 'ios-hint'
  | 'ios-browser'
  | 'browser'
  | 'native';

/** One build gets one pair of names; nothing is shared between versions. */
export function cacheNamesFor(version: string): { shell: string; runtime: string } {
  const safe = version.replace(/[^a-zA-Z0-9.-]/g, '').slice(0, 32) || 'unknown';
  return {
    shell: `${OFFLINE_CACHE_ROOT}-shell-${safe}`,
    runtime: `${OFFLINE_CACHE_ROOT}-runtime-${safe}`,
  };
}

/**
 * Safari on iOS and iPadOS only. Chrome/Firefox/Edge on iOS are WebKit shells
 * with their own install menus, so Safari's Share-sheet instructions would be
 * wrong there. Recent iPadOS reports a desktop Macintosh UA, hence the touch
 * point check.
 */
export function isIosSafari(userAgent: string, maxTouchPoints = 0): boolean {
  const ios = /iPad|iPhone|iPod/.test(userAgent) || (/Macintosh/.test(userAgent) && maxTouchPoints > 1);
  if (!ios) return false;
  return /AppleWebKit/.test(userAgent) && !/(CriOS|FxiOS|EdgiOS|OPiOS)/.test(userAgent);
}

export function isStandaloneDisplay(input: {
  displayModes?: Partial<Record<'standalone' | 'fullscreen' | 'minimal-ui', boolean>>;
  navigatorStandalone?: boolean;
  referrer?: string;
}): boolean {
  if (input.navigatorStandalone === true) return true;
  if (input.referrer?.startsWith('android-app://')) return true;
  return Boolean(
    input.displayModes?.standalone ||
      input.displayModes?.fullscreen ||
      input.displayModes?.['minimal-ui']
  );
}

/**
 * What the install section may honestly show. A deferred prompt is the only
 * proof this browser is offering an install action right now; a persisted
 * "installed once" flag is not proof of the current display mode.
 */
export function installModeFor(input: {
  web: boolean;
  installed: boolean;
  canPrompt: boolean;
  iosSafari: boolean;
  hintDismissed: boolean;
}): InstallMode {
  if (!input.web) return 'native';
  if (input.installed) return 'installed';
  if (input.iosSafari) return input.hintDismissed ? 'ios-browser' : 'ios-hint';
  if (input.canPrompt) return 'prompt';
  return 'browser';
}

export function offlineAvailabilityFor(input: {
  web: boolean;
  hasServiceWorker: boolean;
  production: boolean;
}): OfflineAvailability {
  if (!input.web || !input.hasServiceWorker) return 'unsupported';
  return input.production ? 'available' : 'preview';
}

/** Status copy derives from the observed worker/cache, never from the toggle. */
export function cacheStatusLabel(phase: OfflinePhase): string {
  switch (phase) {
    case 'ready':
      return 'Cached';
    case 'checking':
      return 'Checking';
    case 'failed':
      return 'Failed';
    case 'preview':
      return 'Preview';
    case 'unsupported':
      return 'Unavailable';
    default:
      return 'Off';
  }
}
