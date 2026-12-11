/**
 * Route manifest — the frozen 5.0 phase 0 contract.
 *
 * `docs/ui-redesign-5.0.md` §2.3 declares 24 route patterns. No route is renamed
 * or removed in 5.0, so this table is the guard: the manifest must hold exactly
 * these 24 patterns, each with the heading its page shows and the Back fallback
 * a refreshed page needs (a refreshed page has no history).
 *
 * - `heading` is the h1 the route paints when it is opened cold, in the fixture
 *   the e2e deep-link spec installs.
 * - `redirect` is where the URL lands instead, when the route is a redirect or a
 *   production-guarded development tool. The heading is then the destination's.
 * - `back` is the fallback §2.3 gives. `null` means the route is a tab, so it
 *   has no Back control.
 */
export type RouteKind = 'redirect' | 'tab' | 'page' | 'runner' | 'summary' | 'dev' | 'catch-all';

export type ManifestRoute = {
  pattern: string;
  kind: RouteKind;
  /** A concrete, addressable URL for this pattern. */
  url: string;
  /** The h1 the page shows, or the destination's h1 after `redirect`. */
  heading: string;
  /** Where the URL lands instead of rendering its own page. */
  redirect?: string;
  /** The h1 the redirect target shows; required when `redirect` is set. */
  redirectHeading?: string;
  /** Where Back goes when there is no history; `null` for a tab route. */
  back: string | null;
};

export const ROUTE_MANIFEST: readonly ManifestRoute[] = [
  {
    pattern: '/',
    kind: 'redirect',
    url: '/',
    heading: 'Memora',
    redirect: '/home',
    redirectHeading: 'Memora',
    back: '/home',
  },
  { pattern: '/home', kind: 'tab', url: '/home', heading: 'Memora', back: null },
  { pattern: '/learn', kind: 'tab', url: '/learn', heading: 'Learn', back: null },
  { pattern: '/practice', kind: 'tab', url: '/practice', heading: 'Practice', back: null },
  { pattern: '/profile', kind: 'tab', url: '/profile', heading: 'You', back: null },
  { pattern: '/review', kind: 'page', url: '/review', heading: 'Words to review', back: '/home' },
  {
    pattern: '/session',
    kind: 'runner',
    url: '/session',
    heading: 'Session',
    // A cold link with no stored session replaces itself with Today; an active
    // run names its own header after the kind ("Review", the mode label).
    redirect: '/home',
    redirectHeading: 'Memora',
    back: '/home',
  },
  { pattern: '/results', kind: 'summary', url: '/results', heading: 'Results', back: '/home' },
  {
    pattern: '/dictionary',
    kind: 'page',
    url: '/dictionary',
    heading: 'Dictionary',
    back: 'current tab (/home or /learn)',
  },
  {
    pattern: '/word/[id]',
    kind: 'page',
    url: '/word/en-a1-0001',
    heading: 'Word',
    back: 'the list it came from; /dictionary otherwise',
  },
  { pattern: '/saved', kind: 'page', url: '/saved', heading: 'Saved words', back: '/profile' },
  {
    pattern: '/difficult',
    kind: 'page',
    url: '/difficult',
    heading: 'Difficult words',
    back: '/profile',
  },
  { pattern: '/level/[code]', kind: 'page', url: '/level/A1', heading: 'A1 · Beginner', back: '/learn' },
  { pattern: '/unit/[id]', kind: 'page', url: '/unit/u-a1-1', heading: 'A1 · Unit 1', back: '/learn' },
  {
    pattern: '/lesson/[id]',
    kind: 'page',
    url: '/lesson/l-a1-01',
    heading: 'A1 · Lesson 1',
    back: '/learn',
  },
  { pattern: '/settings', kind: 'page', url: '/settings', heading: 'Settings', back: '/profile' },
  { pattern: '/settings/tts', kind: 'page', url: '/settings/tts', heading: 'Speech', back: '/settings' },
  {
    pattern: '/settings/offline',
    kind: 'page',
    url: '/settings/offline',
    heading: 'Offline',
    back: '/settings',
  },
  { pattern: '/statistics', kind: 'page', url: '/statistics', heading: 'Statistics', back: '/profile' },
  {
    pattern: '/achievements',
    kind: 'page',
    url: '/achievements',
    heading: 'Achievements',
    back: '/profile',
  },
  {
    pattern: '/library',
    kind: 'redirect',
    url: '/library',
    heading: 'Memora',
    redirect: '/home',
    redirectHeading: 'Memora',
    back: '/home',
  },
  {
    pattern: '/haptics-lab',
    kind: 'dev',
    url: '/haptics-lab',
    heading: 'Haptic lab',
    redirect: '/home',
    redirectHeading: 'Memora',
    back: '/home',
  },
  {
    pattern: '/interaction-lab',
    kind: 'dev',
    url: '/interaction-lab',
    heading: 'Interaction lab',
    redirect: '/home',
    redirectHeading: 'Memora',
    back: '/home',
  },
  {
    pattern: '+not-found',
    kind: 'catch-all',
    url: '/this-page-does-not-exist',
    heading: 'Not found',
    back: '/home',
  },
] as const;

/** §2.3's Back fallback column, restated by pattern so an edit to the table fails. */
export const DOC_BACK_FALLBACK: Readonly<Record<string, string | null>> = {
  '/': '/home',
  '/home': null,
  '/learn': null,
  '/practice': null,
  '/profile': null,
  '/review': '/home',
  '/session': '/home',
  '/results': '/home',
  '/dictionary': 'current tab (/home or /learn)',
  '/word/[id]': 'the list it came from; /dictionary otherwise',
  '/saved': '/profile',
  '/difficult': '/profile',
  '/level/[code]': '/learn',
  '/unit/[id]': '/learn',
  '/lesson/[id]': '/learn',
  '/settings': '/profile',
  '/settings/tts': '/settings',
  '/settings/offline': '/settings',
  '/statistics': '/profile',
  '/achievements': '/profile',
  '/library': '/home',
  '/haptics-lab': '/home',
  '/interaction-lab': '/home',
  '+not-found': '/home',
};

/** The phase 0 acceptance number: the manifest lists exactly 24 entries. */
export const EXPECTED_ROUTE_MANIFEST_COUNT = 24;
