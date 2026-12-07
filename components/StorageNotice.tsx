/**
 * A quiet, non-blocking storage notice.
 *
 * This is deliberately not an alert dialog: the session must keep working when
 * localStorage is full or blocked. It sits above the page, does not accept
 * pointer events, and disappears on the first successful save.
 */
import { View } from 'react-native';
import { useViewportInsets } from '../hooks/useViewportInsets';
import { AppText } from './AppText';
import { MaterialIcons } from './Icon';
import { useLearningStore } from '../store/useLearningStore';
import { colors, heights, iconSize, radii, spacing } from '../theme/tokens';

export function StorageNotice() {
  const saveNotice = useLearningStore((store) => store.saveNotice);
  const engineIssue = useLearningStore((store) => store.engineIssue);
  const viewport = useViewportInsets();
  // A scheduler that could not load is louder than a save notice: it is why a
  // due date is not moving, so it takes the row while it lasts.
  const notice = engineIssue
    ? { kind: 'unavailable' as const, message: engineIssue }
    : saveNotice;
  if (!notice) return null;
  const icon = engineIssue
    ? 'memory'
    : notice.kind === 'trimmed'
      ? 'auto-delete'
      : notice.kind === 'conflict'
        ? 'sync'
        : 'cloud-off';

  return (
    <View
      pointerEvents="none"
      style={{
        position: 'absolute',
        top: viewport.top + heights.appbar + spacing.row,
        left: spacing.screen,
        right: spacing.screen,
        zIndex: 100,
        alignItems: 'center',
      }}
    >
      <View
        testID="storage-save-notice"
        accessible
        role="status"
        aria-live="polite"
        accessibilityLiveRegion="polite"
        style={{
          width: '100%',
          maxWidth: 720,
          minHeight: 44,
          flexDirection: 'row',
          alignItems: 'center',
          gap: spacing.row,
          paddingHorizontal: spacing.row,
          paddingVertical: spacing.row,
          borderRadius: radii.menu,
          backgroundColor: colors.surfaceContainerHighest,
        }}
      >
        <MaterialIcons name={icon} size={iconSize.md} color={colors.warning} />
        <AppText variant="caption" style={{ flex: 1 }}>
          {notice.message}
        </AppText>
      </View>
    </View>
  );
}
