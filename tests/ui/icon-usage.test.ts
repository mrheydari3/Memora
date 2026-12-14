/**
 * Icon usage — the rules every icon in the app has to keep.
 *
 * The set is Phosphor's now and it is used in more places than the font ever
 * was, so this pins the four things that make an icon safe to add:
 *
 *   1. **A glyph never carries an action on its own.** Every icon is decoration
 *      (hidden from assistive tech by `components/icons/pack.tsx`) inside a
 *      control whose accessible name is words, or beside text that says the same
 *      thing. Icon-only controls are checked for their name here.
 *   2. **One set.** Phosphor through `components/Icon.tsx`, at a token size, in a
 *      token colour — no second library, no icon font, no emoji, no drawing.
 *   3. **Weights mean what they say.** Duotone is the default, Regular is for the
 *      compact utilities, and Fill is only ever a selected/saved/completed state
 *      — owned by a component, never sprayed across a screen.
 *   4. **Haptics belong to the parent.** No icon reaches for feedback itself.
 *
 * These read source rather than rendering: the Node unit runner resolves
 * TypeScript but not JSX, and the browser gates already assert the rendered
 * labels (`tests/e2e/shell.spec.ts`, `tests/e2e/a11y.spec.ts`).
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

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

const UI_SOURCES = [...sourcesUnder('app'), ...sourcesUnder('components')];

test('there is one icon set, drawn through one component', () => {
  // The icon font is gone: the pack replaced it, and nothing may reach back.
  const directImports = UI_SOURCES.filter((file) => /@expo\/vector-icons/.test(source(file)));
  assert.deepEqual(directImports, [], 'an icon-font import came back');
  const fontFamilies = UI_SOURCES.filter((file) => /fontFamily:\s*['"]material['"]/.test(source(file)));
  assert.deepEqual(fontFamilies, [], 'an icon font family came back');
  const legacyName = UI_SOURCES.filter((file) => /\bMaterialIcons\b/.test(source(file)));
  assert.deepEqual(legacyName, [], 'the MaterialIcons alias came back');

  // `components/Icon.tsx` is the single door in front of the pack, and it draws
  // nothing itself: one component, one source.
  const icon = source('components/Icon.tsx');
  assert.ok(/from '\.\/icons\/pack'/.test(icon), 'the icon component re-exports the pack');
  assert.ok(!/glyphMap|fontFamily/.test(icon), 'the icon component draws no font glyph');
  assert.ok(!/https?:\/\//.test(icon), 'the set is local, not fetched');

  // A glyph is decoration: it must never join an accessible name and must never
  // be its own tab stop. That lives in the pack the component draws from.
  const pack = source('components/icons/pack.tsx');
  assert.ok(pack.includes('aria-hidden'), 'glyphs are hidden from the ARIA tree');
  assert.ok(pack.includes('focusable={false}'), 'glyphs cannot take focus on web');
  const packCode = pack.replace(/\/\*[\s\S]*?\*\//g, '');
  assert.ok(/haptic|Haptic|expo-haptics/i.test(packCode) === false, 'a glyph never triggers feedback itself');
});

test('the weights follow the rule: duotone by default, regular for utilities, fill for state', () => {
  // The registry holds the two defaults, so no call site has to restate them.
  const registry = source('components/icons/registry.ts');
  assert.ok(/return UTILITY_SET\.has\(name\) \? 'regular' : 'duotone'/.test(registry), 'the default weight rule moved');
  const utilities = registry.slice(registry.indexOf('export const UTILITY_ICONS'));
  assert.ok(utilities.includes("'caret-right'"), 'chevrons are utilities');
  assert.ok(utilities.includes("'magnifying-glass'"), 'the search lens is a utility');
  assert.ok(utilities.includes("'dots-three-vertical'"), 'the overflow dots are a utility');

  // Fill is a state, and a state belongs to the component that owns it: no
  // screen may hand-pick the solid weight, so a new flat shape cannot slip in as
  // decoration.
  const screenFill = sourcesUnder('app').filter((file) => /'\bfill'|"fill"/.test(source(file)));
  assert.deepEqual(screenFill, [], `a screen picked the Fill weight: ${screenFill.join(', ')}`);

  const componentFill = UI_SOURCES.filter((file) => /['"]fill['"]/.test(source(file)));
  assert.deepEqual(
    componentFill.sort(),
    [
      'components/icons/pack.tsx',
      'components/icons/registry.ts',
      'components/menu/MenuItem.tsx',
      'components/v4/index.tsx',
    ],
    'Fill moved outside the components that own a selected/saved state'
  );

  // The two visible Fill states are the saved bookmark and the selected menu row.
  assert.ok(source('components/v4/index.tsx').includes("iconWeight={saved ? 'fill' : 'regular'}"), 'saved state lost its fill');
  assert.ok(
    /name="check"[^>]*weight="fill"/.test(source('components/menu/MenuItem.tsx')),
    'the selected menu row lost its filled check'
  );
});

test('an icon-only control keeps its accessible name', () => {
  const offenders: string[] = [];
  for (const file of UI_SOURCES) {
    const text = source(file);
    for (const tag of text.matchAll(/<(?:IconButton|HeaderIcon)\b[\s\S]{0,260}?\/>/g)) {
      const label = /\b(?:accessibilityLabel|label)=/.test(tag[0]);
      if (!label) offenders.push(`${file}: ${tag[0].split('\n')[0].trim()}`);
    }
  }
  assert.deepEqual(offenders, [], `an icon-only control has no name: ${offenders.join(', ')}`);
});

test('an empty state pairs one glyph with the words that name it', () => {
  const panel = source('components/v4/index.tsx');
  assert.ok(/export function EmptyPanel\(\{[\s\S]*?\bicon,/.test(panel), 'EmptyPanel takes an icon');
  assert.ok(panel.includes('<Icon name={icon} size={iconSize.lg} color={colors.outline} />'));
  assert.ok(/aria-hidden[\s\S]{0,400}?<Icon name={icon}/.test(panel), 'the empty-state glyph is decoration');

  // Every empty state in the app passes one, so no two read alike.
  const users = [...sourcesUnder('app')].filter((file) => source(file).includes('<EmptyPanel'));
  assert.ok(users.length >= 5, `expected the app's empty states, found ${users.length}`);
  const missing = users.filter((file) => !/<EmptyPanel\s+[\s\S]{0,80}?icon=/.test(source(file)));
  assert.deepEqual(missing, [], `an empty state has no glyph: ${missing.join(', ')}`);
});

test('session controls keep their words and carry the glyph that means them', () => {
  const session = source('app/session.tsx');

  // Reveal, continue, check and close: the four controls a learner meets on
  // every card. Each keeps its label; the icon sits beside it.
  for (const [label, icon] of [
    ['Show answer', 'eye'],
    ['Continue', 'arrow-right'],
    ['Check answer', 'check'],
  ]) {
    assert.ok(
      new RegExp(`label="?\\{?[^>]*${label}[\\s\\S]{0,120}?icon="${icon}"|icon="${icon}"[\\s\\S]{0,120}?${label}`).test(session),
      `${label} should carry the ${icon} glyph`
    );
  }
  // A1: the exit control is named for its outcome, so the header has no single
  // "Close session" label to keep.
  for (const label of ['End practice', 'Pause review', 'Pause lesson']) {
    assert.ok(session.includes(label), `the exit control names ${label}`);
  }

  // Undo is icon plus word inside one labelled control, never a bare glyph.
  assert.ok(session.includes('accessibilityLabel="Undo last review"'));
  assert.ok(/name="arrow-u-up-left"[\s\S]{0,200}?Undo/.test(session), 'the undo glyph sits beside its word');

  // The feedback panel is an alert whose meaning is words first, and its two
  // outcomes are the pair Phosphor draws for them.
  assert.ok(session.includes("name={feedback.correct ? 'check-circle' : 'x-circle'}"));
  assert.ok(session.includes('accessibilityRole="alert"'));
});

test('the four rating tiles keep their words, their intervals and one glyph each', () => {
  const ratings = source('components/RatingButtons.tsx');
  const block = ratings.slice(ratings.indexOf('RATING_ICONS'));
  const keys = [...block.slice(0, block.indexOf('};')).matchAll(/^\s{2}(\d):/gm)].map((match) => match[1]);
  assert.deepEqual(keys, ['1', '2', '3', '4'], 'one glyph per rating');
  // Again, Hard, Good, Easy: the counter-clockwise arrow, the lightning, the
  // check and the star — the same four meanings the tiles state in words.
  const values = [...block.slice(0, block.indexOf('};')).matchAll(/:\s*'([a-z0-9-]+)'/g)].map((m) => m[1]);
  assert.deepEqual(values, ['arrow-counter-clockwise', 'lightning', 'check', 'star']);
  // The word and the preview are still the tile's identity and its accessible
  // name; the glyph is decoration on top of them.
  assert.ok(ratings.includes('RATING_LABELS[value]'));
  assert.ok(ratings.includes('`${RATING_LABELS[value]}${preview ? `, ${preview.label}` : \'\'}`'));
});

test('practice rows and notices carry a glyph that names the row', () => {
  const practice = source('app/(tabs)/practice.tsx');
  assert.ok(practice.includes('icon={MODE_ICONS[result.mode]}'), 'recent practice rows carry their mode glyph');
  // Each mode has its own meaning, and no two modes share a drawing.
  const modes = practice.slice(practice.indexOf('const MODE_ICONS'), practice.indexOf('};', practice.indexOf('const MODE_ICONS')));
  const glyphs = [...modes.matchAll(/:\s*'([a-z0-9-]+)'/g)].map((match) => match[1]);
  assert.equal(new Set(glyphs).size, glyphs.length, 'two practice modes share one glyph');

  const notice = source('components/StorageNotice.tsx');
  for (const kind of ['engine', 'trimmed', 'conflict', 'quota']) {
    assert.ok(notice.includes(`notice.kind === '${kind}'`), `the ${kind} notice has no glyph branch`);
  }
  assert.ok(notice.includes('aria-live="polite"'), 'a notice is announced as a sentence, not a glyph');

  const settings = source('app/settings/index.tsx');
  assert.ok(settings.includes('function NoticeLine('), 'settings notices share one glyph line');
  for (const icon of ['warning', 'warning-circle', 'info']) {
    assert.ok(settings.includes(`icon="${icon}"`), `the ${icon} notice glyph is missing`);
  }
});

test('the settings rows say the same thing the semantic map says', () => {
  const settings = source('app/settings/index.tsx');
  // Haptics, accessibility, speech, the scheduler, offline and the data moves:
  // one glyph per meaning, from the verified catalog.
  for (const [title, icon] of [
    ['Text-to-Speech', 'user-sound'],
    ['Haptic Feedback', 'vibrate'],
    ['Reduce motion', 'person-arms-spread'],
    ['Sound effects', 'speaker-high'],
    // The scheduler row is the engine fact now (WP-12): one engine, no switch.
    ['Engine', 'brain'],
    ['Offline & install', 'wifi-slash'],
    ['Export backup', 'upload-simple'],
    ['Restore backup', 'download-simple'],
  ]) {
    assert.ok(
      new RegExp(`icon="${icon}"[\\s\\S]{0,160}?title="${title}"|title="${title}"[\\s\\S]{0,160}?icon="${icon}"`).test(
        settings
      ),
      `${title} should carry the ${icon} glyph`
    );
  }

  const offline = source('app/settings/offline.tsx');
  for (const icon of ['share-network', 'arrow-square-out', 'hand-tap', 'seal-check', 'wifi-slash']) {
    assert.ok(offline.includes(`icon="${icon}"`), `the offline screen lost its ${icon} glyph`);
  }

  const tts = source('app/settings/tts.tsx');
  for (const icon of ['user-sound', 'speaker-high', 'play-circle', 'translate', 'headphones']) {
    assert.ok(tts.includes(`icon="${icon}"`), `the speech screen lost its ${icon} glyph`);
  }
});
