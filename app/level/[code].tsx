import { Pressable, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { pushOnce } from '../../services/navigation';
import { PageHeader, SectionHeading, Surface } from '../../components/v3';
import { AppText, Screen } from '../../components';
import { getLevel } from '../../services/engines/curriculum';
import { colors, iconSize } from '../../theme/tokens';
import { MaterialIcons } from '../../components/Icon';

/** A level's units and lessons; `/level/A1` is a supported deep link. */
export default function LevelScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ code?: string }>();
  const level = getLevel((params.code ?? '').toUpperCase());

  if (!level) {
    return (
      <Screen scroll gutter header={<PageHeader title="Level" back />}>
        <Surface tone="pane" radius="card" padding="md">
          <AppText variant="body" weight="semibold">
            That level does not exist
          </AppText>
          <AppText variant="bodySm" tone="muted" style={{ marginTop: 4 }}>
            Open Learn to choose one of the five CEFR levels.
          </AppText>
        </Surface>
      </Screen>
    );
  }

  return (
    <Screen scroll gutter header={<PageHeader title={`${level.code} · ${level.name}`} back />}>
      <Surface tone="scene" radius="card">
        <AppText variant="bodySm" tone="muted">
          {level.blurb}
        </AppText>
        <AppText variant="caption" tone="tertiary" style={{ marginTop: 8 }}>
          {`${level.units.length} units · ${level.lessons.length} lessons · ${level.words.length.toLocaleString('en-US')} words`}
        </AppText>
      </Surface>

      {level.units.map((unit) => (
        <View key={unit.id} style={{ marginTop: 18 }}>
          <SectionHeading label={unit.name} hint={unit.range} />
          <View style={{ gap: 8, marginTop: 10 }}>
            {unit.lessons.map((lesson) => (
              <Pressable
                key={lesson.id}
                accessibilityRole="button"
                accessibilityLabel={`${lesson.level} ${lesson.name}`}
                onPress={() => pushOnce(router, `/lesson/${lesson.id}`)}
              >
                <Surface tone="pane" radius="card" padding="md">
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                    <View style={{ flex: 1, minWidth: 0 }}>
                      <AppText variant="body" weight="semibold">
                        {lesson.name}
                      </AppText>
                      <AppText variant="caption" tone="muted" style={{ marginTop: 2 }}>
                        {`Words ${lesson.range}`}
                      </AppText>
                    </View>
                    <MaterialIcons
                      name="chevron-right"
                      size={iconSize.md}
                      color={colors.outline}
                    />
                  </View>
                </Surface>
              </Pressable>
            ))}
          </View>
        </View>
      ))}
    </Screen>
  );
}
