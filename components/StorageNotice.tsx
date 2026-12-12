/**
 * A quiet, non-blocking storage notice.
 *
 * This is deliberately not an alert dialog: the session must keep working when
 * localStorage is full or blocked. It never covers a page header and it never
 * covers a page body — on a wide screen it floats above the dock, and on a phone
 * it is drawn inside the page, as the first row of the scrolling body, so it
 * takes its own space instead of sitting on top of the content. It disappears on
 * the first successful save.
 *
 * The scheduler adds a second source of rows: the one-time move onto FSRS-7 says
 * what it is doing, and says why it could not finish. That row keeps its own
 * test id and its own line, so a full-storage notice and the move's message are
 * both visible instead of one hiding the other.
 */
import { Pressable, View } from 'react-native';
import { useViewportInsets } from '../hooks/useViewportInsets';
import { AppText } from './AppText';
import { Icon } from './Icon';
import { useLearningStore } from '../store/useLearningStore';
import { colors, iconSize, radii, space, tabBar } from '../theme/tokens';

type Notice = { id: string; kind: string; message: string };

/**
 * The rows this shell has to say, in the order they are read.
 *
 * Exported as a hook so a page can ask whether a row exists before it gives the
 * in-flow slot any space: an empty wrapper would still add its padding.
 */
function useNotices(): Notice[] {
  const saveNotice = useLearningStore((store) => store.saveNotice);
  const engineIssue = useLearningStore((store) => store.engineIssue);
  const engineNotice = useLearningStore((store) => store.engineNotice);
  const repairNotice = useLearningStore((store) => store.repairNotice);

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
  return notices;
}

/** How many rows the shell would draw. Lets a page skip an empty slot. */
export function useStorageNoticeCount(): number {
  return useNotices().length;
}

export function StorageNotice({ variant = 'overlay' }: { variant?: 'overlay' | 'page' }) {
  const notices = useNotices();
  const viewport = useViewportInsets();
  if (notices.length === 0) return null;

  /**
   * One glyph per notice kind: a full store, a recovery, a merge and an
   * unavailable store each read differently at a glance. The message stays the
   * name of the row, so this is a cue beside the words, never its replacement.
   */
  const iconFor = (notice: Notice) =>
    notice.kind === 'engine'
      ? 'brain'
      : notice.kind === 'trimmed'
        ? 'trash'
        : notice.kind === 'conflict'
          ? 'arrows-clockwise'
          : notice.kind === 'repaired'
            ? 'wrench'
            : notice.kind === 'quota'
              ? 'database'
              : 'cloud-slash';

  const rows = notices.map((notice) => (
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
        gap: space.md,
        paddingHorizontal: space.md,
        paddingVertical: space.md,
        borderRadius: radii.menu,
        backgroundColor: colors.surfaceContainerHighest,
      }}
    >
      <Icon name={iconFor(notice)} size={iconSize.md} color={colors.warning} />
      <AppText variant="caption" style={{ flex: 1 }}>
        {notice.message}
      </AppText>
      {/* A write failure offers one retry in the row itself. The warning levels
          keep the same surface; only the control is added (plan §3.9.5). */}
      {notice.kind === 'quota' || notice.kind === 'unavailable' ? (
        <Pressable
          testID="storage-notice-retry"
          accessibilityRole="button"
          onPress={() => {
            void useLearningStore.getState().retrySave();
          }}
          style={({ pressed }) => ({
            minHeight: 44,
            minWidth: 44,
            justifyContent: 'center',
            paddingHorizontal: 4,
            opacity: pressed ? 0.8 : 1,
          })}
        >
          <AppText variant="caption" weight="semibold" tone="accent">
            Try again
          </AppText>
        </Pressable>
      ) : null}
    </View>
  ));

  // Inside the page: the rows take their own room at the top of the scrolling
  // body, so nothing is ever drawn over. The page supplies the gutter.
  if (variant === 'page') {
    return (
      <View style={{ alignItems: 'center', gap: space.md, paddingBottom: space.sm }}>
        {rows}
      </View>
    );
  }

  return (
    <View
      pointerEvents="none"
      style={{
        position: 'absolute',
        // Anchored to the shell's bottom edge, above the floating dock. The
        // previous top anchor covered the first page header — the Settings hero
        // on a refusal — so a notice could hide the very page it was about.
        bottom: viewport.bottom + tabBar.height + space.md,
        left: space.lg,
        right: space.lg,
        zIndex: 100,
        alignItems: 'center',
        gap: space.md,
      }}
    >
      {rows}
    </View>
  );
}
