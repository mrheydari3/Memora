import { useState } from 'react';
import { View } from 'react-native';
import type { ActiveSession } from '../services/engines/types';
import { AppText, Button, Pane } from './v4';

export type SessionConflictAction = 'resume' | 'start' | 'discard' | 'cancel';

/**
 * Shown when a mode, review or lesson would replace an unfinished session.
 *
 * This panel is the app's resume conflict, and it appears in every place one is
 * possible: a second tab that finds the stored session, a run left behind by an
 * older build, or a learner who came back to Today and then chose a new mode.
 * Starting another session is never silent, and nothing here throws work away
 * in one tap.
 *
 * 5.0 makes the choice readable (B10). The panel used to be four buttons of the
 * same family, wrapped, with "Discard session" beside "Resume". Now:
 *
 * - "Resume session" is the only primary. It is what a learner opening this
 *   panel almost always wants, and it loses nothing.
 * - The start control is the secondary: it is still one press, because the
 *   caller's label already names the run ("Start Quick Recall").
 * - "Discard session" opens a second step that names the work it ends. The
 *   panel never deletes a session on the first press.
 * - "Cancel" is a text control, so it reads as "not now", not as a third
 *   destination.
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
  const [confirmingDiscard, setConfirmingDiscard] = useState(false);
  const answers = session.done;

  if (confirmingDiscard) {
    return (
      <Pane testID="session-conflict" tone="inset" style={{ gap: 10 }}>
        <View style={{ gap: 2 }}>
          <AppText variant="body" weight="semibold" headingLevel={2}>
            Discard {session.label}?
          </AppText>
          <AppText variant="bodySm" tone="muted">
            {answers} {answers === 1 ? 'answer is' : 'answers are'} saved in your record. The
            session itself ends, so it cannot be resumed.
          </AppText>
        </View>
        <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
          <Button
            label="Discard the session"
            variant="outline"
            onPress={() => {
              setConfirmingDiscard(false);
              onAction('discard');
            }}
          />
          <Button
            label="Keep it"
            variant="secondary"
            onPress={() => setConfirmingDiscard(false)}
          />
        </View>
      </Pane>
    );
  }

  return (
    <Pane testID="session-conflict" tone="inset" style={{ gap: 10 }}>
      <View style={{ gap: 2 }}>
        <AppText variant="body" weight="semibold" headingLevel={2}>
          A session is already active
        </AppText>
        <AppText variant="bodySm" tone="muted">
          {session.label} · {session.done} of {session.total} done
        </AppText>
      </View>
      <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
        <Button label="Resume session" onPress={() => onAction('resume')} />
        <Button label={startLabel} variant="secondary" onPress={() => onAction('start')} />
        <Button
          label="Discard session"
          variant="outline"
          onPress={() => setConfirmingDiscard(true)}
        />
        <Button label="Cancel" variant="text" onPress={() => onAction('cancel')} />
      </View>
    </Pane>
  );
}
