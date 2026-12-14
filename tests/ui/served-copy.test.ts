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

/**
 * The settings chapter has no switch to describe (WP-12).
 *
 * The guard reads the strings the chapter can render, not the identifiers around
 * them: a comment about an old storage layout is not copy, and the words this
 * test forbids are the ones a learner can read on the phone.
 */
const settingsSource = readFileSync(join(root, 'app/settings/index.tsx'), 'utf8');
const settingsCopy = (
  settingsSource
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/\/\/[^\n]*/g, '')
    .match(/['"`][^'"`]*['"`]/g) ?? []
).join('\n');

test('the settings chapter serves no switch vocabulary', () => {
  for (const word of [/Fast Scheduler/i, /Switch scheduler/i, /switch engine/i, /Activate/, /migrat/i]) {
    assert.equal(word.test(settingsCopy), false, `the settings copy still says ${word}`);
  }
});

test('the settings chapter states the engine facts', () => {
  for (const fact of [/FSRS-7/, /90%/, /Words on this engine/, /Shipped set/]) {
    assert.match(settingsCopy, fact, `the settings copy does not state ${fact}`);
  }
  // One plain sentence, rendered as JSX text rather than a string prop.
  assert.match(settingsSource, /There is nothing to switch\./);
  // The engine version and the library name come from the identity module, so a
  // version bump moves the copy with the engine instead of leaving it behind.
  assert.match(settingsSource, /ENGINE_VERSION/);
  assert.match(settingsSource, /LIBRARY_ID/);
  const identity = readFileSync(join(root, 'services/memory/model/identity.ts'), 'utf8');
  assert.match(identity, /ENGINE_VERSION = '7\.0\.0'/);
  assert.match(identity, /LIBRARY_PACKAGE = 'ts-fsrs'/);
  assert.match(identity, /LIBRARY_VERSION = '6\.0\.1'/);
});
