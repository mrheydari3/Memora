/**
 * Writer identity for storage writes.
 *
 * A writer id is minted once per page load and reused for every save this tab
 * makes. It is not a user id and it is never persisted outside the root it
 * stamps, so it carries no personal data: its only job is to distinguish two
 * tabs that would otherwise compute the same next revision.
 *
 * A new id per page load is correct rather than wasteful. Two saves from the
 * same tab must share an id so the in-tab queue can tell "my own earlier write
 * advanced the root" from "another tab did"; fresh ids after a reload are fine
 * because the root's revision is reloaded with the page.
 */

let current: string | null = null;

function mint(): string {
  return `w-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

/** The writer id for this page. Minted on first use, then stable. */
export function writerId(): string {
  if (current === null) current = mint();
  return current;
}

/**
 * Test seam: two writers in one process (the unit tests) need two ids, and a
 * deterministic id makes a failure readable. `null` returns to minting.
 */
export function setWriterIdForTests(id: string | null): void {
  current = id;
}

/**
 * Restore writes under its own id so no tab mistakes a restore for its own
 * earlier commit, and no tab's in-flight save can pass the token check after
 * one. It is a constant because every restore is foreign to every tab.
 */
export const RESTORE_WRITER_ID = 'writer:restore';
