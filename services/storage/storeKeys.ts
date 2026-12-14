/**
 * The store's identity: one place that names its keys and its version.
 *
 * Every reader, writer, seed and fixture builds a key from `STORE_KEY_PREFIX`
 * and compares a root against `STORE_VERSION`. Nothing else in the tree names
 * the prefix or the version, so the pair that makes a store a store is one edit
 * away from changing — and a test that expects a key builds the expectation from
 * the same constant the writer used.
 *
 * The prefix is a name, not a promise: a build that changes it means a store
 * from an older build is not read (5.1.0 does exactly that, once, before launch).
 */

/** Names every key in the store. Change here and the store moves with it. */
export const STORE_KEY_PREFIX = 'memora:v5';

/** The root version this build writes and accepts. */
export const STORE_VERSION = 5 as const;

export const STORE_ROOT_KEY = `${STORE_KEY_PREFIX}:root`;
export const STORE_ROOT_TEMP_KEY = `${STORE_ROOT_KEY}:tmp`;
export const STORE_CHUNK_PREFIX = `${STORE_KEY_PREFIX}:c:`;
export const STORE_PROGRESS_PREFIX = `${STORE_KEY_PREFIX}:progress:`;
export const STORE_PROGRESS_LEASE_PREFIX = `${STORE_KEY_PREFIX}:lease:`;
export const STORE_SNAPSHOT_LEASE_PREFIX = `${STORE_PROGRESS_LEASE_PREFIX}snap:`;
export const STORE_BACKUP_KEY = `${STORE_KEY_PREFIX}:backup:v3`;
export const STORE_BACKUP_CARDS_PREFIX = `${STORE_BACKUP_KEY}:cards:`;
export const STORE_RESTORE_BACKUP_KEY = `${STORE_KEY_PREFIX}:backup:restore`;

/**
 * The store 5.1.0 drops: the one 5.0.x wrote.
 *
 * This is the only place the old prefix is named, and it is named so the drop
 * can find it. 5.1.0 does not read it, does not move it and does not migrate it:
 * a v4 store found at launch is deleted once and the library seeds fresh. There
 * are no users before launch, so this is allowed here and only here. It is
 * deliberate — nobody should read the missing migration path as an oversight.
 */
export const DROPPED_STORE_PREFIX = 'memory:v4';
