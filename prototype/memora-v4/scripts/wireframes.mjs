#!/usr/bin/env node
/**
 * Wireframe generator.
 *
 * Produces one annotated low-fidelity SVG per screen at three widths, plus an
 * index page. The layouts are authored here as region lists so a reviewer can
 * read the structure without the visual design getting in the way.
 */

import { mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const outDir = join(root, 'wireframes');

const INK = '#0d1117';
const PAPER = '#f6f7f9';
const LINE = '#c3c9d4';
const FILL = '#e8ebf1';
const FILL_STRONG = '#d6dbe4';
const ACCENT = '#4f6ef7';
const MUTED = '#6b7280';

const screens = [
  {
    id: 'onboarding',
    title: 'Onboarding — step 1 to 5',
    note: 'Brand, three promises, then level → goal → pronunciation → first lesson. Every optional step has a skip.',
    sections: [
      { label: 'Brand + step counter (1 of 5)', h: 40 },
      { label: 'Progress segments', h: 10 },
      { label: 'Headline + subhead', h: 96, kind: 'text' },
      { label: 'Three value rows', h: 150, kind: 'list' },
      { label: 'Primary CTA — Get started', h: 52, kind: 'cta' },
      { label: 'Privacy line', h: 18, kind: 'caption' },
    ],
  },
  {
    id: 'home',
    title: 'Home',
    note: 'The recommendation rule list decides one primary card; everything below is secondary.',
    sections: [
      { label: 'App bar — greeting · streak · prototype tools', h: 52, kind: 'bar' },
      { label: 'Recommendation card — resume / overdue / due / new', h: 168, kind: 'scene' },
      { label: 'Today: due · new left · minutes', h: 88, kind: 'strip' },
      { label: 'Continue the path — next lesson, level chips', h: 150 },
      { label: 'Quick practice — 3 tiles', h: 116, kind: 'tiles' },
      { label: 'Weekly activity', h: 120, kind: 'chart' },
    ],
  },
  {
    id: 'learn',
    title: 'Learn — path',
    note: 'Five levels, each with 12 units. Locked units are shown as locked, not hidden.',
    sections: [
      { label: 'App bar — Learn · level filter', h: 52, kind: 'bar' },
      { label: 'Level summary — A1 progress ring', h: 140, kind: 'scene' },
      { label: 'Level tabs A1 → C1', h: 44, kind: 'tabs' },
      { label: 'Unit rows — 12 per level, state badges', h: 340, kind: 'list' },
    ],
  },
  {
    id: 'level',
    title: 'Learn — level detail',
    note: 'Unit list with completion state, plus the level promise and total counts.',
    sections: [
      { label: 'App bar — back · A1', h: 52, kind: 'bar' },
      { label: 'Level header — name, blurb, progress', h: 132, kind: 'scene' },
      { label: 'Stats strip — words · lessons · done', h: 84, kind: 'strip' },
      { label: 'Unit rows with lesson counts', h: 330, kind: 'list' },
    ],
  },
  {
    id: 'unit',
    title: 'Learn — unit detail',
    note: 'Three lessons per unit. Completed lessons show their result, the next one is highlighted.',
    sections: [
      { label: 'App bar — back · unit title', h: 52, kind: 'bar' },
      { label: 'Unit header + word range', h: 120, kind: 'scene' },
      { label: 'Lesson rows — 3, with state', h: 200, kind: 'list' },
      { label: 'Unit word list preview', h: 150 },
    ],
  },
  {
    id: 'lesson-overview',
    title: 'Learn — lesson overview',
    note: 'What is inside, how long it takes, and a single start affordance.',
    sections: [
      { label: 'App bar — back · lesson', h: 52, kind: 'bar' },
      { label: 'Lesson header — 12 words, ~4 min', h: 136, kind: 'scene' },
      { label: 'Structure — 12 intros + 12 recalls', h: 76, kind: 'strip' },
      { label: 'Word preview chips', h: 130 },
      { label: 'Start lesson — sticky CTA', h: 52, kind: 'cta' },
    ],
  },
  {
    id: 'session-intro',
    title: 'Session — introduction step',
    note: 'One word at a time: English headword, Persian gloss, example, audio. Progress is per completed step.',
    sections: [
      { label: 'Session bar — close · step 1 of 24 · progress', h: 56, kind: 'bar' },
      { label: 'Level badge + word', h: 120, kind: 'text' },
      { label: 'Persian gloss (RTL)', h: 64, kind: 'rtl' },
      { label: 'Example sentence', h: 74 },
      { label: 'Audio + bookmark', h: 48, kind: 'tiles' },
      { label: 'Continue — fixed', h: 56, kind: 'cta' },
    ],
  },
  {
    id: 'session-recall',
    title: 'Session — recall step',
    note: 'Four options with Persian text in RTL cells. Answer state is announced, then explained.',
    sections: [
      { label: 'Session bar — step 13 of 24', h: 56, kind: 'bar' },
      { label: 'Prompt — Choose the meaning', h: 96, kind: 'text' },
      { label: 'Word + audio', h: 84 },
      { label: 'Option 1', h: 56, kind: 'option' },
      { label: 'Option 2', h: 56, kind: 'option' },
      { label: 'Option 3', h: 56, kind: 'option' },
      { label: 'Option 4', h: 56, kind: 'option' },
      { label: 'Keyboard hint', h: 20, kind: 'caption' },
    ],
  },
  {
    id: 'session-feedback',
    title: 'Session — corrective feedback',
    note: 'Feedback appears before advancing, names the right answer, and never auto-advances.',
    sections: [
      { label: 'Session bar — step 13 of 24', h: 56, kind: 'bar' },
      { label: 'Prompt + word', h: 150 },
      { label: 'Chosen option — wrong state', h: 56, kind: 'option' },
      { label: 'Correct option — highlighted', h: 56, kind: 'option' },
      { label: 'Feedback strip — correct answer + Persian', h: 96, kind: 'feedback' },
      { label: 'Continue', h: 56, kind: 'cta' },
    ],
  },
  {
    id: 'session-review',
    title: 'Session — scheduled review',
    note: 'Reveal, then four FSRS ratings with real interval previews and an undo affordance.',
    sections: [
      { label: 'Session bar — close · undo', h: 56, kind: 'bar' },
      { label: 'Due count + word', h: 150, kind: 'text' },
      { label: 'Reveal answer — CTA', h: 56, kind: 'cta' },
      { label: 'Answer + example', h: 120, kind: 'rtl' },
      { label: 'Four rating keys with intervals', h: 76, kind: 'tiles' },
    ],
  },
  {
    id: 'results',
    title: 'Session results',
    note: 'Measured counts only. Next-step affordances differ for lesson, review and practice.',
    sections: [
      { label: 'Result header — ring + title', h: 170, kind: 'scene' },
      { label: 'Correct · accuracy · duration', h: 84, kind: 'strip' },
      { label: 'Words to revisit', h: 130, kind: 'list' },
      { label: 'Scheduled next review', h: 60 },
      { label: 'Primary + secondary actions', h: 56, kind: 'cta' },
    ],
  },
  {
    id: 'review',
    title: 'Review',
    note: 'Queue status before starting: due, overdue, learning, not-yet-due. One primary action.',
    sections: [
      { label: 'App bar — Review', h: 52, kind: 'bar' },
      { label: 'Due hero — count + start', h: 170, kind: 'scene' },
      { label: 'Forecast — 7 days', h: 130, kind: 'chart' },
      { label: 'Memory split — review · learning · new', h: 120 },
      { label: 'Upcoming words', h: 140, kind: 'list' },
    ],
  },
  {
    id: 'practice',
    title: 'Practice',
    note: 'Nine modes, each with a purpose line. Practice never changes scheduling.',
    sections: [
      { label: 'App bar — Practice · disclaimer', h: 60, kind: 'bar' },
      { label: 'Scope — level chips', h: 48, kind: 'tabs' },
      { label: 'Mode cards — 9', h: 420, kind: 'tiles' },
    ],
  },
  {
    id: 'dictionary',
    title: 'Dictionary',
    note: 'Instant search over 720 words, Persian folding, level and status filters, recent searches.',
    sections: [
      { label: 'App bar — Dictionary', h: 52, kind: 'bar' },
      { label: 'Search field', h: 56, kind: 'field' },
      { label: 'Recent + filters', h: 44, kind: 'tabs' },
      { label: 'Result rows — headword, gloss, state', h: 360, kind: 'list' },
    ],
  },
  {
    id: 'word-details',
    title: 'Word details',
    note: 'Every fact the data actually contains: gloss, example, level, memory state. Nothing invented.',
    sections: [
      { label: 'App bar — back · bookmark', h: 52, kind: 'bar' },
      { label: 'Headword + audio', h: 108, kind: 'scene' },
      { label: 'Persian gloss (RTL) + example', h: 140, kind: 'rtl' },
      { label: 'Memory panel — state, due, stability', h: 150 },
      { label: 'Actions — practice this word · save', h: 100, kind: 'cta' },
    ],
  },
  {
    id: 'profile',
    title: 'Profile',
    note: 'Progress labelled by evidence type, then the full secondary navigation.',
    sections: [
      { label: 'App bar — Profile', h: 52, kind: 'bar' },
      { label: 'Progress card — ring + streak', h: 170, kind: 'scene' },
      { label: 'Stat grid — 4', h: 120, kind: 'strip' },
      { label: 'Achievements row', h: 90 },
      { label: 'Secondary links — 8', h: 300, kind: 'list' },
    ],
  },
  {
    id: 'statistics',
    title: 'Statistics',
    note: 'Activity, accuracy and retention, each with how it is measured.',
    sections: [
      { label: 'App bar — back · Statistics', h: 52, kind: 'bar' },
      { label: 'Range tabs — 7 / 30 days', h: 44, kind: 'tabs' },
      { label: 'Activity chart', h: 150, kind: 'chart' },
      { label: 'Accuracy + retention split', h: 140 },
      { label: 'Data notes', h: 90, kind: 'caption' },
    ],
  },
  {
    id: 'settings',
    title: 'Settings',
    note: 'Grouped by learner intent; FSRS parameters are facts, not controls.',
    sections: [
      { label: 'App bar — back · Settings', h: 52, kind: 'bar' },
      { label: 'Learning — level, goal, limits', h: 170, kind: 'scene' },
      { label: 'Pronunciation + feedback toggles', h: 200, kind: 'list' },
      { label: 'Offline · backup · about rows', h: 170, kind: 'list' },
    ],
  },
];

const VIEWPORTS = [
  { id: 'mobile', width: 390, label: 'Mobile 390', rail: false, dock: true },
  { id: 'tablet', width: 834, label: 'Tablet 834', rail: false, dock: true },
  { id: 'desktop', width: 1440, label: 'Desktop 1440', rail: true, dock: false },
];

function wrap(label, max) {
  const words = label.split(' ');
  const lines = [];
  let line = '';
  for (const word of words) {
    if (!line) line = word;
    else if ((line + ' ' + word).length <= max) line += ' ' + word;
    else {
      lines.push(line);
      line = word;
    }
  }
  if (line) lines.push(line);
  return lines.slice(0, 3);
}

function esc(value) {
  return String(value).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function svgFor(screen, viewport) {
  const railWidth = viewport.rail ? 248 : 0;
  const contentWidth = viewport.rail ? Math.min(viewport.width - railWidth, 900) : viewport.width;
  const gutter = viewport.rail ? 32 : viewport.width >= 700 ? 24 : 16;
  const top = 44;
  const dockHeight = viewport.dock ? 64 : 0;
  const bodyWidth = contentWidth - gutter * 2;
  const height = top + screen.sections.reduce((sum, section) => sum + section.h + 12, 0) + dockHeight + 40;
  const x0 = railWidth + (viewport.rail ? (contentWidth - bodyWidth) / 2 : gutter);

  const parts = [];
  parts.push(`<svg xmlns="http://www.w3.org/2000/svg" width="${viewport.width}" height="${height}" viewBox="0 0 ${viewport.width} ${height}" role="img" aria-label="${esc(screen.title)} wireframe at ${viewport.label}">`);
  parts.push(`<rect width="${viewport.width}" height="${height}" fill="${PAPER}"/>`);

  if (viewport.rail) {
    parts.push(`<rect x="0" y="0" width="${railWidth}" height="${height}" fill="#101522"/>`);
    parts.push(`<text x="20" y="40" font-family="Inter, sans-serif" font-size="13" font-weight="700" fill="#e8ecf6">Memora</text>`);
    ['Home', 'Learn', 'Review', 'Practice', 'Profile', 'Dictionary', 'Settings'].forEach((item, index) => {
      const y = 92 + index * 46;
      const active = index === 0;
      parts.push(`<rect x="12" y="${y - 20}" width="${railWidth - 24}" height="34" rx="10" fill="${active ? 'rgba(79,110,247,0.18)' : 'transparent'}"/>`);
      parts.push(`<circle cx="32" cy="${y - 3}" r="6" fill="${active ? ACCENT : '#6b7280'}"/>`);
      parts.push(`<text x="50" y="${y + 1}" font-family="Inter, sans-serif" font-size="12" fill="${active ? '#e8ecf6' : '#9aa3b2'}">${item}</text>`);
    });
  }

  parts.push(`<text x="${x0}" y="24" font-family="Inter, sans-serif" font-size="10" letter-spacing="1.2" fill="${MUTED}">${esc(viewport.label.toUpperCase())} · ${esc(screen.id)}</text>`);

  let y = top;
  for (const section of screen.sections) {
    const isBar = section.kind === 'bar';
    const fill = section.kind === 'scene' ? FILL_STRONG : section.kind === 'cta' ? ACCENT : section.kind === 'feedback' ? '#dbe4ff' : FILL;
    const stroke = section.kind === 'cta' ? ACCENT : LINE;
    parts.push(`<rect x="${x0}" y="${y}" width="${bodyWidth}" height="${section.h}" rx="10" fill="${fill}" stroke="${stroke}" stroke-dasharray="${isBar ? '0' : '4 3'}"/>`);

    if (section.kind === 'strip' || section.kind === 'tiles') {
      const cols = section.kind === 'strip' ? 3 : 3;
      const gap = 8;
      const cellWidth = (bodyWidth - gap * (cols + 1)) / cols;
      for (let index = 0; index < cols; index += 1) {
        parts.push(`<rect x="${x0 + gap + index * (cellWidth + gap)}" y="${y + 8}" width="${cellWidth}" height="${section.h - 16}" rx="8" fill="#ffffff" stroke="${LINE}"/>`);
      }
    }
    if (section.kind === 'list') {
      const rows = Math.max(2, Math.floor(section.h / 44));
      for (let index = 0; index < rows; index += 2) {
        parts.push(`<rect x="${x0 + 10}" y="${y + 10 + index * 22}" width="${bodyWidth - 20}" height="16" rx="6" fill="#ffffff" stroke="${LINE}"/>`);
      }
    }
    if (section.kind === 'chart') {
      const bars = 7;
      const barWidth = (bodyWidth - 40) / (bars * 1.6);
      for (let index = 0; index < bars; index += 1) {
        const barHeight = 14 + ((index * 37) % (section.h - 40));
        parts.push(`<rect x="${x0 + 20 + index * barWidth * 1.6}" y="${y + section.h - 12 - barHeight}" width="${barWidth}" height="${barHeight}" rx="4" fill="${ACCENT}" opacity="0.55"/>`);
      }
    }
    if (section.kind === 'rtl') {
      parts.push(`<text x="${x0 + bodyWidth - 14}" y="${y + section.h / 2 + 4}" text-anchor="end" font-family="Vazirmatn, sans-serif" font-size="13" fill="${INK}">واژه · معنی</text>`);
    }
    if (section.kind === 'option') {
      parts.push(`<circle cx="${x0 + 22}" cy="${y + section.h / 2}" r="8" fill="none" stroke="${LINE}"/>`);
    }
    if (section.kind === 'field') {
      parts.push(`<rect x="${x0 + 12}" y="${y + 12}" width="${bodyWidth - 24}" height="${section.h - 24}" rx="8" fill="#ffffff" stroke="${LINE}"/>`);
    }

    const maxChars = Math.max(18, Math.floor(bodyWidth / 6.4));
    const lines = wrap(section.label, maxChars);
    const onAccent = section.kind === 'cta';
    const textX = onAccent ? x0 + bodyWidth / 2 : section.kind === 'option' ? x0 + 40 : x0 + 14;
    const anchor = onAccent ? 'middle' : 'start';
    lines.forEach((line, index) => {
      parts.push(
        `<text x="${textX}" y="${y + 20 + index * 14}" text-anchor="${anchor}" font-family="Inter, sans-serif" font-size="11" fill="${onAccent ? '#ffffff' : INK}">${esc(line)}</text>`
      );
    });
    y += section.h + 12;
  }

  if (viewport.dock) {
    const dockY = height - dockHeight - 12;
    parts.push(`<rect x="${gutter}" y="${dockY}" width="${viewport.width - gutter * 2}" height="${dockHeight}" rx="18" fill="#101522"/>`);
    ['Home', 'Learn', 'Review', 'Practice', 'Profile'].forEach((item, index) => {
      const cell = (viewport.width - gutter * 2) / 5;
      const cx = gutter + cell * index + cell / 2;
      parts.push(`<circle cx="${cx}" cy="${dockY + 22}" r="8" fill="${index === 0 ? ACCENT : '#5b6472'}"/>`);
      parts.push(`<text x="${cx}" y="${dockY + 46}" text-anchor="middle" font-family="Inter, sans-serif" font-size="9" fill="${index === 0 ? '#e8ecf6' : '#7f8896'}">${item}</text>`);
    });
  }

  parts.push(`</svg>`);
  return parts.join('\n');
}

rmSync(outDir, { recursive: true, force: true });
mkdirSync(outDir, { recursive: true });

const generated = [];
for (const screen of screens) {
  for (const viewport of VIEWPORTS) {
    const file = `${screen.id}--${viewport.id}.svg`;
    writeFileSync(join(outDir, file), svgFor(screen, viewport));
    generated.push({ screen, viewport, file });
  }
}

const index = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>Memora 4.0 — Wireframes</title>
<style>
  :root { color-scheme: light; }
  body { margin: 0; padding: 40px 28px 80px; background: #eef0f4; color: #0d1117; font: 15px/1.6 Inter, system-ui, sans-serif; }
  h1 { font-size: 26px; margin: 0 0 6px; }
  p.lead { max-width: 720px; color: #4b5563; margin: 0 0 32px; }
  section { margin: 0 0 44px; background: #fff; border: 1px solid #d8dde6; border-radius: 16px; padding: 20px; }
  h2 { font-size: 17px; margin: 0 0 4px; }
  .note { color: #4b5563; font-size: 13px; margin: 0 0 16px; max-width: 780px; }
  .row { display: flex; gap: 20px; overflow-x: auto; align-items: flex-start; padding-bottom: 8px; }
  figure { margin: 0; flex: 0 0 auto; }
  figcaption { font-size: 11px; letter-spacing: .08em; text-transform: uppercase; color: #6b7280; margin-bottom: 6px; }
  img { display: block; max-width: none; border: 1px solid #d8dde6; border-radius: 10px; background: #f6f7f9; }
  code { background: #f1f3f7; padding: 1px 5px; border-radius: 5px; font-size: 13px; }
</style>
</head>
<body>
<h1>Memora 4.0 — wireframes</h1>
<p class="lead">${screens.length} screens at three widths. Generated by <code>npm run wireframes</code> from the region lists in <code>scripts/wireframes.mjs</code>; structure only, no colours or type from the product.</p>
${screens
  .map(
    (screen) => `<section id="${screen.id}">
  <h2>${esc(screen.title)}</h2>
  <p class="note">${esc(screen.note)}</p>
  <div class="row">
    ${VIEWPORTS.map(
      (viewport) =>
        `<figure><figcaption>${esc(viewport.label)}</figcaption><img src="./${screen.id}--${viewport.id}.svg" width="${Math.min(
          viewport.width,
          viewport.rail ? 720 : viewport.width
        )}" alt="${esc(screen.title)} wireframe at ${esc(viewport.label)}" loading="lazy" /></figure>`
    ).join('\n    ')}
  </div>
</section>`
  )
  .join('\n')}
</body>
</html>`;

writeFileSync(join(outDir, 'index.html'), index);

console.log(`Generated ${generated.length} wireframes for ${screens.length} screens in wireframes/`);
console.log('Open prototype/memora-v4/wireframes/index.html to review them.');
