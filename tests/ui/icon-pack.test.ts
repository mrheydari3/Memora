/**
 * The pack is the single source of every glyph the app draws.
 *
 * The type system already catches a misspelt name at compile time. This test
 * catches the other half — the reasons to have one pack at all:
 *
 *   1. **Every name the app writes down is in the registry.** Header actions,
 *      rows, empty states, rating tiles, practice modes, storage notices and the
 *      dock all name a glyph; if a name skips the registry it would draw nothing
 *      on device and nothing would have said so.
 *   2. **Every name in the registry has official artwork, and only one entry.**
 *      No name without geometry, no artwork without a name, no duplicate — and
 *      all four layers (duotone back, duotone front, regular, solid) present.
 *   3. **The artwork is Phosphor's.** The committed paths are re-derived from the
 *      pinned `@phosphor-icons/core` release and their fingerprint must match, so
 *      a hand-edited path or a drifted version fails here rather than shipping.
 *   4. **Only the pack draws.** No component may import `react-native-svg` and
 *      hand-roll a glyph: that is how the app ended up with two icon systems.
 *
 * Names and geometry are imported (data only). Call sites are read as source,
 * because the Node unit runner resolves TypeScript but not JSX.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { DESTINATIONS, DESTINATION_ICONS, ICON_NAMES, UTILITY_ICONS } from '../../components/icons/registry';
import { PHOSPHOR_DATA, PHOSPHOR_FINGERPRINT } from '../../components/icons/phosphor';

const ROOT = process.cwd();
const ICON_DIR = join(ROOT, 'components', 'icons');
const PACKAGE = join(ROOT, 'node_modules', '@phosphor-icons', 'core');

function source(path: string): string {
  return readFileSync(join(ROOT, path), 'utf8');
}

function sourcesUnder(directory: string, out: string[] = []): string[] {
  for (const entry of readdirSync(join(ROOT, directory), { withFileTypes: true })) {
    const relative = `${directory}/${entry.name}`;
    if (entry.isDirectory()) sourcesUnder(relative, out);
    else if (/\.tsx?$/.test(entry.name) && !entry.name.includes('.test.')) out.push(relative);
  }
  return out;
}

const NAMES: ReadonlySet<string> = new Set(ICON_NAMES);
const UI_SOURCES = [...sourcesUnder('app'), ...sourcesUnder('components')];

test('the registry is one list of names, with no duplicates and no strays', () => {
  assert.equal(new Set(ICON_NAMES).size, ICON_NAMES.length, 'a name is listed twice');
  assert.ok(ICON_NAMES.length >= 65, `the pack should cover the app, found ${ICON_NAMES.length}`);
  for (const name of ICON_NAMES) {
    assert.match(name, /^[a-z][a-z0-9-]*$/, `${name} is not a Phosphor glyph name`);
  }
  // The dock's five are part of the pack, and each route id has its own glyph.
  const dock = DESTINATIONS.map((destination) => DESTINATION_ICONS[destination]);
  assert.equal(new Set(dock).size, dock.length, 'two destinations share one glyph');
  for (const glyph of dock) {
    assert.ok(NAMES.has(glyph), `${glyph} is a dock glyph outside the pack`);
  }
  // A utility is a registered name; nothing may be both a utility and content.
  for (const utility of UTILITY_ICONS) assert.ok(NAMES.has(utility), `${utility} is not registered`);
});

test('every registered name has four layers of artwork, and no entry is orphaned', () => {
  const drawn = Object.keys(PHOSPHOR_DATA).sort();
  assert.deepEqual(drawn, [...ICON_NAMES].sort(), 'registry and artwork disagree');

  for (const name of ICON_NAMES) {
    const artwork = PHOSPHOR_DATA[name];
    for (const layer of ['secondary', 'duotone', 'regular', 'solid'] as const) {
      assert.ok(artwork[layer].length > 0, `${name} has no ${layer} layer`);
      for (const d of artwork[layer]) {
        assert.match(d, /^[Mm]/, `${name}.${layer} is not path data`);
        assert.equal(/[<>]/.test(d), false, `${name}.${layer} contains markup`);
      }
    }
    // Duotone is two tones, not one: a glyph without a secondary shape would
    // render as a single flat drawing in a set that is supposed to have depth.
    assert.notDeepEqual(artwork.secondary, artwork.duotone, `${name} has no second tone`);
  }
});

test('the vendored paths are the pinned package’s, character for character', () => {
  const version = JSON.parse(readFileSync(join(PACKAGE, 'package.json'), 'utf8')).version;
  assert.equal(version, '2.1.1', 'the pinned Phosphor release moved');

  /** The same extraction the generator performs, so the fingerprint is comparable. */
  const paths = (file: string) => {
    const svg = readFileSync(file, 'utf8');
    assert.match(svg, /viewBox="0 0 256 256"/, `${file} is not on the 256-unit grid`);
    return [...svg.matchAll(/<path\b([^>]*)\/?>/g)].map((match) => ({
      d: /d="([^"]+)"/.exec(match[1])?.[1],
      secondary: /opacity="0\.2"/.test(match[1]),
    }));
  };

  const rebuilt: Record<string, unknown> = {};
  for (const name of ICON_NAMES) {
    const duotone = paths(join(PACKAGE, 'assets', 'duotone', `${name}-duotone.svg`));
    const regular = paths(join(PACKAGE, 'assets', 'regular', `${name}.svg`));
    const fill = paths(join(PACKAGE, 'assets', 'fill', `${name}-fill.svg`));
    rebuilt[name] = {
      secondary: duotone.filter((path) => path.secondary).map((path) => path.d),
      duotone: duotone.filter((path) => !path.secondary).map((path) => path.d),
      regular: regular.map((path) => path.d),
      solid: fill.map((path) => path.d),
    };
  }

  const fingerprint = createHash('sha256').update(JSON.stringify(rebuilt)).digest('hex').slice(0, 16);
  assert.equal(
    fingerprint,
    PHOSPHOR_FINGERPRINT,
    'components/icons/phosphor.ts no longer matches @phosphor-icons/core@2.1.1 — run `npm run build:icons`'
  );

  // And the committed values are the rebuilt ones, not merely the same hash by
  // accident of ordering.
  for (const name of ICON_NAMES) {
    assert.deepEqual(
      PHOSPHOR_DATA[name],
      rebuilt[name],
      `${name} differs from the official artwork`
    );
  }
});

test('every glyph the app names resolves through the registry', () => {
  const unknown: string[] = [];
  // A destination id is legal where it is handed to the dock adapter, which maps
  // it through `DESTINATION_ICONS`; anywhere else the name must be a glyph.
  const allowed: ReadonlySet<string> = new Set([...ICON_NAMES, ...DESTINATIONS]);

  for (const file of UI_SOURCES) {
    const text = source(file);

    // `<Icon name="…" />`, `<DestinationIcon name="…" />`, `<HeaderIcon icon="…" />`
    // and the one `name={'…'}` spelling that survives.
    for (const tag of text.matchAll(/<(?:Icon|DestinationIcon|HeaderIcon)\b[^>]*>/g)) {
      for (const attribute of tag[0].matchAll(/\bname=(?:"([a-z0-9-]+)"|\{'([a-z0-9-]+)'\})/g)) {
        const name = attribute[1] ?? attribute[2];
        if (!allowed.has(name)) unknown.push(`${file}: <icon name="${name}">`);
      }
    }

    // `icon="…"`, `icon: '…'` and `icon={… ? '…' : '…'}` — the map and ternary
    // spellings that a JSX-only scan would miss.
    for (const hit of text.matchAll(/\bicon(?:=|:)\s*(?:"([a-z0-9-]+)"|'([a-z0-9-]+)')/g)) {
      const name = hit[1] ?? hit[2];
      if (!allowed.has(name)) unknown.push(`${file}: icon="${name}"`);
    }
  }

  // The icon tables and the notice switch, checked as the code they are.
  const maps = [
    { file: 'app/achievements.tsx', marker: 'const ICONS' },
    { file: 'app/(tabs)/practice.tsx', marker: 'const MODE_ICONS' },
    { file: 'components/RatingButtons.tsx', marker: 'const RATING_ICONS' },
    // You no longer draws achievements (5.0, Phase 5): the preview and its
    // icon map left the screen, so the pack has one achievement table to scan.
  ];
  for (const { file, marker } of maps) {
    const text = source(file);
    const start = text.indexOf(marker);
    assert.ok(start >= 0, `${file} no longer holds ${marker}`);
    const block = text.slice(start, text.indexOf('};', start));
    const values = [...block.matchAll(/:\s*'([a-z0-9-]+)'/g)].map((match) => match[1]);
    assert.ok(values.length > 0, `${marker} has no glyphs`);
    for (const value of values) {
      if (!NAMES.has(value)) unknown.push(`${file}: ${marker} → ${value}`);
    }
  }

  const notice = source('components/StorageNotice.tsx');
  const noticeBlock = notice.slice(notice.indexOf('const iconFor'), notice.indexOf(';', notice.indexOf('const iconFor')));
  const branches = [...noticeBlock.matchAll(/\?\s*'([a-z0-9-]+)'/g)].map((match) => match[1]);
  assert.ok(branches.length >= 4, 'the notice switch lost its glyphs');
  for (const branch of branches) {
    if (!NAMES.has(branch)) unknown.push(`components/StorageNotice.tsx: iconFor → ${branch}`);
  }
  // The final fallback of the switch is the connection-error glyph.
  assert.ok(noticeBlock.includes("'cloud-slash'"), 'the closed switch falls back to cloud-slash');

  assert.deepEqual(unknown, [], `icon names outside the pack: ${unknown.join(', ')}`);
});

test('a destination id is only ever handed to the dock adapter', () => {
  // The two nav surfaces name the five route ids; everything else names a glyph.
  // If a third file starts writing `icon="learn"` it is passing a route id where
  // an icon name belongs, and the glyph would fall through to nothing.
  const naming = UI_SOURCES.filter((file) => {
    const text = source(file);
    return DESTINATIONS.some((destination) =>
      new RegExp(`\\bicon(?:=|:)\\s*['\"]${destination}['\"]`).test(text)
    );
  });
  assert.deepEqual(naming.sort(), ['app/(tabs)/_layout.tsx', 'components/NavRail.tsx']);
  for (const file of naming) {
    assert.ok(source(file).includes('<DestinationIcon'), `${file} names a destination without the adapter`);
  }
});

test('no Material-era name survives in the app', () => {
  // The vocabulary the icon font left behind. A hit means a screen still speaks
  // a language whose glyphs are no longer drawn anywhere in this build.
  const legacy = [
    'error-outline',
    'info-outline',
    'lock-outline',
    'bookmark-border',
    'local-fire-department',
    'emoji-events',
    'auto-awesome',
    'record-voice-over',
    'touch-app',
    'grid-view',
    'format-quote',
    'trending-flat',
    'track-changes',
    'menu-book',
    'more-vert',
    'expand-more',
    'chevron-right',
    'arrow-back',
    'arrow-forward',
    'open-in-browser',
    'ios-share',
    'download-done',
    'play-circle-outline',
    'search-off',
    'swap-horiz',
    'query-stats',
    'auto-delete',
    'healing',
    'visibility',
    'task-alt',
    'assignment',
    'local-fire',
  ];

  const offenders: string[] = [];
  for (const file of UI_SOURCES) {
    const text = source(file);
    for (const name of legacy) {
      if (text.includes(`'${name}'`) || text.includes(`"${name}"`)) offenders.push(`${file}: ${name}`);
    }
  }
  assert.deepEqual(offenders, [], `a Material-era icon name is still used: ${offenders.join(', ')}`);
});

test('only the pack draws: no component imports the SVG runtime or hand-rolls a glyph', () => {
  const drawing = UI_SOURCES.filter(
    (file) =>
      !file.startsWith('components/icons/') &&
      /from 'react-native-svg'/.test(source(file).replace(/\/\*[\s\S]*?\*\//g, ''))
  );
  assert.deepEqual(drawing, [], `a component draws its own glyph: ${drawing.join(', ')}`);

  // One door in front of the pack, and it is the same component everywhere.
  const doors = UI_SOURCES.filter((file) => /export function Icon\b|export \{ Icon/.test(source(file)));
  assert.deepEqual(doors.sort(), ['components/Icon.tsx', 'components/icons/pack.tsx']);
});

test('the pack is duotone from tokens, and the dock changes tone without changing size', () => {
  const pack = source('components/icons/pack.tsx');
  assert.ok(pack.includes('colors.iconSecondary'), 'the second tone comes from the token file');
  assert.ok(/\baccent\?:/.test(pack), 'a glyph may carry a second tone');
  assert.ok(/tone === 'duotone'/.test(pack), 'the secondary layer is drawn for the duotone weight');
  assert.ok(/<Path[^>]*fill=/.test(pack), 'the layers are filled, not stroked');

  const palette = source('theme/palette.js');
  assert.ok(/iconSecondary: 'rgba\(/.test(palette), 'the token lives in the palette');
  assert.equal(/iconAccent:/.test(palette), false, 'the old second-tone token is gone');

  const dock = source('components/icons/DestinationIcon.tsx');
  assert.ok(dock.includes('selected ? colors.accentLine : colors.outlineVariant'), 'tone differs by state');
  assert.equal(/size=\{[^}]*\?/.test(dock), false, 'the dock never picks a size by state');
});

test('the artwork ships with its licence and its provenance', () => {
  const licence = join(ICON_DIR, 'LICENSE-phosphor.md');
  assert.ok(existsSync(licence), 'the Phosphor licence is missing');
  const text = readFileSync(licence, 'utf8');
  assert.ok(text.includes('MIT License'), 'the licence text is missing');
  assert.ok(text.includes('Phosphor Icons'), 'the author is not named');
  assert.ok(text.includes('@phosphor-icons/core@2.1.1'), 'the pinned version is not recorded');

  const data = source('components/icons/phosphor.ts');
  assert.ok(data.includes('@phosphor-icons/core@2.1.1'), 'the generated header lost the version');
  assert.ok(data.includes('MIT'), 'the generated header lost the licence');
  assert.ok(data.includes('phosphoricons.com'), 'the generated header lost the source');
  assert.equal(/unpkg|jsdelivr|cdn\./.test(data), false, 'the artwork names a CDN');

  // The package the app installs is a source of artwork, not a runtime: no icon
  // runtime, no second family.
  const manifest = JSON.parse(source('package.json'));
  assert.equal(manifest.dependencies['@phosphor-icons/core'], undefined, 'the artwork became a runtime dependency');
  assert.equal(manifest.devDependencies['@phosphor-icons/core'], '2.1.1', 'the version is not pinned exactly');
  assert.equal(manifest.dependencies['@expo/vector-icons'], undefined, 'the icon font came back');
});
