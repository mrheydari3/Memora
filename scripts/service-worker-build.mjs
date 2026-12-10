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

import { CONTENT_ROOT } from './ace-content.mjs';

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

function servedPath(dist, pathname) {
  if (!pathname || !pathname.startsWith('/')) return null;
  if (pathname === '/sw.js' || pathname === '/sw-meta.json') return null;
  const file = join(dist, pathname.replace(/^\//, ''));
  if (!existsSync(file) || !statSync(file).isFile()) return null;
  return pathname;
}

function localAssetUrls(indexHtml, dist) {
  const urls = new Set(['/', '/index.html']);
  const pattern = /(?:src|href)="(\/[^"#?]+)"/g;
  for (const match of indexHtml.matchAll(pattern)) {
    const pathname = decodeURIComponent(match[1]);
    const served = servedPath(dist, pathname);
    if (served) urls.add(served);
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
 * The per-level vocabulary chunks the app loads through `import()`.
 *
 * They are scripts the app needs at boot, not route decoration, so the shell
 * cache must hold them: a warm start reads them from the worker, and a cold
 * offline start needs them before it can show a card. They are not in the
 * critical set — registration does not fail without them — but they are shell.
 */
function levelChunkUrls(dist) {
  const directory = join(dist, '_expo/static/js/web');
  if (!existsSync(directory)) return [];
  const pattern = /^(a1|a2|b1|b2|c1)-[0-9a-f]+\.js$/;
  return readdirSync(directory)
    .filter((name) => pattern.test(name))
    .map((name) => `/_expo/static/js/web/${name}`)
    .sort();
}

function manifestIconUrls(dist) {
  const file = join(dist, 'manifest.json');
  if (!existsSync(file)) return [];
  try {
    const manifest = JSON.parse(readFileSync(file, 'utf8'));
    const icons = Array.isArray(manifest.icons) ? manifest.icons : [];
    return icons
      .map((icon) => (icon && typeof icon.src === 'string' ? icon.src : null))
      .filter((src) => typeof src === 'string')
      .map((src) => new URL(src, 'https://memora.invalid').pathname)
      .map((pathname) => servedPath(dist, pathname))
      .filter((pathname) => typeof pathname === 'string');
  } catch {
    return [];
  }
}

/**
 * The generated content an installed app keeps offline.
 *
 * Phase 2 ships the A1 pack inside the shell cache at install, so a cold device
 * with the worker active can still teach the first level when the network is
 * gone. It is best effort: a missing manifest only means the shell is what it
 * was before this phase, and registration must not fail for content.
 *
 * Phase 6 stores it in the content generation cache instead of the shell, so
 * the manifest and the pack it names live and die together.
 */
export function contentPrecacheUrls(distDirectory = 'dist') {
  const manifestPath = join(resolve(distDirectory), `${CONTENT_ROOT.replace(/^\//, '')}/manifest.json`);
  if (!existsSync(manifestPath)) return [];
  try {
    const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
    const levels = Array.isArray(manifest.levels) ? manifest.levels : [];
    const first = levels.find((level) => level && level.code === 'a1') ?? levels[0];
    const path = first?.pack?.path;
    return typeof path === 'string' && path.startsWith(`${CONTENT_ROOT}/`) ? [path] : [];
  } catch {
    return [];
  }
}

/**
 * The assets a build cannot boot without: the document, the manifest, the icons
 * it declares (and links), and every script the document loads. Everything else
 * in the precache is best effort.
 */
export function criticalAssetUrls(indexHtml, dist) {
  const critical = new Set(['/', '/index.html']);
  const tags = indexHtml.match(/<(?:script|link)[^>]*>/g) ?? [];
  for (const tag of tags) {
    const url = /\ssrc="([^"]+)"/.exec(tag)?.[1] ?? /\shref="([^"]+)"/.exec(tag)?.[1];
    if (!url || !url.startsWith('/')) continue;
    const pathname = decodeURIComponent(url.split(/[?#]/)[0]);
    if (tag.startsWith('<script')) {
      if (!servedPath(dist, pathname)) {
        throw new Error(`index.html loads a script that the export does not serve: ${pathname}`);
      }
      critical.add(pathname);
      continue;
    }
    if (pathname === '/manifest.json') {
      critical.add(pathname);
      for (const icon of manifestIconUrls(dist)) critical.add(icon);
      continue;
    }
    if (/rel="(?:icon|shortcut icon|apple-touch-icon|maskable icon)"/i.test(tag)) {
      const served = servedPath(dist, pathname);
      if (served) critical.add(served);
    }
  }
  if (indexHtml.includes('/manifest.json')) {
    if (servedPath(dist, '/manifest.json')) critical.add('/manifest.json');
    for (const icon of manifestIconUrls(dist)) critical.add(icon);
  }
  return Array.from(critical).sort();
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
  if (
    !template.includes("'__MEMORA_BUILD__'") ||
    !template.includes("['__MEMORA_PRECACHE__']") ||
    !template.includes("['__MEMORA_CONTENT__']") ||
    !template.includes("['__MEMORA_CRITICAL__']")
  ) {
    throw new Error('public/sw.js is missing its build placeholders');
  }

  const version = buildCacheVersion(dist);
  const indexHtml = readFileSync(index, 'utf8');
  const critical = criticalAssetUrls(indexHtml, dist);
  // The shell list is the app itself. Content is warmed from the manifest into
  // its own generation cache, so it is never listed as a shell asset.
  const precache = Array.from(
    new Set([...localAssetUrls(indexHtml, dist), ...critical, ...levelChunkUrls(dist)])
  ).sort();
  const content = contentPrecacheUrls(dist);
  const worker = template
    .replace("'__MEMORA_BUILD__'", JSON.stringify(version))
    .replace("['__MEMORA_PRECACHE__']", JSON.stringify(precache))
    .replace("['__MEMORA_CONTENT__']", JSON.stringify(content))
    .replace("['__MEMORA_CRITICAL__']", JSON.stringify(critical));
  const shellCache = `${CACHE_ROOT}-shell-${version}`;
  const runtimeCache = `${CACHE_ROOT}-runtime-${version}`;
  const meta = {
    version,
    shellCache,
    runtimeCache,
    manifestCache: `${CACHE_ROOT}-manifest`,
    contentPrefix: `${CACHE_ROOT}-content-`,
    runtimeLimit: RUNTIME_LIMIT,
    precache,
    content,
    critical,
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
  return (
    !source.includes('__MEMORA_BUILD__') &&
    !source.includes('__MEMORA_PRECACHE__') &&
    !source.includes('__MEMORA_CONTENT__') &&
    !source.includes('__MEMORA_CRITICAL__')
  );
}

export { CACHE_ROOT, RUNTIME_LIMIT };
