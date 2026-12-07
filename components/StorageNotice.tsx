/**
 * A quiet, non-blocking storage notice.
 *
 * This is deliberately not an alert dialog: the session must keep working when
 * localStorage is full or blocked. It sits above the shell's bottom edge — never
 * over a page header — does not accept pointer events, and disappears on the
 * first successful save.
 *
 * The scheduler adds a second source of rows: the one-time move onto FSRS-7 says
 * what it is doing, and says why it could not finish. That row keeps its own
 * test id and its own line, so a full-storage notice and the move's message are
 * both visible instead of one hiding the other.
 */
import { View } from 'react-native';
import { useViewportInsets } from '../hooks/useViewportInsets';
import { AppText } from './AppText';
import { MaterialIcons } from './Icon';
import { useLearningStore } from '../store/useLearningStore';
import { colors, iconSize, radii, spacing, tabBar } from '../theme/tokens';

type Notice = { id: string; kind: string; message: string };

export function StorageNotice() {
  const saveNotice = useLearningStore((store) => store.saveNotice);
  const engineIssue = useLearningStore((store) => store.engineIssue);
  const engineNotice = useLearningStore((store) => store.engineNotice);
  const repairNotice = useLearningStore((store) => store.repairNotice);
  const viewport = useViewportInsets();

  // A scheduler that could not load is louder than a save notice: it is why a
  // due date is not moving, so it takes the first row while it lasts.
  const engineMessage = engineIssue ?? engineNotice;
  const notices: Notice[] = [];
  if (engineMessage) {
    notices.push({ id: 'engine-setup-notice', kind: 'engine', message: engineMessage });
  }
  if (saveNotice) {
    notices.push({ id: 'storage-save-notice', kind: saveNotice.kind, message: saveNotice.message });
  }
  if (repairNotice) {
    notices.push({ id: 'storage-repair-notice', kind: 'repaired', message: repairNotice });
  }
  if (notices.length === 0) return null;

  /**
   * One glyph per notice kind: a full store, a recovery, a merge and an
   * unavailable store each read differently at a glance. The message stays the
   * name of the row, so this is a cue beside the words, never its replacement.
   */
  const iconFor = (notice: Notice) =>
    notice.kind === 'engine'
      ? 'memory'
      : notice.kind === 'trimmed'
        ? 'auto-delete'
        : notice.kind === 'conflict'
          ? 'sync'
          : notice.kind === 'repaired'
            ? 'healing'
            : notice.kind === 'quota'
              ? 'storage'
              : 'cloud-off';

  return (
    <View
      pointerEvents="none"
      style={{
        position: 'absolute',
        // Anchored to the shell's bottom edge, above the floating dock. The
        // previous top anchor covered the first page header — the Settings hero
        // on a refusal — so a notice could hide the very page it was about.
        bottom: viewport.bottom + tabBar.height + spacing.row,
        left: spacing.screen,
        right: spacing.screen,
        zIndex: 100,
        alignItems: 'center',
        gap: spacing.row,
      }}
    >
      {notices.map((notice) => (
        <View
          key={notice.id}
          testID={notice.id}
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
          <MaterialIcons name={iconFor(notice)} size={iconSize.md} color={colors.warning} />
          <AppText variant="caption" style={{ flex: 1 }}>
            {notice.message}
          </AppText>
        </View>
      ))}
    </View>
  );
}
