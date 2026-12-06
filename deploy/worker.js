/**
 * Static host for the variant documents.
 *
 * The Vercel preview for this branch is behind Vercel Authentication, and a
 * Home Screen web app has to be installed from a URL the phone can open without
 * a login redirect — an SSO interstitial is not a document Safari will add to
 * the Home Screen. This Worker serves the same `dist/` over a public origin so
 * each variant can be installed from Safari.
 *
 * It is a pass-through: every request is answered by the asset store, which
 * resolves `/v/<key>/` to `/v/<key>/index.html` (trailing-slash handling) and
 * falls back to the SPA shell for the app's own routes.
 *
 * One hosting quirk, applied to the uploaded copy only: the exported asset tree
 * carries Expo's absolute-path directory names, which include a `node_modules`
 * segment for the bundled fonts, and this host refuses to serve anything whose
 * paths look like dependencies. The uploaded copy renames that one directory to
 * `pkgs` and rewrites the single bundle that names it, so the fonts still load
 * (verified: the Inter TTF returns 200 from the deployment). Nothing in the
 * repository or the build is touched.
 */
export default {
  async fetch(request, env) {
    return env.ASSETS.fetch(request);
  },
};
