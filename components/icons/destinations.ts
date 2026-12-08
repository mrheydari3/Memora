/**
 * The five destinations — data only, no React.
 *
 * Kept apart from the drawing so a Node test can assert the set without loading
 * react-native-svg (the unit runner resolves TypeScript, not JSX). The list
 * itself lives in `registry.ts` with every other glyph name: the dock's five are
 * a subset of the pack, not a second icon set.
 */

export { DESTINATIONS, isDestinationName, type DestinationIconName } from './registry';
