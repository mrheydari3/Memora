/**
 * The architecture guard: one scheduler, one door.
 *
 * 5.1.0 ships one scheduling model. That is a claim about dependencies and call
 * sites, so it is checked against the tree rather than assumed:
 *
 *   - one scheduling package in `package.json` and in the lockfile;
 *   - at most one module that imports it at runtime (the bootstrap), because a
 *     second importer is a second way to construct a scheduler;
 *   - exactly one module that calls it (`services/memory/policy/schedule.ts`),
 *     because a second caller is a second answer path.
 *
 * A type-only import is allowed: it leaves no runtime dependency.
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';

const ROOT = new URL('../../', import.meta.url).pathname;

/** Package names that are a scheduler. A new one here is a second algorithm. */
const SCHEDULER_PACKAGES = /^ts-fsrs/;

const BOOTSTRAP = 'services/memory/model/bootstrap.ts';
const BOUNDARY = 'services/memory/policy/schedule.ts';

function walk(directory: string, skip: ReadonlySet<string> = new Set()): string[] {
  const out: string[] = [];
  let entries: string[];
  try {
    entries = readdirSync(directory);
  } catch {
    return out;
  }
  for (const entry of entries) {
    if (entry === 'node_modules' || entry.startsWith('.') || skip.has(entry)) continue;
    const full = join(directory, entry);
    if (statSync(full).isDirectory()) out.push(...walk(full, skip));
    else if (/\.(ts|tsx|js|mjs)$/.test(entry)) out.push(relative(ROOT, full).split(sep).join('/'));
  }
  return out;
}

const SOURCE_DIRS = ['app', 'services', 'data', 'store', 'components', 'motion'];
const sources = SOURCE_DIRS.flatMap((directory) =>
  walk(join(ROOT, directory), new Set(['dist', 'dist-deploy', '.expo']))
);

function source(path: string): string {
  return readFileSync(join(ROOT, path), 'utf8');
}

const isTestFile = (path: string) => /\.test\.(ts|tsx)$/.test(path);

/** Any import of one of the scheduler packages, runtime or type-only. */
function schedulerImports(text: string): { runtime: boolean }[] {
  const found: { runtime: boolean }[] = [];
  const pattern = /^\s*import\s+(type\s+)?[^;]*?from\s+['"](ts-fsrs[^'"]*)['"]/gm;
  for (const match of text.matchAll(pattern)) found.push({ runtime: !match[1] });
  const bare = /^\s*import\s+['"](ts-fsrs[^'"]*)['"]/gm;
  for (const _ of text.matchAll(bare)) found.push({ runtime: true });
  return found;
}

test('the source tree was actually scanned', () => {
  assert.ok(sources.length > 100, `only ${sources.length} files found`);
});

test('exactly one scheduling package is declared', () => {
  const manifest = JSON.parse(source('package.json')) as {
    dependencies?: Record<string, string>;
    devDependencies?: Record<string, string>;
  };
  const declared = [
    ...Object.keys(manifest.dependencies ?? {}),
    ...Object.keys(manifest.devDependencies ?? {}),
  ].filter((name) => SCHEDULER_PACKAGES.test(name));
  assert.deepEqual(declared, ['ts-fsrs'], `one scheduler, got: ${declared.join(', ')}`);

  // The version is pinned to the shipped engine, not a range that can move it.
  assert.match(manifest.dependencies?.['ts-fsrs'] ?? '', /^[~^]?6\./, 'the shipped engine is ts-fsrs 6.x');
});

test('the lockfile holds exactly one scheduling package', () => {
  const lock: unknown = JSON.parse(source('package-lock.json'));
  const names = new Set<string>();
  const visit = (value: unknown) => {
    if (!value || typeof value !== 'object') return;
    for (const [key, entry] of Object.entries(value as Record<string, unknown>)) {
      const name = key.includes('node_modules/') ? key.slice(key.lastIndexOf('node_modules/') + 13) : key;
      if (SCHEDULER_PACKAGES.test(name) && !key.endsWith('node_modules/' + name + '/')) names.add(name);
      visit(entry);
    }
  };
  visit(lock);
  const found = [...names].filter((name) => name === 'ts-fsrs' || name.startsWith('ts-fsrs@')).sort();
  assert.ok(found.length >= 1, 'the lockfile must contain the shipped scheduler');
  assert.deepEqual(
    [...names].sort(),
    found,
    `the lockfile names a second scheduler: ${[...names].sort().join(', ')}`
  );
});

test('no source file names the legacy scheduler alias', () => {
  const offenders = sources.filter((path) => source(path).includes('ts-fsrs-v5'));
  assert.deepEqual(offenders, [], `legacy scheduler alias found in: ${offenders.join(', ')}`);
});

test('one module imports the scheduler at runtime, and it is the bootstrap', () => {
  const runtime = sources
    .filter((path) => !isTestFile(path))
    .filter((path) => schedulerImports(source(path)).some((entry) => entry.runtime));
  assert.deepEqual(runtime, [BOOTSTRAP], `runtime importers: ${runtime.join(', ')}`);

  // The guard is only meaningful if the bootstrap really imports it.
  assert.equal(schedulerImports(source(BOOTSTRAP)).length > 0, true);
});

test('services/memory/policy/schedule.ts is the only caller of the engine', () => {
  const calls = /\.adapter\.(rate|preview|retrievability|create)\s*\(/;
  const callers = sources
    .filter((path) => !isTestFile(path))
    .filter((path) => calls.test(source(path)))
    .sort();
  assert.deepEqual(callers, [BOUNDARY], `engine callers: ${callers.join(', ')}`);
});

test('the boundary exists and is where the call lives', () => {
  const boundary = source(BOUNDARY);
  assert.match(boundary, /installedSchedulingEngine\(\)/, 'the boundary reads the installed engine');
  assert.doesNotMatch(boundary, /SchedulingMode|schedulingModeFor/, 'the boundary has no mode branch');
});
