/**
 * AppBar — one title, one optional back control, one optional action.
 *
 * The 5.0 bar (plan §5.8). Height is a `minHeight`, never a fixed `height`: at
 * 200 % text the title wraps onto a second line and the bar grows with it
 * instead of clipping the words. The leading and action slots are 44 × 44 on
 * their own, so the bar is never the reason a target fails WCAG 2.5.8.
 *
 * Focus: the bar does not draw a ring. Every focusable control inside it is a
 * real button on the page's one `:focus-visible` rule (2 px accent, offset
 * -2 px, so the ring sits inside the control) — see `global.css`.
 */
import { View } from 'react-native';
import { AppText } from './AppText';
import { IconButton } from './IconButton';
import { heights, space } from '../theme/tokens';

export type AppBarProps = {
  title: string;
  /** Renders the back control when given. */
  onBack?: () => void;
  backLabel?: string;
  /** A single control at the trailing edge (one action, not a row of them). */
  action?: React.ReactNode;
  testID?: string;
};

export function AppBar({
  title,
  onBack,
  backLabel = 'Go back',
  action,
  testID = 'app-bar',
}: AppBarProps) {
  return (
    <View
      testID={testID}
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: space.xs,
        minHeight: heights.appbar,
        paddingVertical: space['2xs'],
      }}
    >
      {onBack ? (
        <View
          style={{
            minWidth: heights.hit,
            minHeight: heights.hit,
            alignItems: 'flex-start',
            justifyContent: 'center',
          }}
        >
          <IconButton
            icon="arrow-left"
            size="lg"
            accessibilityLabel={backLabel}
            onPress={onBack}
          />
        </View>
      ) : null}

      <View style={{ flex: 1, minWidth: 0 }}>
        <AppText variant="title" headingLevel={1}>
          {title}
        </AppText>
      </View>

      {action ? (
        <View
          style={{
            minWidth: heights.hit,
            minHeight: heights.hit,
            alignItems: 'flex-end',
            justifyContent: 'center',
          }}
        >
          {action}
        </View>
      ) : null}
    </View>
  );
}
