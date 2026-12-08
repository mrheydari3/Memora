import { StyleSheet, View } from 'react-native';
import type { ViewStyle } from 'react-native';
import { glass, heights, rims, spacing } from '../../theme/tokens';
import { v3 } from '../../theme/v3';
import { HEADER_RIM } from './HeaderGlass';
import { useTextScale } from '../../hooks/useTextScale';

type FloatingHeaderProps = {
  children: React.ReactNode;
  /** The page column the bar's content follows; the default is the 760px large-layout column. */
  maxWidth?: number;
  /** The shell itself. */
  testID?: string;
  /** The bar itself. */
  barTestID?: string;
};

/**
 * FloatingHeader — the glass shell every top app bar shares.
 *
 * The bar is welded to the top edge: full width, square top corners and a 20px
 * bottom curve, so it reads as a notch cut into the page. Its content lands on
 * the page column and its 20px gutter, so the app bar and the body share one
 * left edge, and the body scrolls beneath it.
 *
 * The material is the dock's, value for value: the bar carries the same
 * `glass.appBar` ink wash (20%) the tab bar uses, over the same
 * `glass.blurHeader` (40) `dark` refraction, which `HeaderGlass` lays under the
 * bar at the bar's measured height. The wash is the bar's own background and
 * the content row is its only child, in normal flow — the filter is not in the
 * bar at all, because on iOS WebKit a filtered layer inside it painted the band
 * over the mark and the actions (`docs/audit/phase11/batch-10-device-defects.md`).
 *
 * The rim is the dock's too: one 1px `rims.soft` edge, where the page slides
 * under the chrome. Where `backdrop-filter` is unsupported the wash stays and
 * the surface degrades exactly as the tab bar does.
 */
export function FloatingHeader({
  children,
  maxWidth,
  testID,
  barTestID,
}: FloatingHeaderProps) {
  const column = maxWidth ?? v3.layout.contentMaxWidth;
  const { largeText } = useTextScale();

  return (
    <View testID={testID} pointerEvents="box-none">
      <View
        testID={barTestID}
        style={[
          styles.bar,
          // A 200% title needs two lines and more room; the shell asks the bar
          // for its measured height, so growing here is safe.
          { paddingVertical: largeText ? 6 : 0 },
        ]}
      >
        <View style={[styles.row, { maxWidth: column }]}>{children}</View>
      </View>
    </View>
  );
}

/**
 * The dock's wash, not a gradient of its own: one translucency for both chrome
 * surfaces, so the two cannot drift apart. The refraction under it comes from
 * `HeaderGlass`, which is why nothing here filters or positions the content.
 */
const BAR_TINT: ViewStyle = { backgroundColor: glass.appBar };

const styles = StyleSheet.create({
  bar: {
    width: '100%',
    minHeight: heights.pageHeader,
    borderBottomLeftRadius: v3.appBar.radius,
    borderBottomRightRadius: v3.appBar.radius,
    // §10: the chrome rim. One edge only, where the page scrolls under it —
    // and the same 1px the frosted band grows by, so the two end together.
    borderBottomWidth: HEADER_RIM,
    borderBottomColor: rims.soft,
    ...BAR_TINT,
  },
  row: {
    width: '100%',
    minHeight: heights.pageHeader,
    alignSelf: 'center',
    flexDirection: 'row',
    alignItems: 'center',
    gap: v3.appBar.contentGap,
    // The page gutter, so the bar and the body share one left edge at every
    // width.
    paddingHorizontal: spacing.screen,
  },
});
