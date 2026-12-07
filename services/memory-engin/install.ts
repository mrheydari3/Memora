/**
 * Startup install of the FSRS-7 scheduler, for stores that have been activated.
 *
 * The scheduler is loaded with a dynamic import so an unactivated store never
 * pays for it, and so the module instance is shared with the diagnostics probe
 * and with any later direct use. Nothing here touches storage: it reads the
 * store's activation marker and nothing else.
 *
 * A store that has not been activated uninstalls whatever was installed, which
 * is what makes switching back in one tab safe for the next tab's load.
 */

import type { BootedEngine } from './bootstrap';
import { installSchedulingEngine, isActivated } from './live';
import type { AppState } from '../engines/types';

export type InstallationOutcome =
  | { readonly ok: true; readonly active: false }
  | { readonly ok: true; readonly active: true; readonly engine: BootedEngine }
  | { readonly ok: false; readonly active: true; readonly message: string };

export async function ensureSchedulingEngine(state: AppState): Promise<InstallationOutcome> {
  if (!isActivated(state)) {
    installSchedulingEngine(null);
    return { ok: true, active: false };
  }
  try {
    const { bootEngine } = await import('./bootstrap');
    const boot = await bootEngine();
    if (!boot.ok) {
      installSchedulingEngine(null);
      return {
        ok: false,
        active: true,
        message: 'The memory engine could not load. Due dates are not moving until it does.',
      };
    }
    installSchedulingEngine(boot.engine);
    return { ok: true, active: true, engine: boot.engine };
  } catch {
    installSchedulingEngine(null);
    return {
      ok: false,
      active: true,
      message: 'The memory engine could not load. Due dates are not moving until it does.',
    };
  }
}
