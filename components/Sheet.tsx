/**
 * Sheet — the shared decision sheet: a title, a body and up to two actions.
 *
 * It composes `BottomSheetModal`, which already owns the parts a sheet must get
 * right: the dimmed canvas, focus moving into the panel and back to the trigger,
 * Escape on web, the Android hardware Back button (`onRequestClose`), a scrim
 * press, and the safe-area padding under the actions. Re-implementing those here
 * would be a second, weaker answer to the same problem.
 *
 * Phase 1b builds and tests it; a screen adopts it when it needs a decision
 * (Phase 3's pause sheet, Phase 6's restore sheet).
 */
import { View } from 'react-native';
import { AppText } from './AppText';
import { Button } from './Button';
import { ActionPill } from './ActionPill';
import { BottomSheetModal } from './BottomSheetModal';
import { space } from '../theme/tokens';

export type SheetAction = {
  label: string;
  onPress: () => void;
  /** The second action is secondary unless it is stated as destructive. */
  variant?: 'primary' | 'secondary';
  destructive?: boolean;
};

export type SheetProps = {
  visible: boolean;
  onClose: () => void;
  title: string;
  /** One short paragraph. Anything longer belongs in the body they open. */
  body?: string;
  /** At most two: the plan's sheet never offers a third door. */
  actions?: SheetAction[];
  /** Extra body content between the paragraph and the actions. */
  children?: React.ReactNode;
  testID?: string;
};

export function Sheet({
  visible,
  onClose,
  title,
  body,
  actions = [],
  children,
  testID = 'sheet',
}: SheetProps) {
  const [first, second] = actions.slice(0, 2);

  return (
    <BottomSheetModal visible={visible} onClose={onClose} title={title} compact>
      <View testID={testID} style={{ gap: space.md }}>
        {body ? (
          <AppText variant="body" tone="muted">
            {body}
          </AppText>
        ) : null}
        {children}
        {first ? (
          first.variant === 'primary' || first.variant === undefined ? (
            <ActionPill label={first.label} onPress={first.onPress} />
          ) : (
            <Button label={first.label} variant="secondary" onPress={first.onPress} />
          )
        ) : null}
        {second ? (
          <Button
            label={second.label}
            variant={second.destructive ? 'text' : 'secondary'}
            destructive={second.destructive}
            onPress={second.onPress}
          />
        ) : null}
      </View>
    </BottomSheetModal>
  );
}
