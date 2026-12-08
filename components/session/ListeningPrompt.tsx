/**
 * The listening prompt.
 *
 * A listening question hides the word and speaks it. It lives in its own
 * component for one reason: the speech control owns state (a failure message),
 * and the session's StepView returns early for every other exercise kind, so a
 * hook there would run conditionally. The failure is drawn in the prompt card,
 * never as a floating notice over the answer options.
 */
import { useState } from 'react';
import { View } from 'react-native';
import { AppText } from '../AppText';
import { AudioButton } from '../v4';
import { colors, radii } from '../../theme/tokens';

export function ListeningPrompt({ text }: { text: string }) {
  const [error, setError] = useState<string | null>(null);
  return (
    <View style={{ alignItems: 'center', gap: 8, paddingVertical: 8, alignSelf: 'stretch' }}>
      <AudioButton text={text} label="Play the word" auto onError={setError} />
      <AppText variant="bodySm" tone="tertiary">
        Audio only — the word is hidden.
      </AppText>
      {error ? (
        <View
          accessibilityRole="alert"
          style={{
            width: '100%',
            paddingHorizontal: 10,
            paddingVertical: 8,
            borderRadius: radii.control,
            backgroundColor: colors.warningSoft,
          }}
        >
          <AppText variant="caption" tone="warning">
            {error}
          </AppText>
        </View>
      ) : null}
    </View>
  );
}
