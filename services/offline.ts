/**
 * The single service-worker lifecycle owner.
 *
 * The Settings screen never registers or unregisters a worker itself. It saves
 * the preference; this module observes that preference once at boot, serializes
 * transitions, and reports only what the registration and the worker's cache
 * actually prove.
 *
 * Ownership is deliberately narrower than a name prefix:
 * - only the `/sw.js` registration at this scope is ours;
 * - cache names are recorded in IndexedDB when this worker creates them;
 * - activation and "turn off" delete only the recorded names (plus the two
 *   exact legacy names this app shipped before v4).
 */

import { Platform } from 'react-native';
import { useSettingsStore } from '../store/useSettingsStore';
import { useOfflineStore } from '../store/useOfflineStore';
import {
  CONTENT_CACHE_PREFIX,
  MANIFEST_CACHE_NAME,
  OFFLINE_CACHE_ROOT,
  SERVICE_WORKER_SCOPE,
  SERVICE_WORKER_URL,
  cacheNamesFor,
  offlineAvailabilityFor,
} from './offline-core';

const OWNERSHIP_DB = 'memora-offline-v4';
const OWNERSHIP_STORE = 'owned-caches';
const LEGACY_CACHES = ['memory-v8', 'memory-runtime'];
const ACTIVE_TIMEOUT_MS = 15_000;
const STATUS_TIMEOUT_MS = 4_000;
const UPDATE_RELOAD_KEY = 'memora:sw:activating';

type WorkerStatus = {
  version: string;
  shellCache: string;
  runtimeCache: string;
  shellEntries: number;
  runtimeEntries: number;
  /** Integrity verdict from the worker: every critical URL, present and usable. */
  ready: boolean;
  missing: number;
  critical: number;
};

let initialized = false;
let desiredEnabled: boolean | null = null;
let transition: Promise<void> = Promise.resolve();
let pendingUpdateReload = false;
let activeRegistration: ServiceWorkerRegistration | null = null;

function isProductionBuild(): boolean {
  return process.env.NODE_ENV === 'production';
}

function offlineIsAvailable(): boolean {
  return Platform.OS === 'web' && typeof window !== 'undefined' && 'serviceWorker' in navigator;
}

function openOwnershipDatabase(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    let request: IDBOpenDBRequest;
    try {
      request = indexedDB.open(OWNERSHIP_DB, 1);
    } catch {
      resolve(null);
      return;
    }
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains(OWNERSHIP_STORE)) {
        request.result.createObjectStore(OWNERSHIP_STORE);
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => resolve(null);
    request.onblocked = () => resolve(null);
  });
}

/**
 * Names under this app's own cache root, proven by the owner marker the worker
 * writes into each shell cache. A name that only looks like ours (another app
 * on this origin) has no marker and is never touched.
 */
const OWNER_MARKER_PATH = '/__memora-cache-owner__';

/**
 * The build token of a worker that was never stamped.
 *
 * `public/sw.js` declares `__MEMORA_BUILD__` and
 * `scripts/stamp-service-worker.mjs` replaces it in the export, so this token
 * can only reach a browser under a dev preview — exactly the place a worker is
 * not supposed to run at all. Such a worker installs without completing its
 * shell precache, so it leaves a runtime cache with no shell partner to prove
 * ownership by, and the preview cleanup used to leave that cache behind
 * (`phase7.spec.ts:11`: `memora-v4-runtime-__MEMORA_BUILD__` survived). No
 * other app on this origin can produce this name, so it is ours to remove.
 */
const UNSTAMPED_BUILD = '__MEMORA_BUILD__';

async function ownCacheNamesFromCaches(): Promise<string[]> {
  if (typeof caches === 'undefined') return [];
  const shellPrefix = `${OFFLINE_CACHE_ROOT}-shell-`;
  const runtimePrefix = `${OFFLINE_CACHE_ROOT}-runtime-`;
  try {
    const names = await caches.keys();
    // Every cache the worker creates carries the marker. The shell cache is the
    // one whose generation the runtime cache shares; a content generation and
    // the manifest slot are marked under their own names.
    const marked = new Set<string>();
    for (const name of names) {
      const candidate =
        name.startsWith(shellPrefix) ||
        name.startsWith(CONTENT_CACHE_PREFIX) ||
        name === MANIFEST_CACHE_NAME;
      if (!candidate) continue;
      const cache = await caches.open(name);
      if (await cache.match(OWNER_MARKER_PATH)) marked.add(name);
    }
    return names.filter((name) => {
      if (name.startsWith(runtimePrefix)) {
        const build = name.slice(runtimePrefix.length);
        return build === UNSTAMPED_BUILD || marked.has(`${shellPrefix}${build}`);
      }
      if (name.startsWith(shellPrefix)) {
        const build = name.slice(shellPrefix.length);
        return build === UNSTAMPED_BUILD || marked.has(name);
      }
      if (name.startsWith(CONTENT_CACHE_PREFIX)) return marked.has(name);
      if (name === MANIFEST_CACHE_NAME) return marked.has(name);
      return false;
    });
  } catch {
    return [];
  }
}

/**
 * Owned caches, from the index and from the caches themselves. The index fails
 * closed on purpose: with IndexedDB blocked or cleared, the names under this
 * app's root are still ours, and turning offline off must remove them.
 */
async function readOwnedNames(): Promise<string[]> {
  const names = new Set(await ownCacheNamesFromCaches());
  const database = await openOwnershipDatabase();
  if (database) {
    await new Promise<void>((resolve) => {
      try {
        const request = database
          .transaction(OWNERSHIP_STORE, 'readonly')
          .objectStore(OWNERSHIP_STORE)
          .getAllKeys();
        request.onsuccess = () => {
          for (const value of request.result as IDBValidKey[]) {
            if (typeof value === 'string' && value.length > 0) names.add(value);
          }
          resolve();
        };
        request.onerror = () => resolve();
      } catch {
        resolve();
      }
    });
    database.close();
  }
  return Array.from(names);
}

async function clearOwnershipIndex(deleteDatabase: boolean): Promise<void> {
  const database = await openOwnershipDatabase();
  if (!database) return;
  await new Promise<void>((resolve) => {
    try {
      const request = database
        .transaction(OWNERSHIP_STORE, 'readwrite')
        .objectStore(OWNERSHIP_STORE)
        .clear();
      request.onsuccess = () => resolve();
      request.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
  database.close();
  if (deleteDatabase) {
    try {
      indexedDB.deleteDatabase(OWNERSHIP_DB);
    } catch {
      // A database in use is left empty; the next registration can recreate it.
    }
  }
}

function isOwnedRegistration(registration: ServiceWorkerRegistration): boolean {
  const worker =
    registration.active ?? registration.waiting ?? registration.installing ?? null;
  if (!worker) return false;
  try {
    const script = new URL(worker.scriptURL);
    const expectedScope = new URL(SERVICE_WORKER_SCOPE, window.location.origin).href;
    return (
      script.origin === window.location.origin &&
      script.pathname === SERVICE_WORKER_URL &&
      registration.scope === expectedScope
    );
  } catch {
    return false;
  }
}

async function unregisterOwnedWorkers(): Promise<boolean> {
  if (!('serviceWorker' in navigator)) return false;
  const registrations = await navigator.serviceWorker.getRegistrations();
  const owned = registrations.filter(isOwnedRegistration);
  await Promise.all(owned.map((registration) => registration.unregister()));
  return owned.length > 0;
}

async function deleteOwnedCaches(includeLegacy: boolean, dropDatabase: boolean): Promise<void> {
  if (typeof caches === 'undefined') return;
  const owned = await readOwnedNames();
  const names = new Set(owned);
  if (includeLegacy) {
    for (const legacy of LEGACY_CACHES) names.add(legacy);
  }
  await Promise.all(Array.from(names).map((name) => caches.delete(name)));
  await clearOwnershipIndex(dropDatabase);
}

async function enforceOwnedCacheOnly(): Promise<void> {
  // A user-initiated off must remove the worker before cache deletion so it
  // cannot repopulate a cache between the two steps.
  const hadOwnedRegistration = await unregisterOwnedWorkers();
  let includeLegacy = hadOwnedRegistration;
  // Unregistering stops the writer, but a fetch the worker had already answered
  // can finish its cache write after the first sweep — the document the page is
  // reading is cached in the runtime cache by that handler. One sweep can
  // therefore be undone by a write that was in flight. Sweep until a pass finds
  // nothing of ours, bounded, so the cleanup converges instead of racing.
  for (let pass = 0; pass < 10; pass += 1) {
    await deleteOwnedCaches(includeLegacy, false);
    includeLegacy = false;
    // A write that lands after this sweep is caught by the next one, so the
    // loop never trusts a single empty read.
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  await deleteOwnedCaches(false, true);
}

/**
 * Resolve once the page has loaded and the browser is idle.
 *
 * The preview cleanup runs in the background after hydration, and under a
 * saturated dev server the worker it is removing can still be finishing the
 * last response it answered. Waiting for idle lets those writes land before the
 * sweep reads the cache names, which is what kept
 * `memora-v4-runtime-__MEMORA_BUILD__` alive in `phase7.spec.ts:11`.
 */
function whenIdle(): Promise<void> {
  return new Promise((resolve) => {
    let settled = false;
    const settle = () => {
      if (settled) return;
      settled = true;
      const idle = (
        window as Window & {
          requestIdleCallback?: (callback: () => void, options?: { timeout: number }) => number;
        }
      ).requestIdleCallback;
      if (typeof idle === 'function') {
        idle(() => resolve(), { timeout: 2_000 });
      } else {
        window.setTimeout(resolve, 50);
      }
    };
    if (typeof document !== 'undefined' && document.readyState !== 'complete') {
      window.addEventListener('load', settle, { once: true });
      // A load event that never arrives must not hold the cleanup forever.
      window.setTimeout(settle, 2_000);
      return;
    }
    settle();
  });
}

function statusMessage(error: unknown): string {
  const name =
    error && typeof error === 'object' && 'name' in error ? String(error.name) : '';
  if (name === 'SecurityError') {
    return 'Offline caching is blocked on this origin. Open Memora over HTTPS and try again.';
  }
  if (name === 'NotSupportedError') {
    return 'This browser does not allow offline caching for this app.';
  }
  return 'The offline cache could not be registered. Check your connection and try again.';
}

/**
 * A marker the document carries once an ownership cleanup has finished.
 *
 * The preview path runs its cleanup in the background, and the browser spec used
 * to poll for the effect over a fixed 30 s window. Under a saturated dev server
 * the cleanup arrived after that window (STAB-038), so the wait is now on the
 * work finishing rather than on a duration.
 */
function markCleanup(phase: 'cleaned' | 'failed'): void {
  try {
    if (typeof document !== 'undefined') {
      document.documentElement.dataset.memoraOffline = phase;
    }
  } catch {
    // A marker that cannot be written changes nothing about the cleanup.
  }
}

function setFailed(error: unknown): void {
  useOfflineStore.getState().setStatus({
    phase: 'failed',
    detail: statusMessage(error),
    registered: false,
    shellEntries: 0,
    runtimeEntries: 0,
  });
}

function readWorkerStatus(worker: ServiceWorker): Promise<WorkerStatus> {
  return new Promise((resolve, reject) => {
    const channel = new MessageChannel();
    const timer = window.setTimeout(() => {
      channel.port1.close();
      reject(new Error('The service worker did not answer.'));
    }, STATUS_TIMEOUT_MS);
    channel.port1.onmessage = (event: MessageEvent) => {
      window.clearTimeout(timer);
      channel.port1.close();
      const data = event.data as Partial<WorkerStatus> | null;
      if (
        !data ||
        typeof data.shellEntries !== 'number' ||
        typeof data.runtimeEntries !== 'number' ||
        typeof data.ready !== 'boolean'
      ) {
        reject(new Error('The service worker returned no cache status.'));
        return;
      }
      resolve({
        version: typeof data.version === 'string' ? data.version : '',
        shellCache: typeof data.shellCache === 'string' ? data.shellCache : '',
        runtimeCache: typeof data.runtimeCache === 'string' ? data.runtimeCache : '',
        shellEntries: data.shellEntries,
        runtimeEntries: data.runtimeEntries,
        ready: data.ready,
        missing: typeof data.missing === 'number' ? data.missing : 0,
        critical: typeof data.critical === 'number' ? data.critical : 0,
      });
    };
    worker.postMessage({ type: 'MEMORA_STATUS' }, [channel.port2]);
  });
}

async function refreshObservedStatus(): Promise<void> {
  if (!offlineIsAvailable() || desiredEnabled !== true) return;
  const registration =
    activeRegistration ??
    (await navigator.serviceWorker.getRegistration(SERVICE_WORKER_SCOPE).catch(() => undefined));
  const worker = registration?.active;
  if (!registration || !worker) {
    useOfflineStore.getState().setStatus({
      phase: 'checking',
      detail: null,
      registered: Boolean(registration),
    });
    return;
  }

  activeRegistration = registration;
  const waiting = Boolean(registration.waiting);
  try {
    const status = await readWorkerStatus(worker);
    if (desiredEnabled !== true) return;
    useOfflineStore.getState().setStatus({
      // Readiness is the worker's integrity verdict over the critical manifest,
      // never a cache entry count.
      phase: status.ready ? 'ready' : 'failed',
      detail: status.ready
        ? null
        : `The worker is registered, but its app shell is incomplete: ${status.missing} of ${status.critical} required files are missing.`,
      registered: true,
      shellEntries: status.shellEntries,
      runtimeEntries: status.runtimeEntries,
      updateWaiting: waiting,
    });
  } catch (error) {
    // During the one-time upgrade from the pre-v4 worker, the old active worker
    // has no status channel. Its replacement is already waiting and its cache
    // is ready; "checking" is truthful until the next launch activates it.
    if (waiting) {
      useOfflineStore.getState().setStatus({
        phase: 'checking',
        detail: 'A newer offline version is ready. Reopen Memora to apply it.',
        registered: true,
        updateWaiting: true,
      });
      return;
    }
    setFailed(error);
  }
}

function waitForActive(registration: ServiceWorkerRegistration): Promise<void> {
  if (registration.active?.state === 'activated') return Promise.resolve();
  return new Promise((resolve, reject) => {
    const started = Date.now();
    const timer = window.setInterval(() => {
      if (registration.active?.state === 'activated') {
        window.clearInterval(timer);
        resolve();
        return;
      }
      if (Date.now() - started > ACTIVE_TIMEOUT_MS) {
        window.clearInterval(timer);
        reject(new Error('The service worker did not activate.'));
      }
    }, 50);
  });
}

function watchRegistration(registration: ServiceWorkerRegistration): void {
  activeRegistration = registration;
  const markWaiting = () => {
    if (registration.waiting) {
      useOfflineStore.getState().setStatus({ updateWaiting: true });
    }
  };
  markWaiting();
  registration.addEventListener('updatefound', () => {
    const installing = registration.installing;
    if (!installing) return;
    installing.addEventListener('statechange', () => {
      if (installing.state === 'installed') markWaiting();
    });
  });
}

function reloadForUpdate(): void {
  try {
    if (window.sessionStorage.getItem(UPDATE_RELOAD_KEY) === '1') return;
    window.sessionStorage.setItem(UPDATE_RELOAD_KEY, '1');
  } catch {
    // Session storage is an extra guard against a reload loop, not required.
  }
  window.setTimeout(() => window.location.reload(), 250);
}

async function activateWaitingOnLaunch(registration: ServiceWorkerRegistration): Promise<boolean> {
  if (!registration.active || !registration.waiting) return false;
  pendingUpdateReload = true;
  registration.waiting.postMessage({ type: 'MEMORA_ACTIVATE_UPDATE' });
  return true;
}

async function enableOffline(): Promise<void> {
  useOfflineStore.getState().setStatus({
    phase: 'checking',
    detail: null,
    registered: false,
    shellEntries: 0,
    runtimeEntries: 0,
  });

  const existing = await navigator.serviceWorker
    .getRegistration(SERVICE_WORKER_SCOPE)
    .catch(() => undefined);
  if (existing && (await activateWaitingOnLaunch(existing))) {
    // This launch found a worker that finished installing in an earlier
    // session. `controllerchange` reloads once onto the all-new shell; the
    // timeout is a fallback for a browser that never emits it.
    window.setTimeout(() => {
      if (!pendingUpdateReload) return;
      pendingUpdateReload = false;
      reloadForUpdate();
    }, 5_000);
    return;
  }

  const registration = await navigator.serviceWorker.register(SERVICE_WORKER_URL, {
    scope: SERVICE_WORKER_SCOPE,
    updateViaCache: 'none',
  });
  if (desiredEnabled !== true) return;
  watchRegistration(registration);
  await waitForActive(registration);
  if (desiredEnabled !== true) return;
  await refreshObservedStatus();
}

async function reconcile(enabled: boolean): Promise<void> {
  // A fast on→off must not finish by leaving a worker registered.
  if (desiredEnabled !== enabled) return;

  if (!enabled) {
    useOfflineStore.getState().setStatus({
      phase: 'disabled',
      detail: null,
      registered: false,
      shellEntries: 0,
      runtimeEntries: 0,
      updateWaiting: false,
    });
    try {
      await enforceOwnedCacheOnly();
    } finally {
      markCleanup('cleaned');
    }
    return;
  }

  if (!offlineIsAvailable() || !isProductionBuild()) return;
  await enableOffline();
}

function requestTransition(enabled: boolean, force = false): Promise<void> {
  if (!force && desiredEnabled === enabled) return transition;
  desiredEnabled = enabled;
  transition = transition
    .then(() => reconcile(enabled))
    .catch((error) => {
      if (desiredEnabled === true) setFailed(error);
    });
  return transition;
}

/**
 * Start the lifecycle once. The preference is read only after settings have
 * hydrated, so a default "off" cannot unregister a saved "on" during startup.
 */
export function initOfflineLifecycle(): void {
  if (initialized) return;
  initialized = true;

  if (Platform.OS !== 'web' || typeof window === 'undefined') {
    useOfflineStore.getState().setStatus({
      phase: 'unsupported',
      detail: 'Offline caching applies to the web app.',
    });
    return;
  }

  try {
    window.sessionStorage.removeItem(UPDATE_RELOAD_KEY);
  } catch {
    // no session storage; the in-memory guard still prevents a loop
  }

  // Test hook, development only: a waiting service worker cannot be produced on
  // demand in a dev server, so the Phase 6 acceptance spec asks for that state
  // explicitly. A production build never reads this key.
  if (process.env.NODE_ENV !== 'production') {
    try {
      if (window.sessionStorage.getItem('memora:test:update-waiting') === '1') {
        useOfflineStore.getState().setStatus({ updateWaiting: true });
      }
    } catch {
      // no session storage: nothing to ask
    }
  }

  const availability = offlineAvailabilityFor({
    web: true,
    hasServiceWorker: 'serviceWorker' in navigator,
    production: isProductionBuild(),
  });

  if (availability === 'unsupported') {
    useOfflineStore.getState().setStatus({
      phase: 'unsupported',
      detail: 'This browser does not support service-worker offline caching.',
    });
    return;
  }

  if (availability === 'preview') {
    // A Metro preview must never inherit a worker or cache from an earlier
    // build and serve a stale document. Remove only our own footprint.
    useOfflineStore.getState().setStatus({
      phase: 'preview',
      detail: 'Offline cache is enabled in the production app. This preview does not register it.',
    });
    void whenIdle()
      .then(() => enforceOwnedCacheOnly())
      .then(() => markCleanup('cleaned'))
      .catch(() => markCleanup('failed'));
    return;
  }

  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (pendingUpdateReload) {
      pendingUpdateReload = false;
      reloadForUpdate();
      return;
    }
    void refreshObservedStatus();
  });

  const applyPreference = () => {
    const state = useSettingsStore.getState();
    if (!state.loaded) return;
    void requestTransition(state.settings.offlineCacheEnabled);
  };

  useSettingsStore.subscribe((state, previous) => {
    if (!state.loaded) return;
    if (
      state.settings.offlineCacheEnabled !== previous.settings.offlineCacheEnabled ||
      (!previous.loaded && state.loaded)
    ) {
      applyPreference();
    }
  });
  applyPreference();

  window.addEventListener('online', () => {
    if (desiredEnabled === true && useOfflineStore.getState().phase === 'failed') {
      void requestTransition(true, true);
    }
  });
}

/** Test-only hook for an isolated unit/browser fixture. */
export function resetOfflineLifecycleForTests(): void {
  initialized = false;
  desiredEnabled = null;
  transition = Promise.resolve();
  pendingUpdateReload = false;
  activeRegistration = null;
}

export { LEGACY_CACHES, OWNERSHIP_DB, OWNERSHIP_STORE, OFFLINE_CACHE_ROOT, cacheNamesFor };
