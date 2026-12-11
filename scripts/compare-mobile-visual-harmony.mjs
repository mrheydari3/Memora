/**
 * Mobile Visual Harmony comparison — side-by-side sheets and image diffs.
 *
 *   node --import ./scripts/ts-resolve.mjs scripts/compare-mobile-visual-harmony.mjs
 *
 * It reads two archived runs (`before/` from the deployed 4.4.1 and `after/`
 * from the local 4.4.2 production export), draws one sheet per route and
 * viewport with the two shots side by side, and counts the pixels that differ.
 * Nothing is written outside `artifacts/mobile-visual-harmony/`.
 *
 * Chromium only, because this is image arithmetic, not an engine check.
 */

import { mkdirSync, readFileSync, readdirSync, writeFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from '@playwright/test';

const ROOT = join('artifacts', 'mobile-visual-harmony');
const LABELS = ['before', 'after'];
const ENGINES = ['chromium', 'webkit'];
const VIEWPORTS =
  process.env.WIDE === '1'
    ? ['1280x900']
    : ['320x568', '360x640', '375x667', '390x844', '393x852', '430x932'];
const SHEET_DIR = join(ROOT, 'sheets');
const DIFF_DIR = join(ROOT, 'diff');

const dataUrl = (path) => `data:image/png;base64,${readFileSync(path).toString('base64')}`;

/** Every route that both runs captured, at one viewport and engine. */
function pairs(engine, viewport) {
  const beforeDir = join(ROOT, 'before', engine, viewport);
  const afterDir = join(ROOT, 'after', engine, viewport);
  if (!existsSync(beforeDir) || !existsSync(afterDir)) return [];
  const afterFiles = new Set(readdirSync(afterDir).filter((name) => name.endsWith('.png')));
  return readdirSync(beforeDir)
    .filter((name) => name.endsWith('.png'))
    .filter((name) => afterFiles.has(name))
    .sort()
    .map((name) => ({
      name: name.replace(/\.png$/, ''),
      before: join(beforeDir, name),
      after: join(afterDir, name),
    }));
}

mkdirSync(SHEET_DIR, { recursive: true });
mkdirSync(DIFF_DIR, { recursive: true });

const browser = await chromium.launch();
const context = await browser.newContext({ viewport: { width: 1200, height: 900 }, deviceScaleFactor: 1 });
const page = await context.newPage();
const report = [];

for (const engine of ENGINES) {
  for (const viewport of VIEWPORTS) {
    const [widthText, heightText] = viewport.split('x');
    for (const pair of pairs(engine, viewport)) {
      const before = dataUrl(pair.before);
      const after = dataUrl(pair.after);
      await page.setContent(`<!doctype html><html><body style="margin:0;background:#07090e;color:#DCE2EB;font:600 20px Inter,system-ui,sans-serif">
        <div id="sheet" style="display:flex;gap:16px;padding:20px;align-items:flex-start">
          <figure style="margin:0;flex:1"><figcaption style="margin-bottom:8px;color:#7CBBFF">4.4.1 · ${engine} · ${viewport} · ${pair.name}</figcaption><img id="b" src="${before}" style="width:100%;display:block;border-radius:8px"></figure>
          <figure style="margin:0;flex:1"><figcaption style="margin-bottom:8px;color:#5FD39A">4.4.2 · ${engine} · ${viewport} · ${pair.name}</figcaption><img id="a" src="${after}" style="width:100%;display:block;border-radius:8px"></figure>
        </div>
      </body></html>`);
      await page.waitForFunction(
        () => {
          const b = document.getElementById('b');
          const a = document.getElementById('a');
          return b?.complete && a?.complete && b.naturalWidth > 0 && a.naturalWidth > 0;
        },
        null,
        { timeout: 20_000 }
      );
      const sheetPath = join(SHEET_DIR, `${engine}-${viewport}-${pair.name}.png`);
      await page.locator('#sheet').screenshot({ path: sheetPath });

      // The diff: both shots scaled to one canvas at the before run's size,
      // so a shorter page is compared where the two actually overlap.
      const diff = await page.evaluate(async () => {
        const b = document.getElementById('b');
        const a = document.getElementById('a');
        const w = b.naturalWidth;
        const h = b.naturalHeight;
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(b, 0, 0, w, h);
        const first = ctx.getImageData(0, 0, w, h);
        ctx.clearRect(0, 0, w, h);
        ctx.drawImage(a, 0, 0, w, h);
        const second = ctx.getImageData(0, 0, w, h);
        let changed = 0;
        const out = ctx.createImageData(w, h);
        for (let index = 0; index < first.data.length; index += 4) {
          const delta =
            Math.abs(first.data[index] - second.data[index]) +
            Math.abs(first.data[index + 1] - second.data[index + 1]) +
            Math.abs(first.data[index + 2] - second.data[index + 2]);
          if (delta > 24) changed += 1;
          out.data[index] = 240;
          out.data[index + 1] = 140;
          out.data[index + 2] = 140;
          out.data[index + 3] = delta > 24 ? 255 : 0;
        }
        ctx.clearRect(0, 0, w, h);
        ctx.putImageData(out, 0, 0);
        return {
          width: w,
          height: h,
          pixels: w * h,
          changed,
          png: canvas.toDataURL('image/png'),
        };
      });
      writeFileSync(
        join(DIFF_DIR, `${engine}-${viewport}-${pair.name}.png`),
        Buffer.from(diff.png.split(',')[1], 'base64')
      );
      report.push({
        engine,
        viewport,
        width: Number(widthText),
        height: Number(heightText),
        route: pair.name,
        changedPixels: diff.changed,
        totalPixels: diff.pixels,
        changedPercent: Math.round((diff.changed / diff.pixels) * 1000) / 10,
      });
    }
  }
}

await browser.close();
writeFileSync(
  join(ROOT, process.env.WIDE === '1' ? 'comparison-wide.json' : 'comparison.json'),
  JSON.stringify(report, null, 2)
);
process.stdout.write(`wrote ${report.length} sheets and diffs\n`);
