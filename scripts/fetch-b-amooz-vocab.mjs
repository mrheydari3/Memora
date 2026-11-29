#!/usr/bin/env node
/**
 * Build the English CEFR vocabulary modules from b-amooz.
 *
 * Source pages
 *   https://lang.b-amooz.com/en/vocabulary/levels          — the five level categories
 *   .../categories/<id>/<slug>                             — a level's lesson cards
 *   .../subcategories/<id>/lesson-<n>                      — word, IPA, Persian gloss
 *   https://dic.b-amooz.com/en/dictionary/w?word=<word>    — example sentence (no IPA field in the app)
 *
 * The list pages carry no examples, so a second request per unique word fetches
 * the dictionary page and keeps its first example sentence. Both page shapes are
 * pinned below; a lesson that parses fewer entries than the page advertises
 * fails the run instead of quietly shipping a short deck.
 *
 * Politeness: three sockets, 300 ms between requests per socket, three attempts
 * with exponential backoff. Lesson HTML and per-word example results are cached
 * under scripts/.cache/b-amooz (gitignored), so an interrupted run resumes.
 *
 * Usage
 *   node scripts/fetch-b-amooz-vocab.mjs                    # all levels, with examples
 *   node scripts/fetch-b-amooz-vocab.mjs --levels=a1        # one level
 *   node scripts/fetch-b-amooz-vocab.mjs --no-examples      # glosses only (fast)
 */

import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const OUT_DIR = join(ROOT, 'data/englishVocab');
const CACHE_DIR = join(ROOT, 'scripts/.cache/b-amooz');
const REPORT_PATH = join(ROOT, 'artifacts/english-cefr-report.json');

const HEADERS = {
  'user-agent':
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120 Safari/537.36',
  'accept-language': 'en,fa;q=0.8',
};

const LEVELS = [
  { code: 'a1', label: 'A1', category: 'https://lang.b-amooz.com/en/vocabulary/categories/270/a1-level-vocabulary' },
  { code: 'a2', label: 'A2', category: 'https://lang.b-amooz.com/en/vocabulary/categories/284/a2-level-vocabulary' },
  { code: 'b1', label: 'B1', category: 'https://lang.b-amooz.com/en/vocabulary/categories/287/b1-level-vocabulary' },
  { code: 'b2', label: 'B2', category: 'https://lang.b-amooz.com/en/vocabulary/categories/288/b2-level-vocabulary' },
  { code: 'c1', label: 'C1', category: 'https://lang.b-amooz.com/en/vocabulary/categories/289/c1-level-vocabulary' },
];

// ---- arguments --------------------------------------------------------------

const args = new Map(
  process.argv.slice(2).map((arg) => {
    const [key, value] = arg.replace(/^--/, '').split('=');
    return [key, value ?? '1'];
  })
);

const requested = (args.get('levels') ?? LEVELS.map((level) => level.code).join(','))
  .split(',')
  .map((value) => value.trim().toLowerCase())
  .filter(Boolean);
const withExamples = args.get('no-examples') !== '1';
const CONCURRENCY = Number(args.get('concurrency') ?? 3);
const DELAY_MS = Number(args.get('delay') ?? 300);

const unknown = requested.filter((code) => !LEVELS.some((level) => level.code === code));
if (unknown.length > 0) {
  console.error(`Unknown level(s): ${unknown.join(', ')}. Use ${LEVELS.map((l) => l.code).join(',')}.`);
  process.exit(2);
}

// ---- helpers ----------------------------------------------------------------

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const ENTITIES = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
  zwnj: '\u200c',
};

function decodeEntities(value) {
  return value
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => String.fromCodePoint(Number.parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, dec) => String.fromCodePoint(Number(dec)))
    .replace(/&([a-z]+);/gi, (match, name) => ENTITIES[name.toLowerCase()] ?? match);
}

/** Tags out, entities decoded, all whitespace runs collapsed to one space. */
function cleanText(value) {
  return decodeEntities(value.replace(/<[^>]*>/g, ' '))
    .replace(/\s+/g, ' ')
    .trim();
}

function dictionaryUrl(word) {
  return `https://dic.b-amooz.com/en/dictionary/w?word=${encodeURIComponent(word)}`;
}

function cachePath(kind, key) {
  const hash = createHash('sha1').update(key).digest('hex').slice(0, 16);
  return join(CACHE_DIR, kind, `${hash}.txt`);
}

function readCache(kind, key) {
  const path = cachePath(kind, key);
  return existsSync(path) ? readFileSync(path, 'utf8') : null;
}

function writeCache(kind, key, body) {
  const path = cachePath(kind, key);
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, body);
}

const cacheHits = { lessons: 0, examples: 0 };

async function fetchPage(url, { attempts = 3, timeoutMs = 25_000 } = {}) {
  let lastError = 'unknown';
  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const response = await fetch(url, {
        headers: HEADERS,
        redirect: 'follow',
        signal: controller.signal,
      });
      if (!response.ok) {
        lastError = `HTTP ${response.status}`;
        // A 404/410 will not improve by retrying; throttling and 5xx will.
        if (response.status !== 429 && response.status < 500) {
          return { ok: false, error: lastError };
        }
        await sleep(800 * 2 ** attempt);
        continue;
      }
      return { ok: true, body: await response.text() };
    } catch (error) {
      lastError = error instanceof Error ? error.message : String(error);
      await sleep(800 * 2 ** attempt);
    } finally {
      clearTimeout(timer);
    }
  }
  return { ok: false, error: lastError };
}

/** Run `worker` over `items` with a fixed number of sockets and a per-socket pause. */
async function mapPool(items, worker) {
  const results = new Array(items.length);
  let cursor = 0;
  let done = 0;
  const runner = async () => {
    while (cursor < items.length) {
      const index = cursor;
      cursor += 1;
      results[index] = await worker(items[index], index);
      done += 1;
      if (done % 100 === 0 || done === items.length) {
        process.stdout.write(`    ${done}/${items.length}\r`);
      }
      if (cursor < items.length) await sleep(DELAY_MS);
    }
  };
  await Promise.all(
    Array.from({ length: Math.min(CONCURRENCY, items.length) || 1 }, runner)
  );
  process.stdout.write(`    ${items.length}/${items.length}\n`);
  return results;
}

// ---- parsers ----------------------------------------------------------------

/**
 * A level page is one card per lesson:
 *   <div class="faded-card …"> … تعداد لغات: 33 … <a href="…/subcategories/3027/lesson-3">
 */
function parseCategory(html) {
  const lessons = [];
  for (const card of html.split('<div class="faded-card').slice(1)) {
    const link = card.match(
      /href="(https:\/\/lang\.b-amooz\.com\/en\/vocabulary\/subcategories\/(\d+)\/lesson-(\d+))"/
    );
    if (!link) continue;
    const announced = card.match(/تعداد لغات:\s*(\d+)/);
    lessons.push({
      url: link[1],
      subId: link[2],
      lesson: Number(link[3]),
      announced: announced ? Number(announced[1]) : null,
    });
  }
  return lessons;
}

/**
 * A lesson page is a list of:
 *   <li class="list-group-item …">
 *     <a href="…/dictionary/w?word=hi">…<span class="font-weight-bold"> hi </span></a>
 *     <small class="text-muted">/hɑɪ/</small>
 *     <div class="flex-fill dl-dir"> سلام </div>
 */
function parseLesson(html) {
  const entries = [];
  for (const match of html.matchAll(/<li class="list-group-item[^"]*"[\s\S]*?<\/li>/g)) {
    const block = match[0];
    const word = block.match(/<span class="font-weight-bold">\s*([\s\S]*?)\s*<\/span>/);
    const gloss = block.match(/<div class="flex-fill dl-dir">\s*([\s\S]*?)\s*<\/div>/);
    if (!word || !gloss) continue;
    const front = cleanText(word[1]);
    const back = cleanText(gloss[1]);
    if (!front || !back) continue;
    entries.push({ front, back, source: dictionaryUrl(front) });
  }
  return entries;
}

/**
 * The dictionary page's first example pair:
 *   <div class="col-12 example-box"><span class="m-0">1.Hi guys!<span class="tts-readable"></span></span></div>
 */
function parseExample(html) {
  const match = html.match(
    /<div class="col-12 example-box">[\s\S]*?<span class="m-0">([\s\S]*?)<\/span>/
  );
  if (!match) return null;
  const text = cleanText(match[1]).replace(/^\d+\s*\.\s*/, '').trim();
  return text.length > 0 ? text : null;
}

// ---- generation -------------------------------------------------------------

function quote(value) {
  return JSON.stringify(value);
}

function emitModule(level, entries) {
  const lines = entries.map((entry, index) => {
    const id = `en-${level}-${String(index + 1).padStart(4, '0')}`;
    const fields = [`id: ${quote(id)}`, `front: ${quote(entry.front)}`, `back: ${quote(entry.back)}`];
    if (entry.example) fields.push(`example: ${quote(entry.example)}`);
    return `  { ${fields.join(', ')} },`;
  });
  return [
    '// Auto-generated by scripts/fetch-b-amooz-vocab.mjs — do not edit by hand.',
    `// English ${level.toUpperCase()} vocabulary, Persian glosses and examples from b-amooz`,
    '// (lang.b-amooz.com wordlists, dic.b-amooz.com examples).',
    'type VocabEntry = { id: string; front: string; back: string; example?: string };',
    '',
    `export const ${level}Vocab: VocabEntry[] = [`,
    ...lines,
    '];',
    '',
  ].join('\n');
}

function normalizeWord(value) {
  return value.toLowerCase().replace(/\s+/g, ' ').trim();
}

async function main() {
  const report = { generatedAt: new Date().toISOString(), levels: {}, failures: [] };
  const seen = new Set();
  const totalStart = Date.now();

  for (const level of LEVELS.filter((entry) => requested.includes(entry.code))) {
    const levelStart = Date.now();
    console.log(`\n${level.label} — ${level.category}`);

    const categoryCache = readCache('categories', level.category);
    let categoryHtml = categoryCache;
    if (categoryHtml) {
      cacheHits.lessons += 1;
    } else {
      const page = await fetchPage(level.category);
      if (!page.ok) throw new Error(`${level.label}: category page failed (${page.error})`);
      categoryHtml = page.body;
      writeCache('categories', level.category, categoryHtml);
    }

    const lessons = parseCategory(categoryHtml);
    const announced = lessons.reduce((sum, lesson) => sum + (lesson.announced ?? 0), 0);
    console.log(`  ${lessons.length} lessons, ${announced} words announced`);

    const raw = await mapPool(lessons, async (lesson) => {
      const cached = readCache('lessons', lesson.url);
      let html = cached;
      if (html) {
        cacheHits.lessons += 1;
      } else {
        const page = await fetchPage(lesson.url);
        if (!page.ok) {
          report.failures.push({ level: level.code, lesson: lesson.lesson, error: page.error });
          return { lesson, entries: [], error: page.error };
        }
        html = page.body;
        writeCache('lessons', lesson.url, html);
      }
      const entries = parseLesson(html);
      if (lesson.announced !== null && entries.length < lesson.announced) {
        throw new Error(
          `lesson ${lesson.lesson} parsed ${entries.length} of ${lesson.announced} advertised words`
        );
      }
      return { lesson, entries };
    });

    const flat = raw.flatMap((result) => result.entries);
    const deduped = [];
    let duplicates = 0;
    for (const entry of flat) {
      const key = normalizeWord(entry.front);
      if (seen.has(key)) {
        duplicates += 1;
        continue;
      }
      seen.add(key);
      deduped.push(entry);
    }

    let examples = 0;
    if (withExamples) {
      console.log(`  fetching ${deduped.length} dictionary pages for examples…`);
      await mapPool(deduped, async (entry) => {
        const cached = readCache('examples', normalizeWord(entry.front));
        if (cached !== null) {
          cacheHits.examples += 1;
          try {
            const value = JSON.parse(cached);
            if (value.example) {
              entry.example = value.example;
              examples += 1;
            }
          } catch {
            // A malformed cache entry is treated as "no example".
          }
          return;
        }
        const page = await fetchPage(entry.source, { attempts: 3, timeoutMs: 20_000 });
        const example = page.ok ? parseExample(page.body) : null;
        if (example) {
          entry.example = example;
          examples += 1;
        }
        writeCache(
          'examples',
          normalizeWord(entry.front),
          JSON.stringify({ example: example ?? null })
        );
      });
    }

    writeCache('categories', level.category, categoryHtml);
    const output = emitModule(level.code, deduped);
    const target = join(OUT_DIR, `${level.code}.ts`);
    mkdirSync(dirname(target), { recursive: true });
    writeFileSync(target, output);

    const seconds = Math.round((Date.now() - levelStart) / 1000);
    report.levels[level.code] = {
      lessons: lessons.length,
      announced,
      parsed: flat.length,
      kept: deduped.length,
      duplicates,
      examples,
      exampleCoverage: deduped.length === 0 ? 0 : Number((examples / deduped.length).toFixed(3)),
      bytes: output.length,
      seconds,
    };
    console.log(
      `  kept ${deduped.length} (${duplicates} duplicate) · ${examples} examples ` +
        `(${Math.round((examples / Math.max(deduped.length, 1)) * 100)}%) · ${seconds}s`
    );
    if (report.failures.some((failure) => failure.level === level.code)) {
      console.log(
        `  ${report.failures.filter((failure) => failure.level === level.code).length} lesson(s) failed`
      );
    }
  }

  report.cache = cacheHits;
  report.seconds = Math.round((Date.now() - totalStart) / 1000);

  // Merge into any earlier report, so running one level at a time still leaves
  // a single record of everything the tree holds.
  const previous = existsSync(REPORT_PATH)
    ? JSON.parse(readFileSync(REPORT_PATH, 'utf8'))
    : null;
  const merged = {
    ...previous,
    ...report,
    levels: { ...(previous?.levels ?? {}), ...report.levels },
    failures: [...(previous?.failures ?? []), ...report.failures],
  };
  mkdirSync(dirname(REPORT_PATH), { recursive: true });
  writeFileSync(REPORT_PATH, `${JSON.stringify(merged, null, 2)}\n`);

  console.log('\n— summary —');
  for (const [code, stats] of Object.entries(merged.levels)) {
    console.log(
      `${code.toUpperCase()}: ${stats.kept}/${stats.announced} words · ` +
        `${stats.examples} examples (${Math.round(stats.exampleCoverage * 100)}%) · ` +
        `${stats.lessons} lessons · ${(stats.bytes / 1024).toFixed(0)} KiB`
    );
  }
  const kept = Object.values(merged.levels).reduce((sum, level) => sum + level.kept, 0);
  const announced = Object.values(merged.levels).reduce((sum, level) => sum + level.announced, 0);
  console.log(
    `TOTAL: ${kept} cards / ${announced} advertised · ${merged.failures.length} failed lesson(s) · ` +
      `${report.seconds}s · report: ${REPORT_PATH}`
  );
  if (merged.failures.length > 0) process.exitCode = 1;
}

main().catch((error) => {
  console.error(`\nFAILED: ${error instanceof Error ? error.message : String(error)}`);
  process.exitCode = 1;
});
