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
export const STORE_KEY_PREFIX = 'memory:v4';

/** The root version this build writes and accepts. */
export const STORE_VERSION = 4 as const;

export const STORE_ROOT_KEY = `${STORE_KEY_PREFIX}:root`;
export const STORE_ROOT_TEMP_KEY = `${STORE_ROOT_KEY}:tmp`;
export const STORE_CHUNK_PREFIX = `${STORE_KEY_PREFIX}:c:`;
export const STORE_PROGRESS_PREFIX = `${STORE_KEY_PREFIX}:progress:`;
export const STORE_PROGRESS_LEASE_PREFIX = `${STORE_KEY_PREFIX}:lease:`;
export const STORE_SNAPSHOT_LEASE_PREFIX = `${STORE_PROGRESS_LEASE_PREFIX}snap:`;
export const STORE_BACKUP_KEY = `${STORE_KEY_PREFIX}:backup:v3`;
export const STORE_BACKUP_CARDS_PREFIX = `${STORE_BACKUP_KEY}:cards:`;
export const STORE_RESTORE_BACKUP_KEY = `${STORE_KEY_PREFIX}:backup:restore`;
