/**
 * The packed span format for the vocabulary card.
 *
 * A card highlights the headword in each of its two examples, in the colour of
 * the role the word plays *there*. The stored form of that is one role and one
 * character range per example, and it used to be written as an object literal
 * per card — 783 KB of source, 66 KB of it after gzip, for 5,746 cards.
 *
 * This module is the other end of a smaller form. One entry packs to a string
 * like `n46,49 v0,3`: a role letter and `start,end` per example, examples
 * separated by a space, and cards separated by `|` inside one string per level.
 * The decoder rebuilds exactly the object the renderer reads, so no consumer
 * changes: `spans[i]` is example `i`, and `pos`/`start`/`end` mirror `spans[0]`
 * for the badge.
 *
 * A row holds only its spans. It used to mirror `spans[0]` as `pos`/`start`/`end`
 * so the badge could read one role without indexing; that copy could disagree
 * with the span it mirrored, and every reader can index the array instead. One
 * span per example is now the whole row.
 *
 * The letters are a table, not a guess: `ROLE_CODES` is checked against
 * `GRAMMAR_ROLES` by the codec test, so a role cannot be added without a code,
 * and `decodeGrammar` throws on a letter it does not know rather than shipping a
 * silently wrong colour.
 *
 * The round trip is guarded from both sides: the codec test packs and unpacks
 * every shipped entry, and `grammar.test.ts` re-derives every span from its own
 * sentence with the grammar engine and fails on any drift.
 */
import type { GrammarRole } from '../../services/engines/grammar';

export type StoredSpan = { pos: GrammarRole; start: number; end: number };

/** The stored row: one span per example, in order. Nothing is mirrored. */
export type StoredGrammar = { spans: StoredSpan[] };

/** One letter per role. The first letter is not unique, so some are mnemonic. */
export const ROLE_CODES: Readonly<Record<GrammarRole, string>> = {
  noun: 'n',
  verb: 'v',
  adjective: 'a',
  adverb: 'r',
  preposition: 'p',
  conjunction: 'c',
  pronoun: 'o',
  determiner: 'e',
  interjection: 'i',
  phrase: 's',
  other: 'x',
};

const ROLE_BY_CODE = new Map<string, GrammarRole>(
  (Object.keys(ROLE_CODES) as GrammarRole[]).map((role) => [ROLE_CODES[role], role])
);

/** The row for a card no example could be found for: no span, no colour. */
const NO_SPAN: StoredGrammar = { spans: [] };

/** Unpack one card's string, e.g. `n46,49 v0,3`, into the row the card reads. */
export function decodeGrammar(packed: string): StoredGrammar {
  const text = packed.trim();
  if (text.length === 0) return { ...NO_SPAN, spans: [] };
  return { spans: text.split(' ').map(decodeSpan) };
}

function decodeSpan(token: string): StoredSpan {
  const pos = ROLE_BY_CODE.get(token.slice(0, 1));
  if (!pos) throw new Error(`grammarPack: unknown role code in ${JSON.stringify(token)}`);
  const [start, end] = token.slice(1).split(',').map(Number);
  if (!Number.isInteger(start) || !Number.isInteger(end) || start < 0 || end <= start) {
    throw new Error(`grammarPack: bad range in ${JSON.stringify(token)}`);
  }
  return { pos, start, end };
}

/** Pack one row into the string form; the inverse of `decodeGrammar`. */
export function encodeGrammar(row: StoredGrammar): string {
  return row.spans.map(encodeSpan).join(' ');
}

function encodeSpan(span: StoredSpan): string {
  const code = ROLE_CODES[span.pos];
  if (!code) throw new Error(`grammarPack: role ${String(span.pos)} has no code`);
  return `${code}${span.start},${span.end}`;
}

/** Pack a whole level: one string, cards in curriculum order, separated by `|`. */
export function encodeLevel(rows: readonly StoredGrammar[]): string {
  return rows.map(encodeGrammar).join('|');
}
