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
 * Two callers change the frame, and both say why:
 *
 * - `actionMinHeight` — a rating step reserves the height of the grid that is
 *   coming (four tiles, or 2 × 2 at large text), not the height of the single
 *   button that is on screen before the reveal. The note therefore stays put
 *   when "Show answer" turns into four ratings.
 * - `compact` — a typed step puts its field and its "Check answer" in the
 *   stage, under the prompt, so the dock keeps only the note and the promise.
 *   That is what leaves room above the keyboard for both (A2).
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
  actionMinHeight,
  compact = false,
  reserveNote = true,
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
  /** Taller reserve for a multi-row action (the 2 × 2 rating grid). */
  actionMinHeight?: number;
  /** Note and promise only: the step keeps its own action in the stage. */
  compact?: boolean;
  /**
   * Reserve the note line even when there is nothing to say.
   *
   * The slot exists so a verdict can land without moving the action below it.
   * A step whose note is gone for good — a revealed rating card, which has
   * nothing to say above its rating row — has no such moment, so it passes
   * false: the empty slot and its spacing collapse, the card above grows into
   * them, and the action stays exactly where it already sat, because the dock
   * is bottom-anchored (5.0.7).
   */
  reserveNote?: boolean;
  testID?: string;
  maxWidth?: number;
}) {
  // An unreserved note slot takes no room and no gap: `display: none` removes
  // it from the frame instead of leaving an empty line above the action, and
  // the dock's own top padding goes with it (14 = 8 + the 6 px row gap).
  const noteSlot = reserveNote
    ? { minHeight: heights.sessionNote, justifyContent: 'center' as const }
    : { display: 'none' as const };

  return (
    <View
      testID={testID}
      style={{
        minHeight: compact
          ? undefined
          : reserveNote
            ? heights.sessionDock
            : heights.sessionDock - heights.sessionNote - 14,
        paddingHorizontal: spacing.screen,
        paddingTop: reserveNote ? 8 : 0,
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
          style={noteSlot}
          accessibilityLiveRegion={noteAlert ? 'polite' : 'none'}
          accessibilityRole={noteAlert ? 'alert' : undefined}
        >
          {note}
        </View>
        {compact ? null : (
          <View
            style={{
              minHeight: Math.max(heights.sessionAction, actionMinHeight ?? 0),
              justifyContent: 'center',
            }}
          >
            {action}
          </View>
        )}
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
