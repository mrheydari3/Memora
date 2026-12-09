/**
 * The app's spelling rule, as data.
 *
 * Default: British-based European English, in the European Commission's house
 * style (`English Style Guide`, August 2025, §3): follow standard Irish/British
 * usage, use `-ise` and not `-ize`, and use the `-yse` forms. The American form
 * is an accepted variant that is recorded on the entry and never displayed.
 *
 * This table is the rule the content is measured against. `grammar.test.ts`
 * scans every headword and every sentence for the American column and fails on a
 * hit, so a future edit cannot quietly reintroduce one.
 *
 * Two groups are deliberately absent, because the pair depends on the sense and
 * a text rule would get them wrong:
 *
 *   - `check` / `cheque`, `practice` / `practise`, `draft` / `draught`,
 *     `meter` / `metre`, `story` / `storey`, `tire` / `tyre`, `license` /
 *     `licence` — each is decided per card in `./patch.ts`;
 *   - `program` and `disk`, which the European Commission's guide accepts as
 *     normal British usage in information technology. They stay allowed, and
 *     `ALLOWED_AMERICAN` names them so the exception is auditable.
 */

/** One entry's correction: a British headword, its American variant, its sentences. */
export type SpellingPatch = {
  /** The British headword that replaces the generated front. */
  headword?: string;
  /** The American form the card used, kept as a recorded variant. */
  variants?: string[];
  /** The card's sentences in order, when one of them used the American form. */
  examples?: string[];
};

/**
 * British form → the American forms it replaces. Every inflection and derivation
 * that appears in the pack is listed separately, because `-ise` does not produce
 * `-izes` by rule and a wrong guess is worse than a missing row.
 */
export const SPELLING_VARIANTS: ReadonlyArray<readonly [string, string]> = [
  ['colour', 'color'],
  ['colours', 'colors'],
  ['coloured', 'colored'],
  ['colourful', 'colorful'],
  ['colouring', 'coloring'],
  ['favour', 'favor'],
  ['favours', 'favors'],
  ['favoured', 'favored'],
  ['favouring', 'favoring'],
  ['favourable', 'favorable'],
  ['favourite', 'favorite'],
  ['favourites', 'favorites'],
  ['flavour', 'flavor'],
  ['flavours', 'flavors'],
  ['flavoured', 'flavored'],
  ['flavouring', 'flavoring'],
  ['flavourful', 'flavorful'],
  ['honour', 'honor'],
  ['honours', 'honors'],
  ['honoured', 'honored'],
  ['honouring', 'honoring'],
  ['honourable', 'honorable'],
  ['honourably', 'honorably'],
  ['humour', 'humor'],
  ['humours', 'humors'],
  ['labour', 'labor'],
  ['labours', 'labors'],
  ['labouring', 'laboring'],
  ['labourer', 'laborer'],
  ['neighbour', 'neighbor'],
  ['neighbours', 'neighbors'],
  ['neighbouring', 'neighboring'],
  ['neighbourhood', 'neighborhood'],
  ['neighbourhoods', 'neighborhoods'],
  ['behaviour', 'behavior'],
  ['behaviours', 'behaviors'],
  ['behavioural', 'behavioral'],
  ['harbour', 'harbor'],
  ['harbours', 'harbors'],
  ['rumour', 'rumor'],
  ['rumours', 'rumors'],
  ['armour', 'armor'],
  ['saviour', 'savior'],
  ['endeavour', 'endeavor'],
  ['endeavours', 'endeavors'],
  ['odour', 'odor'],
  ['splendour', 'splendor'],
  ['tumour', 'tumor'],
  ['centre', 'center'],
  ['centres', 'centers'],
  ['centred', 'centered'],
  ['centring', 'centering'],
  ['theatre', 'theater'],
  ['theatres', 'theaters'],
  ['litre', 'liter'],
  ['litres', 'liters'],
  ['fibre', 'fiber'],
  ['fibres', 'fibers'],
  ['calibre', 'caliber'],
  ['sombre', 'somber'],
  ['spectre', 'specter'],
  ['catalogue', 'catalog'],
  ['catalogues', 'catalogs'],
  ['organise', 'organize'],
  ['organises', 'organizes'],
  ['organised', 'organized'],
  ['organising', 'organizing'],
  ['organisation', 'organization'],
  ['organisations', 'organizations'],
  ['realise', 'realize'],
  ['realises', 'realizes'],
  ['realised', 'realized'],
  ['realising', 'realizing'],
  ['realisation', 'realization'],
  ['recognise', 'recognize'],
  ['recognises', 'recognizes'],
  ['recognised', 'recognized'],
  ['recognising', 'recognizing'],
  ['apologise', 'apologize'],
  ['apologises', 'apologizes'],
  ['apologised', 'apologized'],
  ['apologising', 'apologizing'],
  ['criticise', 'criticize'],
  ['criticises', 'criticizes'],
  ['criticised', 'criticized'],
  ['criticising', 'criticizing'],
  ['emphasise', 'emphasize'],
  ['emphasises', 'emphasizes'],
  ['emphasised', 'emphasized'],
  ['emphasising', 'emphasizing'],
  ['analyse', 'analyze'],
  ['analyses', 'analyzes'],
  ['analysed', 'analyzed'],
  ['analysing', 'analyzing'],
  ['memorise', 'memorize'],
  ['memorised', 'memorized'],
  ['summarise', 'summarize'],
  ['summarises', 'summarizes'],
  ['summarised', 'summarized'],
  ['specialise', 'specialize'],
  ['specialises', 'specializes'],
  ['specialised', 'specialized'],
  ['specialising', 'specializing'],
  ['utilise', 'utilize'],
  ['utilised', 'utilized'],
  ['authorise', 'authorize'],
  ['authorises', 'authorizes'],
  ['authorised', 'authorized'],
  ['authorising', 'authorizing'],
  ['authorisation', 'authorization'],
  ['prioritise', 'prioritize'],
  ['prioritises', 'prioritizes'],
  ['prioritised', 'prioritized'],
  ['standardise', 'standardize'],
  ['standardised', 'standardized'],
  ['socialise', 'socialize'],
  ['socialises', 'socializes'],
  ['socialised', 'socialized'],
  ['modernise', 'modernize'],
  ['modernised', 'modernized'],
  ['legalise', 'legalize'],
  ['legalised', 'legalized'],
  ['minimise', 'minimize'],
  ['minimises', 'minimizes'],
  ['minimised', 'minimized'],
  ['maximise', 'maximize'],
  ['maximised', 'maximized'],
  ['optimise', 'optimize'],
  ['optimised', 'optimized'],
  ['generalise', 'generalize'],
  ['generalises', 'generalizes'],
  ['generalised', 'generalized'],
  ['categorise', 'categorize'],
  ['categorised', 'categorized'],
  ['characterise', 'characterize'],
  ['characterised', 'characterized'],
  ['mobilise', 'mobilize'],
  ['mobilised', 'mobilized'],
  ['organisational', 'organizational'],
  ['stabilise', 'stabilize'],
  ['stabilised', 'stabilized'],
  ['defence', 'defense'],
  ['defences', 'defenses'],
  ['offence', 'offense'],
  ['offences', 'offenses'],
  ['travelling', 'traveling'],
  ['travelled', 'traveled'],
  ['traveller', 'traveler'],
  ['travellers', 'travelers'],
  ['cancelled', 'canceled'],
  ['cancelling', 'canceling'],
  ['modelled', 'modeled'],
  ['modelling', 'modeling'],
  ['labelled', 'labeled'],
  ['labelling', 'labeling'],
  ['signalled', 'signaled'],
  ['signalling', 'signaling'],
  ['levelled', 'leveled'],
  ['levelling', 'leveling'],
  ['marvellous', 'marvelous'],
  ['jewellery', 'jewelry'],
  ['counsellor', 'counselor'],
  ['counselling', 'counseling'],
  ['fulfil', 'fulfill'],
  ['fulfilment', 'fulfillment'],
  ['skilful', 'skillful'],
  ['skilfully', 'skillfully'],
  ['wilful', 'willful'],
  ['grey', 'gray'],
  ['greys', 'grays'],
  ['aluminium', 'aluminum'],
  ['aeroplane', 'airplane'],
  ['aeroplanes', 'airplanes'],
  ['moustache', 'mustache'],
  ['pyjamas', 'pajamas'],
  ['plough', 'plow'],
  ['mould', 'mold'],
  ['mouldy', 'moldy'],
  ['sulphur', 'sulfur'],
  ['ageing', 'aging'],
  ['cosy', 'cozy'],
  ['axe', 'ax'],
  ['maths', 'math'],
  ['mum', 'mom'],
  ['omelette', 'omelet'],
  ['civilisation', 'civilization'],
  ['civilisations', 'civilizations'],
  ['disorganised', 'disorganized'],
  ['generalisation', 'generalization'],
  ['generalisations', 'generalizations'],
  ['globalisation', 'globalization'],
  ['industrialisation', 'industrialization'],
  ['industrialised', 'industrialized'],
  ['mesmerised', 'mesmerized'],
  ['privatise', 'privatize'],
  ['privatised', 'privatized'],
  ['reorganisation', 'reorganization'],
  ['reorganise', 'reorganize'],
  ['reorganised', 'reorganized'],
  ['socialising', 'socializing'],
  ['endeavoured', 'endeavored'],
  ['endeavouring', 'endeavoring'],
  ['glamour', 'glamor'],
  ['greyish', 'grayish'],
];

/** American form → the British form the rule requires. */
export const BRITISH_FORM: ReadonlyMap<string, string> = new Map(
  SPELLING_VARIANTS.map(([british, american]) => [american.toLowerCase(), british])
);

/**
 * American-looking words that are correct British usage in this sense, as the
 * European Commission's guide states for `program` and `disk` in computing.
 */
export const ALLOWED_AMERICAN: readonly string[] = ['program', 'disk'];

const FORM = new RegExp(
  `(?<![A-Za-z])(${
    [...BRITISH_FORM.keys()]
      .sort((a, b) => b.length - a.length)
      .join('|')
  })(?![A-Za-z])`,
  'gi'
);

/** Every American form in a text, lower-cased, in order of appearance. */
export function findAmericanForms(text: string): string[] {
  const found: string[] = [];
  for (const match of text.matchAll(FORM)) {
    const form = match[1].toLowerCase();
    if (!found.includes(form)) found.push(form);
  }
  return found;
}

/** The British spelling for one American form, or `undefined` when none applies. */
export function britishFor(american: string): string | undefined {
  return BRITISH_FORM.get(american.toLowerCase());
}

/** True when a text carries no American form the rule covers. */
export function isEuropeanSpelling(text: string): boolean {
  return findAmericanForms(text).length === 0;
}
