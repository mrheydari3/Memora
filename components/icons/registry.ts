/**
 * The destination icon registry — one table, both navigation surfaces.
 *
 * The dock and the desktop rail used to render the same drawn set through
 * `TabIcon`, which was correct but static. They now render the authenticated
 * AnimateIcons artwork for the same five destinations, in the same order, from one
 * mapping, so the two surfaces cannot drift apart.
 *
 * There is no full-catalogue import and no runtime CDN: five components are
 * vendored, and nothing else from the set is reachable from this build. The
 * mapping itself lives in `mapping.ts` so a Node test can read it without loading
 * react-native-svg.
 */
import type { DestinationIconHandle, DestinationIconName, VendoredIconProps } from './animateicons';
import { ANIMATEICONS } from './animateicons';
import { DESTINATION_MAP, DESTINATIONS, destinationTarget } from './mapping';

export type { DestinationIconName, DestinationIconHandle };
export { DESTINATIONS, destinationTarget };
export type { DestinationMapping } from './mapping';

export type DestinationDefinition = {
  upstream: string;
  source: string;
  component: React.ForwardRefExoticComponent<
    VendoredIconProps & React.RefAttributes<DestinationIconHandle>
  >;
};

export const DESTINATION_ICONS: Record<DestinationIconName, DestinationDefinition> = {
  home: { ...DESTINATION_MAP.home, component: ANIMATEICONS.home },
  learn: { ...DESTINATION_MAP.learn, component: ANIMATEICONS.learn },
  review: { ...DESTINATION_MAP.review, component: ANIMATEICONS.review },
  practice: { ...DESTINATION_MAP.practice, component: ANIMATEICONS.practice },
  profile: { ...DESTINATION_MAP.profile, component: ANIMATEICONS.profile },
};
