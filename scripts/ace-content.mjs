/**
 * Adaptive Cache Engine — the static vocabulary the app can fetch.
 *
 * Pure planning plus one writer. `buildContentPlan` turns the pack into files
 * and a manifest; the CLI writes them into `dist/content/v2`. Tests call the
 * same functions, so the shape they check is the shape that ships.
 *
 * Rules this file exists to enforce:
 *   - one card is the entry, both example sentences, and the stored span of
 *     each sentence — nothing is regenerated here;
 *   - ids are frozen: `en-<level>-<nnnn>`, dense, unique, never renumbered, so a
 *     resource keeps pointing at the same records for ever;
 *   - every file is content-addressed: its name carries the first twelve hex
 *     digits of its own SHA-256, and the manifest carries the full hash.
 *
 * Nothing here reads the network, a database or a clock, so two builds of the
 * same content produce byte-identical files.
 */
import { createHash } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

/**
 * The manifest schema and the URL space. Both moved to 2 in R3 with the pack
 * rebuild: the ids changed, so a v1 resource names cards that no longer exist.
 * A new namespace is what keeps a cached v1 manifest unreachable.
 */
export const CONTENT_SCHEMA = 2;
/** Where the files live under the site root. */
export const CONTENT_ROOT = '/content/v2';
/** Cards per resource: two lessons, so no lesson ever spans two requests. */
export const CARDS_PER_RESOURCE = 24;
/** The manifest is the only stable URL in the family. */
export const MANIFEST_PATH = `${CONTENT_ROOT}/manifest.json`;

export const LEVEL_CODES = ['a1', 'a2', 'b1', 'b2', 'c1'];
const CARD_ID = /^en-(a1|a2|b1|b2|c1)-(\d{4})$/;

export function sha256Hex(value) {
  return createHash('sha256').update(value).digest('hex');
}

/**
 * One delivered card.
 *
 * `examples` holds the sentences the card shows, primary first; `spans[i]` is
 * the stored range of the headword in `examples[i]`, copied from
 * `data/englishVocab/grammar.ts` — never recomputed, so the highlight is the
 * same offline, online or delivered.
 */
export function deliveredCard(entry, grammar) {
  const examples = [];
  if (typeof entry.example === 'string' && entry.example.trim()) examples.push(entry.example);
  for (const extra of entry.examples ?? []) {
    if (examples.length >= 2) break;
    if (typeof extra === 'string' && extra.trim()) examples.push(extra);
  }
  const stored = Array.isArray(grammar?.spans) ? grammar.spans : [];
  const spans = examples.map((_, index) => {
    const span = stored[index];
    return span && typeof span.pos === 'string'
      ? { pos: span.pos, start: span.start, end: span.end }
      : null;
  });
  return {
    id: entry.id,
    level: String(entry.level).toLowerCase(),
    en: entry.en,
    fa: entry.fa,
    examples,
    spans,
  };
}

function fail(message) {
  throw new Error(`vocabulary content: ${message}`);
}

/**
 * Group one level's cards into resources and check the id contract.
 *
 * A gap, a duplicate or a foreign id stops the build: the id is the address of
 * every learning record in every install, so shipping a broken set would be
 * worse than shipping nothing.
 */
function planLevel(cards, cardSize) {
  const level = cards[0]?.level;
  if (!LEVEL_CODES.includes(level)) fail(`unknown level ${JSON.stringify(level)}`);
  const seen = new Set();
  cards.forEach((card, index) => {
    const match = CARD_ID.exec(card.id);
    if (!match) fail(`card id ${JSON.stringify(card.id)} does not match en-<level>-<nnnn>`);
    if (match[1] !== level) fail(`card ${card.id} is filed under level ${level}`);
    if (Number(match[2]) !== index + 1) {
      fail(`level ${level} ids are not dense: expected number ${index + 1}, found ${match[2]}`);
    }
    if (seen.has(card.id)) fail(`duplicate card id ${card.id}`);
    seen.add(card.id);
  });

  const resources = [];
  for (let start = 0; start < cards.length; start += cardSize) {
    const slice = cards.slice(start, start + cardSize);
    resources.push({
      from: start + 1,
      to: start + slice.length,
      cards: slice,
    });
  }
  return { level, cards, resources };
}

function resourceFile(level, from, to, cards) {
  const payload = { schema: CONTENT_SCHEMA, level, from, to, cards };
  const body = JSON.stringify(payload);
  const sha256 = sha256Hex(body);
  const name = `${String(from).padStart(4, '0')}-${String(to).padStart(4, '0')}-${sha256.slice(0, 12)}.json`;
  return {
    path: `${CONTENT_ROOT}/${level}/${name}`,
    body,
    sha256,
    bytes: Buffer.byteLength(body),
    from,
    to,
    cards: cards.length,
  };
}

function packFile(level, cards) {
  const from = 1;
  const to = cards.length;
  const payload = { schema: CONTENT_SCHEMA, level, from, to, cards };
  const body = JSON.stringify(payload);
  const sha256 = sha256Hex(body);
  const name = `all-${String(to).padStart(4, '0')}-${sha256.slice(0, 12)}.json`;
  return {
    path: `${CONTENT_ROOT}/${level}/${name}`,
    body,
    sha256,
    bytes: Buffer.byteLength(body),
    from,
    to,
    cards: cards.length,
  };
}

/**
 * The whole plan: every file and the manifest that names them.
 *
 * `cards` must be in curriculum order (A1 → C1, ids ascending). The returned
 * `manifest` has no timestamp, so the same content always gives the same bytes
 * and the same hash; that is what makes a resource safe to cache for a year.
 */
export function buildContentPlan(cards, { cardSize = CARDS_PER_RESOURCE } = {}) {
  if (!Number.isInteger(cardSize) || cardSize < 1) fail('cardSize must be a positive integer');
  const byLevel = new Map(LEVEL_CODES.map((code) => [code, []]));
  for (const card of cards) {
    const bucket = byLevel.get(card.level);
    if (!bucket) fail(`card ${card.id} has unknown level ${JSON.stringify(card.level)}`);
    bucket.push(card);
  }

  const files = [];
  const levels = [];
  for (const code of LEVEL_CODES) {
    const levelCards = byLevel.get(code) ?? [];
    if (levelCards.length === 0) fail(`level ${code} has no cards`);
    const planned = planLevel(levelCards, cardSize);
    const resources = planned.resources.map((resource) => {
      const file = resourceFile(code, resource.from, resource.to, resource.cards);
      files.push(file);
      return {
        path: file.path,
        from: file.from,
        to: file.to,
        cards: file.cards,
        bytes: file.bytes,
        sha256: file.sha256,
      };
    });
    const packFileEntry = packFile(code, planned.cards);
    files.push(packFileEntry);
    levels.push({
      code,
      cards: planned.cards.length,
      resources,
      pack: {
        path: packFileEntry.path,
        from: packFileEntry.from,
        to: packFileEntry.to,
        cards: packFileEntry.cards,
        bytes: packFileEntry.bytes,
        sha256: packFileEntry.sha256,
      },
    });
  }

  // The pack hash covers every resource and the level pack, so one changed card
  // changes it — and a manifest is therefore not reusable across content edits.
  const pack = sha256Hex(
    levels
      .map((level) =>
        [level.code, ...level.resources.map((resource) => resource.sha256), level.pack.sha256].join(
          ':'
        )
      )
      .join('|')
  );

  const manifest = {
    schema: CONTENT_SCHEMA,
    cardSize,
    pack,
    levels,
  };
  const manifestBody = JSON.stringify(manifest);
  files.push({
    path: MANIFEST_PATH,
    body: manifestBody,
    sha256: sha256Hex(manifestBody),
    bytes: Buffer.byteLength(manifestBody),
  });

  return { manifest, files };
}

/** Write a plan under `dist`, creating directories as needed. */
export function writeContentPlan(distDirectory, plan) {
  for (const file of plan.files) {
    const target = join(distDirectory, file.path.replace(/^\//, ''));
    mkdirSync(dirname(target), { recursive: true });
    writeFileSync(target, file.body);
  }
  return plan.files.length;
}
