/**
 * The copy the deployment serves must describe the build it serves.
 *
 * The README was corrected in Stage A but `public/index.html` and
 * `public/manifest.json` are copied into the export verbatim, so they kept
 * advertising FSRS-6 (STAB-033) and declaring a share card whose dimensions were
 * not the icon's (STAB-034).
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const root = process.cwd();
const html = readFileSync(join(root, 'public/index.html'), 'utf8');
const manifest = JSON.parse(readFileSync(join(root, 'public/manifest.json'), 'utf8')) as {
  description: string;
  icons: { sizes: string; src: string }[];
};

test('the served copy names the scheduler that ships', () => {
  assert.equal(/FSRS-6/.test(html), false, 'index.html still describes FSRS-6');
  assert.equal(/FSRS-6/.test(manifest.description), false, 'the manifest still describes FSRS-6');
  assert.match(html, /FSRS-7/);
});

test('the share card declares the size of the image it points at', () => {
  const width = /og:image:width" content="(\d+)"/.exec(html)?.[1];
  const height = /og:image:height" content="(\d+)"/.exec(html)?.[1];
  const source = /og:image" content="([^"]+)"/.exec(html)?.[1] ?? '';
  const icon = manifest.icons.find((entry) => entry.src === source);
  assert.ok(icon, `og:image ${source} must be one of the shipped icons`);
  assert.equal(`${width}x${height}`, icon.sizes);
  assert.match(html, /twitter:card" content="summary"/, 'a square card needs the summary shape');
});
