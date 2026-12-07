/**
 * The five destinations — data only, no React.
 *
 * Kept apart from the drawing so a Node test can assert the set without loading
 * react-native-svg (the unit runner resolves TypeScript, not JSX).
 */

export type DestinationIconName = 'home' | 'learn' | 'review' | 'practice' | 'profile';

/** The five destinations, in the dock's order. */
export const DESTINATIONS: readonly DestinationIconName[] = [
  'home',
  'learn',
  'review',
  'practice',
  'profile',
];
