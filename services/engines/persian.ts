/**
 * Persian and English text handling for dictionary search.
 *
 * Persian input arrives with several visually identical characters: Arabic yeh
 * (ي U+064A) versus Persian yeh (ی U+06CC), Arabic kaf (ك U+0643) versus Persian
 * keheh (ک U+06A9), alef with hamza, Arabic-Indic digits, tatweel, harakat and
 * zero-width non-joiners. Two strings a reader considers identical must match,
 * but the curriculum text itself is never rewritten — normalization produces a
 * separate search key.
 */

/** Characters that must fold to their Persian form for matching. */
const FOLD: Record<string, string> = {
  '\u064A': '\u06CC', // ي -> ی
  '\u0649': '\u06CC', // ى -> ی
  '\u0643': '\u06A9', // ك -> ک
  '\u0623': '\u0627', // أ -> ا
  '\u0625': '\u0627', // إ -> ا
  '\u0622': '\u0627', // آ -> ا
  '\u0629': '\u0647', // ة -> ه
  '\u06C0': '\u0647', // ۀ -> ه
};

/** Zero-width marks: ZWNJ, ZWJ, LRM, RLM, BOM. */
const ZERO_WIDTH = /[\u200B-\u200F\u202A-\u202E\u2060\uFEFF]/g;
/** Arabic harakat, Quranic marks and tatweel have no role in an answer key. */
const DIACRITICS = /[\u064B-\u065F\u0670\u06D6-\u06ED\u0640]/g;
const ARABIC_INDIC = /[\u0660-\u0669]/g;
const EXTENDED_ARABIC_INDIC = /[\u06F0-\u06F9]/g;

function foldArabicDigits(value: string): string {
  return value
    .replace(ARABIC_INDIC, (digit) => String(digit.charCodeAt(0) - 0x0660))
    .replace(EXTENDED_ARABIC_INDIC, (digit) => String(digit.charCodeAt(0) - 0x06f0));
}

/** A Persian search key: folded letters, no marks, single spaces, lowercase. */
export function normalizeFa(value: string): string {
  let out = foldArabicDigits(value.normalize('NFKC'));
  out = out.replace(ZERO_WIDTH, '').replace(DIACRITICS, '');
  out = out.replace(/[\u064A\u0649\u0643\u0623\u0625\u0622\u0629\u06C0]/g, (ch) => FOLD[ch] ?? ch);
  return out.replace(/\s+/g, ' ').trim().toLowerCase();
}

/** An English search key: case, diacritics, punctuation and spacing folded. */
export function normalizeEn(value: string): string {
  return value
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[’']/g, "'")
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

export type SearchableWord = {
  id: string;
  en: string;
  fa: string;
  level: string;
  example?: string;
};

export type SearchHit<T extends SearchableWord> = {
  word: T;
  /** 0 = exact headword, 1 = prefix, 2 = contains, 3 = Persian match. */
  rank: number;
  field: 'en' | 'fa' | 'example';
};

/**
 * Search the bundled curriculum offline.
 *
 * Ranking is exact → prefix → contains for English, then Persian matches. A
 * prefix hit is what a learner typing "tra" expects to see first; a Persian
 * hit is never buried under unrelated English contains-matches.
 */
export function searchCurriculum<T extends SearchableWord>(
  words: readonly T[],
  query: string,
  limit = 60
): SearchHit<T>[] {
  const raw = query.trim();
  if (raw.length === 0) return [];
  const en = normalizeEn(raw);
  const fa = normalizeFa(raw);
  const hasLatin = /[a-z]/i.test(raw);
  const hasPersian = /[\u0600-\u06FF]/.test(raw);

  const hits: SearchHit<T>[] = [];
  for (const word of words) {
    const enKey = normalizeEn(word.en);
    const faKey = normalizeFa(word.fa);

    let rank = 99;
    let field: SearchHit<T>['field'] = 'en';

    if (hasLatin && enKey === en) {
      rank = 0;
      field = 'en';
    } else if (hasLatin && enKey.startsWith(en)) {
      rank = 1;
      field = 'en';
    } else if (hasLatin && enKey.includes(en)) {
      rank = 2;
      field = 'en';
    } else if (hasPersian && faKey === fa) {
      rank = 3;
      field = 'fa';
    } else if (hasPersian && faKey.includes(fa)) {
      rank = 4;
      field = 'fa';
    } else if (hasLatin && word.example && normalizeEn(word.example).includes(en)) {
      rank = 5;
      field = 'example';
    }

    if (rank < 99) hits.push({ word, rank, field });
  }

  hits.sort((a, b) => {
    if (a.rank !== b.rank) return a.rank - b.rank;
    if (a.word.en.length !== b.word.en.length) return a.word.en.length - b.word.en.length;
    return a.word.en.localeCompare(b.word.en);
  });

  return hits.slice(0, limit);
}

/** Persian-script answers use the same folding as every other Persian match. */
const PERSIAN_SCRIPT = /[\u0600-\u06FF]/;

/** Compare a typed answer with the expected word, tolerantly. */
export function answerMatches(typed: string, expected: string): boolean {
  if (PERSIAN_SCRIPT.test(expected) || PERSIAN_SCRIPT.test(typed)) {
    return normalizeFa(typed) === normalizeFa(expected);
  }
  return normalizeEn(typed) === normalizeEn(expected);
}
