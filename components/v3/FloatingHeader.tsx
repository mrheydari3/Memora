import { StyleSheet, View } from 'react-native';
import { BlurView } from 'expo-blur';
import { glass, heights, rims, spacing } from '../../theme/tokens';
import { v3 } from '../../theme/v3';
import { useTextScale } from '../../hooks/useTextScale';

type FloatingHeaderProps = {
  children: React.ReactNode;
  /** The page column the bar's content follows; the default is the 760px large-layout column. */
  maxWidth?: number;
  /** The glass shell. */
  testID?: string;
  /** The glass bar itself. */
  barTestID?: string;
};

/**
 * FloatingHeader — the glass shell every top app bar shares.
 *
 * The bar is welded to the top edge: full width, square top corners and a 20px
 * bottom curve, so it reads as a notch cut into the page. Only the bottom edge
 * carries the soft rim; the top meets the canvas and the sides sit on the
 * viewport edge, where a hairline would never be seen.
 *
 * Its content still lands on the page column and its 20px gutter, so the app bar
 * and the body share one left edge. The body scrolls beneath the glass, which
 * stays transparent enough to show it.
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
        style={{
          width: '100%',
          // A 200% title needs two lines and more room; the shell asks the bar
          // for its measured height, so growing here is safe. The default page
          // keeps the same 64px bar.
          minHeight: heights.pageHeader,
          paddingVertical: largeText ? 6 : 0,
          borderBottomLeftRadius: v3.appBar.radius,
          borderBottomRightRadius: v3.appBar.radius,
          // §10: the chrome rim. One edge only, where the page scrolls under it.
          borderBottomWidth: 1,
          borderBottomColor: rims.soft,
          overflow: 'hidden',
        }}
      >
        <BlurView
          intensity={glass.blurHeader}
          tint="dark"
          pointerEvents="none"
          style={StyleSheet.absoluteFill}
        />
        <View
          pointerEvents="none"
          style={[StyleSheet.absoluteFill, { backgroundColor: glass.appBar }]}
        />

        <View
          style={{
            flex: 1,
            minHeight: heights.pageHeader,
            // The two material layers above are absolutely positioned; the bar
            // itself is `overflow: hidden`. WebKit promotes a backdrop-filter
            // layer to its own compositing layer, and without an explicit level
            // here that layer can paint over this row in a standalone web app
            // (the band draws, the mark and the actions do not).
            zIndex: 1,
            width: '100%',
            maxWidth: column,
            alignSelf: 'center',
            flexDirection: 'row',
            alignItems: 'center',
            gap: v3.appBar.contentGap,
            // The page gutter, so the bar and the body share one left edge at
            // every width.
            paddingHorizontal: spacing.screen,
          }}
        >
          {children}
        </View>
      </View>
    </View>
  );
}
