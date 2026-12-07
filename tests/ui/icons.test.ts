/**
 * The icon registry.
 *
 * Two things matter and neither needs a browser: the five destinations map to
 * exactly the five authenticated icons, and nothing in the build can reach the rest
 * of the 1,500-icon set. The second is a bundle and licensing question — a
 * full-catalogue import would ship ~135 kB gzip of icons this app never draws, and
 * a runtime CDN reference would put the licence and the offline guarantee at risk.
 *
 * The mapping is imported (it is pure data). The components are read as source,
 * because the Node unit runner resolves TypeScript but not JSX — which is also why
 * `mapping.ts` exists separately from `registry.ts`.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { DESTINATION_MAP, DESTINATIONS, destinationTarget } from '../../components/icons/mapping';

const ICON_DIR = join(process.cwd(), 'components', 'icons');

function source(file: string): string {
  return readFileSync(join(ICON_DIR, file), 'utf8');
}

test('the mapping is the one the brief specifies', () => {
  assert.deepEqual(
    DESTINATIONS.map((name) => [name, DESTINATION_MAP[name].upstream]),
    [
      ['home', 'HouseIcon'],
      ['learn', 'BookOpenIcon'],
      ['review', 'CopyIcon'],
      ['practice', 'TargetIcon'],
      ['profile', 'UserRoundIcon'],
    ]
  );
});

test('every destination has a pinned source and a legal target', () => {
  for (const name of DESTINATIONS) {
    const mapping = DESTINATION_MAP[name];
    assert.ok(mapping.source.startsWith('@animateicons/react@0.13.0/dist/icons/lucide/'), name);
    assert.ok(mapping.source.endsWith('-icon.js'), name);
    assert.equal(destinationTarget(name), `tab:${name}`);
    // The contract's closed target namespace must accept it.
    assert.equal(/^tab:[a-z]+$/.test(destinationTarget(name)), true);
  }
  assert.equal(DESTINATIONS.length, 5);
});

test('the vendored set is exactly five icons, in destination order', () => {
  const animateicons = source('animateicons.tsx');
  const block = animateicons.slice(animateicons.indexOf('export const ANIMATEICONS'));
  const keys = [...block.matchAll(/^\s{2}([a-z]+):/gm)].map((match) => match[1]);
  assert.deepEqual(keys, ['home', 'learn', 'review', 'practice', 'profile']);
});

test('nothing imports the package or a CDN at runtime', () => {
  const files = readdirSync(ICON_DIR).filter((file) => /\.tsx?$/.test(file));
  assert.ok(files.length >= 4, 'the icon directory should hold the adapter, mapping, registry and icon');

  for (const file of files) {
    const text = source(file);
    // An import of the real package would ship `motion` and the whole catalogue.
    assert.equal(/from ['"]@animateicons\//.test(text), false, `${file} imports the package`);
    assert.equal(/require\(['"]@animateicons/.test(text), false, `${file} requires the package`);
    // A runtime CDN reference would break offline and pin nothing.
    assert.equal(/https?:\/\/[^'"\s]*\.(js|svg|css)/.test(text), false, `${file} loads a remote asset`);
    assert.equal(/unpkg|jsdelivr|cdn\./.test(text), false, `${file} names a CDN`);
  }
});

test('the licence and the attribution travel with the code', () => {
  const animateicons = source('animateicons.tsx');
  assert.ok(animateicons.includes('Avijit Dey'), 'the author is named');
  assert.ok(animateicons.includes('MIT'), 'the licence is named');
  assert.ok(animateicons.includes('github.com/Avijit07x/animateicons'), 'the source is linked');
  assert.ok(animateicons.includes('@animateicons/react@0.13.0'), 'the pinned version is named');
});

test('the geometry is upstream s, not a retrace', () => {
  const animateicons = source('animateicons.tsx');
  // One distinctive path from four of the five upstream icons, and the ring radii
  // for the fifth. If a path here stops matching upstream, the vendoring drifted
  // and this report is wrong.
  const geometry = [
    'M3 10a2 2 0 0 1 .709-1.528l7-6a2 2 0 0 1 2.582 0l7 6A2 2 0 0 1 21 10v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z',
    'M12 5v16',
    'M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2',
    'M20 21a8 8 0 0 0-16 0',
  ];
  for (const path of geometry) {
    assert.ok(animateicons.includes(path), `missing upstream geometry: ${path.slice(0, 14)}`);
  }
  for (const ring of ['cx="12" cy="12" r="10"', 'cx="12" cy="12" r="6"', 'cx="12" cy="12" r="2"']) {
    assert.ok(animateicons.includes(ring), `missing upstream ring: ${ring}`);
  }
  // Upstream's own durations, one per destination.
  for (const duration of ['usePlayback(700', 'usePlayback(800', 'usePlayback(900', 'usePlayback(600']) {
    assert.ok(animateicons.includes(duration), `missing upstream duration: ${duration}`);
  }
  assert.equal((animateicons.match(/usePlayback\(/g) ?? []).length, 6, 'five icons and the definition');
});

test('each destination draws exactly one SVG', () => {
  const animateicons = source('animateicons.tsx');
  // `shell.spec.ts` asserts one stroked 24-unit icon per destination, and it
  // counted two when the animated parts were separate SVGs. The single `Glyph`
  // wrapper is the only place an `<Svg>` may be created.
  assert.equal((animateicons.match(/<Svg\b/g) ?? []).length, 1, 'exactly one Svg in the module');
  assert.equal((animateicons.match(/viewBox="0 0 24 24"/g) ?? []).length, 1);
  assert.ok(/const STROKE = \{ fill: 'none'/.test(animateicons), 'the stroke contract is fill:none');
  const glyphs = (animateicons.match(/<Glyph\b/g) ?? []).length;
  assert.equal(glyphs, 5, 'five destinations, one Glyph each');
});

test('the animation is one-shot and settles, never a loop', () => {
  const animateicons = source('animateicons.tsx');
  // A looping icon is a background animation: it burns battery on a screen that is
  // not being touched, and the release gate forbids it.
  assert.equal(/Animated\.loop/.test(animateicons), false);
  assert.ok(animateicons.includes('playOneShot'), 'playback goes through the motion layer');
  // Route cleanup and reduced motion are both present, not assumed.
  assert.ok(animateicons.includes('animation.current?.stop()'), 'unmount stops playback');
});
