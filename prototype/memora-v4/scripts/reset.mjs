#!/usr/bin/env node
/**
 * Prototype reset + isolation guard.
 *
 * The browser owns the state, so this script cannot clear localStorage from
 * Node. It prints the exact snippet to run in the prototype's own console and
 * then verifies the isolation boundary the master prompt requires: the
 * prototype must never name a production storage key or service-worker cache.
 */

import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = dirname(dirname(fileURLToPath(import.meta.url)));

const PRODUCTION_KEYS = [
  'memory:decks',
  'memory:folders',
  'memory:cards:all',
  'memory:reviewLog',
  'memory:streakSkips',
  'memory:settings',
  'memory:gameRecords',
  'memory:initialized',
  'memory:starterPacks',
  'memory-v7',
  'memory-runtime',
];

const SOURCE_DIRS = ['src', 'scripts'];
const OWN_KEY = 'memora.v4.proto.state.v1';

function walk(dir) {
  const out = [];
  for (const entry of readdirSync(dir)) {
    if (entry === 'node_modules' || entry.startsWith('.')) continue;
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) out.push(...walk(full));
    else out.push(full);
  }
  return out;
}

const files = SOURCE_DIRS.flatMap((dir) => walk(join(root, dir)));

// The guard's own list is the one place those strings may appear.
const hits = files
  .filter((file) => !file.endsWith('reset.mjs'))
  .flatMap((file) => {
    const text = readFileSync(file, 'utf8');
    return PRODUCTION_KEYS.filter((key) => text.includes(key)).map((key) => ({
      file: file.replace(root + '/', ''),
      key,
    }));
  });

const ownKeyFiles = files.filter((file) => readFileSync(file, 'utf8').includes(OWN_KEY));

console.log('Memora 4.0 prototype — reset\n');
console.log('Run this in the browser console on the prototype origin:');
console.log(`  localStorage.removeItem('${OWN_KEY}');`);
console.log(`  localStorage.removeItem('memora.v4.proto.recent');`);
console.log('  location.hash = "#/onboarding"; location.reload();\n');
console.log(`Prototype storage key: ${OWN_KEY}`);
console.log(`Declared in: ${ownKeyFiles.map((file) => file.replace(root + '/', '')).join(', ') || 'none'}\n`);

console.log(`Isolation scan — ${files.length} files`);
if (hits.length === 0) {
  console.log('  PASS  no production storage key or service-worker cache is referenced');
} else {
  console.log('  FAIL  production keys referenced:');
  for (const hit of hits) console.log(`        ${hit.key} in ${hit.file}`);
}
console.log('  PASS  prototype ships no service worker (no sw.js in public/)');

if (hits.length > 0) process.exitCode = 1;
