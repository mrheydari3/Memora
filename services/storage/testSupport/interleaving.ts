/**
 * Deterministic interleaving storage for concurrency tests. TEST-ONLY.
 *
 * Nothing in the app imports this file: it exists so a test can describe what
 * another tab does while a save is halfway through, which the plain in-memory
 * doubles cannot express. There are no timers and no wall-clock waits. Every
 * ordering is a promise the test resolves explicitly, so a run is identical on
 * every machine and a hang is a missing `release()` rather than a flaky sleep.
 *
 * What it can express:
 *   - run a callback before a chosen get/set/remove (including a whole foreign
 *     save, which is how "another tab" is modelled);
 *   - throw a chosen error (quota, for example) at a chosen operation;
 *   - pause at a chosen operation until the test releases the gate, which is
 *     the only way to observe the window between "chunks written" and "root
 *     swapped".
 *
 * What it cannot express: real multi-threading, real browser storage limits, or
 * a second JS context. A "foreign" writer is a direct map write that follows the
 * same on-disk shape another tab would produce, not a second running app.
 */

import type { LearningStorage } from '../persistence';

export type StorageOp = 'get' | 'set' | 'remove';

export type OpContext = {
  op: StorageOp;
  key: string;
  value?: string;
};

export type Intercept = {
  /** Stable name used for counting how often this intercept has fired. */
  label: string;
  op: StorageOp;
  match: (key: string, value?: string) => boolean;
  /** How many times this intercept may fire. Defaults to once. */
  times?: number;
  /** Awaited before the underlying operation runs. */
  run?: (context: OpContext) => void | Promise<void>;
  /** Thrown instead of performing the operation. Runs after `run`. */
  fail?: (context: OpContext) => Error;
};

export type Gate = {
  /** Resolves the first time the gated operation is reached. */
  reached: Promise<void>;
  /** Lets the gated operation continue. */
  release: () => void;
  /** Pass this as an intercept's `run`. */
  run: () => Promise<void>;
};

/**
 * A one-shot pause. `reached` fires when the operation arrives; the operation
 * then waits for `release()`. Releasing before `reached` is honoured too, so a
 * test can release early without hanging.
 */
export function createGate(label = 'gate'): Gate {
  let reach!: () => void;
  let open!: () => void;
  const reached = new Promise<void>((resolve) => {
    reach = resolve;
  });
  const opened = new Promise<void>((resolve) => {
    open = resolve;
  });
  let fired = false;
  return {
    reached,
    release: () => open(),
    run: async () => {
      if (fired) return;
      fired = true;
      void label;
      reach();
      await opened;
    },
  };
}

export type InterleavingStorage = LearningStorage & {
  /** Public so a test can assert on, or seed, the stored values directly. */
  map: Map<string, string>;
  /** Every operation this storage saw, in order. */
  ops: OpContext[];
  keysWritten: (prefix?: string) => string[];
  addIntercept: (intercept: Intercept) => () => void;
  /** Throw `makeError()` at the first `times` matching writes. */
  failNextSet: (
    match: (key: string, value?: string) => boolean,
    makeError: () => Error,
    times?: number
  ) => () => void;
  /** Pause the first matching write until the gate is released. */
  pauseAtSet: (match: (key: string, value?: string) => boolean) => Gate;
  /** Pause the first matching read until the gate is released. */
  pauseAtGet: (match: (key: string) => boolean) => Gate;
  /** One event-loop turn, so pending promise work settles without a sleep. */
  settle: () => Promise<void>;
};

type Entry = { intercept: Intercept; used: number };

export function createInterleavingStorage(initial: Record<string, string> = {}): InterleavingStorage {
  const map = new Map<string, string>(Object.entries(initial));
  const ops: OpContext[] = [];
  const entries: Entry[] = [];

  const addIntercept = (intercept: Intercept) => {
    const entry: Entry = { intercept, used: 0 };
    entries.push(entry);
    return () => {
      const index = entries.indexOf(entry);
      if (index >= 0) entries.splice(index, 1);
    };
  };

  const before = async (context: OpContext) => {
    ops.push(context);
    // Copy, because an intercept may add another intercept while running.
    for (const entry of [...entries]) {
      const { intercept } = entry;
      if (intercept.op !== context.op) continue;
      if (!intercept.match(context.key, context.value)) continue;
      const limit = intercept.times ?? 1;
      if (entry.used >= limit) continue;
      entry.used += 1;
      if (intercept.run) await intercept.run(context);
      if (intercept.fail) throw intercept.fail(context);
    }
  };

  const storage: InterleavingStorage = {
    map,
    ops,
    getItem: async (key) => {
      await before({ op: 'get', key });
      return map.get(key) ?? null;
    },
    setItem: async (key, value) => {
      await before({ op: 'set', key, value });
      map.set(key, value);
    },
    removeItem: async (key) => {
      await before({ op: 'remove', key });
      map.delete(key);
    },
    getAllKeys: async () => {
      await before({ op: 'get', key: '*' });
      return [...map.keys()];
    },
    multiRemove: async (keys) => {
      await before({ op: 'remove', key: '*' });
      for (const key of keys) map.delete(key);
    },
    keysWritten: (prefix = '') => [...map.keys()].filter((key) => key.startsWith(prefix)),
    addIntercept,
    failNextSet: (match, makeError, times = 1) =>
      addIntercept({ label: 'fail-set', op: 'set', match, times, fail: makeError }),
    pauseAtSet: (match) => {
      const gate = createGate('set');
      addIntercept({ label: 'pause-set', op: 'set', match, times: 1, run: gate.run });
      return gate;
    },
    pauseAtGet: (match) => {
      const gate = createGate('get');
      addIntercept({ label: 'pause-get', op: 'get', match, times: 1, run: gate.run });
      return gate;
    },
    settle: () => new Promise<void>((resolve) => setImmediate(resolve)),
  };

  return storage;
}

/** The quota error shape the persistence layer recognises. */
export function quotaError(limit = 5 * 1024 * 1024): Error {
  const error = new Error('The quota has been exceeded.');
  error.name = 'QuotaExceededError';
  Object.assign(error, { code: 22, quota: limit });
  return error;
}

/** A compact description of what happened, for assertion messages. */
export function describeOps(storage: InterleavingStorage): string {
  return storage.ops.map((entry) => `${entry.op} ${entry.key}`).join(' | ');
}
