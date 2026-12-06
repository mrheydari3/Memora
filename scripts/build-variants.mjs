#!/usr/bin/env node
/**
 * Installed-window variants: one build, five installable documents.
 *
 * The iOS question this answers is install-time, not runtime. A Home Screen web
 * app bakes its viewport configuration when the icon is added (WebKit 317153
 * comment 5: icons added before the iOS 27 betas keep edge-to-edge, fresh
 * installs letterbox), so the only honest way to compare configurations is to
 * install each one separately. Everything that differs between them is in this
 * table plus the emitted document head; the app itself is one bundle.
 *
 *   A  control: the current production document, untouched.
 *   B  no status-bar style, viewport-fit=auto — the configuration the WebKit
 *      engineer asked for in 317153 ("remove this key ... the status bar should
 *      automatically appear in the same color as the webpage").
 *   C  no status-bar style, viewport-fit=cover — B, but keeping the edge-to-edge
 *      layout that 317153's third comment says Home Screen apps should retain.
 *   D  100vh and 100lvh on the root, in normal document flow. 301994 comment 6
 *      and 254868 both say vh/lvh can describe the physical screen while
 *      innerHeight/dvh describe the shorter box, so this variant asks the device
 *      whether the short box is the layout viewport or only the unit.
 *
 * Each variant gets its own `id`, `start_url` and `scope`, so iOS treats it as a
 * separate app: five icons, five independent installations, five manifests.
 *
 * Preview deployments only. A production Vercel build skips this step, so the
 * experimental documents are never part of what users install.
 */
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const args = process.argv.slice(2);
const arg = (name, fallback) =>
  args.find((entry) => entry.startsWith(`--${name}=`))?.split('=').slice(1).join('=') ?? fallback;

export const ROOT = resolve(arg('root', 'dist'));

/** `/v/<key>/` — the document path, the manifest scope and the manifest id. */
const basePath = (key) => `/v/${key}/`;

/**
 * The five configurations.
 *
 * `rootHeight` is the height given to `html`, `body` and `#root`; `null` keeps
 * the production `100%` (the initial containing block). `statusBar` is the value
 * of `apple-mobile-web-app-status-bar-style`, or `null` to omit the tag — which
 * is what 317153 asks for, since the key is deprecated and the system now
 * colours the bar from the page.
 */
export const VARIANTS = [
  {
    key: 'a',
    label: 'A',
    title: 'Control',
    changes: 'production document, unchanged (status bar `black`, viewport-fit=cover, root 100%)',
    statusBar: 'black',
    viewportFit: 'cover',
    rootHeight: null,
  },
  {
    key: 'b',
    label: 'B',
    title: 'System-managed viewport',
    changes: 'no status-bar style, viewport-fit=auto, root 100%',
    statusBar: null,
    viewportFit: 'auto',
    rootHeight: null,
  },
  {
    key: 'c',
    label: 'C',
    title: 'System-managed status bar',
    changes: 'no status-bar style, viewport-fit=cover, root 100%',
    statusBar: null,
    viewportFit: 'cover',
    rootHeight: null,
  },
  {
    key: 'd-vh',
    label: 'D·vh',
    title: 'Root 100vh',
    changes: 'control metas, root height 100vh',
    statusBar: 'black',
    viewportFit: 'cover',
    rootHeight: '100vh',
  },
  {
    key: 'd-lvh',
    label: 'D·lvh',
    title: 'Root 100lvh',
    changes: 'control metas, root height 100lvh',
    statusBar: 'black',
    viewportFit: 'cover',
    rootHeight: '100lvh',
  },
];

const VIEWPORT_ORIGINAL =
  'content="width=device-width, initial-scale=1, viewport-fit=cover, shrink-to-fit=no"';
const MANIFEST_ORIGINAL = '<link rel="manifest" href="/manifest.json" />';
const TITLE_ORIGINAL = '<meta name="apple-mobile-web-app-title" content="Memora" />';
const STATUS_BAR_ORIGINAL =
  '<meta name="apple-mobile-web-app-status-bar-style" content="black" />';
/** The production comment that explains why the tag is there (see index.html). */
const STATUS_BAR_COMMENT = '    <!--\n      An opaque status bar';

function replaceExact(source, find, replacement, what) {
  if (!source.includes(find)) {
    throw new Error(`build-variants: could not find ${what} in the exported document`);
  }
  return source.split(find).join(replacement);
}

/** Remove the status-bar tag *and* the production comment that argues for it. */
function withoutStatusBar(html) {
  const tag = html.indexOf(STATUS_BAR_ORIGINAL);
  if (tag < 0) throw new Error('build-variants: no status-bar tag to remove');
  const comment = html.indexOf(STATUS_BAR_COMMENT);
  const start = comment >= 0 && comment < tag ? comment : tag;
  const note =
    '    <!-- Variant: no `apple-mobile-web-app-status-bar-style`. Deprecated, per\n' +
    '         WebKit 317153; the system colours the bar from the page instead. -->';
  return html.slice(0, start) + note + html.slice(tag + STATUS_BAR_ORIGINAL.length);
}

/**
 * The root sizing knob.
 *
 * `height: 100%` appears exactly twice in the exported document: the `html,
 * body` block and `#root`. Both are normal-flow boxes (no `position: fixed`), so
 * replacing the unit with `100vh`/`100lvh` changes what the root measures and
 * nothing else — which is the whole point of variant D.
 */
function withRootHeight(html, height) {
  const original = 'height: 100%;';
  const found = html.split(original).length - 1;
  if (found !== 2) {
    throw new Error(`build-variants: expected 2 \`${original}\`, found ${found}`);
  }
  return html.split(original).join(`height: ${height};`);
}

/** The variant flag the app reads, injected ahead of the deferred bundle. */
function flagScript(variant, commit) {
  const flag = JSON.stringify({
    key: variant.key,
    label: variant.label,
    title: variant.title,
    changes: variant.changes,
    statusBar: variant.statusBar,
    viewportFit: variant.viewportFit,
    rootHeight: variant.rootHeight ?? '100%',
    commit,
  });
  return `    <script>
      // The document this icon installs. The app reads nothing from it at
      // runtime except the label and the measurements on the overlay; the
      // viewport and status-bar metas above are read by iOS at install time.
      window.__MEMORA_VARIANT__ = ${flag};
      document.documentElement.dataset.memoraVariant = ${JSON.stringify(variant.key)};
      // The icon launches this document; the router owns '/', so hand it a path
      // it can route. A cold start from the icon always returns here.
      try {
        if (location.pathname !== '/') history.replaceState(null, '', '/');
      } catch (error) {
        // A file:// or opaque origin cannot rewrite history; the app still boots.
      }
    </script>
`;
}

export function renderVariantHtml(html, variant, commit) {
  const base = basePath(variant.key);
  let out = html;

  out = replaceExact(
    out,
    VIEWPORT_ORIGINAL,
    `content="width=device-width, initial-scale=1, viewport-fit=${variant.viewportFit}, shrink-to-fit=no"`,
    'the viewport meta'
  );
  out = replaceExact(
    out,
    MANIFEST_ORIGINAL,
    `<link rel="manifest" href="${base}manifest.webmanifest" />`,
    'the manifest link'
  );
  out = replaceExact(
    out,
    TITLE_ORIGINAL,
    `<meta name="apple-mobile-web-app-title" content="Memora ${variant.label}" />`,
    'the home-screen title'
  );

  if (variant.statusBar === null) {
    out = withoutStatusBar(out);
  } else if (variant.statusBar !== 'black') {
    out = replaceExact(
      out,
      STATUS_BAR_ORIGINAL,
      `<meta name="apple-mobile-web-app-status-bar-style" content="${variant.statusBar}" />`,
      'the status-bar meta'
    );
  }

  if (variant.rootHeight) out = withRootHeight(out, variant.rootHeight);

  // Ahead of the deferred entry bundle, so the flag and the URL are settled
  // before the router mounts.
  const entry = out.indexOf('<script src="/_expo/static/js/web/');
  if (entry < 0) throw new Error('build-variants: no entry bundle script in the export');
  const lineStart = out.lastIndexOf('\n', entry) + 1;
  out = `${out.slice(0, lineStart)}${flagScript(variant, commit)}${out.slice(lineStart)}`;

  return out;
}

/** The manifest iOS reads for this icon: its own id, start_url and scope. */
export function variantManifest(manifest, variant) {
  const base = basePath(variant.key);
  return {
    ...manifest,
    id: base,
    name: `Memora ${variant.label}`,
    short_name: `Memora ${variant.label}`,
    description: `${String(manifest.description).replace(/\.$/, '')} — variant ${variant.label}: ${variant.changes}.`,
    start_url: base,
    scope: base,
    display: 'standalone',
    display_override: ['standalone'],
  };
}

function commitId() {
  if (process.env.VERCEL_GIT_COMMIT_SHA) return process.env.VERCEL_GIT_COMMIT_SHA.slice(0, 12);
  try {
    return execFileSync('git', ['rev-parse', '--short=12', 'HEAD'], { encoding: 'utf8' }).trim();
  } catch {
    return 'unknown';
  }
}

function main() {
  // Production never carries the experiment. A preview deployment (where the
  // owner installs from) does.
  if (process.env.VERCEL_ENV === 'production') {
    console.log('build-variants: production build, variants skipped');
    return;
  }

  const shell = join(ROOT, 'index.html');
  if (!existsSync(shell)) throw new Error(`build-variants: no ${shell}; run the export first`);
  const manifestSource = join(resolve('public'), 'manifest.json');
  const manifest = JSON.parse(readFileSync(manifestSource, 'utf8'));
  const html = readFileSync(shell, 'utf8');
  const commit = commitId();

  const written = [];
  for (const variant of VARIANTS) {
    const directory = join(ROOT, 'v', variant.key);
    mkdirSync(directory, { recursive: true });
    writeFileSync(join(directory, 'index.html'), renderVariantHtml(html, variant, commit));
    writeFileSync(
      join(directory, 'manifest.webmanifest'),
      `${JSON.stringify(variantManifest(manifest, variant), null, 2)}\n`
    );
    written.push(`${basePath(variant.key)} — ${variant.changes}`);
  }
  console.log(`variants: ${written.length} documents at ${ROOT}/v (commit ${commit})`);
  for (const line of written) console.log(`  ${line}`);
}

if (process.argv[1] && resolve(process.argv[1]) === resolve(new URL(import.meta.url).pathname)) {
  try {
    main();
  } catch (error) {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  }
}
