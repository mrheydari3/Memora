import { Pressable, View } from 'react-native';
import { useRouter } from 'expo-router';
import { pushOnce } from '../../services/navigation';
import { PageHeader, SectionHeading, Surface } from '../../components/v3';
import { AppText, Screen } from '../../components';
import { colors, iconSize } from '../../theme/tokens';
import { v3 } from '../../theme/v3';
import { MaterialIcons } from '../../components/Icon';

type PracticeMode = { id: string; label: string; blurb: string };

/** The nine approved modes. Mode sessions land with the Phase 4 session screen. */
const MODES: PracticeMode[] = [
  { id: 'quick', label: 'Quick Recall', blurb: 'Choose the Persian meaning. Eight questions, no timer.' },
  { id: 'reverse', label: 'Reverse Recall', blurb: 'See Persian, produce the English word.' },
  { id: 'spelling', label: 'Spelling', blurb: 'Type the English word from its meaning and hint.' },
  { id: 'listening', label: 'Listening', blurb: 'Hear the word and choose what you heard.' },
  { id: 'matching', label: 'Word Matching', blurb: 'Two rounds of four pairs, matched first try.' },
  { id: 'cloze', label: 'Fill in the Blank', blurb: 'Restore the missing word in a real example.' },
  { id: 'speed', label: 'Speed Challenge', blurb: 'Six questions against the clock, for fluency.' },
  { id: 'difficult', label: 'Difficult Words', blurb: 'Words you lapsed or missed, in rotation.' },
  { id: 'mixed', label: 'Mixed Practice', blurb: 'Recognition, production, spelling and sentences.' },
];

export default function PracticeScreen() {
  const router = useRouter();

  return (
    <Screen scroll gutter tabClearance header={<PageHeader title="Practice" />}>
      <Surface tone="scene" radius="card">
        <AppText variant="caption" tone="muted">
          Deliberate practice
        </AppText>
        <AppText variant="headline" weight="semibold" style={{ marginTop: 4 }}>
          Try without the schedule
        </AppText>
        <AppText variant="bodySm" tone="muted" style={{ marginTop: 4 }}>
          Practice never writes a memory schedule, so experimenting can never
          inflate mastery.
        </AppText>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Practise the A1 deck"
          onPress={() => pushOnce(router, '/deck/deck-en-a1')}
          style={{ marginTop: 14 }}
        >
          <Surface tone="inset" radius="control" padding="md">
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
              <MaterialIcons name="play-arrow" size={iconSize.md} color={colors.primary} />
              <AppText variant="body" weight="semibold" tone="accent" style={{ flex: 1 }}>
                Practise the A1 deck
              </AppText>
              <MaterialIcons
                name="chevron-right"
                size={iconSize.md}
                color={colors.outline}
              />
            </View>
          </Surface>
        </Pressable>
      </Surface>

      <View style={{ marginTop: v3.spacing.page }}>
        <SectionHeading label="Modes" hint={`${MODES.length} modes`} />
        <View style={{ gap: 8, marginTop: 10 }}>
          {MODES.map((mode) => (
            <Surface key={mode.id} tone="pane" radius="card" padding="md">
              <View style={{ flexDirection: 'row', gap: 10 }}>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <AppText variant="body" weight="semibold">
                    {mode.label}
                  </AppText>
                  <AppText variant="caption" tone="muted" style={{ marginTop: 2 }}>
                    {mode.blurb}
                  </AppText>
                </View>
              </View>
            </Surface>
          ))}
        </View>
      </View>
    </Screen>
  );
}
