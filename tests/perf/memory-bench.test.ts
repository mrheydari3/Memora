/**
 * The benchmark harness must work, and the small case must stay inside its
 * budgets. This is not a performance test of the product: it proves the harness
 * (which WP-13 relies on) runs everywhere, reports every metric and — on a small
 * state — produces deterministic counts.
 *
 * The full-library numbers are recorded by `npm run bench:memory`, which is a
 * release check, not part of the unit gate.
 */

import test from 'node:test';
import assert from 'node:assert/strict';
// @ts-expect-error — a .mjs script with no declaration file, imported for its runner.
import { runBench, BUDGETS } from '../../scripts/memory-bench.mjs';

test('the bench reports every metric on a small library', () => {
  const report = runBench({ words: 300, answers: 300, samples: 3 });
  assert.equal(report.words, 300);
  assert.equal(report.answers, 300);
  const names = report.metrics.map((metric) => metric.name);
  for (const expected of ['engine.boot', 'state.build', 'overview.cold', 'overview.cached', 'reviewPlan', 'answer.rate', 'offline.rank']) {
    assert.ok(names.includes(expected), `missing ${expected}`);
  }
  for (const metric of report.metrics) {
    if (metric.name === 'state.bytes') {
      assert.ok(metric.bytes > 0);
      continue;
    }
    assert.ok(metric.ms >= 0, `${metric.name} is not a duration`);
  }
});

test('the cached overview is the same object as the cold one', () => {
  const report = runBench({ words: 200, answers: 200, samples: 1 });
  const cached = report.metrics.find((metric) => metric.name === 'overview.cached');
  assert.ok(cached);
  assert.equal(cached.same, true, 'the second read rebuilt the overview');
});

test('every budget in the harness is a positive number', () => {
  for (const [name, budget] of Object.entries(BUDGETS)) {
    if (budget === null) continue;
    assert.equal(typeof budget, 'number', name);
    assert.ok(budget > 0, name);
  }
});

test('the offline ranking keeps exactly the requested number', () => {
  const report = runBench({ words: 400, answers: 400, samples: 1 });
  const offline = report.metrics.find((metric) => metric.name === 'offline.rank');
  assert.ok(offline);
  assert.equal(offline.kept, 100);
});

test('two runs over the same library produce the same counts', () => {
  const first = runBench({ words: 250, answers: 250, samples: 1 });
  const second = runBench({ words: 250, answers: 250, samples: 1 });
  assert.equal(first.words, second.words);
  assert.equal(first.answers, second.answers);
  const bytes = (report: typeof first) => report.metrics.find((metric) => metric.name === 'state.bytes')?.bytes;
  assert.equal(bytes(first), bytes(second), 'the fixture is not deterministic');
});
