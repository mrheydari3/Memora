# Batch 6 evidence — schema gate, backup limits, advisories, outbound audit

Branch `repair/v4-production-hardening`, from `7384100`. No dependency was added; one dependency
(`nace-sdk`) was removed; the rest is transitive security bumps.

## D-5.1 / D-5.2 red then green

| Case | First run (red) | After |
| --- | --- | --- |
| `services/storage/schema.test.ts` | the module did not exist: 1 file, 0 pass | 32/32 |
| Malformed table (nulls, strings for arrays, unknown version, bad primitives, fabricated curriculum ids, prototype keys, oversized collections) | every case reached `readStorageV4` unchecked before | each returns `null` / `corrupt` and a restore leaves the live root byte-identical |
| Oversized file | `readPickedFile` did not exist | a 12 MiB+1 file is refused with `text()` never called, plus a real oversized file on disk |
| Oversized string | parsed fully | refused before `JSON.parse` |
| Truncated / wrong shape / array / `__proto__` | some parse paths accepted or threw | all four refused, root unchanged |

The stricter gate also rejected ten real fixtures at first; every one was the schema being wrong, not
the fixture:

- v3 review-log rows and bookmarks name cards the learner created or deleted, so those ids are
  validated as well-formed ids rather than curriculum ids;
- settings written by an earlier build omit newer fields, so absent fields are valid and present
  fields are type-checked;
- the guard reads `learning` on its own in one unit test, which the test was calling with the root.

No fixture was weakened to pass; the three rules above are the intended shape and are documented in
`schema.ts`.

## Where the schema is wired

| Entry point | Function | Effect of a failure |
| --- | --- | --- |
| Boot / migration | `inspectStoredV4Root` -> `readStorageV4` | root kept, `failed` with a reason, nothing replaced |
| Import preview | `inspectV4Backup` -> `resolveBackup` | confirmation never opens, notice shown |
| Restore | `restoreV4Backup` -> `resolveBackup` + `parsePayload` | refused before the recovery snapshot or any write |
| Recovery | `recordOf` -> `readStorageV4` | snapshot refused and left in place |
| Settings | `parseSettingsValue` -> `readSettings` | treated as corrupt, defaults used, file not overwritten |

## D-5.3 — advisories

`npm audit --json` before: 8 (1 critical, 1 high, 6 moderate). After: 3, all moderate, all `expo` tree
(`expo`, `@expo/fingerprint`, `minimatch`), whose only fix is `expo@52`. Raw files:
`npm-audit-before.json`, `npm-audit-after.json`.

| Package | Before | After | Advisory |
| --- | --- | --- | --- |
| `cross-spawn` | 7.0.x | 7.1.2 | Windows command injection (critical) |
| `ws` | 7.5.x / 8.22.x | 7.5.14 / 8.23.1 | memory-exhaustion DoS (high) |
| `node-forge` | <=1.4.3 | 1.4.4 | Ed25519 / TLS client issues |
| `terser` | 5.51.2 | 5.51.4 | sourcemap `sourcesContent` leak |
| `glob` | <=14.0.5 | 13.0.7 line | AbortSignal bypass, brace expansion |
| `expo` | 58.0.22 | 58.0.26 (same SDK line) | via `@expo/fingerprint`/`minimatch` |

Left in place, with the reason: the three Expo-tree advisories are in the build toolchain, are not in
the exported bundle, and npm's only remedy is a three-major downgrade of Expo, which the brief forbids.
`npm ls` shows them under `@expo/cli` / `@expo/metro`, never in an app import path.

## D-5.4 / D-5.5

- `services/nace.ts`, `services/nace.test.ts`, `nace-sdk@0.11.1` removed. `npm ls nace-sdk` empty; the
  rebuilt export contains no `nace` string and no `console.nace.ai` URL.
- `public/index.html` canonical and `og:url` now name `https://memora-hazel-nine.vercel.app`; both
  share images are `/icon-512-v5.png` on this origin. `services/pwaHead.test.ts` pins all of it,
  including that the head loads nothing from another host.

## Outbound requests

Static audit of every source file and of the built export, then a runtime capture in the packaged
browser on `/`, `/settings` and `/review`:

| Request | Host | Why |
| --- | --- | --- |
| document, JS, CSS | same origin | the app |
| `Inter_*.ttf`, `Vazirmatn-Regular.ttf`, `MaterialIcons.ttf` | same origin `/fonts/` | bundled fonts |
| `brand-mark-dark.*.png` | same origin `/assets/` | the brand mark |

Nothing else. No analytics, no telemetry, no remote font fetch, no third-party script. The only
external URLs left in the bundle are dead strings: `fonts.gstatic.com` inside the
`@expo-google-fonts/inter` metadata table (the fonts actually used are the bundled files above),
`classic-assets.eascdn.net` behind a native-kernel-only branch, `http://hostname` as a URL parse base,
and documentation links in error text. `w3.org` appears as SVG namespace identifiers.

### Manifest

No `permissions`, `host_permissions`, `protocol_handlers`, `share_target`, `shortcuts` or
`related_applications`; `display: standalone`, `start_url` and `scope` `/`, three local icons. The
service worker precaches 17 same-origin paths and makes no cross-origin fetches.

## Gates

| Gate | Result |
| --- | --- |
| `npx tsc --noEmit` | 0 |
| `npm test` | 467 domain + 3 service-worker, fail 0 |
| `test:surfaces` | 11 |
| `test:fixtures` | 13 |
| `check:design` | clean, 62 files |
| `test:boot` | 21 passed |
| `test:e2e` | 121 passed (one full run had a single flake in the dev-worker spec; it passes alone and the re-run was fully green) |
| `build:web` | exported, worker `memora-v4-shell-2dc54e1bd838`, 17 precached |

## What is open in area 5

- The three Expo-tree advisories stay until Expo ships the `minimatch` bump; they are tooling-only.
- `G-2` (real iPhone/Safari/PWA validation) is still unavailable on this host.
