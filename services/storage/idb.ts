/**
 * IndexedDB as a key-value store with the same contract as AsyncStorage.
 *
 * This is deliberately *not* a new storage model. Every key, every chunk and the
 * root keep the shape they have today, so the guarantees Phase 7 proved —
 * content-addressed chunks, one root swap, a write token checked at the swap, an
 * in-progress lease, a snapshot that pins generations — hold by construction
 * rather than by a second implementation of them.
 *
 * What changes is the room: IndexedDB is measured in hundreds of megabytes where
 * localStorage is 5 MiB per origin, which is the ceiling that stopped a full
 * library activating in one pass.
 *
 * Transactions: a single `put` is atomic in IndexedDB, so the root swap is one
 * atomic write — strictly stronger than the localStorage path, which writes a
 * temp key and then the real key. `multiSet` writes a whole save's keys in one
 * transaction, so a quota failure leaves none of them committed.
 */

import type { LearningStorage } from './persistence';

/** Versioned name: a future layout can open its own database beside this one. */
export const IDB_NAME = 'memora-storage';
export const IDB_VERSION = 1;
export const IDB_STORE = 'kv';

export type IdbStore = LearningStorage & {
  readonly kind: 'indexeddb';
  multiSet: (entries: readonly (readonly [string, string])[]) => Promise<void>;
  close: () => void;
  /** Delete the whole database; used only by the mover's rollback. */
  destroy: () => Promise<void>;
};

function request<T>(open: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    open.onsuccess = () => resolve(open.result);
    open.onerror = () => reject(open.error ?? new Error('IndexedDB request failed.'));
  });
}

function finished(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('IndexedDB transaction failed.'));
    tx.onabort = () => reject(tx.error ?? new Error('IndexedDB transaction aborted.'));
  });
}

export function indexedDbAvailable(): boolean {
  try {
    return typeof indexedDB !== 'undefined' && indexedDB !== null;
  } catch {
    return false;
  }
}

export async function openIdbStore(): Promise<IdbStore> {
  const open = indexedDB.open(IDB_NAME, IDB_VERSION);
  open.onupgradeneeded = () => {
    const db = open.result;
    if (!db.objectStoreNames.contains(IDB_STORE)) db.createObjectStore(IDB_STORE);
  };
  const db = await request(open);

  const store = () => {
    const tx = db.transaction(IDB_STORE, 'readwrite');
    return { tx, os: tx.objectStore(IDB_STORE) };
  };

  const api: IdbStore = {
    kind: 'indexeddb',
    async getItem(key: string) {
      const { tx, os } = store();
      const value = await request<unknown>(os.get(key));
      await finished(tx);
      return typeof value === 'string' ? value : null;
    },
    async setItem(key: string, value: string) {
      const { tx, os } = store();
      os.put(value, key);
      await finished(tx);
    },
    async removeItem(key: string) {
      const { tx, os } = store();
      os.delete(key);
      await finished(tx);
    },
    async multiSet(entries) {
      if (entries.length === 0) return;
      const { tx, os } = store();
      for (const [key, value] of entries) os.put(value, key);
      await finished(tx);
    },
    async multiRemove(keys) {
      if (keys.length === 0) return;
      const { tx, os } = store();
      for (const key of keys) os.delete(key);
      await finished(tx);
    },
    async getAllKeys() {
      const { tx, os } = store();
      const keys = await request<IDBValidKey[]>(os.getAllKeys());
      await finished(tx);
      return keys.map((key) => String(key));
    },
    close() {
      db.close();
    },
    async destroy() {
      db.close();
      await new Promise<void>((resolve, reject) => {
        const drop = indexedDB.deleteDatabase(IDB_NAME);
        drop.onsuccess = () => resolve();
        drop.onerror = () => reject(drop.error ?? new Error('IndexedDB delete failed.'));
        drop.onblocked = () => resolve();
      });
    },
  };
  return api;
}
