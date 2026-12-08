/**
 * Grammar engine — part of speech, inflections and target spans.
 *
 * The vocabulary card highlights the headword inside its own examples, in the
 * colour of the role the word plays *in that sentence*. Doing that with a
 * substring search is wrong in both directions: `art` would light up inside
 * `start`, and `work` would light up `working` without ever deciding whether the
 * sentence uses a verb or a noun. So the analysis happens in one place, on
 * tokens, with an inflection table and a context rule, and the result is a
 * character range that a test can prove points at a real word.
 *
 * Everything here is pure and deterministic: the same example and headword give
 * the same span on every device, in every locale, with no network and no AI call
 * at runtime. `scripts/enrich-vocab.mjs` runs this once, offline, and stores the
 * ranges in `data/englishVocab/grammar.ts`; the card reads the stored range and
 * falls back to computing it only when an entry has no stored metadata.
 */

export type GrammarRole =
  | 'verb'
  | 'noun'
  | 'adjective'
  | 'adverb'
  | 'preposition'
  | 'conjunction'
  | 'pronoun'
  | 'determiner'
  | 'interjection'
  | 'phrase'
  | 'other';

export const GRAMMAR_ROLES: readonly GrammarRole[] = [
  'verb',
  'noun',
  'adjective',
  'adverb',
  'preposition',
  'conjunction',
  'pronoun',
  'determiner',
  'interjection',
  'phrase',
  'other',
];

/** The badge label. Short enough for a pill beside a long headword. */
export const GRAMMAR_LABELS: Record<GrammarRole, string> = {
  verb: 'Verb',
  noun: 'Noun',
  adjective: 'Adjective',
  adverb: 'Adverb',
  preposition: 'Preposition',
  conjunction: 'Conjunction',
  pronoun: 'Pronoun',
  determiner: 'Determiner',
  interjection: 'Interjection',
  phrase: 'Phrase',
  other: 'Word',
};

export type WordToken = { text: string; start: number; end: number };

export type GrammarSpan = {
  /** Character offset of the first letter of the matched word. */
  start: number;
  /** Character offset just past its last letter. */
  end: number;
  role: GrammarRole;
};

export type ExampleAnalysis = GrammarSpan & { text: string };

/**
 * A token is a run of letters, marks and intra-word punctuation. Apostrophes and
 * hyphens stay inside the token so `don't` is one word and `well-known` is one
 * headword; everything else (digits, whitespace, punctuation) separates.
 */
/**
 * A token is a run of letters, marks and digits.
 *
 * A dot or an apostrophe stays inside it only when a letter follows, so an
 * abbreviation (`a.m.`, `p.m.`, `e.g.`) is one token while the full stop that
 * ends a sentence is a separator. `don't` is one word, `well-known` one headword.
 */
const TOKEN = /[\p{L}\p{M}\p{N}]+(?:[.'’\-][\p{L}\p{M}\p{N}]+)*/gu;

export function tokenize(text: string): WordToken[] {
  const tokens: WordToken[] = [];
  for (const match of text.matchAll(TOKEN)) {
    const value = match[0];
    const start = match.index ?? 0;
    tokens.push({ text: value, start, end: start + value.length });
  }
  return tokens;
}

const words = (value: string): string[] => value.trim().toLowerCase().split(/\s+/);

// ---- Closed classes ---------------------------------------------------------
// A closed-class word's role is lexical, not contextual: it has one job in every
// sentence it appears in. These lists are read by the badge *and* by the context
// rule below, so `that` can be a determiner in one example and a conjunction in
// another without the two disagreeing.

const PRONOUNS = new Set(
  words(`i me my mine myself you your yours yourself yourselves he him his himself
    she her hers herself it its itself we us our ours ourselves they them their
    theirs themselves who whom whose which what someone somebody something anyone
    anybody anything everyone everybody everything nobody nothing none this that
    these those one ones`)
);

const DETERMINERS = new Set(
  words(`a an the this that these those my your his her its our their some any
    every each no another either neither much many more most few little less least
    both all several enough such what which whose`)
);

const PREPOSITIONS = new Set(
  words(`about above across after against along among around as at before behind
    below beneath beside besides between beyond by despite down during except for
    from in inside into like near of off on onto out outside over past per since
    than through throughout till to toward towards under underneath until up upon
    via with within without`)
);

const CONJUNCTIONS = new Set(
  words(`and but or nor so yet for because although though while whereas if
    unless since whether either neither both plus`)
);

const INTERJECTIONS = new Set(
  words(`hi hello bye goodbye hey oh ah wow oops hooray yay ouch please thanks
    thank sorry yes yeah no okay ok hmm um well`)
);

/** Auxiliaries and modals: a following headword is a verb, not a noun. */
const AUXILIARIES = new Set(
  words(`am is are was were be been being have has had having do does did done
    can could will would shall should may might must ought`)
);

/**
 * Words that end in -ly but are not adverbs. Without this, "friendly" would be
 * coloured as an adverb and "daily" would be one in every sentence.
 */
const LY_EXCEPTIONS = new Set(
  words(`friendly lovely lonely lively silly ugly early daily weekly monthly
    yearly hourly costly likely unlikely deadly elderly holy jelly belly family
    apply reply supply imply comply multiply assembly anomaly italy
    only`)
);

const NOUN_SUFFIXES = [
  'tion',
  'sion',
  'ment',
  'ness',
  'ity',
  'ance',
  'ence',
  'ship',
  'hood',
  'ism',
  'dom',
  'ology',
  'graphy',
  'ist',
  'ee',
  'ery',
  'age',
  'ure',
];

const ADJECTIVE_SUFFIXES = ['ous', 'ful', 'less', 'ive', 'able', 'ible', 'ish', 'ic', 'ary', 'al', 'ent', 'ant'];
const VERB_SUFFIXES = ['ify', 'ise', 'ize'];

/** The role a word carries wherever it appears, or null for an open class. */
export function closedClassRole(headword: string): GrammarRole | null {
  const value = headword.trim().toLowerCase();
  if (!value) return null;
  const single = !value.includes(' ');
  // Multi-word entries are phrasal until the sentence says otherwise.
  if (!single) return null;
  // "no" and "yes" are interjections in this pack ("No, thank you."); the
  // determiner reading arrives from context, never from the headword alone.
  if (INTERJECTIONS.has(value) && !DETERMINERS.has(value)) return 'interjection';
  if (PRONOUNS.has(value)) return 'pronoun';
  if (DETERMINERS.has(value)) return 'determiner';
  if (PREPOSITIONS.has(value)) return 'preposition';
  if (CONJUNCTIONS.has(value)) return 'conjunction';
  if (AUXILIARIES.has(value)) return 'verb';
  return null;
}

/**
 * The roles a headword can plausibly take, most likely first.
 *
 * Suffixes are evidence, not proof; context breaks the tie. A word with no
 * suffix evidence is treated as a noun first because that is what most of the
 * pack is, and the sentence may promote it to a verb ("I work here").
 */
export function candidateRoles(headword: string): GrammarRole[] {
  const closed = closedClassRole(headword);
  if (closed) return [closed];
  const value = headword.trim().toLowerCase();
  if (value.includes(' ')) return ['phrase', 'verb', 'noun'];

  const roles: GrammarRole[] = [];
  if (value.endsWith('ly') && !LY_EXCEPTIONS.has(value) && value.length > 3) roles.push('adverb');

  // The longest matching suffix is the strongest evidence: "government" ends in
  // -ment (a noun) and also in -ent (an adjective spelling), and the four-letter
  // ending is the one that explains the word.
  const suffixes: { role: GrammarRole; length: number }[] = [];
  for (const suffix of VERB_SUFFIXES) {
    if (value.endsWith(suffix)) suffixes.push({ role: 'verb', length: suffix.length });
  }
  for (const suffix of ADJECTIVE_SUFFIXES) {
    if (value.endsWith(suffix) && value.length > suffix.length + 1) {
      suffixes.push({ role: 'adjective', length: suffix.length });
    }
  }
  for (const suffix of NOUN_SUFFIXES) {
    if (value.endsWith(suffix) && value.length > suffix.length + 1) {
      suffixes.push({ role: 'noun', length: suffix.length });
    }
  }
  suffixes.sort((a, b) => b.length - a.length);
  for (const suffix of suffixes) {
    if (!roles.includes(suffix.role)) roles.push(suffix.role);
  }

  if (!roles.includes('noun')) roles.push('noun');
  if (!roles.includes('verb')) roles.push('verb');
  return roles;
}

/** The badge's role: the strongest lexical reading of the headword itself. */
export function headwordRole(headword: string): GrammarRole {
  const closed = closedClassRole(headword);
  if (closed) return closed;
  if (headword.trim().includes(' ')) return 'phrase';
  return candidateRoles(headword)[0] ?? 'other';
}

// ---- Inflections ------------------------------------------------------------

/** Base form → past / past participle. Only verbs that cannot be predicted. */
const IRREGULAR_VERBS: Record<string, string[]> = {
  be: ['am', 'is', 'are', 'was', 'were', 'been', 'being'],
  become: ['became', 'becoming'],
  bend: ['bent', 'bending'],
  begin: ['began', 'begun', 'beginning'],
  break: ['broke', 'broken', 'breaking'],
  bring: ['brought', 'bringing'],
  build: ['built', 'building'],
  buy: ['bought', 'buying'],
  catch: ['caught', 'catching'],
  choose: ['chose', 'chosen', 'choosing'],
  come: ['came', 'coming'],
  cost: ['cost', 'costing'],
  cut: ['cut', 'cutting'],
  do: ['does', 'did', 'done', 'doing'],
  draw: ['drew', 'drawn', 'drawing'],
  drink: ['drank', 'drunk', 'drinking'],
  drive: ['drove', 'driven', 'driving'],
  eat: ['ate', 'eaten', 'eating'],
  fall: ['fell', 'fallen', 'falling'],
  feel: ['felt', 'feeling'],
  fight: ['fought', 'fighting'],
  find: ['found', 'finding'],
  fly: ['flies', 'flew', 'flown', 'flying'],
  forget: ['forgot', 'forgotten', 'forgetting'],
  forgive: ['forgave', 'forgiven', 'forgiving'],
  get: ['got', 'gotten', 'getting'],
  give: ['gave', 'given', 'giving'],
  go: ['goes', 'went', 'gone', 'going'],
  grow: ['grew', 'grown', 'growing'],
  have: ['has', 'had', 'having'],
  hear: ['heard', 'hearing'],
  hide: ['hid', 'hidden', 'hiding'],
  hit: ['hit', 'hitting'],
  hold: ['held', 'holding'],
  hurt: ['hurt', 'hurting'],
  keep: ['kept', 'keeping'],
  know: ['knew', 'known', 'knowing'],
  lead: ['led', 'leading'],
  leave: ['left', 'leaving'],
  lend: ['lent', 'lending'],
  let: ['let', 'letting'],
  lie: ['lay', 'lain', 'lying'],
  lose: ['lost', 'losing'],
  make: ['made', 'making'],
  mean: ['meant', 'meaning'],
  meet: ['met', 'meeting'],
  pay: ['paid', 'paying'],
  put: ['put', 'putting'],
  read: ['read', 'reading'],
  ride: ['rode', 'ridden', 'riding'],
  rise: ['rose', 'risen', 'rising'],
  run: ['ran', 'running'],
  say: ['said', 'saying'],
  see: ['saw', 'seen', 'seeing'],
  sell: ['sold', 'selling'],
  send: ['sent', 'sending'],
  set: ['set', 'setting'],
  shake: ['shook', 'shaken', 'shaking'],
  shoot: ['shot', 'shooting'],
  shut: ['shut', 'shutting'],
  sing: ['sang', 'sung', 'singing'],
  sit: ['sat', 'sitting'],
  sleep: ['slept', 'sleeping'],
  speak: ['spoke', 'spoken', 'speaking'],
  spend: ['spent', 'spending'],
  stand: ['stood', 'standing'],
  steal: ['stole', 'stolen', 'stealing'],
  strike: ['struck', 'striking'],
  swim: ['swam', 'swum', 'swimming'],
  take: ['took', 'taken', 'taking'],
  teach: ['taught', 'teaching'],
  tell: ['told', 'telling'],
  think: ['thought', 'thinking'],
  throw: ['threw', 'thrown', 'throwing'],
  understand: ['understood', 'understanding'],
  wake: ['woke', 'woken', 'waking'],
  wear: ['wore', 'worn', 'wearing'],
  win: ['won', 'winning'],
  write: ['wrote', 'written', 'writing'],
};

const IRREGULAR_PLURALS: Record<string, string[]> = {
  child: ['children'],
  person: ['people'],
  man: ['men'],
  woman: ['women'],
  foot: ['feet'],
  tooth: ['teeth'],
  goose: ['geese'],
  mouse: ['mice'],
  ox: ['oxen'],
  datum: ['data'],
  criterion: ['criteria'],
  phenomenon: ['phenomena'],
  analysis: ['analyses'],
  crisis: ['crises'],
  thesis: ['theses'],
  index: ['indices', 'indexes'],
  appendix: ['appendices'],
  leaf: ['leaves'],
  life: ['lives'],
  wife: ['wives'],
  knife: ['knives'],
  half: ['halves'],
  shelf: ['shelves'],
  wolf: ['wolves'],
  thief: ['thieves'],
  loaf: ['loaves'],
  calf: ['calves'],
  sheep: ['sheep'],
  fish: ['fish', 'fishes'],
  deer: ['deer'],
  series: ['series'],
  species: ['species'],
  aircraft: ['aircraft'],
  // Words the pack already stores in the plural: the singular is still a valid
  // mention, and `people`/`children` must keep matching themselves.
  people: ['people', 'person'],
  children: ['children', 'child'],
};

const IRREGULAR_ADJECTIVES: Record<string, string[]> = {
  good: ['better', 'best'],
  bad: ['worse', 'worst'],
  far: ['farther', 'farthest', 'further', 'furthest'],
  little: ['less', 'least'],
  many: ['more', 'most'],
  much: ['more', 'most'],
};

const isVowel = (value: string) => /[aeiou]/.test(value);

/** English doubling rule for a final consonant after one short vowel. */
function doublesFinal(value: string): boolean {
  if (value.length < 3) return false;
  const last = value.at(-1) ?? '';
  const before = value.at(-2) ?? '';
  const beforeThat = value.at(-3) ?? '';
  if (!/[bdgklmnprstvz]/.test(last)) return false;
  if (!isVowel(before)) return false;
  if (isVowel(beforeThat)) return false;
  return true;
}

function regularVerbs(base: string): string[] {
  const forms: string[] = [base];
  const endsWithE = base.endsWith('e');
  const consonantY = base.endsWith('y') && !isVowel(base.at(-2) ?? '');
  const sibilant = /(s|x|z|ch|sh|o)$/.test(base);
  const doubled = doublesFinal(base);
  const last = base.at(-1) ?? '';

  forms.push(consonantY ? `${base.slice(0, -1)}ies` : sibilant ? `${base}es` : `${base}s`);
  forms.push(consonantY ? `${base.slice(0, -1)}ied` : endsWithE ? `${base}d` : `${base}ed`);
  forms.push(endsWithE ? `${base.slice(0, -1)}ing` : `${base}ing`);
  // Both spellings of the doubled consonant are valid English: "traveled" and
  // "travelled", "canceled" and "cancelled". The pack contains both.
  if (doubled) {
    forms.push(`${base}${last}ed`, `${base}${last}ing`);
  }
  return [...new Set(forms)];
}

function regularNouns(base: string): string[] {
  const forms: string[] = [base];
  const consonantY = base.endsWith('y') && !isVowel(base.at(-2) ?? '');
  const fEnding = /(f|fe)$/.test(base);
  if (consonantY) forms.push(`${base.slice(0, -1)}ies`);
  else if (/(s|x|z|ch|sh)$/.test(base)) forms.push(`${base}es`);
  else if (fEnding) forms.push(`${base.replace(/fe?$/, 'ves')}`);
  else forms.push(`${base}s`);
  return [...new Set(forms)];
}

function regularAdjectives(base: string): string[] {
  const forms: string[] = [base];
  const consonantY = base.endsWith('y') && !isVowel(base.at(-2) ?? '');
  const endsWithE = base.endsWith('e');
  const comparative = consonantY
    ? `${base.slice(0, -1)}ier`
    : endsWithE
      ? `${base}r`
      : doublesFinal(base)
        ? `${base}${base.at(-1)}er`
        : `${base}er`;
  const superlative = consonantY
    ? `${base.slice(0, -1)}iest`
    : endsWithE
      ? `${base}st`
      : doublesFinal(base)
        ? `${base}${base.at(-1)}est`
        : `${base}est`;
  forms.push(comparative, superlative);
  return [...new Set(forms)];
}

/**
 * Every surface form of a headword that counts as a mention of it.
 *
 * A verb gets its third person, past and participle; a noun its plural; an
 * adjective its comparative and superlative. A multi-word entry keeps its tail
 * literal and inflects its head ("come from" → "came from"), which is how a
 * phrasal verb actually appears in a sentence.
 */
export function inflectionsOf(headword: string, role: GrammarRole = headwordRole(headword)): string[] {
  const value = headword.trim().toLowerCase();
  if (!value) return [];
  const parts = value.split(/\s+/);
  if (parts.length > 1) {
    const [head, ...rest] = parts;
    const tail = rest.join(' ');
    const heads = inflectionsOf(head, role === 'phrase' ? 'verb' : role);
    return [...new Set(heads.map((form) => `${form} ${tail}`))];
  }

  if (role === 'verb') {
    return [...new Set([value, ...(IRREGULAR_VERBS[value] ?? []), ...regularVerbs(value)])];
  }
  if (role === 'noun') {
    return [...new Set([value, ...(IRREGULAR_PLURALS[value] ?? []), ...regularNouns(value)])];
  }
  if (role === 'adjective') {
    return [...new Set([value, ...(IRREGULAR_ADJECTIVES[value] ?? []), ...regularAdjectives(value)])];
  }
  if (role === 'adverb') {
    return [...new Set([value, ...(IRREGULAR_ADJECTIVES[value] ?? [])])];
  }
  // Closed classes and unknown roles match themselves, plus a plural for the
  // determiners that take one ("this" → "these").
  if (value === 'this') return ['this', 'these'];
  if (value === 'that') return ['that', 'those'];
  return [value];
}

/**
 * Normalise a headword for matching.
 *
 * The pack spells entries with their dictionary punctuation: abbreviations keep
 * a trailing period ("Mr.", "a.m."), an interjection keeps its mark ("damn!",
 * "cheers!"), a question keeps its question mark ("How are you?"). None of that
 * punctuation is part of the token the sentence contains, so it is stripped from
 * the *end* only — `a.m` keeps its inner dot, which the tokenizer now preserves.
 */
function normalizeHeadword(headword: string): string {
  return headword
    .trim()
    .toLowerCase()
    .replace(/[\s.?!…,;:]+$/, '')
    .replace(/\s+/g, ' ');
}

/**
 * A gap the entry itself spells out: `no sooner ... than`, `would you like ...`.
 *
 * The ellipsis is the entry telling us its two halves are not adjacent in a real
 * sentence, so those two entries are matched as an anchored pair instead of a
 * contiguous phrase. Nothing else may use a gap: a phrasal verb takes one only
 * from the separable list below.
 */
const HEADWORD_GAP = /\s*(?:\.\.\.|…)\s*/;

/** How far apart the two halves of an ellipsis entry may sit. */
const MAX_HEADWORD_GAP = 8;

/** Forms for every candidate role, longest first so "came from" beats "come". */
function allForms(headword: string): { form: string; tokens: string[] }[] {
  const value = normalizeHeadword(headword);
  if (!value) return [];
  const roles = candidateRoles(value);
  const forms = new Set<string>();
  for (const role of roles) {
    for (const form of inflectionsOf(value, role)) forms.add(form);
  }
  // A headword's role in an example is not always its likely reading, so every
  // open-class inflection is a valid mention: "young" appears as "younger" in
  // the pack even though nothing in its spelling says "adjective".
  for (const role of ['verb', 'noun', 'adjective', 'adverb'] as const) {
    for (const form of inflectionsOf(value, role)) forms.add(form);
  }
  return [...forms]
    .map((form) => ({ form, tokens: form.split(/\s+/) }))
    .sort((a, b) => b.tokens.length - a.tokens.length || b.form.length - a.form.length);
}

/**
 * The one span in `text` that mentions `headword`, or null when it does not.
 *
 * Comparison is token by token, never on characters: `art` cannot match inside
 * `start`, and a hyphen or apostrophe inside a word keeps it a single token. The
 * first mention wins, which is the sentence's subject in every example the pack
 * contains.
 */
/**
 * Phrasal entries whose object sits between the verb and the particle.
 *
 * English does this only for a separable set — "let me know", "give it back",
 * "pick the children up" — and never for a prepositional verb like "look after"
 * or "come from". Listing them explicitly keeps the allowance from turning into
 * a wildcard that would match an unrelated pair of words across a sentence.
 */
const SEPARABLE_GAP = new Set<string>([
  'let know',
  'give back',
  'pick up',
  'turn on',
  'turn off',
  'put on',
  'try on',
  'cut off',
  'fill in',
  'keep on',
]);

/** How many tokens may sit between the verb and its particle. */
const MAX_SEPARABLE_GAP = 2;

export function findHeadwordSpan(
  text: string,
  headword: string
): { start: number; end: number; form: string } | null {
  const tokens = tokenize(text);
  if (tokens.length === 0) return null;
  const lowered = tokens.map((token) => token.text.toLowerCase());
  const normalized = normalizeHeadword(headword);

  // An entry that spells out its own gap ("no sooner ... than") is matched as a
  // prefix and a suffix around any run of words, and the span covers both ends:
  // the construction *is* the target, so highlighting only one half would lie.
  const gapParts = normalized.split(HEADWORD_GAP).filter((part) => part.length > 0);
  if (gapParts.length === 2) {
    const prefix = gapParts[0].split(/\s+/);
    const suffix = gapParts[1].split(/\s+/);
    for (let index = 0; index + prefix.length <= tokens.length; index += 1) {
      const head = prefix.every((wanted, offset) => lowered[index + offset] === wanted);
      if (!head) continue;
      const from = index + prefix.length;
      for (let gap = 0; gap <= MAX_HEADWORD_GAP; gap += 1) {
        const to = from + gap;
        if (to + suffix.length > tokens.length) break;
        const tailMatches = suffix.every((wanted, offset) => lowered[to + offset] === wanted);
        if (!tailMatches) continue;
        const last = to + suffix.length - 1;
        return {
          start: tokens[index].start,
          end: tokens[last].end,
          form: text.slice(tokens[index].start, tokens[last].end),
        };
      }
    }
    return null;
  }
  // Only a listed separable verb may accept an object between its parts, and
  // only one of two tokens wide: "let me know", not "let me ever know".
  const maxGap = SEPARABLE_GAP.has(normalized) ? MAX_SEPARABLE_GAP : 0;
  for (const candidate of allForms(headword)) {
    const size = candidate.tokens.length;
    if (size === 0 || size > tokens.length) continue;
    const gapLimit = size > 1 ? maxGap : 0;
    for (let index = 0; index < tokens.length; index += 1) {
      for (let gap = 0; gap <= gapLimit; gap += 1) {
        let matched = true;
        for (let offset = 0; offset < size; offset += 1) {
          const token = lowered[index + offset + (offset === 0 ? 0 : gap)] ?? '';
          const wanted = candidate.tokens[offset];
          // The last token may carry a possessive or a contraction: "Life's" is a
          // mention of "life", "He's" of "he". The apostrophe stays inside the
          // token, so this is an exact suffix rule, not a substring search.
          const possessive = offset === size - 1 && /^['’]s$/.test(token.slice(wanted.length));
          if (token !== wanted && !(possessive && token.startsWith(wanted))) {
            matched = false;
            break;
          }
        }
        if (!matched) continue;
        const lastIndex = index + size - 1 + gap;
        if (lastIndex >= tokens.length) continue;
        return {
          start: tokens[index].start,
          end: tokens[lastIndex].end,
          form: text.slice(tokens[index].start, tokens[lastIndex].end),
        };
      }
    }
  }
  return null;
}

// ---- Context ----------------------------------------------------------------

const MODALS = new Set(words('can could will would shall should may might must ought'));
const INTENSIFIERS = new Set(words('very really quite too so extremely rather fairly pretty'));
const SUBJECTS = new Set(words('i you he she we they it who'));

function roleFromContext(tokens: WordToken[], index: number, roles: GrammarRole[]): GrammarRole | null {
  const has = (role: GrammarRole) => roles.includes(role);
  const previous = tokens[index - 1]?.text.toLowerCase();
  const beforePrevious = tokens[index - 2]?.text.toLowerCase();
  const next = tokens[index + 1]?.text.toLowerCase();

  if (!previous) {
    // A sentence can open with a verb in the imperative ("Close the door").
    if (has('verb') && next) return 'verb';
    return null;
  }

  if (previous === 'to') return has('verb') ? 'verb' : null;
  if (MODALS.has(previous)) return has('verb') ? 'verb' : null;
  if (SUBJECTS.has(previous) && has('verb')) return 'verb';
  if (INTENSIFIERS.has(previous)) return has('adjective') ? 'adjective' : has('adverb') ? 'adverb' : null;
  if (PREPOSITIONS.has(previous) && has('noun')) return 'noun';
  if (DETERMINERS.has(previous) && has('noun')) return 'noun';
  if (AUXILIARIES.has(previous)) {
    // "is beautiful" is an adjective; "has finished" is a verb.
    if (has('adjective') && !has('verb')) return 'adjective';
    if (has('verb')) return 'verb';
    if (has('adjective')) return 'adjective';
  }
  if (beforePrevious && (DETERMINERS.has(beforePrevious) || INTENSIFIERS.has(beforePrevious)) && has('adjective')) {
    return 'adjective';
  }
  return null;
}

/**
 * Analyse one example: the span of the mention and the role it plays there.
 *
 * A headword can be a noun in one sentence and a verb in another ("I work here"
 * / "This work is hard"). The role is decided per sentence, so the two examples
 * of one card may be drawn in two colours; the badge keeps the headword's
 * lexical role.
 */
export function analyzeExample(text: string, headword: string): ExampleAnalysis | null {
  const found = findHeadwordSpan(text, headword);
  if (!found) return null;
  const tokens = tokenize(text);
  const index = tokens.findIndex((token) => token.start === found.start);
  if (index < 0) return null;
  const roles = candidateRoles(headword);
  const spanTokens = found.form.split(/\s+/).length;

  let role: GrammarRole | null = null;
  if (spanTokens > 1 && roles[0] === 'phrase') {
    // A multi-word entry is a phrase unless context proves it a verb phrase.
    role = roleFromContext(tokens, index, roles) ?? 'phrase';
  } else {
    role = roleFromContext(tokens, index, roles) ?? roles[0] ?? 'other';
  }
  if (!GRAMMAR_ROLES.includes(role)) role = 'other';
  return { start: found.start, end: found.end, role, text: text.slice(found.start, found.end) };
}

export type HighlightSegment = { text: string; role: GrammarRole | null };

/** Split an example into plain and coloured runs for rendering. */
export function highlightSegments(text: string, span: GrammarSpan | null): HighlightSegment[] {
  if (!span || span.start < 0 || span.end > text.length || span.end <= span.start) {
    return [{ text, role: null }];
  }
  const segments: HighlightSegment[] = [];
  if (span.start > 0) segments.push({ text: text.slice(0, span.start), role: null });
  segments.push({ text: text.slice(span.start, span.end), role: span.role });
  if (span.end < text.length) segments.push({ text: text.slice(span.end), role: null });
  return segments;
}
