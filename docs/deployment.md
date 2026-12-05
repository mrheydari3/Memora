# Deployment

Memora deploys as a static web application: an exported Expo bundle served by a
small Cloudflare Worker that forwards assets and returns the SPA document for
deep links. There is no application server, API origin, secret or environment
variable in the shipped app.

## Prerequisites

- Node.js **22.13+**
- npm with the committed `package-lock.json`
- Chromium for the Playwright gate

```bash
npm ci
```

## 1. Verify

Run the release gate before producing an artifact:

```bash
npx tsc --noEmit
npm test -- --run
npm run test:surfaces
npm run test:e2e
npm run build:web
```

The measured 4.0 results are in [testing.md](testing.md). The public-release
blockers are in [release-gate.md](release-gate.md); a green build does not clear
them.

## 2. Build the export

```bash
npm run build:web
```

This runs `expo export --platform web` and writes `dist/`:

- one `index.html` SPA entry;
- hashed JS/CSS chunks;
- the six served font faces under `fonts/`;
- icons, splash and audio needed at runtime.

Inspect the production output locally:

```bash
npm run serve:dist
```

`serve-dist.mjs` listens on **127.0.0.1:3107**, serves every response
`no-store`, and falls back to `index.html` for extensionless routes so a refresh
on `/lesson/l-a1-01` resolves. It is a check server, not the production host.

## 3. Prepare the upload

```bash
npm run deploy:prepare
```

`prepare-deploy.mjs` copies `dist/` to `dist-deploy/` and then:

- removes Metro’s `assets/node_modules` copies (the real fonts are in `dist/fonts`);
- rejects any `node_modules/` path, dotfile, `.map`, `.pem` or `.key`;
- fails if the bundle exceeds **10 MiB** or **1,000 files**;
- prints the final size and file count.

Upload only `dist-deploy/` and `worker.mjs`. Never upload source, `node_modules`,
test screenshots, `.env` files, source maps or the repository root.

## 4. Worker

`worker.mjs` is the whole server:

```js
const isNavigation =
  request.method === 'GET' &&
  accept.includes('text/html') &&
  !/\.[a-z0-9]+$/i.test(url.pathname);

if (isNavigation) return env.ASSETS.fetch(new Request(new URL('/', url), request));
return env.ASSETS.fetch(request);
```

- An extensionless HTML navigation receives the exported document, so the route
  survives a refresh or deep link.
- Assets are served from the upload; a missing asset still returns 404.
- API calls and non-GET methods are not intercepted.
- The worker holds no state and needs no bindings other than `ASSETS`.

The deployment manifest is `deploy.slim.json`:

```json
{
  "entrypoint": "worker.mjs",
  "compatibilityDate": "2026-11-07",
  "modules": [{ "name": "worker.mjs", "type": "esm", "path": "./worker.mjs" }],
  "assetsDirectory": "./dist-deploy"
}
```

Deploy this manifest to the project’s Cloudflare/Sites target. The exact target
is an operator setting, not a value in the repository; do not commit account
credentials.

## 5. PWA identity

`app.json` supplies the install name, short name, theme/background
`#07090E`, standalone display, portrait orientation, `/` start URL and splash.
The service worker is `public/sw.js`.

When the app version changes:

```text
package.json + package-lock.json + app.json  → 4.0.0
public/sw.js CACHE_NAME                     → memory-v8
```

The cache name must change with the shell. Reusing a cache name can serve the
previous JS after an upgrade. On activation the worker removes every cache that
is not `memory-v8` or `memory-runtime`. Offline/install is optional; the user’s
learning data is local regardless.

## 6. Post-deploy smoke check

On the deployed origin:

1. `/` and `/home` render the five-tab shell.
2. Refresh `/lesson/l-a1-01`; the route stays and does not 404.
3. A missing `/assets/not-real.js` still returns 404.
4. The console has no failed chunk, font or manifest request.
5. A session survives reload; progress is in `memory:v4:root`, or in its
   `memory:v4:progress:*` chunks when the root is large. A failed save must show
   the quiet storage notice, never a generic `Failed to save learning state:`
   without a cause.
6. The service worker cache is `memory-v8`.

HTTP 200 on `/` alone is not proof the app rendered. Record the build version
(`4.0.0`) and cache name (`memory-v8`) with the deployment.

## 7. Rollback

Hosting rollback restores the previous static deployment; it does not touch a
visitor’s local data. Do not pair a hosting rollback with a storage rollback
unless the previous build cannot read `memory:v4:root`: the migration is
backup-first and a root written by 4.0 is intentionally not merged back into v3.
See [storage-v4-migration.md](storage-v4-migration.md).

## 8. Release boundary

Do **not** publish publicly until both blockers are cleared:

- Android device proof that the v3 → v4 migration stays within AsyncStorage’s
  database/entry limits.
- Written permission to redistribute the b-amooz Persian glosses/examples, or a
  replacement dataset.

Firefox/WebKit and native packages are unverified. The repository’s configured
Expo platform is web; store packaging is a separate release step.
