/**
 * The session's bottom action area — one fixed frame for the whole question.
 *
 * The old footer was a stack of optional pieces: a feedback panel, a hint, the
 * button. Its height therefore changed the moment an answer landed, and because
 * the answer grid above it was `flex: 1`, every tile resized and moved. This
 * dock is the fix at the source: the note line and the action row are reserved
 * from the first frame, so the Continue button sits exactly where it will sit
 * after validation, the answer tiles keep their geometry, and only colour,
 * opacity and the icon state change.
 *
 * The reserved sizes are tokens (`heights.sessionDock`, `sessionNote`,
 * `sessionAction`), and they are minimums: at 200% text the note may wrap to a
 * second line and the dock grows with it instead of clipping the words.
 */
import { View } from 'react-native';
import { colors, heights, spacing } from '../../theme/tokens';

export function SessionDock({
  note,
  action,
  noteAlert = false,
  testID = 'session-footer',
  maxWidth = 760,
}: {
  /** One line of guidance or verdict. Never restates the answer. */
  note?: React.ReactNode;
  /** The one action for this step: a button, or the rating row. */
  action?: React.ReactNode;
  /** Mark the note as a live result, so a screen reader announces it. */
  noteAlert?: boolean;
  testID?: string;
  maxWidth?: number;
}) {
  return (
    <View
      testID={testID}
      style={{
        minHeight: heights.sessionDock,
        paddingHorizontal: spacing.screen,
        paddingTop: 8,
        paddingBottom: 8,
        backgroundColor: colors.surface,
        alignItems: 'center',
      }}
    >
      <View
        style={{
          width: '100%',
          maxWidth,
          flex: 1,
          justifyContent: 'flex-end',
          gap: 6,
        }}
      >
        <View
          testID="session-note"
          style={{ minHeight: heights.sessionNote, justifyContent: 'center' }}
          accessibilityLiveRegion={noteAlert ? 'polite' : 'none'}
          accessibilityRole={noteAlert ? 'alert' : undefined}
        >
          {note}
        </View>
        <View style={{ minHeight: heights.sessionAction, justifyContent: 'center' }}>{action}</View>
      </View>
    </View>
  );
}
