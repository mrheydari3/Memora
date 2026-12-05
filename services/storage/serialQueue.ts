/**
 * A small serial task queue for storage writes.
 *
 * Each task waits for the previous one, including after a rejection, but a
 * failed task does not prevent the next snapshot from being attempted. This is
 * the ordering guarantee the settings and learning stores rely on.
 */
export function createSerialQueue() {
  let chain: Promise<unknown> = Promise.resolve();
  return function enqueue<T>(task: () => Promise<T>): Promise<T> {
    const run = chain.then(task, task);
    chain = run.then(
      () => undefined,
      () => undefined
    );
    return run;
  };
}
