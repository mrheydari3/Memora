import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import {
  assertStampedServiceWorker,
  buildCacheVersion,
  stampServiceWorker,
} from './service-worker-build.mjs';

const template = join(process.cwd(), 'public/sw.js');

function fixture() {
  const root = mkdtempSync(join(tmpdir(), 'memora-sw-build-'));
  mkdirSync(join(root, 'assets'));
  writeFileSync(
    join(root, 'index.html'),
    '<!doctype html><link rel="manifest" href="/manifest.json"><script src="/assets/app.js"></script>'
  );
  writeFileSync(join(root, 'manifest.json'), '{"name":"Memora"}');
  writeFileSync(join(root, 'assets/app.js'), 'console.log("a");');
  return root;
}

test('stamping writes a versioned worker without the template placeholders', () => {
  const dist = fixture();
  try {
    const meta = stampServiceWorker({ distDirectory: dist, templatePath: template });
    const worker = readFileSync(join(dist, 'sw.js'), 'utf8');
    const written = JSON.parse(readFileSync(join(dist, 'sw-meta.json'), 'utf8'));

    assert.match(meta.version, /^[a-f0-9]{12}$/);
    assert.equal(written.shellCache, `memora-v4-shell-${meta.version}`);
    assert.equal(written.runtimeCache, `memora-v4-runtime-${meta.version}`);
    assert.deepEqual(meta.precache, ['/', '/assets/app.js', '/index.html', '/manifest.json']);
    assert.deepEqual(
      meta.critical,
      ['/', '/assets/app.js', '/index.html', '/manifest.json'],
      'the manifest is the document, the manifest and every script it loads'
    );
    assert.ok(worker.includes('/__memora-shell-complete__'));
    assert.ok(worker.includes(meta.version));
    assert.ok(worker.includes('memora-v4-shell-'));
    assert.ok(!worker.includes('__MEMORA_BUILD__'));
    assert.ok(!worker.includes('__MEMORA_PRECACHE__'));
    assert.equal(assertStampedServiceWorker(dist), true);
  } finally {
    rmSync(dist, { recursive: true, force: true });
  }
});

test('the cache version changes when any served build file changes', () => {
  const dist = fixture();
  try {
    const first = stampServiceWorker({ distDirectory: dist, templatePath: template });
    assert.equal(buildCacheVersion(dist), first.version);
    writeFileSync(join(dist, 'assets/app.js'), 'console.log("b");');
    const second = stampServiceWorker({ distDirectory: dist, templatePath: template });
    assert.notEqual(second.version, first.version);
    assert.notEqual(second.shellCache, first.shellCache);
    assert.notEqual(second.runtimeCache, first.runtimeCache);
  } finally {
    rmSync(dist, { recursive: true, force: true });
  }
});

test('stamping is repeatable and never mutates the source template', () => {
  const dist = fixture();
  try {
    const before = readFileSync(template, 'utf8');
    const first = stampServiceWorker({ distDirectory: dist, templatePath: template });
    const firstWorker = readFileSync(join(dist, 'sw.js'), 'utf8');
    const second = stampServiceWorker({ distDirectory: dist, templatePath: template });
    assert.equal(second.version, first.version);
    assert.equal(readFileSync(join(dist, 'sw.js'), 'utf8'), firstWorker);
    assert.equal(readFileSync(template, 'utf8'), before);
  } finally {
    rmSync(dist, { recursive: true, force: true });
  }
});
