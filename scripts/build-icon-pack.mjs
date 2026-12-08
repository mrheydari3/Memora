/**
 * Build the vendored Phosphor pack.
 *
 * Reads the registry, takes the official artwork for every registered name out
 * of `@phosphor-icons/core`, and writes `components/icons/phosphor.ts`.
 *
 * Nothing is redrawn, rescaled or "improved": the generator copies each `<path>`
 * `d` attribute character for character. It exists for three reasons only:
 *
 *   1. **Only what the app draws ships.** A full catalogue import is ~9,000
 *      files; the registry names about seventy glyphs, and those are what the
 *      bundle carries.
 *   2. **The four layers are taken from the right files.** Phosphor's duotone is
 *      its own drawing, not the Regular path behind a wash: the front layer is
 *      inset so the secondary shape reads as a second tone rather than as a
 *      halo. The generator keeps the duotone back and front layers from the
 *      duotone file, the Regular geometry from the Regular file and the solid
 *      geometry from the Fill file, and refuses to emit anything if one of them
 *      is missing or is not on the 256-unit grid.
 *   3. **The version is pinned and recorded.** `PHOSPHOR_VERSION` is written into
 *      the output and checked against the installed package, so the commit that
 *      carries the artwork also carries the release it came from.
 *
 * Run: npm run build:icons
 */
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const PACKAGE = join(ROOT, 'node_modules', '@phosphor-icons', 'core');
const OUT = join(ROOT, 'components', 'icons', 'phosphor.ts');
const REGISTRY = join(ROOT, 'components', 'icons', 'registry.ts');

function read(path) {
  return readFileSync(path, 'utf8');
}

/** The registry's names, in file order. */
function registryNames() {
  const text = read(REGISTRY);
  const start = text.indexOf('export const ICON_NAMES');
  if (start < 0) throw new Error('registry.ts no longer exports ICON_NAMES');
  const block = text.slice(start, text.indexOf('] as const;', start));
  return [...block.matchAll(/'([a-z][a-z0-9-]*)'/g)].map((match) => match[1]);
}

/**
 * The `d` attributes of one SVG, in document order, split by layer.
 *
 * Phosphor's duotone file carries the secondary shape (the one marked
 * `opacity="0.2"`) followed by that weight's own front layer. Everything is a
 * `<path>`: the set uses no circles, rects or strokes, so a `d` list is the
 * complete geometry.
 */
function paths(svg, file) {
  if (!/viewBox="0 0 256 256"/.test(svg)) throw new Error(`${file}: not on the 256-unit grid`);
  if (/<(?:circle|rect|line|polyline|polygon|ellipse)\b/.test(svg)) {
    throw new Error(`${file}: geometry is not path-only`);
  }
  const found = [...svg.matchAll(/<path\b([^>]*)\/?>/g)].map((match) => ({
    attributes: match[1],
    d: /d="([^"]+)"/.exec(match[1])?.[1],
  }));
  if (found.some((path) => !path.d)) throw new Error(`${file}: a path has no d attribute`);
  if (found.length === 0) throw new Error(`${file}: no paths`);
  return found.map(({ attributes, d }) => ({
    d,
    secondary: /opacity="0\.2"/.test(attributes),
  }));
}

const version = JSON.parse(read(join(PACKAGE, 'package.json'))).version;
const names = registryNames();
const artwork = {};
const problems = [];

for (const name of names) {
  const duotoneFile = join(PACKAGE, 'assets', 'duotone', `${name}-duotone.svg`);
  const regularFile = join(PACKAGE, 'assets', 'regular', `${name}.svg`);
  const fillFile = join(PACKAGE, 'assets', 'fill', `${name}-fill.svg`);

  let duotone;
  let regular;
  let fill;
  try {
    duotone = paths(read(duotoneFile), duotoneFile);
    regular = paths(read(regularFile), regularFile);
    fill = paths(read(fillFile), fillFile);
  } catch (error) {
    problems.push(`${name}: ${error.message}`);
    continue;
  }

  const secondary = duotone.filter((path) => path.secondary).map((path) => path.d);
  const front = duotone.filter((path) => !path.secondary).map((path) => path.d);
  const regularPaths = regular.map((path) => path.d);
  const solid = fill.map((path) => path.d);

  if (secondary.length === 0) problems.push(`${name}: duotone file has no secondary shape`);
  if (front.length === 0) problems.push(`${name}: duotone file has no front layer`);
  if (regularPaths.length === 0) problems.push(`${name}: regular file has no geometry`);
  if (solid.length === 0) problems.push(`${name}: fill file has no geometry`);

  artwork[name] = { secondary, duotone: front, regular: regularPaths, solid };
}

if (problems.length > 0) {
  console.error(`Phosphor pack: ${problems.length} problem(s)\n${problems.join('\n')}`);
  process.exit(1);
}

/** One line per path keeps the diff readable when a weight changes upstream. */
const list = (values, indent) =>
  `[\n${values.map((value) => `${indent}  '${value}',`).join('\n')}\n${indent}]`;

const body = names
  .map(
    (name) =>
      `  '${name}': {\n` +
      `    secondary: ${list(artwork[name].secondary, '    ')},\n` +
      `    duotone: ${list(artwork[name].duotone, '    ')},\n` +
      `    regular: ${list(artwork[name].regular, '    ')},\n` +
      `    solid: ${list(artwork[name].solid, '    ')},\n` +
      `  },`
  )
  .join('\n');

const output = `/**
 * GENERATED FILE — do not edit by hand. Regenerate with \`npm run build:icons\`.
 *
 * Artwork: Phosphor Icons, \`@phosphor-icons/core@${version}\`, MIT.
 * https://phosphoricons.com · https://github.com/phosphor-icons/core
 * The licence and the attribution travel beside this file in
 * \`LICENSE-phosphor.md\`; nothing here is fetched at runtime.
 *
 * Every \`d\` below is the official path data, copied character for character
 * from \`assets/duotone/<name>-duotone.svg\`, \`assets/regular/<name>.svg\` and
 * \`assets/fill/<name>-fill.svg\`. The duotone file carries two layers and both
 * are kept: \`secondary\` is the shape upstream marks \`opacity="0.2"\`, and
 * \`duotone\` is that weight's own front drawing — inset from the Regular path on
 * purpose, so the second tone reads beside it instead of behind a halo. The app
 * paints the secondary layer with a theme token rather than the glyph tint, so
 * it never inherits a wash that contradicts the text next to it.
 *
 * Coordinates stay on Phosphor's own 256-unit grid. \`components/icons/pack.tsx\`
 * renders them through a single \`scale(${24 / 256})\` group inside a 24-unit viewBox,
 * which is the app's icon grid — the artwork itself is never rescaled or
 * rewritten here.
 */
import type { IconName } from './registry';

/** The upstream release this artwork was taken from. */
export const PHOSPHOR_VERSION = '${version}';

/** Phosphor's design grid, in the units the paths below are written in. */
export const SOURCE_GRID = 256;

/** The app's icon grid: one 24-unit box for every glyph. */
export const ICON_GRID = 24;

/** 24 ÷ 256. Exact in binary floating point, so no path lands off-pixel. */
export const GRID_SCALE = ${24 / 256};

export type PhosphorArtwork = {
  /** The duotone back layer, painted with the theme's second tone. */
  secondary: readonly string[];
  /** The duotone front layer: upstream's own inset drawing for this weight. */
  duotone: readonly string[];
  /** The Regular weight's geometry. */
  regular: readonly string[];
  /** The Fill weight's geometry. */
  solid: readonly string[];
};

/** One entry per registered name; \`Record<IconName, …>\` makes parity a type error. */
export const PHOSPHOR_DATA: Record<IconName, PhosphorArtwork> = {
${body}
};

/**
 * A fingerprint of the vendored geometry, so a test can prove the committed file
 * is the file the generator produced from the pinned release.
 */
export const PHOSPHOR_FINGERPRINT = '${createHash('sha256')
  .update(JSON.stringify(artwork))
  .digest('hex')
  .slice(0, 16)}';
`;

writeFileSync(OUT, output);
console.log(
  `Phosphor pack: ${names.length} glyphs × 3 weights from @phosphor-icons/core@${version} → components/icons/phosphor.ts`
);
