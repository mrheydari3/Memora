/**
 * Build-time service-worker stamping.
 *
 * `public/sw.js` is a template with two placeholders. Every export gets:
 * - a content-derived cache version (all dist files except the worker and its
 *   metadata);
 * - a new worker document written from the template, so stamping is repeatable;
 * - `/sw-meta.json` for smoke tests and deployment inspection.
 *
 * Reading the template rather than mutating `dist/sw.js` means a second run
 * cannot accidentally hash a previously stamped worker.
 */
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join, relative, resolve, sep } from 'node:path';

const CACHE_ROOT = 'memora-v4';
const RUNTIME_LIMIT = 80;
const EXCLUDED = new Set(['sw.js', 'sw-meta.json']);

function walkFiles(directory, root = directory) {
  const files = [];
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) files.push(...walkFiles(path, root));
    else files.push({ path, relative: relative(root, path).split(sep).join('/') });
  }
  return files;
}

/** A stable fingerprint of everything the export actually serves. */
export function buildCacheVersion(distDirectory) {
  const dist = resolve(distDirectory);
  const hash = createHash('sha256');
  const files = walkFiles(dist)
    .filter(({ relative: name }) => !EXCLUDED.has(name))
    .sort((left, right) => left.relative.localeCompare(right.relative));
  for (const file of files) {
    hash.update(file.relative);
    hash.update('\0');
    hash.update(readFileSync(file.path));
    hash.update('\0');
  }
  return hash.digest('hex').slice(0, 12);
}

function localAssetUrls(indexHtml, dist) {
  const urls = new Set(['/', '/index.html']);
  const pattern = /(?:src|href)="(\/[^"#?]+)"/g;
  for (const match of indexHtml.matchAll(pattern)) {
    const pathname = decodeURIComponent(match[1]);
    if (pathname === '/sw.js' || pathname === '/sw-meta.json') continue;
    const file = join(dist, pathname.replace(/^\//, ''));
    if (existsSync(file) && statSync(file).isFile()) urls.add(pathname);
  }

  const fonts = join(dist, 'fonts');
  if (existsSync(fonts)) {
    for (const entry of readdirSync(fonts, { withFileTypes: true })) {
      if (entry.isFile()) urls.add(`/fonts/${entry.name}`);
    }
  }
  return Array.from(urls).sort();
}

/**
 * Write a stamped worker and metadata into `dist`.
 * The caller can run this repeatedly against an unchanged dist with the same
 * result, or against a changed dist and receive a different cache version.
 */
export function stampServiceWorker({
  distDirectory = 'dist',
  templatePath = join(process.cwd(), 'public/sw.js'),
} = {}) {
  const dist = resolve(distDirectory);
  const index = join(dist, 'index.html');
  if (!existsSync(index)) throw new Error(`missing ${index}; run the web export first`);
  if (!existsSync(templatePath)) throw new Error(`missing service-worker template ${templatePath}`);

  const template = readFileSync(templatePath, 'utf8');
  if (!template.includes("'__MEMORA_BUILD__'") || !template.includes("['__MEMORA_PRECACHE__']")) {
    throw new Error('public/sw.js is missing its build placeholders');
  }

  const version = buildCacheVersion(dist);
  const precache = localAssetUrls(readFileSync(index, 'utf8'), dist);
  const worker = template
    .replace("'__MEMORA_BUILD__'", JSON.stringify(version))
    .replace("['__MEMORA_PRECACHE__']", JSON.stringify(precache));
  const shellCache = `${CACHE_ROOT}-shell-${version}`;
  const runtimeCache = `${CACHE_ROOT}-runtime-${version}`;
  const meta = {
    version,
    shellCache,
    runtimeCache,
    runtimeLimit: RUNTIME_LIMIT,
    precache,
  };

  writeFileSync(join(dist, 'sw.js'), worker);
  writeFileSync(join(dist, 'sw-meta.json'), `${JSON.stringify(meta, null, 2)}\n`);
  return meta;
}

export function assertStampedServiceWorker(distDirectory = 'dist') {
  const dist = resolve(distDirectory);
  const worker = join(dist, 'sw.js');
  const meta = join(dist, 'sw-meta.json');
  if (!existsSync(worker) || !existsSync(meta)) return false;
  const source = readFileSync(worker, 'utf8');
  return !source.includes('__MEMORA_BUILD__') && !source.includes('__MEMORA_PRECACHE__');
}

export { CACHE_ROOT, RUNTIME_LIMIT };
