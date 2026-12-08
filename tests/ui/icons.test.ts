/**
 * The icon contract, after the pack replaced the icon font.
 *
 * Everything that mattered before still matters, and neither needs a browser:
 *
 *   1. **Every glyph is one static drawing.** One `<Svg>` in the pack, one
 *      24-unit grid, one stroke weight, no transform and no timer. This is the
 *      contract `tests/e2e/shell.spec.ts` draws against, and the thing a phone
 *      pays for on every render.
 *   2. **The animated mode is gone, not dormant.** No component, adapter, channel,
 *      preference, timer or token for it may exist anywhere in the app, and no
 *      icon may reach for the upstream package or a CDN at runtime.
 *   3. **The dock's artwork is still upstream's.** The five destinations keep
 *      animateicons' geometry, character for character, with the attribution and
 *      the licence beside them.
 *
 * The names are imported (pure data). The drawings are read as source, because
 * the Node unit runner resolves TypeScript but not JSX.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { DESTINATIONS, ICON_NAMES } from '../../components/icons/registry';

const ICON_DIR = join(process.cwd(), 'components', 'icons');
const ROOT = process.cwd();

function source(path: string): string {
  return readFileSync(join(ROOT, path), 'utf8');
}

/** Code only: a comment that names a removed symbol is documentation, not a path. */
function code(path: string): string {
  return source(path)
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/^\s*\/\/.*$/gm, '');
}

/** Every source file under the app, components, services, store and motion layers. */
function uiSources(): string[] {
  const out: string[] = [];
  const walk = (directory: string) => {
    for (const entry of readdirSync(join(ROOT, directory), { withFileTypes: true })) {
      const relative = `${directory}/${entry.name}`;
      if (entry.isDirectory()) {
        walk(relative);
      } else if (/\.(ts|tsx)$/.test(entry.name) && !entry.name.includes('.test.')) {
        out.push(relative);
      }
    }
  };
  for (const directory of ['app', 'components', 'services', 'store', 'motion']) walk(directory);
  return out;
}

test('the five destinations are the one set, in dock order', () => {
  assert.deepEqual([...DESTINATIONS], ['home', 'learn', 'review', 'practice', 'profile']);
});

test('the five destinations are part of the pack, not a second set', () => {
  (DESTINATIONS as readonly string[]).forEach((name) => {
    assert.ok((ICON_NAMES as readonly string[]).includes(name), `${name} is not in the pack`);
  });
});

test('the icon directory is one registry, one drawing module, one dock adapter', () => {
  const files = readdirSync(ICON_DIR).filter((file) => /\.(ts|tsx)$/.test(file)).sort();
  assert.deepEqual(files, ['DestinationIcon.tsx', 'destinations.ts', 'pack.tsx', 'registry.ts']);
  for (const file of files) assert.ok(statSync(join(ICON_DIR, file)).size > 0);
});

test('the pack draws every glyph through exactly one static SVG on the 24-unit grid', () => {
  const pack = code('components/icons/pack.tsx');

  // One SVG, one viewBox, one stroke contract: the shell test requires exactly
  // one stroked 24-unit icon per tab, and it counted two when the animated
  // revision split the parts. The pack is the only place that draws.
  assert.equal((pack.match(/<Svg\b/g) ?? []).length, 1, 'exactly one Svg in the pack');
  assert.equal((pack.match(/viewBox="0 0 24 24"/g) ?? []).length, 1);
  assert.ok(/strokeWidth=\{2\}|strokeWidth: 2/.test(pack), 'the stroke weight is unchanged');

  // The dock's five come first in the glyph table, one per destination, in order.
  const table = pack.slice(pack.indexOf('const GLYPHS'));
  const keys = [...table.slice(0, table.indexOf('};')).matchAll(/^\s{2}'?([a-z-]+)'?:/gm)].map(
    (match) => match[1]
  );
  assert.deepEqual(keys.slice(0, 5), ['home', 'learn', 'review', 'practice', 'profile']);
  assert.ok(keys.length > 60, `the pack should hold the whole app, found ${keys.length}`);
});

test("the dock's artwork is still upstream's, not a retrace", () => {
  const pack = source('components/icons/pack.tsx');
  for (const path of [
    'M3 10a2 2 0 0 1 .709-1.528l7-6a2 2 0 0 1 2.582 0l7 6A2 2 0 0 1 21 10v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z',
    'M12 5v16',
    'M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2',
    'M20 21a8 8 0 0 0-16 0',
  ]) {
    assert.ok(pack.includes(path), `missing upstream geometry: ${path.slice(0, 14)}`);
  }
});

test('the drawing cannot move: no animation runtime, timer, ref or subscription', () => {
  const files = ['components/icons/pack.tsx', 'components/icons/registry.ts', 'components/icons/DestinationIcon.tsx'];
  for (const file of files) {
    const text = code(file);
    for (const forbidden of [
      /from 'react-native'/,
      /Animated/,
      /useEffect/,
      /useRef/,
      /useState/,
      /createContext/,
      /playOneShot/,
      /interpolate/,
      /setTimeout/,
      /requestAnimationFrame/,
      /register/,
    ]) {
      assert.equal(forbidden.test(text), false, `${file} contains ${forbidden}`);
    }
    // It is decoration, so it must stay out of the accessible tree.
    if (file.endsWith('pack.tsx')) {
      assert.ok(text.includes('aria-hidden'), `${file} keeps glyphs out of the ARIA tree`);
    }
  }

  const pack = code('components/icons/pack.tsx');
  assert.ok(pack.includes('focusable={false}'), 'the glyph cannot take focus on web');
  assert.ok(
    !/\baccessible=\{false\}/.test(pack),
    'no `accessible` prop: it reaches the DOM as an attribute and trips a React warning'
  );
});

test('the animated mode has no reachable path, file or preference left', () => {
  // Symbols that only ever existed to run the animated icons. A hit anywhere in
  // the app means a route back to the removed mode survived the removal.
  const removed = [
    'animatedIconsEnabled',
    'icons-disabled',
    'ANIMATEICONS',
    'IconMotionProvider',
    'IconMotionContext',
    'DestinationIconHandle',
    'useIconMotionEnabled',
    'motionChannel',
    'createMotionChannel',
    'MotionRecipe',
    'motionsStarted',
    'motionsSettled',
    'playOneShot',
    'OneShotHandle',
  ];

  // `springLiquidLayoutTo` and `liquidSpring` are deliberately not on this list:
  // they are the dock's lens width spring, not icon motion. The motion
  // restoration brought them back on purpose, and tests/ui/motion.test.ts pins
  // the pre-engine values they carry.

  const offenders: string[] = [];
  for (const file of uiSources()) {
    const text = source(file);
    for (const symbol of removed) {
      if (text.includes(symbol)) offenders.push(`${file}: ${symbol}`);
    }
  }
  assert.deepEqual(offenders, [], `a removed animated-icon path is still reachable: ${offenders.join(', ')}`);
});

test('no motion token is left orphaned', () => {
  // The design gate forbids raw values; this forbids a token nothing reads. The
  // animated lens width used one, and removing the feature must remove the token.
  const palette = readFileSync(join(ROOT, 'theme', 'palette.js'), 'utf8');
  const block = palette.slice(palette.indexOf('const motion = {'));
  const body = block.slice(0, block.indexOf('};'));
  const keys = [...body.matchAll(/^\s{2}([a-zA-Z]+):/gm)].map((match) => match[1]);
  assert.ok(keys.length > 0, 'the motion token block should still be there');

  const sources = uiSources().filter((file) => file !== 'theme/palette.js');
  const orphans: string[] = [];
  for (const key of keys) {
    const used = sources.some((file) => new RegExp(`motion\\.${key}\\b`).test(source(file)));
    if (!used) orphans.push(key);
  }
  assert.deepEqual(orphans, [], `unused motion token(s): ${orphans.join(', ')}`);
});

test('nothing imports the upstream package or a CDN at runtime', () => {
  for (const file of readdirSync(ICON_DIR).filter((entry) => /\.tsx?$/.test(entry))) {
    const text = readFileSync(join(ICON_DIR, file), 'utf8');
    assert.equal(/from ['"]@animateicons\//.test(text), false, `${file} imports the package`);
    assert.equal(/require\(['"]@animateicons/.test(text), false, `${file} requires the package`);
    assert.equal(/https?:\/\/[^'"\s]*\.(js|svg|css)/.test(text), false, `${file} loads a remote asset`);
    assert.equal(/unpkg|jsdelivr|cdn\./.test(text), false, `${file} names a CDN`);
  }
});

test('the licence and the attribution travel with the geometry', () => {
  // The paths moved from DestinationIcon.tsx into the pack, so the credit moved
  // with them; the adapter points at it rather than restating it.
  const pack = source('components/icons/pack.tsx');
  assert.ok(pack.includes('Avijit Dey'), 'the author is named');
  assert.ok(pack.includes('MIT'), 'the licence is named');
  assert.ok(pack.includes('github.com/Avijit07x/animateicons'), 'the source is linked');
  assert.ok(pack.includes('@animateicons/react@0.13.0'), 'the pinned version is named');
  const adapter = source('components/icons/DestinationIcon.tsx');
  assert.ok(adapter.includes('pack.tsx'), 'the dock adapter says where the artwork lives');
  assert.ok(adapter.includes('MIT'), 'the dock adapter keeps the licence note');
});
