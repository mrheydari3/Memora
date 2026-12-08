/**
 * The dev-server port this checkout owns.
 *
 * `playwright.config.ts` used to hard-code 8081 with `reuseExistingServer: true`.
 * That cannot tell whose build is listening: on this machine another checkout's
 * stale `dist/` held 8081 and a full suite run tested that build instead of the
 * branch (STAB-024). A port derived from the worktree path, with reuse disabled,
 * makes the harness fail loudly instead of silently measuring foreign code.
 */

export const DEV_PORT_BASE = 8100;
export const DEV_PORT_SPAN = 900;

/** Stable across runs of one checkout, different between checkouts. */
export function devPortFor(directory: string): number {
  // FNV-1a over the path: no dependency, no crypto import in a config file.
  let hash = 0x811c9dc5;
  const text = String(directory);
  for (let index = 0; index < text.length; index += 1) {
    hash ^= text.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return DEV_PORT_BASE + (hash % DEV_PORT_SPAN);
}
