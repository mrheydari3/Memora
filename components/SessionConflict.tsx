import { View } from 'react-native';
import type { ActiveSession } from '../services/engines/types';
import { AppText, Button, Pane } from './v4';

export type SessionConflictAction = 'resume' | 'start' | 'discard' | 'cancel';

/**
 * Shown when a mode, review or lesson would replace an unfinished session.
 * Starting another session is never silent: the learner chooses.
 */
export function SessionConflict({
  session,
  onAction,
  startLabel = 'Start new session',
}: {
  session: ActiveSession;
  onAction: (action: SessionConflictAction) => void;
  startLabel?: string;
}) {
  return (
    <Pane testID="session-conflict" tone="inset" style={{ gap: 10 }}>
      <View style={{ gap: 2 }}>
        <AppText variant="body" weight="semibold">
          A session is already active
        </AppText>
        <AppText variant="bodySm" tone="muted">
          {session.label} · {session.done} of {session.total} done
        </AppText>
      </View>
      <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
        <Button label="Resume session" onPress={() => onAction('resume')} />
        <Button label={startLabel} variant="secondary" onPress={() => onAction('start')} />
        <Button label="Discard session" variant="outline" onPress={() => onAction('discard')} />
        <Button label="Cancel" variant="text" onPress={() => onAction('cancel')} />
      </View>
    </Pane>
  );
}
