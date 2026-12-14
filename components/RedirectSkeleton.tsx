/**
 * The one-line skeleton a redirect route holds while it resolves (C11).
 *
 * `/` and `/library` used to render nothing until the router replaced the URL.
 * On a slow storage read the address bar sat on `/library` over a blank canvas
 * after the splash had gone, which reads as a broken page. The redirect now runs
 * from an effect and this line keeps the layout in the meantime: one block, the
 * route's own height, and a label for a screen reader.
 */
import { View } from 'react-native';
import { Screen } from './Screen';
import { SkeletonBlock, SkeletonGroup } from './v4';
import { spacing } from '../theme/tokens';

export function RedirectSkeleton({
  label = 'Opening Today',
  testID = 'redirect-skeleton',
}: {
  label?: string;
  testID?: string;
}) {
  return (
    <Screen scroll gutter edges={['top', 'left', 'right']}>
      <View style={{ paddingTop: spacing.section }}>
        <SkeletonGroup label={label} delay={0} testID={testID}>
          <SkeletonBlock width="46%" height={22} radius={7} />
        </SkeletonGroup>
      </View>
    </Screen>
  );
}
