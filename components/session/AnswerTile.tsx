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
 */
import { View } from 'react-native';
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
              announced. */}
          <View
            style={{
              minHeight: typography.caption.lineHeight,
              justifyContent: 'center',
            }}
          >
            {outcome ? (
              <AppText
                variant="caption"
                weight="semibold"
                align="center"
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
