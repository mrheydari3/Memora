/**
 * Bootstrap tests.
 *
 * Each test defines one of the four behaviours the phase requires: concurrent
 * init joins one construction, a failure is typed and never cached, a retry can
 * succeed, and an offline start is indistinguishable from an online one because
 * initialisation never touches the network.
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import { DefaultScheduler } from 'ts-fsrs';
import {
  bootEngine,
  bootedEngine,
  resetEngineBoot,
  type RawScheduler,
} from '../../services/memory-engin/bootstrap';
import { SHIPPED_POLICY_ID } from '../../services/memory-engin/policy';

test.beforeEach(() => resetEngineBoot());

async function realScheduler(): Promise<RawScheduler> {
  return DefaultScheduler({ version: 'FSRS-7' });
}

test('concurrent initialisation builds one scheduler', async () => {
  let calls = 0;
  const factory = async () => {
    calls += 1;
    await Promise.resolve();
    return realScheduler();
  };

  const results = await Promise.all(
    Array.from({ length: 6 }, () => bootEngine({ policy: { desiredRetention: 0.87 }, schedulerFactory: factory })),
  );
  assert.equal(calls, 1);
  assert.equal(results.every((result) => result.ok), true);
  const first = results[0];
  const last = results[5];
  assert.ok(first.ok && last.ok);
  if (!first.ok || !last.ok) return;
  assert.equal(first.engine, last.engine);
  assert.equal(first.engine.policy.id, last.engine.policy.id);

  // A later call is served from the cache.
  const cached = await bootEngine({ policy: { desiredRetention: 0.87 }, schedulerFactory: factory });
  assert.equal(calls, 1);
  assert.equal(cached.ok, true);
});

test('the default boot is cached under the shipped policy id', async () => {
  const boot = await bootEngine();
  assert.equal(boot.ok, true);
  if (!boot.ok) return;
  assert.equal(boot.engine.policy.id, SHIPPED_POLICY_ID);
  assert.equal(bootedEngine()?.policy.id, SHIPPED_POLICY_ID);
  assert.equal(boot.engine.weights.count, 34);
  assert.equal(boot.engine.weights.source, 'shipped');
  assert.match(boot.engine.identity.weights, /^s:[0-9a-f]{8}$/);
});

test('a failed boot is typed, counted and not cached', async () => {
  let calls = 0;
  let waits = 0;
  const failing = async (): Promise<RawScheduler> => {
    calls += 1;
    throw new Error('no model today');
  };

  const failed = await bootEngine({
    policy: { desiredRetention: 0.86 },
    attempts: 3,
    schedulerFactory: failing,
    waitBeforeRetry: async () => {
      waits += 1;
    },
  });
  assert.equal(failed.ok, false);
  if (failed.ok) return;
  assert.equal(failed.error.code, 'model-unavailable');
  assert.equal(failed.error.retryable, true);
  assert.equal(failed.error.attempts, 3);
  assert.match(failed.error.cause ?? '', /no model today/);
  assert.equal(calls, 3);
  assert.equal(waits, 2);
  assert.equal(bootedEngine(), null);
  assert.equal('record' in failed, false);
  assert.equal('event' in failed, false);

  // The failure was not cached: the same policy can boot on a later call.
  const recovered = await bootEngine({ policy: { desiredRetention: 0.86 }, schedulerFactory: realScheduler });
  assert.equal(recovered.ok, true);
  assert.equal(calls, 3);
});

test('a retry inside one boot can succeed', async () => {
  let calls = 0;
  const flaky = async (): Promise<RawScheduler> => {
    calls += 1;
    if (calls === 1) throw new Error('first attempt lost');
    return realScheduler();
  };
  const boot = await bootEngine({
    policy: { desiredRetention: 0.84 },
    attempts: 2,
    schedulerFactory: flaky,
    waitBeforeRetry: async () => {},
  });
  assert.equal(boot.ok, true);
  if (!boot.ok) return;
  assert.equal(boot.engine.attempts, 2);
  assert.equal(calls, 2);
});

test('an invalid policy fails before any scheduler is built', async () => {
  let calls = 0;
  const boot = await bootEngine({
    policy: { desiredRetention: 0.2 },
    schedulerFactory: async () => {
      calls += 1;
      return realScheduler();
    },
  });
  assert.equal(boot.ok, false);
  if (boot.ok) return;
  assert.equal(boot.error.code, 'policy-invalid');
  assert.equal(boot.error.retryable, false);
  assert.equal(boot.error.details?.field, 'desiredRetention');
  assert.equal(calls, 0);
});

test('boot never touches the network', async () => {
  const originalFetch = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = (async () => {
    calls += 1;
    throw new Error('offline');
  }) as typeof globalThis.fetch;

  try {
    const boot = await bootEngine({ policy: { desiredRetention: 0.83 } });
    assert.equal(boot.ok, true, boot.ok ? '' : JSON.stringify(boot.error));
    assert.equal(calls, 0);
    if (boot.ok) assert.equal(typeof boot.engine.initMs, 'number');
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('a scheduler without fractional days is refused', async () => {
  const real = await realScheduler();
  const wholeDays = {
    ...real,
    config: { ...real.config, fractionalDays: false },
  } as unknown as RawScheduler;
  const boot = await bootEngine({
    policy: { desiredRetention: 0.82 },
    attempts: 1,
    schedulerFactory: async () => wholeDays,
  });
  assert.equal(boot.ok, false);
  if (!boot.ok) assert.match(boot.error.cause ?? '', /fractional-day/);
});

test('a scheduler without weights is refused', async () => {
  const real = await realScheduler();
  const weightless = {
    ...real,
    model: { ...real.model, config: {} },
  } as unknown as RawScheduler;
  const boot = await bootEngine({
    policy: { desiredRetention: 0.81 },
    attempts: 1,
    schedulerFactory: async () => weightless,
  });
  assert.equal(boot.ok, false);
  if (!boot.ok) assert.match(boot.error.cause ?? '', /weights/);
});

test('a custom weights policy must be the set the scheduler runs', async () => {
  const boot = await bootEngine({
    policy: {
      desiredRetention: 0.8,
      weights: { kind: 'custom', values: Array.from({ length: 34 }, () => 0.5), source: 'test' },
    },
    attempts: 1,
    // The factory ignores the policy and builds the shipped weights, so the
    // policy and the running model disagree.
    schedulerFactory: realScheduler,
  });
  assert.equal(boot.ok, false);
  if (!boot.ok) assert.match(boot.error.cause ?? '', /expects/);
});

test('two policies produce two engines and identical values share one', async () => {
  const a = await bootEngine({ policy: { desiredRetention: 0.8 } });
  const b = await bootEngine({ policy: { desiredRetention: 0.8 } });
  const c = await bootEngine({ policy: { desiredRetention: 0.81 } });
  assert.ok(a.ok && b.ok && c.ok);
  if (!a.ok || !b.ok || !c.ok) return;
  assert.equal(a.engine, b.engine);
  assert.notEqual(a.engine.policy.id, c.engine.policy.id);
  assert.notEqual(a.engine.identity.policy, c.engine.identity.policy);
});
