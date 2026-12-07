/**
 * The seam guard.
 *
 * "Nothing outside the adapter may call ts-fsrs directly" is only true if it is
 * checked. This test reads the source tree and fails on a new runtime import of
 * either library: `ts-fsrs` (v6, the engine) outside the bootstrap, or
 * `ts-fsrs-v5` (the legacy alias) outside the three files Phase 2 will migrate.
 *
 * Type-only imports are allowed on purpose: they leave no runtime dependency and
 * are how the adapter describes library shapes without constructing anything.
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';

const ROOT = new URL('../../', import.meta.url).pathname;
const SCANNED = ['app', 'services', 'data', 'store', 'components', 'motion'];

const ENGINE_RUNTIME_ALLOWED = new Set(['services/memory-engin/bootstrap.ts']);
const LEGACY_RUNTIME_ALLOWED = new Set([
  'services/engines/memory.ts',
  'data/schedulers/fsrs.ts',
  'data/fsrs-params.ts',
]);

function walk(directory: string): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(directory)) {
    if (entry === 'node_modules' || entry.startsWith('.')) continue;
    const full = join(directory, entry);
    const stats = statSync(full);
    if (stats.isDirectory()) out.push(...walk(full));
    else if (/\.(ts|tsx|js|mjs)$/.test(entry)) out.push(full);
  }
  return out;
}

function runtimeImports(source: string, specifier: string): boolean {
  const escaped = specifier.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const patterns = [
    new RegExp(`^\\s*import\\s+(?!type\\b)[^;]*?from\\s+['"]${escaped}['"]`, 'm'),
    new RegExp(`require\\(\\s*['"]${escaped}['"]\\s*\\)`),
    new RegExp(`^\\s*import\\s+['"]${escaped}['"]`, 'm'),
  ];
  return patterns.some((pattern) => pattern.test(source));
}

const files = SCANNED.flatMap((directory) => {
  try {
    return walk(join(ROOT, directory));
  } catch {
    return [];
  }
}).map((full) => ({
  path: relative(ROOT, full).split(sep).join('/'),
  source: readFileSync(full, 'utf8'),
}));

test('the source tree was actually scanned', () => {
  assert.ok(files.length > 100, `only ${files.length} files found`);
});

test('only the bootstrap imports ts-fsrs at runtime', () => {
  const offenders = files
    .filter((file) => runtimeImports(file.source, 'ts-fsrs'))
    .map((file) => file.path)
    .filter((path) => !ENGINE_RUNTIME_ALLOWED.has(path));
  assert.deepEqual(offenders, []);
});

test('the bootstrap does import ts-fsrs, so the guard is meaningful', () => {
  const bootstrap = files.find((file) => file.path === 'services/memory-engin/bootstrap.ts');
  assert.ok(bootstrap);
  if (!bootstrap) return;
  assert.equal(runtimeImports(bootstrap.source, 'ts-fsrs'), true);
});

test('the adapter describes the library without importing it at runtime', () => {
  const adapter = files.find((file) => file.path === 'services/memory-engin/adapter.ts');
  assert.ok(adapter);
  if (!adapter) return;
  assert.equal(runtimeImports(adapter.source, 'ts-fsrs'), false);
});

test('the legacy v5 alias is confined to the three files Phase 2 migrates', () => {
  const users = files
    .filter((file) => runtimeImports(file.source, 'ts-fsrs-v5'))
    .map((file) => file.path)
    .sort();
  assert.deepEqual(users, [...LEGACY_RUNTIME_ALLOWED].sort());
});

test('every legacy call site says that it is legacy and names Phase 2', () => {
  for (const path of LEGACY_RUNTIME_ALLOWED) {
    const file = files.find((entry) => entry.path === path);
    assert.ok(file, path);
    if (!file) continue;
    assert.match(file.source, /LEGACY \(Memory Engin 7\.0, Phase 1\)/, path);
    assert.match(file.source, /Phase 2/, path);
  }
});

test('the prototype engine is marked and scheduled rather than silently duplicated', () => {
  const source = readFileSync(join(ROOT, 'prototype/memora-v4/src/lib/memory.ts'), 'utf8');
  assert.match(source, /LEGACY/);
  assert.match(source, /Phase 2/);
  assert.match(source, /not part of the app bundle/i);
});
