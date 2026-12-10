/**
 * One answer option — the same box before and after validation.
 *
 * The defect this removes: the verdict used to be appended inside the row, so
 * the row's content grew by a line and (with `flex: 1` in a column) every tile
 * above it resized and moved. Here the verdict's line is reserved on the first
 * frame and stays reserved — hidden, not absent — so the tile's height, width,
 * padding, radius and text position are identical whether the answer is still
 * open or already judged. Only the fill, the badge glyph and the verdict's
 * opacity change.
 *
 * The badge is always the same 24×24 box, so a check or an error mark replaces
 * the number without nudging the answer text.
 *
 * The verdict word lives in that leading status slot, not centred under the
 * answer: it starts at the badge's trailing edge, in the line the tile already
 * reserves, left-aligned. The copy under the meaning is gone, and because the
 * line was reserved before the answer there is still nothing to move.
 */
import { View, useWindowDimensions } from 'react-native';
import { AppText } from '../AppText';
import { Icon } from '../Icon';
import { HapticPressable } from '../haptics/HapticPressable';
import { colors, fills, heights, iconSize, radii, spacing, typography } from '../../theme/tokens';

export type AnswerTileState = 'idle' | 'correct' | 'wrong' | 'dim';

const OUTCOME: Record<AnswerTileState, string | null> = {
  idle: null,
  correct: 'Correct',
  wrong: 'Not quite',
  dim: null,
};

export function AnswerTile({
  index,
  text,
  language,
  state,
  disabled,
  onPress,
  testID,
}: {
  index: number;
  text: string;
  language: 'en' | 'fa';
  state: AnswerTileState;
  disabled: boolean;
  onPress: () => void;
  testID?: string;
}) {
  const outcome = OUTCOME[state];
  // The filling behaviour is the phone layout. The tablet/desktop session keeps
  // the geometry it shipped with until its own pass.
  const { width } = useWindowDimensions();
  const mobile = width < 768;
  const background =
    state === 'correct'
      ? colors.successSoft
      : state === 'wrong'
        ? colors.errorSoft
        : fills.control;

  return (
    <HapticPressable
      testID={testID}
      intent="answer.select"
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="radio"
      accessibilityState={{ disabled }}
      aria-checked={state === 'correct' || state === 'wrong'}
      accessibilityLabel={`${index + 1}. ${text}${outcome ? ` — ${outcome}` : ''}`}
      style={({ pressed }) => ({
        width: '100%',
        // The four answers share the column that is left between the prompt and
        // the dock: each tile takes its share of the spare height instead of
        // leaving a dead band under the last choice. Growth is extra space only
        // — a tile never shrinks below its content, so a long Persian meaning
        // still wraps and the grid still scrolls on a short screen.
        flexGrow: mobile ? 1 : 0,
        flexShrink: 0,
        minHeight: heights.quizAnswer,
        borderRadius: radii.control,
        backgroundColor: background,
        paddingHorizontal: spacing.row,
        paddingVertical: 12,
        justifyContent: 'center',
        opacity: state === 'dim' ? 0.55 : pressed ? 0.8 : 1,
      })}
    >
      <View
        style={{
          width: '100%',
          flexDirection: 'row',
          alignItems: 'center',
          gap: spacing.gutter,
        }}
      >
        <View
          testID="choice-number"
          style={{
            width: 24,
            height: 24,
            borderRadius: radii.pill,
            backgroundColor: fills.tile,
            alignItems: 'center',
            justifyContent: 'center',
            flexShrink: 0,
          }}
        >
          {outcome ? (
            <Icon
              name={state === 'correct' ? 'check' : 'x'}
              size={iconSize.sm}
              color={state === 'correct' ? colors.success : colors.warning}
            />
          ) : (
            <AppText variant="caption" tone="tertiary">
              {index + 1}
            </AppText>
          )}
        </View>

        <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
          <AppText variant="body" weight="medium" align="center" language={language}>
            {text}
          </AppText>
          {/* Reserved on every frame: the same line box whether or not a
              verdict exists. The placeholder is a non-breaking space at zero
              opacity, so it lays out exactly like the verdict and is never
              announced.

              The line is pulled back to the badge's trailing edge
              (`-spacing.gutter` is the badge/text gap), so the verdict reads as
              the leading status slot's own label instead of a second line under
              the meaning. The pull-back is horizontal only: the line keeps its
              reserved height and the row cannot grow. */}
          <View
            testID="choice-status-line"
            style={{
              minHeight: typography.caption.lineHeight,
              justifyContent: 'center',
              marginLeft: -spacing.gutter,
            }}
          >
            {outcome ? (
              <AppText
                testID="choice-verdict"
                variant="caption"
                weight="semibold"
                align="left"
                tone={state === 'correct' ? 'success' : 'warning'}
                accessibilityRole="alert"
              >
                {outcome}
              </AppText>
            ) : (
              <AppText
                variant="caption"
                weight="semibold"
                align="center"
                style={{ opacity: 0 }}
                aria-hidden
                accessibilityElementsHidden
                importantForAccessibility="no-hide-descendants"
              >
                {'\u00A0'}
              </AppText>
            )}
          </View>
        </View>

        {/* Balances the badge column so the answer stays centred in the row. */}
        <View aria-hidden style={{ width: 24, height: 24, flexShrink: 0 }} />
      </View>
    </HapticPressable>
  );
}
