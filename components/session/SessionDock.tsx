/**
 * The session's bottom action area — one fixed frame for the whole question.
 *
 * The old footer was a stack of optional pieces: a feedback panel, a hint, the
 * button and a standing promise. Its height therefore changed the moment an
 * answer landed, and because the answer grid above it was `flex: 1`, every tile
 * resized and moved. This dock is the fix at the source: the note line, the
 * action row and the promise are reserved from the first frame, so the Continue
 * button sits exactly where it will sit after validation, the answer tiles keep
 * their geometry, and only colour, opacity and the icon state change.
 *
 * The reserved sizes are tokens (`heights.sessionDock`, `sessionNote`,
 * `sessionAction`, `sessionPromise`), and they are minimums: at 200% text a line
 * may wrap and the dock grows with it instead of clipping the words.
 *
 * It paints no surface of its own. The feedback block used to sit on a raised
 * fill that read as a second card over the page; the dock now leaves the canvas
 * bare behind the note, the action and the reserved promise line. Every slot
 * keeps its box, so removing the fill moves nothing.
 */
import { View } from 'react-native';
import { heights, spacing } from '../../theme/tokens';

export function SessionDock({
  note,
  action,
  promise,
  noteAlert = false,
  testID = 'session-footer',
  maxWidth = 760,
}: {
  /** One line of guidance or verdict. Never restates the answer. */
  note?: React.ReactNode;
  /** The one action for this step: a button, or the rating row. */
  action?: React.ReactNode;
  /** The session-kind promise, unchanged copy, under the action. */
  promise?: React.ReactNode;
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
        <View
          testID="session-promise"
          style={{ minHeight: heights.sessionPromise, justifyContent: 'center' }}
        >
          {promise}
        </View>
      </View>
    </View>
  );
}
