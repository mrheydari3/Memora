/**
 * A small IndexedDB double for the repository tests.
 *
 * Node has no IndexedDB, and the project does not carry a dependency for one, so
 * this file implements the part of the spec the repository uses. It is a test
 * double, not a product module: only `*.test.ts` files import it.
 *
 * What it models, because the tests depend on it:
 *   - **one transaction at a time, and a snapshot when it starts.** A read-write
 *     transaction on a store sees the state left by the transaction before it and
 *     runs alone, exactly as the spec requires, so a count-then-insert spread over
 *     two transactions really can land more than 100 cards here. (The double is
 *     stricter than the spec: it also serialises read-only transactions. Nothing
 *     in the repository relies on two readers overlapping.)
 *   - **atomicity.** A transaction works on that snapshot and swaps it in on
 *     complete, so an abort or an error leaves the store exactly as it was.
 *   - **versioning.** `open` runs `onupgradeneeded` when the version rises, fires
 *     `onversionchange` on live connections, and fires `onblocked` while a
 *     connection is still open.
 *   - **a failing write.** `putError` makes the next `put` throw, which aborts the
 *     transaction the way a quota error does in a browser.
 */

type Handler = ((event: { target: unknown }) => void) | null;

function later(run: () => void): void {
  setTimeout(run, 0);
}

function compareKeys(a: unknown, b: unknown): number {
  if (typeof a === 'number' && typeof b === 'number') return a - b;
  return String(a) < String(b) ? -1 : String(a) > String(b) ? 1 : 0;
}

export class FakeRequest<T> {
  result: T | undefined;
  error: Error | null = null;
  onsuccess: Handler = null;
  onerror: Handler = null;
  onblocked: Handler = null;
  onupgradeneeded: ((event: { oldVersion: number; newVersion: number }) => void) | null = null;
}

type StoreData = {
  keyPath: string | null;
  indexes: Map<string, string>;
  records: Map<unknown, unknown>;
};

class FakeDatabase {
  version = 0;
  readonly stores = new Map<string, StoreData>();
  /** Serialises transactions, as a browser serialises read-write ones. */
  chain: Promise<void> = Promise.resolve();
}

export class FakeIndex {
  private readonly transaction: FakeTransaction;
  private readonly storeName: string;
  private readonly keyPath: string;

  constructor(transaction: FakeTransaction, storeName: string, keyPath: string) {
    this.transaction = transaction;
    this.storeName = storeName;
    this.keyPath = keyPath;
  }

  getAll(): FakeRequest<unknown[]> {
    return this.transaction.enqueue(() =>
      [...this.transaction.dataFor(this.storeName).records.values()]
        .map((value) => structuredClone(value))
        .sort((a, b) =>
          compareKeys((a as Record<string, unknown>)[this.keyPath], (b as Record<string, unknown>)[this.keyPath])
        )
    );
  }
}

export class FakeObjectStore {
  private readonly transaction: FakeTransaction | null;
  private readonly upgradeData: StoreData | null;
  readonly name: string;

  constructor(transaction: FakeTransaction | null, name: string, upgradeData: StoreData | null = null) {
    this.transaction = transaction;
    this.name = name;
    this.upgradeData = upgradeData;
  }

  private data(): StoreData {
    if (this.upgradeData) return this.upgradeData;
    if (!this.transaction) throw new Error(`fake-idb: store ${this.name} has no transaction`);
    return this.transaction.dataFor(this.name);
  }

  private enqueue<T>(run: (data: StoreData) => T): FakeRequest<T> {
    if (!this.transaction) throw new Error(`fake-idb: store ${this.name} has no transaction`);
    return this.transaction.enqueue(() => run(this.data()));
  }

  private keyFor(data: StoreData, value: Record<string, unknown>, key?: unknown): unknown {
    return data.keyPath === null ? key : value[data.keyPath];
  }

  put(value: Record<string, unknown>, key?: unknown): FakeRequest<unknown> {
    return this.enqueue((data) => {
      const failure = this.transaction?.failureFor(this.name, value) ?? null;
      if (failure) throw failure;
      const resolved = this.keyFor(data, value, key);
      data.records.set(resolved, structuredClone(value));
      return resolved;
    });
  }

  get(key: unknown): FakeRequest<unknown> {
    return this.enqueue((data) => data.records.get(key));
  }

  getAll(): FakeRequest<unknown[]> {
    return this.enqueue((data) =>
      [...data.records.entries()].sort((a, b) => compareKeys(a[0], b[0])).map(([, value]) => structuredClone(value))
    );
  }

  getAllKeys(): FakeRequest<unknown[]> {
    return this.enqueue((data) => [...data.records.keys()].sort(compareKeys));
  }

  count(key?: unknown): FakeRequest<number> {
    return this.enqueue((data) =>
      key === undefined ? data.records.size : data.records.has(key) ? 1 : 0
    );
  }

  delete(key: unknown): FakeRequest<undefined> {
    return this.enqueue((data) => {
      data.records.delete(key);
      return undefined;
    });
  }

  clear(): FakeRequest<undefined> {
    return this.enqueue((data) => {
      data.records.clear();
      return undefined;
    });
  }

  createIndex(name: string, keyPath: string): void {
    this.data().indexes.set(name, keyPath);
  }

  index(name: string): FakeIndex {
    const keyPath = this.data().indexes.get(name);
    if (keyPath === undefined) throw new Error(`fake-idb: no index ${name}`);
    if (!this.transaction) throw new Error(`fake-idb: no transaction for index ${name}`);
    return new FakeIndex(this.transaction, this.name, keyPath);
  }
}

export class FakeTransaction {
  readonly work = new Map<string, StoreData>();
  oncomplete: Handler = null;
  onerror: Handler = null;
  onabort: Handler = null;
  error: Error | null = null;
  private pending = 0;
  private finished = false;
  private aborted = false;
  private release: (() => void) | null = null;
  private readonly previous: Promise<void>;
  private readonly database: FakeDatabase;
  readonly scope: string[];
  readonly mode: 'readonly' | 'readwrite';
  private readonly failure: ((store: string, value: unknown) => Error | null) | null;

  constructor(
    database: FakeDatabase,
    scope: string[],
    mode: 'readonly' | 'readwrite',
    failure: ((store: string, value: unknown) => Error | null) | null = null
  ) {
    for (const name of scope) {
      if (!database.stores.has(name)) throw new DOMException(`No store ${name}.`, 'NotFoundError');
    }
    this.database = database;
    this.scope = scope;
    this.mode = mode;
    this.failure = failure;
    this.previous = database.chain;
    database.chain = new Promise((resolve) => {
      this.release = resolve;
    });
  }

  /** The state this transaction works on, taken when it first touches a store. */
  dataFor(name: string): StoreData {
    const existing = this.work.get(name);
    if (existing) return existing;
    const store = this.database.stores.get(name);
    if (!store) throw new DOMException(`No store ${name}.`, 'NotFoundError');
    const copy: StoreData = {
      keyPath: store.keyPath,
      indexes: new Map(store.indexes),
      records: new Map(store.records),
    };
    this.work.set(name, copy);
    return copy;
  }

  objectStore(name: string): FakeObjectStore {
    if (!this.scope.includes(name)) throw new DOMException(`Store ${name} is not in scope.`, 'NotFoundError');
    return new FakeObjectStore(this, name);
  }

  failureFor(store: string, value: unknown): Error | null {
    return this.failure?.(store, value) ?? null;
  }

  /** Queue one request: it answers after every earlier transaction finished. */
  enqueue<T>(run: () => T): FakeRequest<T> {
    const request = new FakeRequest<T>();
    this.pending += 1;
    void (async () => {
      await this.previous;
      await new Promise((resolve) => setTimeout(resolve, 0));
      if (this.aborted || this.finished) {
        this.pending -= 1;
        return;
      }
      try {
        request.result = run();
        this.pending -= 1;
        request.onsuccess?.({ target: request });
        this.maybeFinish();
      } catch (error) {
        this.pending -= 1;
        request.error = error as Error;
        this.error = error as Error;
        request.onerror?.({ target: request });
        this.finish(true);
      }
    })();
    return request;
  }

  abort(): void {
    this.error = this.error ?? new DOMException('The transaction was aborted.', 'AbortError');
    this.finish(true);
  }

  private maybeFinish(): void {
    if (this.finished) return;
    later(() => {
      if (this.pending === 0) this.finish(false);
    });
  }

  private finish(aborted: boolean): void {
    if (this.finished) return;
    this.finished = true;
    this.aborted = aborted;
    if (!aborted) {
      for (const [name, data] of this.work) {
        const store = this.database.stores.get(name);
        if (store) store.records = data.records;
      }
    }
    this.release?.();
    this.release = null;
    later(() => {
      if (aborted) this.onabort?.({ target: this });
      else this.oncomplete?.({ target: this });
    });
  }
}

export class FakeConnection {
  readonly objectStoreNames: { contains: (name: string) => boolean; readonly length: number };
  onversionchange: Handler = null;
  closed = false;
  private readonly factory: FakeIndexedDB;
  readonly name: string;
  private readonly database: FakeDatabase;

  constructor(factory: FakeIndexedDB, name: string, database: FakeDatabase) {
    this.factory = factory;
    this.name = name;
    this.database = database;
    this.objectStoreNames = {
      contains: (store: string) => database.stores.has(store),
      get length() {
        return database.stores.size;
      },
    };
  }

  createObjectStore(name: string, options: { keyPath?: string } = {}): FakeObjectStore {
    const data: StoreData = { keyPath: options.keyPath ?? null, indexes: new Map(), records: new Map() };
    this.database.stores.set(name, data);
    // An upgrade object store creates indexes; it runs no requests.
    return new FakeObjectStore(null, name, data);
  }

  deleteObjectStore(name: string): void {
    this.database.stores.delete(name);
  }

  transaction(names: string | string[], mode: 'readonly' | 'readwrite' = 'readonly'): FakeTransaction {
    if (this.closed) throw new DOMException('The database connection is closed.', 'InvalidStateError');
    const scope = Array.isArray(names) ? names : [names];
    return new FakeTransaction(this.database, scope, mode, this.factory.putError);
  }

  close(): void {
    this.closed = true;
    this.factory.release(this.name, this);
  }

  requestVersionChange(): void {
    this.onversionchange?.({ target: this });
  }
}

export class FakeIndexedDB {
  readonly databases = new Map<string, FakeDatabase>();
  readonly connections: FakeConnection[] = [];
  /** Every put throws this error, which aborts the transaction as quota does. */
  putError: ((store: string, value: unknown) => Error | null) | null = null;
  private readonly live = new Map<string, Set<FakeConnection>>();
  private readonly waiters = new Map<string, Array<() => void>>();

  database(name = 'memora-content'): FakeDatabase {
    const existing = this.databases.get(name);
    if (existing) return existing;
    const created = new FakeDatabase();
    this.databases.set(name, created);
    return created;
  }

  /** Seed a database as an older release left it, without a live connection. */
  seed(
    name: string,
    version: number,
    stores: Record<string, { keyPath?: string; records?: Record<string, unknown> }>
  ): void {
    const db = this.database(name);
    db.version = version;
    for (const [store, shape] of Object.entries(stores)) {
      db.stores.set(store, {
        keyPath: shape.keyPath ?? 'id',
        indexes: new Map([['lastUsedAt', 'lastUsedAt']]),
        records: new Map(Object.entries(shape.records ?? {})),
      });
    }
  }

  open(name: string, version?: number): FakeRequest<FakeConnection> {
    const request = new FakeRequest<FakeConnection>();
    const db = this.database(name);
    const target = version ?? Math.max(db.version, 1);
    if (target < db.version) {
      later(() => {
        request.error = new DOMException('The requested version is lower.', 'VersionError');
        request.onerror?.({ target: request });
      });
      return request;
    }

    const proceed = () => {
      const upgrade = target !== db.version;
      const connection = new FakeConnection(this, name, db);
      request.result = connection;
      if (upgrade) {
        const oldVersion = db.version;
        db.version = target;
        request.onupgradeneeded?.({ oldVersion, newVersion: target });
      }
      this.track(name, connection);
      later(() => request.onsuccess?.({ target: request }));
    };

    const live = this.live.get(name)?.size ?? 0;
    if (target > db.version && live > 0) {
      later(() => {
        for (const connection of [...(this.live.get(name) ?? [])]) connection.requestVersionChange();
        later(() => {
          if ((this.live.get(name)?.size ?? 0) === 0) {
            proceed();
            return;
          }
          request.onblocked?.({ target: request });
          const queue = this.waiters.get(name) ?? [];
          queue.push(proceed);
          this.waiters.set(name, queue);
        });
      });
      return request;
    }

    later(proceed);
    return request;
  }

  deleteDatabase(name: string): FakeRequest<undefined> {
    const request = new FakeRequest<undefined>();
    later(() => {
      this.databases.delete(name);
      request.result = undefined;
      request.onsuccess?.({ target: request });
    });
    return request;
  }

  track(name: string, connection: FakeConnection): void {
    const set = this.live.get(name) ?? new Set<FakeConnection>();
    set.add(connection);
    this.live.set(name, set);
    this.connections.push(connection);
  }

  release(name: string, connection: FakeConnection): void {
    const set = this.live.get(name);
    if (!set) return;
    set.delete(connection);
    if (set.size > 0) return;
    const queue = this.waiters.get(name) ?? [];
    this.waiters.delete(name);
    for (const run of queue) later(run);
  }
}
