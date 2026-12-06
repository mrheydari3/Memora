/**
 * D-5.5 — the document head and the manifest must describe this deployment.
 *
 * A canonical URL or og:url pointing at another origin sends crawlers and
 * shares somewhere that is not this app, and an og:image on a third-party host
 * puts a network dependency in the one file that every share reads.
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const DEPLOYED_ORIGIN = 'https://memora-hazel-nine.vercel.app';
const html = readFileSync(join(process.cwd(), 'public/index.html'), 'utf8');
const manifest = JSON.parse(
  readFileSync(join(process.cwd(), 'public/manifest.json'), 'utf8')
) as Record<string, unknown>;

test('D-5.5 canonical and og:url name the deployed origin', () => {
  assert.match(html, new RegExp(`<link rel="canonical" href="${DEPLOYED_ORIGIN}"`));
  assert.match(html, new RegExp(`<meta property="og:url" content="${DEPLOYED_ORIGIN}"`));
  assert.doesNotMatch(html, /memora\.freebuff\.page/);
});

test('D-5.5 share images are served from this deployment', () => {
  const og = html.match(/<meta property="og:image" content="([^"]+)"/)?.[1];
  const twitter = html.match(/<meta name="twitter:image" content="([^"]+)"/)?.[1];
  assert.equal(og, '/icon-512-v5.png');
  assert.equal(twitter, '/icon-512-v5.png');
  assert.doesNotMatch(html, /raw\.githubusercontent\.com/);
});

test('D-5.5 the manifest declares no permissions or handlers it does not use', () => {
  for (const key of ['permissions', 'host_permissions', 'protocol_handlers', 'share_target', 'shortcuts', 'related_applications']) {
    assert.equal(key in manifest, false, `manifest declares ${key}`);
  }
  assert.equal(manifest.display, 'standalone');
  assert.equal(manifest.start_url, '/');
  assert.equal(manifest.scope, '/');
  const icons = manifest.icons as { src: string; sizes: string; purpose: string }[];
  assert.ok(Array.isArray(icons) && icons.length > 0);
  for (const icon of icons) {
    assert.ok(icon.src.startsWith('/'), 'icons are local');
    assert.match(icon.sizes, /^\d+x\d+$/);
  }
});

test('D-5.5 the head loads no third-party script, style or font', () => {
  const external = [...html.matchAll(/(?:src|href)="(https?:\/\/[^"]+)"/g)]
    .map((match) => match[1])
    .filter((url) => !url.startsWith(DEPLOYED_ORIGIN));
  assert.deepEqual(external, []);
});
