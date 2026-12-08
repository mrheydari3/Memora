/**
 * The pack is the single source of every glyph the app draws.
 *
 * The type system already catches a misspelt name at compile time. This test
 * catches the other half — the reason to have one pack at all:
 *
 *   1. **Every name the app writes down is in the registry.** Header actions,
 *      rows, empty states, rating tiles, practice modes, storage notices and the
 *      dock all name a glyph; if a name skips the registry it would draw nothing
 *      on device and nothing would have said so.
 *   2. **Every name in the registry has one drawing, and only one.** No name
 *      without artwork, no artwork without a name, no duplicate.
 *   3. **Only the pack draws.** No component may import `react-native-svg` and
 *      hand-roll a glyph: that is how the app ended up with two icon systems.
 *
 * Names are read from source because the Node unit runner resolves TypeScript
 * but not JSX; the registry and the destinations are imported as the data they
 * are.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { DESTINATIONS, ICON_NAMES } from '../../components/icons/registry';

const ROOT = process.cwd();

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

/** The glyph table's keys, in file order. */
function drawnNames(): string[] {
  const pack = source('components/icons/pack.tsx');
  const table = pack.slice(pack.indexOf('const GLYPHS'));
  return [...table.slice(0, table.indexOf('};')).matchAll(/^\s{2}'?([a-z-]+)'?:/gm)].map(
    (match) => match[1]
  );
}

test('the registry is one list of names, with no duplicates and no strays', () => {
  assert.equal(new Set(ICON_NAMES).size, ICON_NAMES.length, 'a name is listed twice');
  assert.ok(ICON_NAMES.length >= 65, `the pack should cover the app, found ${ICON_NAMES.length}`);
  for (const name of ICON_NAMES) {
    assert.match(name, /^[a-z][a-z-]*$/, `${name} is not a glyph name`);
  }
  for (const destination of DESTINATIONS) {
    assert.ok(NAMES.has(destination), `${destination} is a dock glyph outside the pack`);
  }
});

test('every registered name has exactly one drawing, and no drawing is orphaned', () => {
  const drawn = drawnNames();
  assert.equal(new Set(drawn).size, drawn.length, 'a glyph is drawn twice');
  assert.deepEqual([...drawn].sort(), [...ICON_NAMES].sort(), 'registry and drawings disagree');
});

test('every glyph the app names resolves through the registry', () => {
  const unknown: string[] = [];

  for (const file of UI_SOURCES) {
    const text = source(file);

    // `<MaterialIcons name="…" />`, `<Icon name="…" />`, `<DestinationIcon name="…" />`
    // and the one `name={'…'}` spelling that survives.
    for (const tag of text.matchAll(/<(?:MaterialIcons|Icon|DestinationIcon|HeaderIcon)\b[^>]*>/g)) {
      for (const attribute of tag[0].matchAll(/\bname=(?:"([a-z0-9-]+)"|\{'([a-z0-9-]+)'\})/g)) {
        const name = attribute[1] ?? attribute[2];
        if (!NAMES.has(name)) unknown.push(`${file}: <icon name="${name}">`);
      }
    }

    // `icon="…"`, `icon: '…'` and `icon={… ? '…' : '…'}` — the map and ternary
    // spellings that a JSX-only scan would miss.
    for (const hit of text.matchAll(/\bicon(?:=|:)\s*(?:"([a-z0-9-]+)"|'([a-z0-9-]+)')/g)) {
      const name = hit[1] ?? hit[2];
      if (!NAMES.has(name)) unknown.push(`${file}: icon="${name}"`);
    }
  }

  // The two icon tables and the notice switch, checked as the code they are.
  const maps = [
    { file: 'app/achievements.tsx', marker: 'const ICONS' },
    { file: 'app/(tabs)/practice.tsx', marker: 'const MODE_ICONS' },
    { file: 'components/RatingButtons.tsx', marker: 'const RATING_ICONS' },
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

  assert.deepEqual(unknown, [], `icon names outside the pack: ${unknown.join(', ')}`);
});

test('only the pack draws: no component imports the SVG runtime or hand-rolls a glyph', () => {
  const drawing = UI_SOURCES.filter(
    (file) =>
      !file.startsWith('components/icons/') &&
      /from 'react-native-svg'/.test(source(file).replace(/\/\*[\s\S]*?\*\//g, ''))
  );
  assert.deepEqual(drawing, [], `a component draws its own glyph: ${drawing.join(', ')}`);

  // One door in front of the pack, and it is the same component everywhere.
  const doors = UI_SOURCES.filter((file) =>
    /export function Icon\b|export \{ Icon/.test(source(file))
  );
  assert.deepEqual(doors.sort(), ['components/Icon.tsx', 'components/icons/pack.tsx']);
});

test('the pack is two-tone from tokens, and the dock changes tone without changing size', () => {
  const pack = source('components/icons/pack.tsx');
  assert.ok(pack.includes('colors.iconAccent'), 'the accent tone comes from the token file');
  assert.ok(/\baccent\?:/.test(pack), 'a glyph may carry a second tone');
  assert.ok(/<G fill=/.test(pack), 'the accent shape is filled behind the stroke');

  const palette = source('theme/palette.js');
  assert.ok(/iconAccent: 'rgba\(/.test(palette), 'the token lives in the palette');

  const dock = source('components/icons/DestinationIcon.tsx');
  assert.ok(dock.includes('selected ? colors.accentLine : colors.outlineVariant'), 'tone differs by state');
  assert.equal(/size=\{[^}]*\?/.test(dock), false, 'the dock never picks a size by state');
});
