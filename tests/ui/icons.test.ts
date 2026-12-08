/**
 * The icon contract, after Phosphor replaced the drawn pack.
 *
 * Everything that mattered before still matters, and none of it needs a browser:
 *
 *   1. **Every glyph is one static drawing.** One `<Svg>` in the pack, one
 *      24-unit viewBox, no stroke pass, no timer. This is the contract
 *      `tests/e2e/shell.spec.ts` draws against, and the thing a phone pays for on
 *      every render.
 *   2. **The artwork is the official Phosphor release.** The 256-unit duotone,
 *      regular and fill paths are vendored and scaled at render time, not
 *      redrawn; the old hand-drawn and Lucide-derived geometry is gone.
 *   3. **No runtime icon dependency.** Nothing imports an icon package, a CDN or
 *      a font at runtime: the pack is a local module and works with no network.
 *   4. **The animated mode stays gone.** No component, adapter, channel,
 *      preference, timer or token for it may exist anywhere in the app.
 *
 * The names are imported (pure data). The drawings are read as source, because
 * the Node unit runner resolves TypeScript but not JSX.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { DESTINATIONS, DESTINATION_ICONS, ICON_NAMES } from '../../components/icons/registry';
import { GRID_SCALE, ICON_GRID, SOURCE_GRID } from '../../components/icons/phosphor';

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

test('each destination maps to its own Phosphor glyph, inside the pack', () => {
  assert.deepEqual(DESTINATION_ICONS, {
    home: 'house',
    learn: 'book-open',
    review: 'cards',
    practice: 'target',
    profile: 'user-circle',
  });
  (DESTINATIONS as readonly string[]).forEach((name) => {
    assert.ok((ICON_NAMES as readonly string[]).includes(DESTINATION_ICONS[name as never]), `${name} is not in the pack`);
  });
});

test('the icon directory is one registry, one generated artwork file, one drawing module, one dock adapter', () => {
  const files = readdirSync(ICON_DIR).filter((file) => /\.(ts|tsx)$/.test(file)).sort();
  assert.deepEqual(files, ['DestinationIcon.tsx', 'destinations.ts', 'pack.tsx', 'phosphor.ts', 'registry.ts']);
  for (const file of files) assert.ok(statSync(join(ICON_DIR, file)).size > 0);
  // The licence travels with the artwork, not with a link to it.
  assert.ok(readdirSync(ICON_DIR).includes('LICENSE-phosphor.md'));
});

test('the pack draws every glyph through exactly one static SVG on the 24-unit grid', () => {
  const pack = code('components/icons/pack.tsx');

  // One SVG, one viewBox, one drawing path: the shell test requires exactly one
  // 24-unit icon per tab, and it counted two when the animated revision split
  // the parts. The pack is the only place that draws.
  assert.equal((pack.match(/<Svg\b/g) ?? []).length, 1, 'exactly one Svg in the pack');
  assert.equal((pack.match(/viewBox=/g) ?? []).length, 1, 'exactly one viewBox in the pack');
  assert.ok(/viewBox=\{`0 0 \$\{ICON_GRID\} \$\{ICON_GRID\}`\}/.test(pack), 'the viewBox is the app grid');
  assert.equal((pack.match(/<G\b/g) ?? []).length, 1, 'one transform group');

  // Phosphor's own coordinates, scaled once. The scale is a coordinate
  // transform, so the artwork is never rescaled or rewritten on disk.
  assert.equal(SOURCE_GRID, 256, 'the official grid is 256 units');
  assert.equal(ICON_GRID, 24, 'the app draws on a 24-unit grid');
  assert.equal(GRID_SCALE, 24 / 256, 'the scale is exactly 24 ÷ 256');
  assert.ok(pack.includes('scale(${GRID_SCALE})'), 'the pack applies the one scale');

  // Filled geometry, not a stroke pass: a duotone glyph has two filled layers.
  assert.equal(/strokeWidth/.test(pack), false, 'the pack no longer strokes a glyph');
  assert.ok((pack.match(/<Path\b/g) ?? []).length >= 2, 'both layers are drawn with a path');
});

test("the artwork is the official release, on Phosphor's own coordinates", () => {
  const data = source('components/icons/phosphor.ts');

  // Two known shapes from the pinned release: the House duotone back layer and
  // the GearSix regular outline. If either changes, the file was edited by hand.
  assert.ok(
    data.includes('M216,120v96H152V152H104v64H40V120a8,8,0,0,1,2.34-5.66l80-80a8,8,0,0,1,11.32,0l80,80A8,8,0,0,1,216,120Z'),
    'the House duotone secondary shape is missing'
  );
  assert.ok(
    data.includes('M128,80a48,48,0,1,0,48,48A48.05,48.05,0,0,0,128,80Zm0,80a32,32,0,1,1,32-32A32,32,0,0,1,128,160Z'),
    'the GearSix regular outline is missing'
  );

  // The old drawings are gone, not dormant: the Lucide-derived dock paths and
  // the hand-drawn accent discs were the geometry this migration replaced.
  const pack = source('components/icons/pack.tsx');
  for (const retired of ['M3 10a2 2 0 0 1 .709-1.528l7-6a2 2 0 0 1 2.582 0l7 6', 'const disc = ('])
    assert.equal(pack.includes(retired), false, `the old geometry is still here: ${retired.slice(0, 16)}`);
  assert.equal(/<Circle\b/.test(pack), false, 'the pack draws no hand-rolled primitives');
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

test('nothing imports an icon package, a font or a CDN at runtime', () => {
  for (const file of readdirSync(ICON_DIR).filter((entry) => /\.tsx?$/.test(entry))) {
    const text = readFileSync(join(ICON_DIR, file), 'utf8');
    for (const forbidden of [
      /from ['"]@animateicons\//,
      /require\(['"]@animateicons/,
      /from ['"]@phosphor-icons\/react/,
      /from ['"]@phosphor-icons\/web/,
      /from ['"]@expo\/vector-icons/,
      /https?:\/\/[^'"\s]*\.(js|svg|css)/,
      /unpkg|jsdelivr|cdn\./,
    ]) {
      assert.equal(forbidden.test(text), false, `${file} matches ${forbidden}`);
    }
  }

  // The artwork is a dev-time source; nothing in the shipped app may import it.
  const runtimeImport = uiSources().filter((file) => !file.startsWith('components/icons/') && /@phosphor-icons\//.test(source(file)));
  assert.deepEqual(runtimeImport, [], `a runtime module imports the icon package: ${runtimeImport.join(', ')}`);
});

test('the licence and the attribution travel with the geometry', () => {
  const pack = source('components/icons/pack.tsx');
  assert.ok(pack.includes('Phosphor'), 'the family is named');
  assert.ok(pack.includes('MIT'), 'the licence is named');
  assert.ok(pack.includes('phosphoricons.com'), 'the source is linked');
  assert.ok(pack.includes('@phosphor-icons/core@2.1.1'), 'the pinned version is named');

  const adapter = source('components/icons/DestinationIcon.tsx');
  assert.ok(adapter.includes('phosphor.ts'), 'the dock adapter says where the artwork lives');
  assert.ok(adapter.includes('MIT'), 'the dock adapter keeps the licence note');

  const licence = source('components/icons/LICENSE-phosphor.md');
  assert.ok(licence.includes('MIT License'), 'the licence text ships beside the artwork');
  assert.ok(licence.includes('Phosphor Icons'), 'the copyright holder is named');
});
