/**
 * Surface manifest — the denominator for the full UI verification.
 *
 * Every route file under `app/` must appear here, and every entry must name at
 * least one fixture (F0–F6) and the gates that apply to it (G1–G12). The
 * route-parity test fails when a route exists without an entry, when an entry
 * names a route that no file defines, or when an entry has no fixture.
 *
 * The plan started at 82 surfaces. Route parity found `app/add-deck.tsx` had no
 * entry, so AD-01 was added (83). Phase 7 split Profile's Mini Statistics and
 * Statistics CTA into its own state, PR-04 (84); later surfaces brought the
 * manifest to 87 and the census to 88 targets (Home's folder state repeats). Change
 * this number only together with the manifest.
 */

export const ALL_GATES = [
  'G1', // loads
  'G2', // console
  'G3', // axe
  'G4', // semantics
  'G5', // targets
  'G6', // keyboard
  'G7', // layout
  'G8', // visual
  'G9', // motion
  'G10', // data truth
  'G11', // persistence
  'G12', // failure
] as const;

export type Gate = (typeof ALL_GATES)[number];

export const FIXTURES = ['F0', 'F1', 'F2', 'F3', 'F5', 'F6'] as const;

export type FixtureId = (typeof FIXTURES)[number];

export const EXPECTED_SURFACE_COUNT = 56;

export const ROUTE_PATTERNS = [
  '/',
  '/home',
  '/library',
  '/review',
  '/settings',
  '/settings/offline',
  '/settings/tts',
  '/haptics-lab',
  '/interaction-lab',
  '/profile',
  '/statistics',
  '/practice',
  '/learn',
  '/lesson/[id]',
  '/level/[code]',
  '/unit/[id]',
  '/word/[id]',
  '/dictionary',
  '/session',
  '/results',
  '/saved',
  '/difficult',
  '/achievements',
  '*',
] as const;

export type RoutePattern = (typeof ROUTE_PATTERNS)[number];

export type Surface = {
  id: string;
  label: string;
  route: RoutePattern;
  fixtures: readonly FixtureId[];
  gates: readonly Gate[];
  /** How the state is reached; required for overlays. */
  trigger?: string;
  /** A sheet, dialog or modal state rather than a standalone route. */
  overlay?: boolean;
};

const LOADING: readonly Gate[] = ['G1', 'G2', 'G3', 'G4', 'G5', 'G6', 'G7', 'G8', 'G9', 'G12'];
const FAILURE: readonly Gate[] = ['G1', 'G2', 'G4', 'G7', 'G8', 'G12'];
const SHELL: readonly Gate[] = ['G1', 'G2', 'G4', 'G7', 'G8', 'G9', 'G12'];
const CHROME: readonly Gate[] = ['G1', 'G2', 'G3', 'G4', 'G5', 'G6', 'G7', 'G8', 'G9', 'G11'];
const NAV: readonly Gate[] = ['G1', 'G2', 'G4', 'G6', 'G7', 'G8', 'G11', 'G12'];

const s = (
  id: string,
  label: string,
  route: RoutePattern,
  fixtures: readonly FixtureId[],
  gates: readonly Gate[] = ALL_GATES,
  extra: { trigger?: string; overlay?: boolean } = {}
): Surface => ({ id, label, route, fixtures, gates, ...extra });

export const SURFACES: readonly Surface[] = [
  // ---- Shell -----------------------------------------------------------------
  s('SH-01', 'Boot splash', '/', ['F0'], LOADING, { trigger: 'cold load' }),
  s('SH-02', 'Storage read failure and corrupt JSON', '/', ['F5', 'F6'], FAILURE, {
    trigger: 'throw on memory:decks, or write invalid JSON into it',
  }),
  s('SH-03', 'Four-tab capsule (active lens and drag)', '/home', ['F2'], CHROME, {
    trigger: 'every tabbed route at 320: Home, Review, Profile, Settings in order',
  }),
  s('SH-04', 'Unknown route', '*', ['F0']),
  s('SH-05', 'Document head and PWA shell', '/', ['F0'], SHELL),

  // ---- Home ------------------------------------------------------------------
  s('HM-01', 'Home loading skeleton', '/home', ['F0'], LOADING),
  s('HM-02', 'Empty library', '/home', ['F1']),
  s('HM-03', 'Today hero with due cards', '/home', ['F2']),
  s('HM-04', 'Today hero with nothing due', '/home', ['F2'], ALL_GATES, {
    trigger: 'move every due date in the fixture into the future',
  }),
  s('HM-05', 'Deck shelf at the root', '/home', ['F2']),
  s('HM-06', 'Folder opened one level', '/home', ['F2'], ALL_GATES, {
    trigger: 'tap a folder row',
  }),
  s('HM-07', 'Empty folder', '/home', ['F2'], ALL_GATES, {
    trigger: 'open "Nothing here yet"',
  }),
  s('HM-08', 'Folders sheet: list and create', '/home', ['F2'], ALL_GATES, {
    trigger: 'Folders button in the Library header',
    overlay: true,
  }),
  s('HM-09', 'Folder create validation error', '/home', ['F2'], ALL_GATES, {
    trigger: 'New folder from the create menu, then submit a duplicate name',
    overlay: true,
  }),
  s('HM-10', 'Folder editor: name, icon, colour, pin', '/home', ['F2'], ALL_GATES, {
    trigger: 'options on an existing folder in the Folders sheet',
    overlay: true,
  }),
  s('HM-11', 'Folder order: one flat list', '/home', ['F2'], ALL_GATES, {
    trigger: 'Move up/down rows in the Folders sheet',
    overlay: true,
  }),
  s('HM-12', 'Deck options sheet (pin and move)', '/home', ['F2'], ALL_GATES, {
    trigger: 'options on a deck row',
    overlay: true,
  }),
  s('HM-13', 'Long, RTL and 40-character names at 320', '/home', ['F2']),

  // ---- Library (Review) ------------------------------------------------------
  s('LB-00', 'Legacy /library redirect', '/library', ['F3'], NAV),
  s('LB-01', 'Review lobby', '/review', ['F3']),
  s('LB-02', 'No playable deck', '/review', ['F1']),
  s('LB-03', 'Selected deck with best record', '/review', ['F3']),
  s('LB-04', 'Deck under four cards', '/review', ['F2']),

  // ---- Settings --------------------------------------------------------------
  s('ST-01', 'Settings index: configuration only, no progress', '/settings', ['F0']),
  s('ST-02', 'Study chapter: algorithm and TTS rows', '/settings', ['F0']),
  s('ST-03', 'Review settings: sound and haptics', '/settings', ['F0']),
  s('ST-04', 'Data chapter', '/settings', ['F0']),
  s('ST-07', 'Text-to-Speech settings', '/settings/tts', ['F0']),
  s('ST-08', 'Offline and install settings', '/settings/offline', ['F0']),

  // ---- Haptic lab (development only) -----------------------------------------
  s('HB-01', 'Haptic lab: switch methods, real primitives, diagnostics', '/haptics-lab', ['F0'], [
    'G1',
    'G2',
    'G4',
    'G5',
    'G7',
    'G8',
    'G12',
  ], {
    trigger: 'a development server, or an export built with EXPO_PUBLIC_MEMORA_HAPTIC_LAB=1',
  }),

  // ---- Unified interaction lab (development only) -----------------------------
  s('IU-01', 'Interaction lab: canonical events, live diagnostics, duplicate counters', '/interaction-lab', ['F0'], [
    'G1',
    'G2',
    'G4',
    'G5',
    'G7',
    'G8',
    'G12',
  ], {
    trigger: 'a development server, or an export built with EXPO_PUBLIC_MEMORA_INTERACTION_LAB=1',
  }),

  // ---- Statistics ------------------------------------------------------------
  s('TX-01', 'Statistics empty', '/statistics', ['F1']),
  s('TX-02', 'Statistics populated from the Profile CTA', '/statistics', ['F3']),
  s('TX-03', 'Range switch', '/statistics', ['F3']),
  s('TX-04', 'Top section', '/statistics', ['F3']),
  s('TX-05', 'Memory section', '/statistics', ['F3']),
  s('TX-06', 'Habits section', '/statistics', ['F3']),
  s('TX-07', 'Forecast section', '/statistics', ['F3']),
  s('TX-08', 'Insights section', '/statistics', ['F3']),
  s('TX-09', 'Reports section', '/statistics', ['F3']),

  // ---- Learn path ------------------------------------------------------------
  s('LE-01', 'Learn path: current level, units and lessons', '/learn', ['F0']),
  s('LV-01', 'Level lesson map', '/level/[code]', ['F0']),
  s('UN-01', 'Unit lesson list', '/unit/[id]', ['F0']),
  s('LS-01', 'Lesson overview before starting', '/lesson/[id]', ['F0']),
  s('DI-01', 'Dictionary search and filters', '/dictionary', ['F0']),
  s('WD-01', 'Word detail with memory and saved state', '/word/[id]', ['F0']),

  // ---- Session flow ----------------------------------------------------------
  s('SE-01', 'Unified session runner', '/session', ['F0']),
  s('RE-01', 'Session results', '/results', ['F0']),
  s('SV-01', 'Saved words', '/saved', ['F0']),
  s('DF-01', 'Difficult words', '/difficult', ['F0']),
  s('AH-01', 'Achievements', '/achievements', ['F0']),
  s('PX-01', 'Practice mode picker', '/practice', ['F0']),

  // ---- Profile ---------------------------------------------------------------
  s('PR-01', 'Profile empty: no reviews, Start on Home CTA', '/profile', ['F1']),
  s('PR-02', 'Profile populated: Mini Statistics and Statistics CTA', '/profile', ['F3']),
  s('PR-03', 'Badge rail and Mini Statistics at 320', '/profile', ['F3']),
  s('PR-04', 'Mini Statistics: 30-day preview and Statistics CTA', '/profile', ['F3']),

];
