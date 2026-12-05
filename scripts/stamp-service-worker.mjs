#!/usr/bin/env node
/**
 * CLI wrapper for the build stamp. `npm run build:web` invokes this after the
 * Expo export; standalone export commands must call it too before deploying.
 */
import { assertStampedServiceWorker, stampServiceWorker } from './service-worker-build.mjs';

try {
  const meta = stampServiceWorker();
  if (!assertStampedServiceWorker()) throw new Error('stamping did not remove the placeholders');
  console.log(
    `service worker: ${meta.shellCache} · ${meta.precache.length} precached paths · runtime limit ${meta.runtimeLimit}`
  );
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
}
