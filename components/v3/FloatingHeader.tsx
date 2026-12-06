import { Platform, StyleSheet, View } from 'react-native';
import type { ViewStyle } from 'react-native';
import { alpha, glass, heights, rims, spacing } from '../../theme/tokens';
import { v3 } from '../../theme/v3';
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
 * The material is the bar's own background, not a layer in it. It used to be a
 * BlurView plus an ink wash, both absolutely filling the bar underneath the
 * content row. On iOS WebKit that filtered layer painted over its siblings: the
 * band drew, the mark and the actions did not, in Safari and in the installed
 * app alike, and a z-index on the row did not move it. There is no filtered
 * layer now and nothing inside the bar is positioned; the content row is the
 * bar's only child and paints in normal flow. The tint is a gradient built from
 * the glass tokens, darker at the welded edge and lighter where the page slides
 * under it, which is the same smoked glass over the page without a compositor
 * deciding the order.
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
 * `backgroundImage` is the one web-only property here: react-native-web maps it
 * to CSS, and a native build falls back to the flat ink of the same token.
 */
const BAR_TINT: ViewStyle =
  Platform.OS === 'web'
    ? {
        backgroundColor: glass.appBar,
        backgroundImage: `linear-gradient(180deg, ${alpha(glass.strong, 0.78)} 0%, ${alpha(
          glass.strong,
          0.52
        )} 58%, ${glass.appBar} 100%)`,
      }
    : { backgroundColor: glass.appBar };

const styles = StyleSheet.create({
  bar: {
    width: '100%',
    minHeight: heights.pageHeader,
    borderBottomLeftRadius: v3.appBar.radius,
    borderBottomRightRadius: v3.appBar.radius,
    // §10: the chrome rim. One edge only, where the page scrolls under it.
    borderBottomWidth: 1,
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
