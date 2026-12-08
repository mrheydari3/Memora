/**
 * Icon usage — the rules every icon in the app has to keep.
 *
 * The animated icon mode is gone and the set is used in more places, so this
 * pins the two things that make an icon safe to add:
 *
 *   1. **A glyph never carries an action on its own.** Every icon is decoration
 *      (hidden from assistive tech by `components/Icon.tsx`) inside a control
 *      whose accessible name is words, or beside text that says the same thing.
 *   2. **One set.** `MaterialIcons` through `components/Icon.tsx`, at a token
 *      size, in a token colour — no second library, no emoji, no drawing.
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

test('there is one icon set, drawn through one component', () => {
  const files = [...sourcesUnder('app'), ...sourcesUnder('components')];

  // The icon font is gone: the pack replaced it, and nothing may reach back.
  const directImports = files.filter((file) => /@expo\/vector-icons/.test(source(file)));
  assert.deepEqual(directImports, [], 'an icon-font import came back');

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
});

test('an empty state pairs one glyph with the words that name it', () => {
  const panel = source('components/v4/index.tsx');
  assert.ok(/export function EmptyPanel\(\{[\s\S]*?\bicon,/.test(panel), 'EmptyPanel takes an icon');
  assert.ok(panel.includes('<MaterialIcons name={icon} size={iconSize.lg} color={colors.outline} />'));
  assert.ok(/aria-hidden[\s\S]{0,400}?<MaterialIcons name={icon}/.test(panel), 'the empty-state glyph is decoration');

  // Every empty state in the app passes one, so no two read alike.
  const users = [...sourcesUnder('app')].filter((file) => source(file).includes('<EmptyPanel'));
  assert.ok(users.length >= 5, `expected the app's empty states, found ${users.length}`);
  const missing = users.filter((file) => !/<EmptyPanel\s+[\s\S]{0,80}?icon=/.test(source(file)));
  assert.deepEqual(missing, [], `an empty state has no glyph: ${missing.join(', ')}`);
});

test('session controls keep their words and gain a glyph', () => {
  const session = source('app/session.tsx');

  // Reveal, continue, check and close: the four controls a learner meets on
  // every card. Each keeps its label; the icon is added beside it.
  for (const [label, icon] of [
    ['Show answer', 'visibility'],
    ['Continue', 'arrow-forward'],
    ['Check answer', 'check'],
  ]) {
    assert.ok(
      new RegExp(`label="?\\{?[^>]*${label}[\\s\\S]{0,120}?icon="${icon}"|icon="${icon}"[\\s\\S]{0,120}?${label}`).test(session),
      `${label} should carry the ${icon} glyph`
    );
  }
  assert.ok(session.includes('label="Close session"'), 'Close keeps its accessible name');

  // Undo is icon plus word inside one labelled control, never a bare glyph.
  assert.ok(session.includes('accessibilityLabel="Undo last review"'));
  assert.ok(/name="undo"[\s\S]{0,200}?Undo/.test(session), 'the undo glyph sits beside its word');

  // The feedback panel is an alert whose meaning is words first.
  assert.ok(session.includes("name={feedback.correct ? 'check-circle' : 'error-outline'}"));
  assert.ok(session.includes('accessibilityRole="alert"'));
});

test('the four rating tiles keep their words, their intervals and add a glyph each', () => {
  const ratings = source('components/RatingButtons.tsx');
  const block = ratings.slice(ratings.indexOf('RATING_ICONS'));
  const keys = [...block.slice(0, block.indexOf('};')).matchAll(/^\s{2}(\d):/gm)].map((match) => match[1]);
  assert.deepEqual(keys, ['1', '2', '3', '4'], 'one glyph per rating');
  // The word and the preview are still the tile's identity and its accessible
  // name; the glyph is decoration on top of them.
  assert.ok(ratings.includes('RATING_LABELS[value]'));
  assert.ok(ratings.includes('`${RATING_LABELS[value]}${preview ? `, ${preview.label}` : \'\'}`'));
});

test('practice rows and notices carry a glyph that names the row', () => {
  const practice = source('app/(tabs)/practice.tsx');
  assert.ok(practice.includes('icon={MODE_ICONS[result.mode]}'), 'recent practice rows carry their mode glyph');

  const notice = source('components/StorageNotice.tsx');
  for (const kind of ['engine', 'trimmed', 'conflict', 'quota']) {
    assert.ok(notice.includes(`notice.kind === '${kind}'`), `the ${kind} notice has no glyph branch`);
  }
  assert.ok(notice.includes('aria-live="polite"'), 'a notice is announced as a sentence, not a glyph');

  const settings = source('app/settings/index.tsx');
  assert.ok(settings.includes('function NoticeLine('), 'settings notices share one glyph line');
  for (const icon of ['warning', 'error-outline', 'info-outline']) {
    assert.ok(settings.includes(`icon="${icon}"`), `the ${icon} notice glyph is missing`);
  }
});
