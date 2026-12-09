#!/usr/bin/env node
/**
 * Generate the static vocabulary resources for the Adaptive Cache Engine.
 *
 * Reads the pack through `services/content/vocabulary.ts` — the one module that
 * knows the content — and writes `dist/content/v1/**` plus its manifest. Run
 * after the Expo export (so `dist` exists) and before the service-worker stamp
 * (so the worker can precache the A1 pack).
 *
 * Usage: node --import ./scripts/ts-resolve.mjs scripts/build-vocabulary-resources.mjs [--out dist]
 */
import { existsSync, readdirSync, rmSync, statSync } from 'node:fs';
import { join } from 'node:path';
import {
  CARDS_PER_RESOURCE,
  CONTENT_ROOT,
  buildContentPlan,
  deliveredCard,
  writeContentPlan,
} from './ace-content.mjs';

const flag = (name, fallback) => {
  const index = process.argv.indexOf(`--${name}`);
  return index >= 0 && process.argv[index + 1] ? process.argv[index + 1] : fallback;
};

const out = flag('out', 'dist');
if (!existsSync(join(out, 'index.html'))) {
  console.error(`${out}/index.html is missing. Run the web export first.`);
  process.exit(2);
}

const { ALL_ENTRIES, grammarFor } = await import('../services/content/vocabulary.ts');

const cards = ALL_ENTRIES.map((entry) => deliveredCard(entry, grammarFor(entry.id)));
const plan = buildContentPlan(cards, { cardSize: CARDS_PER_RESOURCE });

// Regenerate from scratch: a stale content-addressed file is never referenced by
// the new manifest, and leaving it behind would grow the upload for nothing.
const root = join(out, CONTENT_ROOT.replace(/^\//, ''));
if (existsSync(root)) rmSync(root, { recursive: true, force: true });
const written = writeContentPlan(out, plan);

const totals = plan.files.reduce((sum, file) => sum + file.bytes, 0);
for (const level of plan.manifest.levels) {
  const resourceBytes = level.resources.reduce((sum, resource) => sum + resource.bytes, 0);
  console.log(
    `${level.code}: ${level.cards} cards · ${level.resources.length} resources · ` +
      `${resourceBytes} B (${(resourceBytes / 1024).toFixed(1)} KiB) · pack ${level.pack.bytes} B · ${level.pack.path}`
  );
}
const manifest = plan.files.find((file) => file.path.endsWith('manifest.json'));
console.log(
  `content: ${written} files, ${totals} B (${(totals / 1024).toFixed(1)} KiB) · ` +
    `manifest ${manifest?.bytes ?? 0} B · pack ${plan.manifest.pack}`
);

const count = (directory) => readdirSync(directory, { withFileTypes: true }).reduce((sum, entry) =>
  sum + (entry.isDirectory() ? count(join(directory, entry.name)) : statSync(join(directory, entry.name)).size), 0);
console.log(`content: ${count(root)} B on disk under ${CONTENT_ROOT}`);
