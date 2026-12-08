import { StyleSheet, View } from 'react-native';
import { BlurView } from 'expo-blur';
import { glass } from '../../theme/tokens';
import { v3 } from '../../theme/v3';

/**
 * HeaderGlass — the frosting under the app bar, in the dock's exact material.
 *
 * The dock and the app bar are the app's two chrome surfaces, and they are now
 * the same two ingredients: `glass.blurHeader` (40) of `dark` refraction from
 * `expo-blur`, and the `glass.appBar` ink wash at 20%. The wash stays on the bar
 * (`FloatingHeader`), which keeps its own 1px `rims.soft` hairline and its 20px
 * bottom curve; this layer is only the refraction, sized to the bar and rounded
 * to the same corners so the blurred band ends where the bar does.
 *
 * ## Why the layer is behind the bar, not inside it
 *
 * The bar once held a `BlurView` plus a wash as two absolutely positioned layers
 * with the content row after them. On iOS WebKit that band painted and its
 * content did not: a promoted `backdrop-filter` layer can paint above a
 * following sibling that has no explicit stacking level
 * (`docs/audit/phase11/batch-10-device-defects.md`). `tests/boot/phase11-appbar`
 * exists to keep that construct out of the bar.
 *
 * So the filter lives here instead: a sibling of the whole header, one level
 * below it (`Screen` puts the header at 20, this at 19) and above the body. The
 * bar is painted after this layer in both DOM and stacking order, so no engine
 * can decide the band outranks the mark and the actions, and the guard in the
 * app-bar spec keeps its teeth.
 *
 * ## Behaviour
 *
 * Nothing here animates, reads a setting or holds state: Reduce motion changes
 * nothing about it. It is `pointerEvents="none"` and hidden from assistive
 * technology, so it adds no target and no name. Where `backdrop-filter` is not
 * supported — and on Android without a blur target — `expo-blur` draws nothing
 * and the bar keeps the same 20% wash the dock falls back to, so the surface
 * degrades exactly as the tab bar does.
 */
/**
 * The bar's 1px edge, as a value both this layer and `FloatingHeader` use.
 *
 * The bar's `minHeight` is content-box, so its painted box is the height the
 * shell measured plus this rim. The band has to reach the bottom of the paint,
 * not the bottom of the measurement, or a hairline of unfiltered page shows
 * just above the bar's own hairline.
 */
export const HEADER_RIM = 1;

export function HeaderGlass({ height }: { height: number }) {
  if (height <= 0) return null;

  return (
    <View
      testID="page-header-glass"
      pointerEvents="none"
      aria-hidden
      style={[
        styles.clip,
        {
          height: height + HEADER_RIM,
          borderBottomLeftRadius: v3.appBar.radius,
          borderBottomRightRadius: v3.appBar.radius,
        },
      ]}
    >
      <BlurView intensity={glass.blurHeader} tint="dark" style={StyleSheet.absoluteFill} />
    </View>
  );
}

const styles = StyleSheet.create({
  clip: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    // One below the header wrapper's 20: the bar and its content always paint
    // above this layer, whatever the engine does with the promoted filter.
    zIndex: 19,
    overflow: 'hidden',
    borderCurve: 'continuous',
  },
});
