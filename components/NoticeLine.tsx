/**
 * NoticeLine — one quiet line of text for a state or a hint (plan §5.8).
 *
 * A line, not a banner: it sits in the page flow, never over the primary action
 * or the dock, and it is 44 high so it stays a comfortable target when it
 * carries an action. `warning` and `danger` announce themselves; `info` is a
 * hint and stays silent for a screen reader.
 */
import { View } from 'react-native';
import { AppText } from './AppText';
import type { TextTone } from './AppText';
import { Icon } from './Icon';
import { heights, iconSize, roles, space } from '../theme/tokens';

type IconName = React.ComponentProps<typeof Icon>['name'];

export type NoticeLineProps = {
  children: React.ReactNode;
  tone?: 'info' | 'warning' | 'danger';
  icon?: IconName;
  /** An optional control at the end of the line (for example "Try again"). */
  action?: React.ReactNode;
  testID?: string;
};

const TONE_TEXT: Record<NonNullable<NoticeLineProps['tone']>, TextTone> = {
  info: 'muted',
  warning: 'warning',
  danger: 'danger',
};

const TONE_GLYPH: Record<NonNullable<NoticeLineProps['tone']>, string> = {
  info: roles.textDim,
  warning: roles.warning,
  danger: roles.danger,
};

export function NoticeLine({
  children,
  tone = 'info',
  icon,
  action,
  testID = 'notice-line',
}: NoticeLineProps) {
  const risk = tone !== 'info';

  return (
    <View
      testID={testID}
      accessible={!action}
      accessibilityRole={risk ? 'alert' : 'text'}
      style={{
        minHeight: heights.hit,
        flexDirection: 'row',
        alignItems: 'center',
        gap: space.sm,
      }}
    >
      {icon ? <Icon name={icon} size={iconSize.xs} color={TONE_GLYPH[tone]} /> : null}
      <View style={{ flex: 1, minWidth: 0 }}>
        <AppText variant="bodySm" tone={TONE_TEXT[tone]}>
          {children}
        </AppText>
      </View>
      {action}
    </View>
  );
}
