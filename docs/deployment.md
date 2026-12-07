# Deployment

Memora deploys as a static web application: an exported Expo bundle. The live
build is on **Vercel** at <https://memora-hazel-nine.vercel.app>; `vercel.json`
publishes `dist/` and rewrites extensionless navigations to `index.html`, so a
deep link or a refresh resolves. `worker.mjs` is the same contract for a
self-hosted static host: assets plus the SPA document for extensionless GET
navigations. Neither runs application code, and the shipped app has no
application server, API origin, secret or environment variable.

## Prerequisites

- Node.js **24+** (`ts-fsrs` 6.0.1 declares `node >= 24.0.0`; the legacy 5.4.1 alias runs on it unchanged)
- npm with the committed `package-lock.json`
- Chromium for the Playwright gate

```bash
npm ci
```

## 1. Verify

Run the release gate before producing an artifact:

```bash
npx tsc --noEmit
npm test
npm run test:surfaces
npm run test:fixtures
npm run test:engine
npm run check:design
npm run build:web
npm run test:boot
npm run test:e2e
```

The measured 4.0 results are in [testing.md](testing.md). Release status,
including what remains unverified, is in
[audit/release-readiness.md](audit/release-readiness.md).

## 2. Build the export

```bash
npm run build:web
```

This runs `expo export --platform web` and then stamps the exported worker. It
writes `dist/`:

- one `index.html` SPA entry;
- hashed JS/CSS chunks;
- the six served font faces under `fonts/`;
- icons, splash and audio needed at runtime.
- `sw.js` with a content-derived cache version and the build's precache list;
- `sw-meta.json` with that version, both cache names, the 80-entry runtime
  limit and the exact precached paths.

Inspect the production output locally:

```bash
npm run serve:dist
```

`serve-dist.mjs` listens on **127.0.0.1:3107**, serves every response
`no-store`, and falls back to `index.html` for extensionless routes so a refresh
on `/lesson/l-a1-01` resolves. It is a check server, not the production host.

## 2a. Live deployment

Production: **<https://memora-hazel-nine.vercel.app>**, a Vercel static deploy of
`dist/` with the SPA rewrite above. A push is published by Vercel's own build
(`npm ci` then `npm run build:web`). The optional service worker is served from
that export: when the learner turns on Settings → Offline & install, the cached
shell answers every in-app URL offline, including `/home`, `/review` and
`/settings`; only a non-app URL gets the offline fallback page. The owner tests
this build on an iPhone 15 Pro (iOS 27.2.1) in Safari and as an installed PWA;
the automated browser is Chromium.

## 3. Prepare the upload

```bash
npm run deploy:prepare
```

`prepare-deploy.mjs` copies `dist/` to `dist-deploy/` and then:

- rejects an export whose `sw.js` is not stamped (run `npm run build:web`);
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

Do not edit a cache name by hand. `npm run build:web` hashes every served build
file and stamps:

```text
memora-v4-shell-<build hash>
memora-v4-runtime-<build hash>
```

The worker records the caches it creates in the `memora-offline-v4` IndexedDB
store. Activation and “turn off” delete only those recorded names, plus the two
exact pre-v4 names (`memory-v8`, `memory-runtime`); unrelated caches on the same
origin are untouched. A new worker installs its complete new shell but does not
call `skipWaiting`; the next launch activates it once and reloads onto the new
shell. Runtime caching is capped at 80 entries. Offline/install is optional; the
user’s learning data is local regardless.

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
6. The service worker cache pair matches `dist/sw-meta.json` and uses the
   `memora-v4-shell-*` / `memora-v4-runtime-*` names.
7. With Offline cache on, reload online once, cut the network and reload: the
   app shell opens. A never-visited route shows “This page isn’t available
   offline.” instead of a stale shell.
8. Turn Offline cache off: registrations for `/sw.js` and both owned caches are
   gone; unrelated caches on the origin remain.

HTTP 200 on `/` alone is not proof the app rendered. Record the build version
(`4.0.0`) and cache version from `dist/sw-meta.json` with the deployment.

## 7. Rollback

Hosting rollback restores the previous static deployment; it does not touch a
visitor’s local data. Do not pair a hosting rollback with a storage rollback
unless the previous build cannot read `memory:v4:root`: the migration is
backup-first and a root written by 4.0 is intentionally not merged back into v3.
See [storage-v4-migration.md](storage-v4-migration.md).

## 8. Release boundary

The branch is **GO for merge review** and **NO-GO for immediate deploy**
until the owner decides and a real iPhone/Safari/PWA check is run; see
[audit/release-readiness.md](audit/release-readiness.md). Memora 4.0 deploys as
a web/PWA build. No Android device, native package or store submission is
required.

Chromium and WebKit passed a navigation/statistics smoke against the export;
neither engine has had its full suite run here, and a real screen reader and a
physical iPhone were not run. Firefox is out of scope for this project. The
current b-amooz glosses are provisional and will be rewritten and edited.
