#!/usr/bin/env node
/**
 * The 5.1.0 memory benchmark.
 *
 *   node --import ./scripts/ts-resolve.mjs scripts/memory-bench.mjs
 *   node --import ./scripts/ts-resolve.mjs scripts/memory-bench.mjs --words=6080 --json
 *
 * It measures the operations a learner actually feels, on the whole bundled pack
 * and on Hadi's stated 6,080-word target, and prints each number beside its
 * budget from the plan (§11). Nothing here asserts: the budgets are enforced by
 * `tests/perf/memory-bench.test.ts` for the small case, and reported here for
 * the full library.
 *
 * Two rules keep this honest:
 *   - the library is the shared deterministic fixture, so the same state is
 *     measured by every package from WP-02 to WP-15;
 *   - a measurement that cannot exist yet is labelled `record` (a baseline to
 *     compare against), never `pass`.
 */
import { writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { bootEngine, resetEngineBoot } from '../services/memory/model/bootstrap';
import { buildLibraryState } from '../tests/fixtures/library';
import { memoryFor } from '../tests/fixtures/library';
import { overview } from '../services/engines/stats';
import { reviewPlan } from '../services/engines/session';
import { installSchedulingEngine } from '../services/memory/model/live';
import { scheduleAnswer } from '../services/memory/policy/schedule';
import { rankOfflineCards } from '../services/content/offlineSelection';

/** Budgets from docs/plans/5.1.0-fsrs7-unified.md §11, in milliseconds. */
export const BUDGETS = {
  'engine.boot': 50,
  'state.build': null,
  'overview.cold': 25,
  'overview.cached': 5,
  'reviewPlan': 15,
  'answer.rate': 40,
  'offline.rank': 15,
};

const now = () => Number(process.hrtime.bigint()) / 1e6;

function timed(fn) {
  const started = now();
  const value = fn();
  return { value, ms: now() - started };
}

/**
 * Run the benchmark. Exported so the CI test can run a small case.
 *
 * @param {{ words?: number, answers?: number, samples?: number }} options
 */
export async function runBench(options = {}) {
  const words = options.words ?? undefined;
  const answers = options.answers ?? undefined;
  const samples = Math.max(1, options.samples ?? 20);
  const metrics = [];

  const push = (name, ms, extra = {}) => {
    const budget = name in BUDGETS ? BUDGETS[name] : null;
    metrics.push({
      name,
      ms: Number(ms.toFixed(3)),
      budget,
      // `pass`/`fail` only where a budget exists and is enforced here; `record`
      // is a baseline number with nothing to compare it to yet.
      status: budget === null ? 'record' : ms <= budget ? 'pass' : 'fail',
      ...extra,
    });
  };

  resetEngineBoot();
  // The engine is booted and installed first: every number below is measured on
  // the path the app runs, not on a promise nobody awaited.
  const bootStarted = now();
  const booted = await bootEngine();
  const bootMs = now() - bootStarted;
  installSchedulingEngine(booted.ok ? booted.engine : null);
  const boot = { value: booted, ms: bootMs };

  const build = timed(() => buildLibraryState({ words, answers }));
  const state = build.value;

  push('engine.boot', boot.ms, { note: booted && typeof booted.then === 'function' ? 'async boot' : 'sync' });
  push('state.build', build.ms, { words: Object.keys(state.memory).length, ledger: state.ledger?.length ?? 0 });

  const at = new Date('2026-12-13T12:00:00.000Z');
  const cold = timed(() => overview(state, at));
  // The cached read must reuse the same state object and the same instant.
  const warm = timed(() => overview(state, at));
  push('overview.cold', cold.ms, { due: cold.value.due, mastered: cold.value.mastered });
  push('overview.cached', warm.ms, { same: warm.value === cold.value });

  const plan = timed(() => reviewPlan(state, at));
  push('reviewPlan', plan.ms, { due: plan.value.due, sessionSize: plan.value.sessionSize });

  const record = memoryFor(0, at);
  let ratingMs = 0;
  for (let index = 0; index < samples; index += 1) {
    const run = timed(() => scheduleAnswer({ wordId: 'en-a1-0001', memory: record, rating: 3, now: at }));
    if (!run.value.ok) throw new Error(`the benchmark answer was refused: ${run.value.reason}`);
    ratingMs += run.ms;
  }
  push('answer.rate', ratingMs / samples, { samples });

  const offline = timed(() => rankOfflineCards({ state, now: at.getTime(), target: 100 }));
  push('offline.rank', offline.ms, { kept: offline.value.ids.length });

  const bytes = JSON.stringify(state).length;
  push('state.bytes', bytes, { budget: null, status: 'record', bytes });

  return {
    generatedAt: new Date().toISOString(),
    words: Object.keys(state.memory).length,
    answers: state.ledger?.length ?? 0,
    metrics,
  };
}

function format(report) {
  const width = Math.max(...report.metrics.map((metric) => metric.name.length));
  const lines = [
    `library ${report.words} words · ${report.answers} answers`,
    `${'metric'.padEnd(width)}  ${'ms'.padStart(9)}  ${'budget'.padStart(7)}  status`,
  ];
  for (const metric of report.metrics) {
    const value = metric.name === 'state.bytes' ? metric.bytes : metric.ms;
    const budget = metric.budget === null ? '—' : String(metric.budget);
    lines.push(`${metric.name.padEnd(width)}  ${String(value).padStart(9)}  ${budget.padStart(7)}  ${metric.status}`);
  }
  return lines.join('\n');
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isMain) {
  const args = process.argv.slice(2);
  const arg = (name) => args.find((entry) => entry.startsWith(`--${name}=`))?.split('=').slice(1).join('=');
  const report = await runBench({
    words: arg('words') ? Number(arg('words')) : undefined,
    answers: arg('answers') ? Number(arg('answers')) : undefined,
  });
  console.log(format(report));
  if (args.includes('--json')) console.log(JSON.stringify(report, null, 2));
  const out = arg('out');
  if (out) {
    writeFileSync(out, `${JSON.stringify(report, null, 2)}\n`, 'utf8');
    console.log(`wrote ${out}`);
  }
}
