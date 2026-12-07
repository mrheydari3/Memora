/**
 * The destination mapping — data only, no React.
 *
 * Kept apart from the components so a Node test can assert the mapping without
 * loading react-native-svg (the unit runner resolves TypeScript, not JSX). The
 * registry attaches components to this table; nothing else duplicates it.
 */

export type DestinationIconName = 'home' | 'learn' | 'review' | 'practice' | 'profile';

export type DestinationMapping = {
  /** The upstream component's name, so a report can name what it renders. */
  upstream: string;
  /** The upstream file within the pinned package, for licence and update paths. */
  source: string;
};

/**
 * Home → HouseIcon, Learn → BookOpenIcon, Review → CopyIcon, Practice →
 * TargetIcon, Profile → UserRoundIcon. Pinned to `@animateicons/react@0.13.0`.
 */
export const DESTINATION_MAP: Record<DestinationIconName, DestinationMapping> = {
  home: {
    upstream: 'HouseIcon',
    source: '@animateicons/react@0.13.0/dist/icons/lucide/house-icon.js',
  },
  learn: {
    upstream: 'BookOpenIcon',
    source: '@animateicons/react@0.13.0/dist/icons/lucide/book-open-icon.js',
  },
  review: {
    upstream: 'CopyIcon',
    source: '@animateicons/react@0.13.0/dist/icons/lucide/copy-icon.js',
  },
  practice: {
    upstream: 'TargetIcon',
    source: '@animateicons/react@0.13.0/dist/icons/lucide/target-icon.js',
  },
  profile: {
    upstream: 'UserRoundIcon',
    source: '@animateicons/react@0.13.0/dist/icons/lucide/user-round-icon.js',
  },
};

/** The five destinations, in the dock's order. */
export const DESTINATIONS: readonly DestinationIconName[] = [
  'home',
  'learn',
  'review',
  'practice',
  'profile',
];

/** The destination id used as an interaction target, e.g. `tab:home`. */
export function destinationTarget(name: DestinationIconName): string {
  return `tab:${name}`;
}
