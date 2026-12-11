/**
 * Stat — one measured figure and its caption (plan §5.8).
 *
 * `large` draws the number on the `metric` step, `small` on `display-s`; the
 * caption stays on `caption`. Both steps are `rem` on web, so the figure grows
 * with the reader's text size instead of staying a fixed pixel value.
 */
import { View } from 'react-native';
import { AppText } from './AppText';
import { roles, space, typeStyle } from '../theme/tokens';

export type StatProps = {
  value: string;
  label: string;
  /** `large` = metric, `small` = display-s. */
  size?: 'large' | 'small';
  /** `quiet` for a figure that is secondary to the page's one hero number. */
  tone?: 'default' | 'quiet';
  testID?: string;
};

export function Stat({ value, label, size = 'large', tone = 'default', testID = 'stat' }: StatProps) {
  return (
    <View testID={testID} style={{ minWidth: 0, gap: space['2xs'], minHeight: space['6xl'] + space.xs }}>
      <AppText
        variant={size === 'large' ? 'display' : 'displayS'}
        tone={tone === 'quiet' ? 'muted' : 'default'}
        style={size === 'large' ? typeStyle('metric') : typeStyle('displayS')}
      >
        {value}
      </AppText>
      <AppText variant="caption" tone="tertiary">
        {label}
      </AppText>
    </View>
  );
}

/** The colour a figure never invents: it is stated here only to keep roles near. */
export const STAT_ROLES = { quiet: roles.textDim } as const;
